import express from 'express';
import cors from 'cors';
import path from 'path';
import {
  getAllVaultNotes,
  getVaultNote,
  saveVaultNote,
  deleteVaultNote,
} from './vaultService';
import { buildVaultGraph } from './graphService';
import {
  initGitRepo,
  getGitStatus,
  getGitLog,
  gitManualCheckpoint,
} from './gitService';
import {
  fetchOllamaModels,
  buildMemoryIndex,
  getStoredMemoryIndex,
  sendOllamaChatMessage,
  saveChatToVault,
} from './agentService';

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

// Initialize Git Repository on startup
initGitRepo();

// 1. Vault API
app.get('/api/vault', async (req, res) => {
  try {
    const notes = await getAllVaultNotes();
    res.json(notes);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read vault' });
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
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/vault/:filename', async (req, res) => {
  try {
    const result = await deleteVaultNote(req.params.filename);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Graph API
app.get('/api/graph', async (req, res) => {
  try {
    const graphData = await buildVaultGraph();
    res.json(graphData);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Git API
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
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Ollama Agent API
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
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/agent/sessions', async (req, res) => {
  try {
    const { filename, messages, model } = req.body;
    const result = await saveChatToVault(filename, messages, model);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(Number(PORT), '127.0.0.1', () => {
  console.log(`[Pensieve API] Server running on http://127.0.0.1:${PORT}`);
});
