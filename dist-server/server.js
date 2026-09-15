"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const vaultContext_1 = require("./vaultContext");
const gitService_1 = require("./gitService");
const vaultService_1 = require("./vaultService");
const graphService_1 = require("./graphService");
const gitService_2 = require("./gitService");
const agentService_1 = require("./agentService");
const vaultManager_1 = require("./vaultManager");
const indexerService_1 = require("./indexerService");
const knowledgeService_1 = require("./knowledgeService");
const jarvisService_1 = require("./jarvisService");
const proposalService_1 = require("./proposalService");
const embeddingService_1 = require("./embeddingService");
const embeddingRebuild_1 = require("./embeddingRebuild");
const chatProviders_1 = require("./chatProviders");
const jarvisSettings_1 = require("./jarvisSettings");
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
app.use(express_1.default.json({ limit: '10mb' }));
app.use((req, _res, next) => {
    // Management changes the active vault; ordinary operations keep their starting vault.
    if (req.path === '/api/vaults' || req.path.startsWith('/api/vaults/')) {
        next();
        return;
    }
    vaultContext_1.vaultContext.run((0, gitService_1.getVaultPath)(), next);
});
// Initialize Git Repository and Indexer on startup
// Trigger initial incremental index in background
// ==========================================
// 1. Vault Management API (Phase 1)
// ==========================================
app.get('/api/vaults', async (req, res) => {
    try {
        const data = await (0, vaultManager_1.getAllVaults)();
        res.json(data);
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
app.post('/api/vaults/switch', async (req, res) => {
    try {
        const { id } = req.body;
        const result = await (0, vaultManager_1.switchVault)(id);
        await (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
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
app.get('/api/vaults/:id/status', async (req, res) => {
    try {
        const status = await (0, vaultManager_1.getVaultGitStatus)(req.params.id);
        res.json(status);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/vaults/:id/pull', async (req, res) => {
    try {
        const { remoteName, branch } = req.body || {};
        const result = await (0, vaultManager_1.pullVault)(req.params.id, remoteName, branch);
        await (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/vaults/:id/push', async (req, res) => {
    try {
        const { remoteName, branch } = req.body || {};
        const result = await (0, vaultManager_1.pushVault)(req.params.id, remoteName, branch);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/vaults/:id/sync', async (req, res) => {
    try {
        const { remoteName, branch } = req.body || {};
        const result = await (0, vaultManager_1.syncVault)(req.params.id, remoteName, branch);
        await (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// ==========================================
// 2. Vault Notes & CRUD API
// ==========================================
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
app.put('/api/vault/:filename', async (req, res) => {
    try {
        const result = await (0, vaultService_1.saveVaultNote)(req.params.filename, req.body, { createOnly: true });
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(console.warn);
        res.status(201).json({ success: true, ...result });
    }
    catch (err) {
        res.status(err.code === 'EEXIST' ? 409 : 400).json({ error: err.message });
    }
});
app.patch('/api/vault/:filename/status', async (req, res) => {
    try {
        const result = await (0, vaultService_1.updateTaskStatus)(req.params.filename, req.body.status);
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(console.warn);
        res.json({ success: true, ...result });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.post('/api/vault/:filename', async (req, res) => {
    if (typeof req.body?.expectedRaw !== 'string') {
        res.status(428).json({ error: 'A saved version is required. Reopen the item before saving.' });
        return;
    }
    try {
        const result = await (0, vaultService_1.saveVaultNote)(req.params.filename, req.body);
        // Trigger incremental indexing after note modification
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
        res.json({ success: true, ...result });
    }
    catch (err) {
        res.status(err.code === 'SAVE_CONFLICT' ? 409 : 500).json({ error: err.message });
    }
});
app.delete('/api/vault/:filename', async (req, res) => {
    try {
        const result = await (0, vaultService_1.deleteVaultNote)(req.params.filename, req.body?.expectedRaw);
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// ==========================================
// 3. Indexer & Sync API (Phase 2 & 3)
// ==========================================
app.post('/api/index/full', async (req, res) => {
    try {
        const state = await (0, indexerService_1.getIndexerService)().fullIndex();
        res.json({ success: true, message: 'Full index rebuilt successfully', indexState: state });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
app.post('/api/index/incremental', async (req, res) => {
    try {
        const state = await (0, indexerService_1.getIndexerService)().incrementalIndex();
        res.json({ success: true, message: 'Incremental index updated successfully', indexState: state });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
app.get('/api/index/state', async (req, res) => {
    try {
        const state = await (0, indexerService_1.getIndexerService)().getStoredIndexState();
        res.json(state || { repositoryCommit: 'none', indexedAt: new Date().toISOString(), documentCount: 0 });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// ==========================================
// 4. Knowledge API (Phase 5)
// ==========================================
app.get('/api/documents', async (req, res) => {
    try {
        const docs = await (0, indexerService_1.getIndexerService)().getAllDocuments();
        res.json(docs);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/documents/:id', async (req, res) => {
    try {
        const data = await (0, knowledgeService_1.getKnowledgeService)().getDocumentWithChunks(req.params.id);
        if (!data.document) {
            res.status(404).json({ error: 'Document not found' });
            return;
        }
        res.json(data);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/search', async (req, res) => {
    try {
        const query = req.query.q || '';
        const results = await (0, indexerService_1.getIndexerService)().searchWeighted(query);
        res.json(results);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/related/:id', async (req, res) => {
    try {
        const related = await (0, knowledgeService_1.getKnowledgeService)().getRelatedDocuments(req.params.id);
        res.json(related);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/context', async (req, res) => {
    try {
        const query = req.query.q || '';
        const ctx = await (0, knowledgeService_1.getKnowledgeService)().getContext(query);
        res.json(ctx);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/knowledge/query', async (req, res) => {
    try {
        const { query } = req.body;
        if (!query || typeof query !== 'string') {
            res.status(400).json({ success: false, error: 'Query is required' });
            return;
        }
        const response = await (0, knowledgeService_1.getKnowledgeService)().query(query);
        res.json({ success: true, ...response });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ==========================================
// 5. Jarvis Intelligence Layer 1 API (Phase 6)
// ==========================================
app.get('/api/jarvis/insights', async (req, res) => {
    try {
        const insights = await (0, jarvisService_1.getJarvisService)().getProactiveInsights();
        res.json(insights);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/jarvis/contradictions', async (req, res) => {
    try {
        const contradictions = await (0, jarvisService_1.getJarvisService)().detectContradictions();
        res.json(contradictions);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/jarvis/connections', async (req, res) => {
    try {
        const docId = req.query.id || undefined;
        const connections = await (0, jarvisService_1.getJarvisService)().discoverConnections(docId);
        res.json(connections);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/jarvis/connections/:id', async (req, res) => {
    try {
        const docId = req.params.id;
        const connections = await (0, jarvisService_1.getJarvisService)().discoverConnections(docId);
        res.json(connections);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/jarvis/query', async (req, res) => {
    try {
        const { prompt } = req.body;
        const response = await (0, jarvisService_1.getJarvisService)().query(prompt || '');
        res.json({ success: true, ...response });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// Phase 7: Controlled Jarvis Actions (Proposals)
app.get('/api/jarvis/proposals', async (req, res) => {
    try {
        const status = req.query.status;
        const list = await (0, proposalService_1.getProposalService)().listProposals(status);
        res.json(list);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/jarvis/proposals/:id', async (req, res) => {
    try {
        const proposal = await (0, proposalService_1.getProposalService)().getProposal(req.params.id);
        if (!proposal) {
            res.status(404).json({ error: 'Proposal not found' });
            return;
        }
        res.json(proposal);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/jarvis/proposals', async (req, res) => {
    try {
        const proposal = await (0, proposalService_1.getProposalService)().createProposal(req.body);
        res.json({ success: true, proposal });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
app.post('/api/jarvis/proposals/generate', async (req, res) => {
    try {
        const { type, contradictionId, sourceDoc, targetDoc } = req.body;
        if (type === 'contradiction' && contradictionId) {
            const contradictions = await (0, jarvisService_1.getJarvisService)().detectContradictions();
            const target = contradictions.find((c) => c.id === contradictionId);
            if (!target) {
                res.status(404).json({ error: 'Contradiction not found' });
                return;
            }
            const proposal = await (0, proposalService_1.getProposalService)().generateProposalFromContradiction(target);
            res.json({ success: true, proposal });
            return;
        }
        if (type === 'connection' && sourceDoc && targetDoc) {
            const proposal = await (0, proposalService_1.getProposalService)().generateProposalFromConnection(sourceDoc, targetDoc);
            res.json({ success: true, proposal });
            return;
        }
        res.status(400).json({ error: 'Invalid generate proposal request' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
app.post('/api/jarvis/proposals/:id/accept', async (req, res) => {
    try {
        const result = await (0, proposalService_1.getProposalService)().acceptProposal(req.params.id);
        res.json(result);
    }
    catch (err) {
        res.status(err.message.includes('stale') ? 409 : 500).json({ success: false, error: err.message });
    }
});
app.post('/api/jarvis/proposals/:id/reject', async (req, res) => {
    try {
        const { reason } = req.body || {};
        const result = await (0, proposalService_1.getProposalService)().rejectProposal(req.params.id, reason);
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ==========================================
// 6. Graph & Git & Agent APIs
// ==========================================
app.get('/api/graph', async (req, res) => {
    try {
        const graphData = await (0, graphService_1.buildVaultGraph)();
        res.json(graphData);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/git/status', async (req, res) => {
    try {
        const status = await (0, gitService_2.getGitStatus)();
        res.json(status);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/git/log', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 30;
        const log = await (0, gitService_2.getGitLog)(limit);
        res.json(log);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.post('/api/git/checkpoint', async (req, res) => {
    try {
        const message = req.body.message;
        const result = await (0, gitService_2.gitManualCheckpoint)(message);
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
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
        await (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
        res.json(result);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/agent/settings', async (_req, res) => {
    try {
        res.json(await (0, jarvisSettings_1.publicJarvisSettings)());
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.put('/api/agent/settings', async (req, res) => {
    try {
        const vault = (0, gitService_1.getVaultPath)();
        await (0, embeddingRebuild_1.withAssistantSettingsUpdate)(vault, async () => {
            const old = await (0, jarvisSettings_1.readJarvisSettings)(vault);
            const next = (0, jarvisSettings_1.validateJarvisSettings)(req.body);
            const changed = old.embeddingModel !== next.embeddingModel;
            if (changed && (0, embeddingRebuild_1.embeddingRebuildStatus)(vault).state === 'running') {
                res.status(409).json({ error: 'Wait for the current embedding rebuild to finish.' });
                return;
            }
            if (changed && req.body.rebuildEmbeddings !== true) {
                res.status(409).json({ error: 'Changing embedding models requires a rebuild.' });
                return;
            }
            if (changed) {
                const discovery = await (0, agentService_1.fetchOllamaModels)();
                if (!discovery.embeddingModels.some(model => model.name === next.embeddingModel)) {
                    res.status(400).json({ error: 'Select an installed, embedding-capable Ollama model.' });
                    return;
                }
            }
            await (0, jarvisSettings_1.writeJarvisSettings)(req.body, vault);
            if (changed)
                (0, embeddingRebuild_1.startEmbeddingRebuild)(vault);
            res.json(await (0, jarvisSettings_1.publicJarvisSettings)(vault));
        });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.post('/api/agent/provider-models', async (req, res) => {
    if (!['ollama', 'copilot', 'openai', 'anthropic'].includes(req.body?.provider) ||
        (req.body.apiKey !== undefined && (typeof req.body.apiKey !== 'string' || req.body.apiKey.length > 4096))) {
        res.status(400).json({ error: 'Invalid provider or credential.' });
        return;
    }
    try {
        res.json({ models: await (0, chatProviders_1.listProviderModels)(req.body.provider, req.body.apiKey) });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
app.get('/api/agent/embedding-rebuild', (_req, res) => { res.json((0, embeddingRebuild_1.embeddingRebuildStatus)((0, gitService_1.getVaultPath)())); });
app.post('/api/agent/embedding-rebuild', (_req, res) => {
    (0, embeddingRebuild_1.startEmbeddingRebuild)((0, gitService_1.getVaultPath)());
    res.status(202).json((0, embeddingRebuild_1.embeddingRebuildStatus)((0, gitService_1.getVaultPath)()));
});
app.get('/api/agent/models', async (req, res) => {
    try {
        const embedder = (0, embeddingService_1.getEmbeddingService)();
        if (req.query.refresh === '1')
            embedder.resetAvailability();
        const [status, embeddingAvailable] = await Promise.all([(0, agentService_1.fetchOllamaModels)(), embedder.isAvailable()]);
        res.json({ ...status, embedding: { model: embedder.getModel(), available: embeddingAvailable } });
        if (embeddingAvailable)
            (0, indexerService_1.getIndexerService)().incrementalIndex().catch(console.warn);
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
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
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
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(() => { });
        res.json({ success: true, ...result });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
async function start() {
    await (0, vaultManager_1.getAllVaults)();
    await (0, gitService_2.initGitRepo)();
    if (process.env.PENSIEVE_STATIC_DIR) {
        app.use(express_1.default.static(path_1.default.resolve(process.env.PENSIEVE_STATIC_DIR)));
    }
    app.get('/api/health', (_req, res) => { res.json({ app: 'pensieve', ready: true }); });
    const server = app.listen(Number(PORT), '127.0.0.1', () => {
        const address = server.address();
        if (address && typeof address === 'object')
            process.send?.({ type: 'ready', port: address.port });
        console.log('[Pensieve API] Server ready');
        (0, indexerService_1.getIndexerService)().incrementalIndex().catch(console.warn);
    });
}
start().catch((err) => { console.error(err); process.exitCode = 1; });
