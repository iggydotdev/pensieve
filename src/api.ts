import { NoteMetadata, NoteFile, GraphNode, GraphLink, GitCommit, GitStatus, ChatMessage, MemoryIndex, OllamaModel, VaultItemType } from './types';

const API_BASE = '/api';

export async function fetchVault(): Promise<NoteMetadata[]> {
  const res = await fetch(`${API_BASE}/vault`);
  if (!res.ok) throw new Error('Failed to fetch vault notes');
  return res.json();
}

export async function fetchNote(filename: string): Promise<NoteFile> {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`);
  if (!res.ok) throw new Error(`Failed to fetch note ${filename}`);
  return res.json();
}

export async function saveNote(filename: string, payload: {
  title?: string;
  type?: VaultItemType;
  status?: string;
  tags?: string[];
  keywords?: string[];
  priority?: string;
  due?: string;
  content: string;
}) {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to save note');
  return res.json();
}

export async function deleteNote(filename: string) {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete note');
  return res.json();
}

export async function fetchGraph(): Promise<{ nodes: GraphNode[]; links: GraphLink[] }> {
  const res = await fetch(`${API_BASE}/graph`);
  if (!res.ok) throw new Error('Failed to fetch graph data');
  return res.json();
}

export async function fetchGitStatus(): Promise<GitStatus> {
  const res = await fetch(`${API_BASE}/git/status`);
  if (!res.ok) throw new Error('Failed to fetch git status');
  return res.json();
}

export async function fetchGitLog(limit = 30): Promise<GitCommit[]> {
  const res = await fetch(`${API_BASE}/git/log?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch git log');
  return res.json();
}

export async function createCheckpoint(message?: string) {
  const res = await fetch(`${API_BASE}/git/checkpoint`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) throw new Error('Failed to create checkpoint');
  return res.json();
}

// Agent API
export async function fetchOllamaModels(): Promise<{ available: boolean; error?: string; models: OllamaModel[] }> {
  const res = await fetch(`${API_BASE}/agent/models`);
  if (!res.ok) return { available: false, error: 'Failed to query Ollama API', models: [] };
  return res.json();
}

export async function fetchMemoryIndex(): Promise<MemoryIndex> {
  const res = await fetch(`${API_BASE}/agent/index`);
  if (!res.ok) throw new Error('Failed to fetch memory index');
  return res.json();
}

export async function rebuildMemoryIndex(persona?: string, limit?: number): Promise<{ success: boolean; index: MemoryIndex }> {
  const res = await fetch(`${API_BASE}/agent/index`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ persona, limit }),
  });
  if (!res.ok) throw new Error('Failed to rebuild memory index');
  return res.json();
}

export async function sendAgentChatMessage(payload: {
  model: string;
  messages: ChatMessage[];
  systemPersona?: string;
  sessionFilename?: string;
}): Promise<{ success: boolean; message?: ChatMessage; sessionFilename?: string; error?: string }> {
  const res = await fetch(`${API_BASE}/agent/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to communicate with agent');
  return res.json();
}
