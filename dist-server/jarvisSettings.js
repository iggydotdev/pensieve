"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultJarvisSettings = void 0;
exports.readJarvisSettings = readJarvisSettings;
exports.configuredEmbeddingModel = configuredEmbeddingModel;
exports.providerKey = providerKey;
exports.publicJarvisSettings = publicJarvisSettings;
exports.validateJarvisSettings = validateJarvisSettings;
exports.writeJarvisSettings = writeJarvisSettings;
const fs_extra_1 = __importDefault(require("fs-extra"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const gitService_1 = require("./gitService");
const vaultStorage_1 = require("./vaultStorage");
exports.defaultJarvisSettings = {
    model: '', instructions: '', name: 'Jarvis', provider: 'ollama',
    embeddingModel: process.env.JARVIS_EMBED_MODEL || 'nomic-embed-text',
};
function settingsPath(vault) { return node_path_1.default.join((0, vaultStorage_1.vaultStateDir)(vault), 'jarvis-settings.json'); }
async function readStored(vault) {
    try {
        const data = await fs_extra_1.default.readJson(settingsPath(vault));
        return { ...validateJarvisSettings(data), secrets: data.secrets || {} };
    }
    catch (err) {
        if (err.code === 'ENOENT')
            return { ...exports.defaultJarvisSettings };
        throw err;
    }
}
async function readJarvisSettings(vault = (0, gitService_1.getVaultPath)()) {
    return validateJarvisSettings(await readStored(vault));
}
function configuredEmbeddingModel(vault) {
    try {
        return fs_extra_1.default.readJsonSync(settingsPath(vault)).embeddingModel || exports.defaultJarvisSettings.embeddingModel;
    }
    catch {
        return exports.defaultJarvisSettings.embeddingModel;
    }
}
async function providerKey(provider, vault = (0, gitService_1.getVaultPath)()) {
    if (provider === 'ollama')
        return '';
    const stored = await readStored(vault);
    return stored.secrets?.[provider] || process.env[provider === 'copilot' ? 'COPILOT_GITHUB_TOKEN' : provider.toUpperCase() + '_API_KEY'] || '';
}
async function publicJarvisSettings(vault = (0, gitService_1.getVaultPath)()) {
    const settings = await readJarvisSettings(vault);
    return { ...settings, credentials: {
            openai: !!await providerKey('openai', vault), anthropic: !!await providerKey('anthropic', vault),
            copilot: !!await providerKey('copilot', vault),
        } };
}
function validateJarvisSettings(value) {
    if (!value || typeof value.model !== 'string' || typeof value.instructions !== 'string' ||
        value.model.length > 200 || value.instructions.length > 8000)
        throw new Error('Invalid model or instructions (maximum 8,000 characters).');
    const name = value.name ?? 'Jarvis';
    const provider = value.provider ?? 'ollama';
    const embeddingModel = value.embeddingModel ?? exports.defaultJarvisSettings.embeddingModel;
    if (typeof name !== 'string' || !name.trim() || name.length > 40 || /[\r\n<>]/.test(name))
        throw new Error('Use an assistant name between 1 and 40 characters, without line breaks or angle brackets.');
    if (!['ollama', 'copilot', 'openai', 'anthropic'].includes(provider))
        throw new Error('Unknown chat provider.');
    if (typeof embeddingModel !== 'string' || !embeddingModel.trim() || embeddingModel.length > 200)
        throw new Error('Choose an embedding model.');
    if (provider !== 'ollama' && !value.model.trim())
        throw new Error('Enter or select a chat model for this provider.');
    return { model: value.model.trim(), instructions: value.instructions.trim(), name: name.trim(), provider, embeddingModel: embeddingModel.trim() };
}
async function writeJarvisSettings(value, vault = (0, gitService_1.getVaultPath)()) {
    const settings = validateJarvisSettings(value);
    return (0, vaultStorage_1.withVaultWrite)(vault, async () => {
        const old = await readStored(vault);
        const secrets = { ...old.secrets };
        if (value.apiKey !== undefined) {
            if (settings.provider === 'ollama' || typeof value.apiKey !== 'string' || value.apiKey.length > 4096)
                throw new Error('Invalid credential.');
            if (value.apiKey.trim())
                secrets[settings.provider] = value.apiKey.trim();
        }
        if (value.clearKey && settings.provider !== 'ollama')
            delete secrets[settings.provider];
        const target = settingsPath(vault);
        await fs_extra_1.default.mkdirp(node_path_1.default.dirname(target));
        const temporary = target + '.' + (0, node_crypto_1.randomUUID)();
        try {
            await fs_extra_1.default.writeFile(temporary, JSON.stringify({ ...settings, secrets }, null, 2), { mode: 0o600 });
            await fs_extra_1.default.rename(temporary, target);
        }
        finally {
            await fs_extra_1.default.remove(temporary);
        }
        return settings;
    });
}
