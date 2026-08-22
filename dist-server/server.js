"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const vaultService_1 = require("./vaultService");
const graphService_1 = require("./graphService");
const gitService_1 = require("./gitService");
const agentService_1 = require("./agentService");
const vaultManager_1 = require("./vaultManager");
const gitService_2 = require("./gitService");
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3001;
const allowedOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
];
app.use((0, cors_1.default)({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
            callback(null, true);
        }
        else {
            callback(new Error('Not allowed by CORS'));
        }
    },
}));
app.use(express_1.default.json());
// Initialize Git Repository on startup
(0, gitService_1.initGitRepo)();
// 1. Vault API
app.get('/api/vault', async (req, res) => {
    try {
        const notes = await (0, vaultService_1.getAllVaultNotes)();
        res.json(notes);
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to read vault' });
    }
});
app.get('/api/vault/search', async (req, res) => {
    try {
        const query = req.query.q || '';
        const notes = await (0, vaultService_1.searchVaultNotes)(query);
        res.json(notes);
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Search failed' });
    }
});
app.get('/api/vault/:filename', async (req, res) => {
    try {
        const note = await (0, vaultService_1.getVaultNote)(req.params.filename);
        if (!note) {
            res.status(404).json({ error: 'Note not found' });
            return;
        }
        res.json(note);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/vault/:filename', async (req, res) => {
    try {
        const result = await (0, vaultService_1.saveVaultNote)(req.params.filename, req.body);
        res.json({ success: true, ...result });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.delete('/api/vault/:filename', async (req, res) => {
    try {
        const result = await (0, vaultService_1.deleteVaultNote)(req.params.filename);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// 2. Graph API
app.get('/api/graph', async (req, res) => {
    try {
        const graphData = await (0, graphService_1.buildVaultGraph)();
        res.json(graphData);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// 3. Git API
app.get('/api/git/status', async (req, res) => {
    try {
        const status = await (0, gitService_1.getGitStatus)();
        res.json(status);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/git/log', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 30;
        const log = await (0, gitService_1.getGitLog)(limit);
        res.json(log);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/git/checkpoint', async (req, res) => {
    try {
        const message = req.body.message;
        const result = await (0, gitService_1.gitManualCheckpoint)(message);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/git/remotes', async (req, res) => {
    try {
        const remotes = await (0, gitService_2.getGitRemotes)();
        res.json(remotes);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/git/remote', async (req, res) => {
    try {
        const { url, name, vaultId } = req.body;
        const result = await (0, gitService_2.setGitRemote)(url, name || 'origin');
        if (vaultId) {
            await (0, vaultManager_1.updateVaultRemote)(vaultId, url);
        }
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/git/sync', async (req, res) => {
    try {
        const { remoteName, branch } = req.body || {};
        const result = await (0, gitService_2.syncGitRemote)(remoteName || 'origin', branch || 'main');
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// 4. Multi-Vault Management API
app.get('/api/vaults', async (req, res) => {
    try {
        const data = await (0, vaultManager_1.getAllVaults)();
        res.json(data);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/vaults/switch', async (req, res) => {
    try {
        const { id } = req.body;
        const result = await (0, vaultManager_1.switchVault)(id);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/vaults', async (req, res) => {
    try {
        const { name, path: customPath, remoteUrl } = req.body;
        const result = await (0, vaultManager_1.createOrAddVault)(name, customPath, remoteUrl);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.delete('/api/vaults/:id', async (req, res) => {
    try {
        const result = await (0, vaultManager_1.removeVault)(req.params.id);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// 4. Ollama Agent API
app.get('/api/agent/models', async (req, res) => {
    try {
        const status = await (0, agentService_1.fetchOllamaModels)();
        res.json(status);
    }
    catch (err) {
        res.status(500).json({ available: false, error: err.message, models: [] });
    }
});
app.get('/api/agent/index', async (req, res) => {
    try {
        let index = await (0, agentService_1.getStoredMemoryIndex)();
        if (!index) {
            index = await (0, agentService_1.buildMemoryIndex)();
        }
        res.json(index);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/agent/index', async (req, res) => {
    try {
        const { persona, limit } = req.body || {};
        const index = await (0, agentService_1.buildMemoryIndex)(persona, limit);
        res.json({ success: true, index });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/agent/chat', async (req, res) => {
    try {
        const result = await (0, agentService_1.sendOllamaChatMessage)(req.body);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
app.post('/api/agent/sessions', async (req, res) => {
    try {
        const { filename, messages, model } = req.body;
        const result = await (0, agentService_1.saveChatToVault)(filename, messages, model);
        res.json({ success: true, ...result });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.listen(Number(PORT), '127.0.0.1', () => {
    console.log(`[Pensieve API] Server running on http://127.0.0.1:${PORT}`);
});
