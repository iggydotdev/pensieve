import express from 'express';
import cors from 'cors';
import path from 'path';
import { vaultContext } from './vaultContext';
import { getVaultPath } from './gitService';
import {
  getAllVaultNotes,
  getVaultNote,
  saveVaultNote,
  updateTaskStatus,
  deleteVaultNote,
  searchVaultNotes,
} from './vaultService';
import { buildVaultGraph } from './graphService';
import {
  initGitRepo,
  getGitStatus,
  getGitLog,
  gitManualCheckpoint,
  getGitRemotes,
  setGitRemote,
  syncGitRemote,
} from './gitService';
import {
  fetchOllamaModels,
  buildMemoryIndex,
  getStoredMemoryIndex,
  sendOllamaChatMessage,
  saveChatToVault,
} from './agentService';
import {
  getAllVaults,
  switchVault,
  createOrAddVault,
  removeVault,
  updateVaultRemote,
  getVaultGitStatus,
  pullVault,
  pushVault,
  syncVault,
} from './vaultManager';
import { getIndexerService } from './indexerService';
import { getKnowledgeService } from './knowledgeService';
import { getJarvisService } from './jarvisService';
import { getProposalService } from './proposalService';

import { getEmbeddingService } from './embeddingService';
import { embeddingRebuildStatus, startEmbeddingRebuild, withAssistantSettingsUpdate } from './embeddingRebuild';
import { listProviderModels } from './chatProviders';
import { readJarvisSettings, publicJarvisSettings, writeJarvisSettings, validateJarvisSettings } from './jarvisSettings';

const app = express();
const PORT = process.env.PORT || 3001;

const allowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
  })
);
app.use(express.json({ limit: '10mb' }));
app.use((req, _res, next) => {
  // Management changes the active vault; ordinary operations keep their starting vault.
  if (req.path === '/api/vaults' || req.path.startsWith('/api/vaults/')) { next(); return; }
  vaultContext.run(getVaultPath(), next);
});

// Initialize Git Repository and Indexer on startup





// Trigger initial incremental index in background


// ==========================================
// 1. Vault Management API (Phase 1)
// ==========================================
app.get('/api/vaults', async (req, res) => {
  try {
    const data = await getAllVaults();
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vaults', async (req, res) => {
  try {
    const { name, path: customPath, remoteUrl } = req.body;
    const result = await createOrAddVault(name, customPath, remoteUrl);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vaults/switch', async (req, res) => {
  try {
    const { id } = req.body;
    const result = await switchVault(id);

    await getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/vaults/:id', async (req, res) => {
  try {
    const result = await removeVault(req.params.id);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/vaults/:id/status', async (req, res) => {
  try {
    const status = await getVaultGitStatus(req.params.id);
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vaults/:id/pull', async (req, res) => {
  try {
    const { remoteName, branch } = req.body || {};
    const result = await pullVault(req.params.id, remoteName, branch);
    await getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vaults/:id/push', async (req, res) => {
  try {
    const { remoteName, branch } = req.body || {};
    const result = await pushVault(req.params.id, remoteName, branch);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vaults/:id/sync', async (req, res) => {
  try {
    const { remoteName, branch } = req.body || {};
    const result = await syncVault(req.params.id, remoteName, branch);
    await getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. Vault Notes & CRUD API
// ==========================================
app.get('/api/vault', async (req, res) => {
  try {
    const notes = await getAllVaultNotes();
    res.json(notes);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read vault' });
  }
});

app.get('/api/vault/search', async (req, res) => {
  try {
    const query = (req.query.q as string) || '';
    const notes = await searchVaultNotes(query);
    res.json(notes);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Search failed' });
  }
});

app.get('/api/vault/:filename', async (req, res) => {
  try {
    const note = await getVaultNote(req.params.filename);
    if (!note) {
      res.status(404).json({ error: 'Note not found' });
      return;
    }
    res.json(note);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/vault/:filename', async (req, res) => {
  try {
    const result = await saveVaultNote(req.params.filename, req.body, { createOnly: true });
    getIndexerService().incrementalIndex().catch(console.warn);
    res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    res.status(err.code === 'EEXIST' ? 409 : 400).json({ error: err.message });
  }
});

app.patch('/api/vault/:filename/status', async (req, res) => {
  try {
    const result = await updateTaskStatus(req.params.filename, req.body.status);
    getIndexerService().incrementalIndex().catch(console.warn);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/vault/:filename', async (req, res) => {
  if (typeof req.body?.expectedRaw !== 'string') {
    res.status(428).json({ error: 'A saved version is required. Reopen the item before saving.' });
    return;
  }
  try {
    const result = await saveVaultNote(req.params.filename, req.body);
    // Trigger incremental indexing after note modification
    getIndexerService().incrementalIndex().catch(() => {});
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(err.code === 'SAVE_CONFLICT' ? 409 : 500).json({ error: err.message });
  }
});

app.delete('/api/vault/:filename', async (req, res) => {
  try {
    const result = await deleteVaultNote(req.params.filename, req.body?.expectedRaw);
    getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. Indexer & Sync API (Phase 2 & 3)
// ==========================================
app.post('/api/index/full', async (req, res) => {
  try {
    const state = await getIndexerService().fullIndex();
    res.json({ success: true, message: 'Full index rebuilt successfully', indexState: state });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/index/incremental', async (req, res) => {
  try {
    const state = await getIndexerService().incrementalIndex();
    res.json({ success: true, message: 'Incremental index updated successfully', indexState: state });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/index/state', async (req, res) => {
  try {
    const state = await getIndexerService().getStoredIndexState();
    res.json(state || { repositoryCommit: 'none', indexedAt: new Date().toISOString(), documentCount: 0 });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. Knowledge API (Phase 5)
// ==========================================
app.get('/api/documents', async (req, res) => {
  try {
    const docs = await getIndexerService().getAllDocuments();
    res.json(docs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/documents/:id', async (req, res) => {
  try {
    const data = await getKnowledgeService().getDocumentWithChunks(req.params.id);
    if (!data.document) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const query = (req.query.q as string) || '';
    const results = await getIndexerService().searchWeighted(query);
    res.json(results);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/related/:id', async (req, res) => {
  try {
    const related = await getKnowledgeService().getRelatedDocuments(req.params.id);
    res.json(related);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/context', async (req, res) => {
  try {
    const query = (req.query.q as string) || '';
    const ctx = await getKnowledgeService().getContext(query);
    res.json(ctx);
  } catch (err: any) {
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
    const response = await getKnowledgeService().query(query);
    res.json({ success: true, ...response });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 5. Jarvis Intelligence Layer 1 API (Phase 6)
// ==========================================
app.get('/api/jarvis/insights', async (req, res) => {
  try {
    const insights = await getJarvisService().getProactiveInsights();
    res.json(insights);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/contradictions', async (req, res) => {
  try {
    const contradictions = await getJarvisService().detectContradictions();
    res.json(contradictions);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/connections', async (req, res) => {
  try {
    const docId = (req.query.id as string) || undefined;
    const connections = await getJarvisService().discoverConnections(docId);
    res.json(connections);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/connections/:id', async (req, res) => {
  try {
    const docId = req.params.id;
    const connections = await getJarvisService().discoverConnections(docId);
    res.json(connections);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jarvis/query', async (req, res) => {
  try {
    const { prompt } = req.body;
    const response = await getJarvisService().query(prompt || '');
    res.json({ success: true, ...response });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Phase 7: Controlled Jarvis Actions (Proposals)


app.get('/api/jarvis/proposals', async (req, res) => {
  try {
    const status = req.query.status as any;
    const list = await getProposalService().listProposals(status);
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/proposals/:id', async (req, res) => {
  try {
    const proposal = await getProposalService().getProposal(req.params.id);
    if (!proposal) {
      res.status(404).json({ error: 'Proposal not found' });
      return;
    }
    res.json(proposal);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jarvis/proposals', async (req, res) => {
  try {
    const proposal = await getProposalService().createProposal(req.body);
    res.json({ success: true, proposal });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/jarvis/proposals/generate', async (req, res) => {
  try {
    const { type, contradictionId, sourceDoc, targetDoc } = req.body;
    if (type === 'contradiction' && contradictionId) {
      const contradictions = await getJarvisService().detectContradictions();
      const target = contradictions.find((c) => c.id === contradictionId);
      if (!target) {
        res.status(404).json({ error: 'Contradiction not found' });
        return;
      }
      const proposal = await getProposalService().generateProposalFromContradiction(target);
      res.json({ success: true, proposal });
      return;
    }

    if (type === 'connection' && sourceDoc && targetDoc) {
      const proposal = await getProposalService().generateProposalFromConnection(sourceDoc, targetDoc);
      res.json({ success: true, proposal });
      return;
    }

    res.status(400).json({ error: 'Invalid generate proposal request' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/jarvis/proposals/:id/accept', async (req, res) => {
  try {
    const result = await getProposalService().acceptProposal(req.params.id);
    res.json(result);
  } catch (err: any) {
    res.status(err.message.includes('stale') ? 409 : 500).json({ success: false, error: err.message });
  }
});

app.post('/api/jarvis/proposals/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body || {};
    const result = await getProposalService().rejectProposal(req.params.id, reason);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 6. Graph & Git & Agent APIs
// ==========================================
app.get('/api/graph', async (req, res) => {
  try {
    const graphData = await buildVaultGraph();
    res.json(graphData);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/git/status', async (req, res) => {
  try {
    const status = await getGitStatus();
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/git/log', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 30;
    const log = await getGitLog(limit);
    res.json(log);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/git/checkpoint', async (req, res) => {
  try {
    const message = req.body.message;
    const result = await gitManualCheckpoint(message);
    getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/git/remotes', async (req, res) => {
  try {
    const remotes = await getGitRemotes();
    res.json(remotes);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/git/remote', async (req, res) => {
  try {
    const { url, name, vaultId } = req.body;
    const result = await setGitRemote(url, name || 'origin');
    if (vaultId) {
      await updateVaultRemote(vaultId, url);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/git/sync', async (req, res) => {
  try {
    const { remoteName, branch } = req.body || {};
    const result = await syncGitRemote(remoteName || 'origin', branch || 'main');
    await getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/agent/settings', async (_req, res) => {
  try { res.json(await publicJarvisSettings()); }
  catch (err: any) { res.status(500).json({ error: err.message }); }
});
app.put('/api/agent/settings', async (req, res) => {
  try {
    const vault = getVaultPath();
    await withAssistantSettingsUpdate(vault, async () => {
    const old = await readJarvisSettings(vault);
    const next = validateJarvisSettings(req.body);
    const changed = old.embeddingModel !== next.embeddingModel;
    if (changed && embeddingRebuildStatus(vault).state === 'running') {
      res.status(409).json({ error: 'Wait for the current embedding rebuild to finish.' }); return;
    }
    if (changed && req.body.rebuildEmbeddings !== true) {
      res.status(409).json({ error: 'Changing embedding models requires a rebuild.' }); return;
    }
    if (changed) {
      const discovery = await fetchOllamaModels();
      if (!discovery.embeddingModels.some(model => model.name === next.embeddingModel)) {
        res.status(400).json({ error: 'Select an installed, embedding-capable Ollama model.' }); return;
      }
    }
    await writeJarvisSettings(req.body, vault);
    if (changed) startEmbeddingRebuild(vault);
    res.json(await publicJarvisSettings(vault));
    });
  }
  catch (err: any) { res.status(400).json({ error: err.message }); }
});

app.post('/api/agent/provider-models', async (req, res) => {
  if (!['ollama', 'copilot', 'openai', 'anthropic'].includes(req.body?.provider) ||
      (req.body.apiKey !== undefined && (typeof req.body.apiKey !== 'string' || req.body.apiKey.length > 4096))) {
    res.status(400).json({ error: 'Invalid provider or credential.' }); return;
  }
  try { res.json({ models: await listProviderModels(req.body.provider, req.body.apiKey) }); }
  catch (err: any) { res.status(400).json({ error: err.message }); }
});
app.get('/api/agent/embedding-rebuild', (_req, res) => { res.json(embeddingRebuildStatus(getVaultPath())); });
app.post('/api/agent/embedding-rebuild', (_req, res) => {
  startEmbeddingRebuild(getVaultPath()); res.status(202).json(embeddingRebuildStatus(getVaultPath()));
});

app.get('/api/agent/models', async (req, res) => {
  try {
    const embedder = getEmbeddingService();
    if (req.query.refresh === '1') embedder.resetAvailability();
    const [status, embeddingAvailable] = await Promise.all([fetchOllamaModels(), embedder.isAvailable()]);
    res.json({ ...status, embedding: { model: embedder.getModel(), available: embeddingAvailable } });
    if (embeddingAvailable) getIndexerService().incrementalIndex().catch(console.warn);
  } catch (err: any) {
    res.status(500).json({ available: false, error: err.message, models: [] });
  }
});

app.get('/api/agent/index', async (req, res) => {
  try {
    let index = await getStoredMemoryIndex();
    if (!index) {
      index = await buildMemoryIndex();
    }
    res.json(index);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/agent/index', async (req, res) => {
  try {
    const { persona, limit } = req.body || {};
    const index = await buildMemoryIndex(persona, limit);
    res.json({ success: true, index });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/agent/chat', async (req, res) => {
  try {
    const result = await sendOllamaChatMessage(req.body);
    getIndexerService().incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agent/sessions', async (req, res) => {
  try {
    const { filename, messages, model } = req.body;
    const result = await saveChatToVault(filename, messages, model);
    getIndexerService().incrementalIndex().catch(() => {});
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

async function start() {
  await getAllVaults();
  await initGitRepo();
  if (process.env.PENSIEVE_STATIC_DIR) {
    app.use(express.static(path.resolve(process.env.PENSIEVE_STATIC_DIR)));
  }
  app.get('/api/health', (_req, res) => { res.json({ app: 'pensieve', ready: true }); });
  const server = app.listen(Number(PORT), '127.0.0.1', () => {
    const address = server.address();
    if (address && typeof address === 'object') process.send?.({ type: 'ready', port: address.port });
    console.log('[Pensieve API] Server ready');
    getIndexerService().incrementalIndex().catch(console.warn);
  });
}
start().catch((err) => { console.error(err); process.exitCode = 1; });
