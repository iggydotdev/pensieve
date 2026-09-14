"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchOllamaModels = fetchOllamaModels;
exports.searchRelevantVaultNotes = searchRelevantVaultNotes;
exports.buildMemoryIndex = buildMemoryIndex;
exports.getStoredMemoryIndex = getStoredMemoryIndex;
exports.sendOllamaChatMessage = sendOllamaChatMessage;
exports.saveChatToVault = saveChatToVault;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const node_crypto_1 = require("node:crypto");
const vaultStorage_1 = require("./vaultStorage");
const gray_matter_1 = __importDefault(require("gray-matter"));
const vaultService_1 = require("./vaultService");
const gitService_1 = require("./gitService");
const agentActions_1 = require("./agentActions");
const knowledgeService_1 = require("./knowledgeService");
const jarvisService_1 = require("./jarvisService");
const proposalService_1 = require("./proposalService");
const jarvisSettings_1 = require("./jarvisSettings");
const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const memoryIndexPath = () => path_1.default.join((0, vaultStorage_1.vaultStateDir)((0, vaultService_1.getVaultDir)()), 'memory_index.json');
async function fetchOllamaModels() {
    try {
        const signal = AbortSignal.timeout(5000);
        const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal });
        if (!res.ok)
            throw new Error('Model discovery failed');
        const data = await res.json();
        const inspected = await Promise.all((data.models || []).map(async (model) => {
            try {
                const details = await fetch(`${OLLAMA_BASE_URL}/api/show`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: model.name }), signal,
                });
                if (!details.ok)
                    return null;
                const info = await details.json();
                return { name: model.name, size: model.size, modified_at: model.modified_at,
                    capabilities: Array.isArray(info.capabilities) ? info.capabilities : [] };
            }
            catch {
                return null;
            }
        }));
        return { available: true,
            models: inspected.filter((model) => !!model && model.capabilities.includes('completion')),
            embeddingModels: inspected.filter((model) => !!model && model.capabilities.includes('embedding')),
        };
    }
    catch {
        return { available: false, error: 'Ollama is offline or model discovery timed out.', models: [], embeddingModels: [] };
    }
}
// Relevant Note RAG Search Engine — uses the in-memory vault index (no per-query disk scan)
async function searchRelevantVaultNotes(query, limit = 4) {
    const allFiles = await (0, vaultService_1.loadVaultIndex)();
    const qTokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);
    const scoredNotes = [];
    for (const n of allFiles) {
        let score = 0;
        const titleLower = n.title.toLowerCase();
        const bodyLower = n.content.toLowerCase();
        qTokens.forEach(t => {
            if (titleLower.includes(t))
                score += 5;
            if (n.tags.some(tag => tag.toLowerCase().includes(t)))
                score += 3;
            if (n.keywords.some(k => k.toLowerCase().includes(t)))
                score += 2;
            if (bodyLower.includes(t))
                score += 1;
        });
        if (score > 0) {
            const { content: _content, raw: _raw, ...meta } = n;
            scoredNotes.push({
                note: meta,
                score,
                contentSnippet: n.content.slice(0, 300).replace(/\n+/g, ' '),
            });
        }
    }
    scoredNotes.sort((a, b) => b.score - a.score);
    return scoredNotes.slice(0, limit);
}
async function buildMemoryIndex(customPersona, recentNotesLimit = 6) {
    const allFiles = await (0, vaultService_1.getAllVaultNotes)();
    const notes = allFiles.filter(f => f.type === 'note');
    const tasks = allFiles.filter(f => f.type === 'task');
    const chats = allFiles.filter(f => f.type === 'chat');
    const diagrams = allFiles.filter(f => f.type === 'diagram');
    const sortedNotes = [...notes].sort((a, b) => {
        const da = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const db = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return db - da;
    });
    const recentNotesSlice = sortedNotes.slice(0, recentNotesLimit).map(n => ({
        filename: n.filename,
        title: n.title,
        summary: `Tags: ${n.tags.join(', ')} | Links: ${n.links.join(', ')}`,
        tags: n.tags,
    }));
    const activeTasks = tasks
        .filter(t => t.status === 'in_progress' || t.status === 'todo' || t.status === 'backlog')
        .map(t => ({
        filename: t.filename,
        title: t.title,
        status: t.status,
        priority: t.priority,
        due: t.due,
    }));
    const topLinkedNotes = [...allFiles]
        .sort((a, b) => b.links.length - a.links.length)
        .slice(0, 5)
        .map(n => ({ filename: n.filename, title: n.title, linkCount: n.links.length }));
    const defaultPersona = 'You are Jarvis, an intelligent Git-native knowledge copilot for Pensieve. You operate directly on top of the user\'s local Git repository. Answer questions with clear explanations, cite sources using [[WikiLinks]], and help organize tasks and architecture. To create a vault task, emit:\n```pensieve-action\n{"action":"create_task","title":"...","status":"todo","priority":"medium"}\n```\nTo propose a document modification, emit:\n```pensieve-action\n{"action":"propose_change","targetFilename":"...","title":"...","reason":"...","proposedContent":"..."}\n```';
    const index = {
        stats: {
            totalNotes: notes.length,
            totalTasks: tasks.length,
            activeTasks: activeTasks.length,
            totalChats: chats.length,
            totalDiagrams: diagrams.length,
            generatedAt: new Date().toISOString(),
        },
        systemPersona: customPersona || defaultPersona,
        recentNotes: recentNotesSlice,
        activeTasks,
        topLinkedNotes,
    };
    await fs_extra_1.default.mkdirp(path_1.default.dirname(memoryIndexPath()));
    await fs_extra_1.default.writeJson(memoryIndexPath(), index, { spaces: 2 });
    return index;
}
async function getStoredMemoryIndex() {
    try {
        if (await fs_extra_1.default.pathExists(memoryIndexPath())) {
            return await fs_extra_1.default.readJson(memoryIndexPath());
        }
    }
    catch (e) {
        console.error('Error reading memory index:', e);
    }
    return null;
}
async function sendOllamaChatMessage(payload) {
    let memoryIndex = await getStoredMemoryIndex();
    if (!memoryIndex) {
        memoryIndex = await buildMemoryIndex(payload.systemPersona);
    }
    const lastUserMsg = [...payload.messages].reverse().find(m => m.role === 'user')?.content || '';
    // 1. Check for explicit /task command
    const explicitTaskTitle = (0, agentActions_1.parseExplicitTaskCommand)(lastUserMsg);
    let explicitTaskFilename = null;
    if (explicitTaskTitle) {
        explicitTaskFilename = `task-${(0, agentActions_1.slugifyFilename)(explicitTaskTitle)}-${(0, node_crypto_1.randomUUID)()}.md`;
        await (0, vaultService_1.saveVaultNote)(explicitTaskFilename, {
            title: explicitTaskTitle,
            type: 'task',
            status: 'todo',
            priority: 'medium',
            tags: ['task', 'cli'],
            content: `# Task: ${explicitTaskTitle}\n\nCreated via \`/task\` command.`,
        }, { createOnly: true });
    }
    // 2. Query Knowledge & Jarvis services for RAG sources, contradictions, and commit provenance
    const knowledgeService = (0, knowledgeService_1.getKnowledgeService)();
    const jarvisService = (0, jarvisService_1.getJarvisService)();
    const proposalService = (0, proposalService_1.getProposalService)();
    const knowledgeRes = await knowledgeService.query(lastUserMsg).catch(() => null);
    const commitHash = await (0, gitService_1.getLatestCommitHash)();
    const sources = knowledgeRes?.sources || [];
    // 3. Check for relevant contradictions in the vault
    const allContradictions = await jarvisService.detectContradictions().catch(() => []);
    const relevantContradictions = allContradictions.filter(c => {
        const qTokens = lastUserMsg.toLowerCase().split(/\s+/).filter(t => t.length > 3);
        return qTokens.some(t => c.topic.toLowerCase().includes(t) ||
            c.documentA.title.toLowerCase().includes(t) ||
            c.documentB.title.toLowerCase().includes(t) ||
            c.conflictReason.toLowerCase().includes(t));
    });
    // 4. Construct enhanced RAG context prompt with Git commit provenance
    const sourceCitations = sources.map((s, idx) => `[Source ${idx + 1}: [[${s.title}]] (Commit: ${s.commitHash.slice(0, 7)})]\n${s.contentPreview}`).join('\n\n');
    const contradictionWarning = relevantContradictions.length > 0
        ? `\n[ATTENTION: Detected Potential Contradiction in Vault]\n${relevantContradictions.map(c => `• ${c.topic}: ${c.conflictReason} (Between [[${c.documentA.title}]] and [[${c.documentB.title}]])`).join('\n')}\n`
        : '';
    const stageLine = payload.context?.filename
        ? `- The user is currently viewing [[${payload.context.filename}]]${payload.context.title ? ` ("${payload.context.title}")` : ''} in the ${payload.context.view || 'vault'} view. Prefer this file when proposing changes unless they name another.`
        : '- No specific document is open.';
    const memoryContext = `
[JARVIS GIT-NATIVE KNOWLEDGE CONTEXT — Commit: ${commitHash.slice(0, 7)}]
- Vault Notes: ${memoryIndex.stats.totalNotes} | Tasks: ${memoryIndex.stats.totalTasks} (Active: ${memoryIndex.stats.activeTasks}) | Whiteboards: ${memoryIndex.stats.totalDiagrams ?? 0}
${stageLine}

- Traceable Retrieved Sources:
${sourceCitations || 'No matching direct source documents.'}
${contradictionWarning}
- Active Tasks:
${memoryIndex.activeTasks.map(t => `  * [${t.status.toUpperCase()}] [[${t.filename}]] (${t.title}) ${t.priority ? `[Priority: ${t.priority}]` : ''}`).join('\n')}
[END CONTEXT]
`;
    const settings = await (0, jarvisSettings_1.readJarvisSettings)();
    const discovery = await fetchOllamaModels();
    const requestedModel = payload.model && payload.model !== 'jarvis' ? payload.model : settings.model;
    const chatModel = requestedModel || discovery.models[0]?.name;
    if (discovery.available && !discovery.models.some(model => model.name === chatModel)) {
        throw new Error('Choose an available chat model in Jarvis settings. Embedding models cannot generate replies.');
    }
    const systemMessage = {
        role: 'system',
        content: `${payload.systemPersona || memoryIndex.systemPersona}\n\n${settings.instructions ? 'User preferences:\n' + settings.instructions + '\n\n' : ''}${memoryContext}`,
    };
    const formattedMessages = [systemMessage, ...payload.messages];
    try {
        const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
            signal: AbortSignal.timeout(60000),
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: chatModel || payload.model,
                messages: formattedMessages.map(m => ({ role: m.role, content: m.content })),
                stream: false,
            }),
        });
        let replyText = '';
        if (res.ok) {
            const data = await res.json();
            replyText = data.message?.content || 'No response from model';
        }
        else {
            // Fallback synthesis if Ollama is offline/error
            replyText = knowledgeRes?.answer || `Jarvis grounded answer based on Git commit \`${commitHash.slice(0, 7)}\`.`;
        }
        // Process structured actions (tasks or proposal actions)
        const structuredActions = (0, agentActions_1.parsePensieveActions)(replyText);
        const created = [];
        const generatedProposals = [];
        for (const action of structuredActions) {
            if (action.action === 'create_task') {
                const taskFilename = `task-${(0, agentActions_1.slugifyFilename)(action.title)}-${(0, node_crypto_1.randomUUID)()}.md`;
                await (0, vaultService_1.saveVaultNote)(taskFilename, {
                    title: action.title,
                    type: 'task',
                    status: action.status || 'todo',
                    priority: action.priority || 'medium',
                    tags: ['task', 'ai-generated'],
                    content: `# Task: ${action.title}\n\nCreated by Jarvis from structured action block.`,
                }, { createOnly: true });
                created.push(taskFilename);
            }
            else if (action.action === 'propose_change' && action.proposedContent) {
                const targetFilename = (0, agentActions_1.resolveProposalTarget)(action, payload.context?.filename);
                if (!targetFilename)
                    continue;
                const prop = await proposalService.createProposal({
                    title: action.title || `Update ${targetFilename}`,
                    reason: action.reason || 'Jarvis proposed modification',
                    actionType: 'modify_document',
                    targetFilename,
                    proposedContent: action.proposedContent,
                });
                generatedProposals.push(prop);
            }
        }
        replyText = (0, agentActions_1.stripPensieveActionFences)(replyText);
        if (explicitTaskFilename) {
            created.unshift(explicitTaskFilename);
        }
        if (created.length > 0) {
            replyText += `\n\n✅ Created: ${created.map((f) => `[[${f}]]`).join(', ')}`;
        }
        const assistantMessage = {
            role: 'assistant',
            content: replyText,
            timestamp: new Date().toISOString(),
            sources: sources.slice(0, 6),
            proposals: generatedProposals,
            contradictions: relevantContradictions,
            confidence: knowledgeRes?.confidence || 0.9,
        };
        // Save session to vault as type: chat file
        const updatedMessages = [...payload.messages, assistantMessage];
        const sessionFile = await saveChatToVault(payload.sessionFilename, updatedMessages, payload.model);
        return {
            success: true,
            message: assistantMessage,
            sessionFilename: sessionFile.filename,
            sources: assistantMessage.sources,
            proposals: generatedProposals,
            contradictions: relevantContradictions,
        };
    }
    catch (err) {
        console.error('Jarvis Chat Error:', err);
        // Offline fallback response with knowledge sources
        const fallbackMessage = {
            role: 'assistant',
            content: knowledgeRes?.answer || `Jarvis knowledge synthesis for "${lastUserMsg}".`,
            timestamp: new Date().toISOString(),
            sources: sources.slice(0, 6),
            contradictions: relevantContradictions,
            confidence: 0.85,
        };
        const updatedMessages = [...payload.messages, fallbackMessage];
        const sessionFile = await saveChatToVault(payload.sessionFilename, updatedMessages, payload.model);
        return {
            success: true,
            message: fallbackMessage,
            sessionFilename: sessionFile.filename,
            sources: fallbackMessage.sources,
            contradictions: relevantContradictions,
        };
    }
}
async function saveChatToVault(filename, messages = [], model = 'jarvis') {
    const VAULT_DIR = (0, vaultService_1.getVaultDir)();
    await fs_extra_1.default.mkdirp(VAULT_DIR);
    const cleanFilename = filename
        ? (filename.endsWith('.md') ? filename : `${filename}.md`)
        : `chat-${new Date().toISOString().slice(0, 10)}-${(0, node_crypto_1.randomUUID)()}.md`;
    const filePath = (0, vaultStorage_1.safeVaultPath)(VAULT_DIR, cleanFilename);
    const fullText = messages.map(m => m.content).join('\n');
    const wikiLinks = (0, vaultService_1.extractWikiLinks)(fullText);
    let markdownBody = `# Jarvis Session: ${cleanFilename.replace(/\.md$/, '')}\n\n`;
    messages.forEach(m => {
        if (m.role === 'user') {
            markdownBody += `### 👤 User\n${m.content}\n\n`;
        }
        else if (m.role === 'assistant') {
            markdownBody += `### 🧠 Jarvis (${model})\n${m.content}\n\n`;
        }
    });
    const messagesJson = JSON.stringify(messages, null, 2);
    markdownBody += `\`\`\`json\n${messagesJson}\n\`\`\`\n`;
    const firstUserMsg = messages.find(m => m.role === 'user')?.content || 'Jarvis Session';
    const shortTitle = firstUserMsg.slice(0, 40).replace(/\n/g, ' ');
    const frontmatter = {
        title: `Jarvis: ${shortTitle}`,
        type: 'chat',
        status: 'active',
        model,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tags: ['chat', 'jarvis', 'ai'],
        keywords: ['jarvis', 'knowledge', 'session'],
        links: wikiLinks,
    };
    const rawFileContent = gray_matter_1.default.stringify(markdownBody, frontmatter);
    await (0, vaultStorage_1.withVaultWrite)(VAULT_DIR, async () => {
        await (0, vaultStorage_1.writeVaultFile)(VAULT_DIR, cleanFilename, rawFileContent, !filename);
        await (0, gitService_1.gitAutoCommit)(cleanFilename, 'Update Jarvis Session', VAULT_DIR);
    });
    return { filename: cleanFilename, title: frontmatter.title };
}
