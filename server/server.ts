import express from 'express';
import cors from 'cors';
import path from 'path';
import {
  getAllVaultNotes,
  getVaultNote,
  saveVaultNote,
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
app.use(express.json());

// Initialize Git Repository and Indexer on startup
initGitRepo();
const indexerService = getIndexerService();
const knowledgeService = getKnowledgeService();
const jarvisService = getJarvisService();

// Trigger initial incremental index in background
indexerService.incrementalIndex().catch((err) => console.warn('[Server] Initial index warning:', err));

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
    indexerService.setVaultPath(result.activeVault.path);
    await indexerService.incrementalIndex().catch(() => {});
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
    await indexerService.incrementalIndex().catch(() => {});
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
    await indexerService.incrementalIndex().catch(() => {});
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

app.post('/api/vault/:filename', async (req, res) => {
  try {
    const result = await saveVaultNote(req.params.filename, req.body);
    // Trigger incremental indexing after note modification
    indexerService.incrementalIndex().catch(() => {});
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/vault/:filename', async (req, res) => {
  try {
    const result = await deleteVaultNote(req.params.filename);
    indexerService.incrementalIndex().catch(() => {});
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
    const state = await indexerService.fullIndex();
    res.json({ success: true, message: 'Full index rebuilt successfully', indexState: state });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/index/incremental', async (req, res) => {
  try {
    const state = await indexerService.incrementalIndex();
    res.json({ success: true, message: 'Incremental index updated successfully', indexState: state });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/index/state', async (req, res) => {
  try {
    const state = await indexerService.getStoredIndexState();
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
    const docs = await indexerService.getAllDocuments();
    res.json(docs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/documents/:id', async (req, res) => {
  try {
    const data = await knowledgeService.getDocumentWithChunks(req.params.id);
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
    const results = await indexerService.searchWeighted(query);
    res.json(results);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/related/:id', async (req, res) => {
  try {
    const related = await knowledgeService.getRelatedDocuments(req.params.id);
    res.json(related);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/context', async (req, res) => {
  try {
    const query = (req.query.q as string) || '';
    const ctx = await knowledgeService.getContext(query);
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
    const response = await knowledgeService.query(query);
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
    const insights = await jarvisService.getProactiveInsights();
    res.json(insights);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/contradictions', async (req, res) => {
  try {
    const contradictions = await jarvisService.detectContradictions();
    res.json(contradictions);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/connections', async (req, res) => {
  try {
    const docId = (req.query.id as string) || undefined;
    const connections = await jarvisService.discoverConnections(docId);
    res.json(connections);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/connections/:id', async (req, res) => {
  try {
    const docId = req.params.id;
    const connections = await jarvisService.discoverConnections(docId);
    res.json(connections);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jarvis/query', async (req, res) => {
  try {
    const { prompt } = req.body;
    const response = await jarvisService.query(prompt || '');
    res.json({ success: true, ...response });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Phase 7: Controlled Jarvis Actions (Proposals)
const proposalService = getProposalService();

app.get('/api/jarvis/proposals', async (req, res) => {
  try {
    const status = req.query.status as any;
    const list = await proposalService.listProposals(status);
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/jarvis/proposals/:id', async (req, res) => {
  try {
    const proposal = await proposalService.getProposal(req.params.id);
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
    const proposal = await proposalService.createProposal(req.body);
    res.json({ success: true, proposal });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/jarvis/proposals/generate', async (req, res) => {
  try {
    const { type, contradictionId, sourceDoc, targetDoc } = req.body;
    if (type === 'contradiction' && contradictionId) {
      const contradictions = await jarvisService.detectContradictions();
      const target = contradictions.find((c) => c.id === contradictionId);
      if (!target) {
        res.status(404).json({ error: 'Contradiction not found' });
        return;
      }
      const proposal = await proposalService.generateProposalFromContradiction(target);
      res.json({ success: true, proposal });
      return;
    }

    if (type === 'connection' && sourceDoc && targetDoc) {
      const proposal = await proposalService.generateProposalFromConnection(sourceDoc, targetDoc);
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
    const result = await proposalService.acceptProposal(req.params.id);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/jarvis/proposals/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body || {};
    const result = await proposalService.rejectProposal(req.params.id, reason);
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
    indexerService.incrementalIndex().catch(() => {});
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
    await indexerService.incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/agent/models', async (req, res) => {
  try {
    const status = await fetchOllamaModels();
    res.json(status);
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
    indexerService.incrementalIndex().catch(() => {});
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agent/sessions', async (req, res) => {
  try {
    const { filename, messages, model } = req.body;
    const result = await saveChatToVault(filename, messages, model);
    indexerService.incrementalIndex().catch(() => {});
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(Number(PORT), '127.0.0.1', () => {
  console.log(`[Pensieve API] Server running on http://127.0.0.1:${PORT}`);
});
