"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listProviderModels = listProviderModels;
exports.generateReply = generateReply;
const fs_extra_1 = __importDefault(require("fs-extra"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const copilot_sdk_1 = require("@github/copilot-sdk");
const jarvisSettings_1 = require("./jarvisSettings");
const ollamaDiscovery_1 = require("./ollamaDiscovery");
async function jsonRequest(url, init, label, timeout = 60000) {
    try {
        const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
        if (!response.ok)
            throw new Error(label + ' returned HTTP ' + response.status + '. Check credentials, model access, and usage limits.');
        return await response.json();
    }
    catch (err) {
        if (err.message?.startsWith(label + ' returned HTTP'))
            throw err;
        throw new Error(label + ' request failed or timed out. Check the connection and try again.');
    }
}
async function requiredKey(provider, override) {
    const key = override?.trim() || await (0, jarvisSettings_1.providerKey)(provider);
    if (!key)
        throw new Error('Add a ' + provider + ' credential in assistant settings.');
    return key;
}
async function withCopilot(key, work) {
    const directory = await fs_extra_1.default.mkdtemp(node_path_1.default.join(node_os_1.default.tmpdir(), 'pensieve-copilot-'));
    const client = new copilot_sdk_1.CopilotClient({ mode: 'empty', baseDirectory: directory, workingDirectory: directory,
        gitHubToken: key, useLoggedInUser: false, logLevel: 'none' });
    let timer;
    try {
        return await Promise.race([
            (async () => { await client.start(); return work(client); })(),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Copilot timed out.')), 60000); }),
        ]);
    }
    catch {
        throw new Error('GitHub Copilot could not respond. Check your token, Copilot access, and selected model.');
    }
    finally {
        if (timer)
            clearTimeout(timer);
        await client.forceStop().catch(() => { });
        await fs_extra_1.default.remove(directory);
    }
}
async function listProviderModels(provider, apiKey) {
    if (provider === 'ollama')
        return (await (0, ollamaDiscovery_1.fetchOllamaModels)()).models.map(m => ({ id: m.name, name: m.name }));
    const key = await requiredKey(provider, apiKey);
    if (provider === 'copilot')
        return withCopilot(key, async (client) => (await client.listModels()).map(m => ({ id: m.id, name: m.name || m.id })));
    const anthropic = provider === 'anthropic';
    const data = await jsonRequest(anthropic ? 'https://api.anthropic.com/v1/models' : 'https://api.openai.com/v1/models', {
        headers: anthropic ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: 'Bearer ' + key },
    }, provider, 15000);
    return (data.data || []).filter((m) => anthropic || !/embed|whisper|tts|dall-e|moderation|transcrib|audio|realtime/.test(m.id))
        .map((m) => ({ id: m.id, name: m.display_name || m.id }));
}
async function generateReply(settings, messages) {
    const provider = settings.provider;
    let text = '';
    if (provider === 'ollama') {
        const discovery = await (0, ollamaDiscovery_1.fetchOllamaModels)();
        const model = settings.model || discovery.models[0]?.name;
        if (!model || !discovery.models.some(m => m.name === model))
            throw new Error('Choose an available chat model in assistant settings.');
        const data = await jsonRequest((process.env.OLLAMA_URL || 'http://localhost:11434') + '/api/chat', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, messages, stream: false }),
        }, 'Ollama');
        text = data.message?.content || '';
    }
    else {
        const key = await requiredKey(provider);
        const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
        const history = messages.filter(m => m.role === 'user' || m.role === 'assistant').map(m => ({ role: m.role, content: m.content }));
        if (provider === 'copilot') {
            text = await withCopilot(key, async (client) => {
                const session = await client.createSession({
                    model: settings.model, availableTools: [], excludedTools: ['*'], tools: [], mcpServers: {},
                    enableConfigDiscovery: false, skillDirectories: [], memory: { enabled: false },
                    infiniteSessions: { enabled: false },
                    onPermissionRequest: () => ({ kind: 'denied-interactively-by-user' }),
                    systemMessage: { mode: 'replace', content: system },
                });
                try {
                    const reply = await session.sendAndWait({ prompt: 'Continue this conversation. Roles and content are encoded as JSON:\n' + JSON.stringify(history) }, 55000);
                    return reply?.data.content || '';
                }
                finally {
                    await session.disconnect();
                }
            });
        }
        else if (provider === 'openai') {
            const data = await jsonRequest('https://api.openai.com/v1/responses', {
                method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: settings.model, instructions: system, input: history, store: false }),
            }, 'OpenAI');
            text = (data.output || []).filter((item) => item.type === 'message')
                .flatMap((item) => item.content || []).filter((part) => part.type === 'output_text').map((part) => part.text).join('\n');
        }
        else {
            const data = await jsonRequest('https://api.anthropic.com/v1/messages', {
                method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: settings.model, system, messages: history, max_tokens: 4096 }),
            }, 'Anthropic');
            text = (data.content || []).filter((part) => part.type === 'text').map((part) => part.text).join('\n');
        }
    }
    if (!text.trim())
        throw new Error('The selected model returned no text. Try another model.');
    return text;
}
