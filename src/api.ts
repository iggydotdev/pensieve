import {
  NoteMetadata,
  NoteFile,
  GraphNode,
  GraphLink,
  GitCommit,
  GitStatus,
  ChatMessage,
  MemoryIndex,
  OllamaModel, OllamaStatus,
  VaultItemType,
  VaultConfig,
  VaultsListResponse,
  IndexState,
  KnowledgeSource,
  KnowledgeResponse,
  ContradictionResult,
  JarvisInsight,
  Document,
  DocumentChunk,
  JarvisProposal,
  ProposalStatus,
  JarvisStageContext,
} from './types';

const API_BASE = '/api';

export async function fetchVault(): Promise<NoteMetadata[]> {
  const res = await fetch(`${API_BASE}/vault`);
  if (!res.ok) throw new Error('Failed to fetch vault notes');
  return res.json();
}

export async function searchVaultApi(query: string, signal?: AbortSignal): Promise<NoteMetadata[]> {
  const res = await fetch(`${API_BASE}/vault/search?q=${encodeURIComponent(query)}`, { signal });
  if (!res.ok) throw new Error('Failed to search vault notes');
  return res.json();
}

export async function fetchNote(filename: string): Promise<NoteFile> {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`);
  if (!res.ok) throw new Error(`Failed to fetch note ${filename}`);
  return res.json();
}

export async function saveNote(
  filename: string,
  payload: {
    title?: string;
    type?: VaultItemType;
    status?: string;
    tags?: string[];
    keywords?: string[];
    priority?: string;
    due?: string;
    content: string;
    expectedRaw: string;
  }
): Promise<{ raw: string; updatedAt: string }> {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to save note');
  return res.json();
}

export async function createNote(filename: string, payload: Omit<Parameters<typeof saveNote>[1], 'expectedRaw'>) {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to create note');
  return res.json();
}

export async function updateTaskStatusApi(filename: string, status: string) {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}/status`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to update task');
  return res.json();
}

export async function deleteNote(filename: string, expectedRaw?: string) {
  const res = await fetch(`${API_BASE}/vault/${encodeURIComponent(filename)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: expectedRaw === undefined ? undefined : JSON.stringify({ expectedRaw }),
  });
  const result = await res.json();
  if (!res.ok || !result.success) throw new Error(result.error || 'Failed to delete note');
  return result;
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

// Vault Management API (Phase 1)
export async function fetchVaults(): Promise<VaultsListResponse> {
  const res = await fetch(`${API_BASE}/vaults`);
  if (!res.ok) throw new Error('Failed to fetch vaults');
  return res.json();
}

export async function switchVaultApi(id: string): Promise<{ success: boolean; activeVault: VaultConfig }> {
  const res = await fetch(`${API_BASE}/vaults/switch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error('Failed to switch vault');
  return res.json();
}

export async function createVaultApi(payload: {
  name: string;
  path?: string;
  remoteUrl?: string;
}): Promise<{ success: boolean; vault: VaultConfig }> {
  const res = await fetch(`${API_BASE}/vaults`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create vault');
  return res.json();
}

export async function deleteVaultApi(id: string): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/vaults/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete vault');
  return res.json();
}

export async function fetchVaultStatus(id: string): Promise<GitStatus> {
  const res = await fetch(`${API_BASE}/vaults/${encodeURIComponent(id)}/status`);
  if (!res.ok) throw new Error('Failed to fetch vault status');
  return res.json();
}

export async function pullVaultApi(id: string, remoteName = 'origin', branch = 'main'): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/vaults/${encodeURIComponent(id)}/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remoteName, branch }),
  });
  if (!res.ok) throw new Error('Failed to pull vault');
  return res.json();
}

export async function pushVaultApi(id: string, remoteName = 'origin', branch = 'main'): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/vaults/${encodeURIComponent(id)}/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remoteName, branch }),
  });
  if (!res.ok) throw new Error('Failed to push vault');
  return res.json();
}

export async function syncVaultApi(id: string, remoteName = 'origin', branch = 'main'): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/vaults/${encodeURIComponent(id)}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remoteName, branch }),
  });
  if (!res.ok) throw new Error('Failed to sync vault');
  return res.json();
}

export async function setGitRemoteApi(url: string, vaultId?: string): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/git/remote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, vaultId }),
  });
  if (!res.ok) throw new Error('Failed to set Git remote');
  return res.json();
}

export async function syncGitRemoteApi(remoteName = 'origin', branch = 'main'): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/git/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ remoteName, branch }),
  });
  if (!res.ok) throw new Error('Failed to sync with Git remote');
  return res.json();
}

// Indexer API (Phase 2 & 3)
export async function runFullIndex(): Promise<{ success: boolean; message: string; indexState?: IndexState }> {
  const res = await fetch(`${API_BASE}/index/full`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error('Failed to run full index');
  return res.json();
}

export async function runIncrementalIndex(): Promise<{ success: boolean; message: string; indexState?: IndexState }> {
  const res = await fetch(`${API_BASE}/index/incremental`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error('Failed to run incremental index');
  return res.json();
}

export async function fetchIndexState(): Promise<IndexState> {
  const res = await fetch(`${API_BASE}/index/state`);
  if (!res.ok) throw new Error('Failed to fetch index state');
  return res.json();
}

// Knowledge API (Phase 5)
export async function fetchDocuments(): Promise<Document[]> {
  const res = await fetch(`${API_BASE}/documents`);
  if (!res.ok) throw new Error('Failed to fetch documents');
  return res.json();
}

export async function fetchDocumentWithChunks(id: string): Promise<{ document: Document | null; chunks: DocumentChunk[] }> {
  const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error('Failed to fetch document with chunks');
  return res.json();
}

export async function fetchRelatedDocuments(id: string): Promise<KnowledgeSource[]> {
  const res = await fetch(`${API_BASE}/related/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error('Failed to fetch related documents');
  return res.json();
}

export async function knowledgeQuery(query: string): Promise<KnowledgeResponse> {
  const res = await fetch(`${API_BASE}/knowledge/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error('Failed to execute knowledge query');
  return res.json();
}

// Jarvis Intelligence Layer API (Phase 6)
export async function fetchJarvisInsights(): Promise<JarvisInsight[]> {
  const res = await fetch(`${API_BASE}/jarvis/insights`);
  if (!res.ok) throw new Error('Failed to fetch Jarvis insights');
  return res.json();
}

export async function fetchJarvisContradictions(): Promise<ContradictionResult[]> {
  const res = await fetch(`${API_BASE}/jarvis/contradictions`);
  if (!res.ok) throw new Error('Failed to fetch contradictions');
  return res.json();
}

export async function fetchJarvisConnections(id?: string): Promise<Array<{
  sourceDoc: string;
  targetDoc: string;
  connectionType: string;
  evidence: string;
  score: number;
}>> {
  const url = id ? `${API_BASE}/jarvis/connections/${encodeURIComponent(id)}` : `${API_BASE}/jarvis/connections`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch connections');
  return res.json();
}

export async function sendJarvisQuery(prompt: string): Promise<KnowledgeResponse> {
  const res = await fetch(`${API_BASE}/jarvis/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });
  if (!res.ok) throw new Error('Failed to query Jarvis');
  return res.json();
}

// Phase 7: Controlled Jarvis Actions (Proposals)
export async function fetchJarvisProposals(status?: ProposalStatus): Promise<JarvisProposal[]> {
  const url = status ? `${API_BASE}/jarvis/proposals?status=${status}` : `${API_BASE}/jarvis/proposals`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch proposals');
  return res.json();
}

export async function fetchJarvisProposal(id: string): Promise<JarvisProposal> {
  const res = await fetch(`${API_BASE}/jarvis/proposals/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Failed to fetch proposal ${id}`);
  return res.json();
}

export async function createJarvisProposal(payload: {
  title: string;
  reason: string;
  actionType: string;
  targetFilename: string;
  proposedContent: string;
  commitMessage?: string;
}): Promise<{ success: boolean; proposal: JarvisProposal }> {
  const res = await fetch(`${API_BASE}/jarvis/proposals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create proposal');
  return res.json();
}

export async function generateJarvisProposal(payload: {
  type: 'contradiction' | 'connection';
  contradictionId?: string;
  sourceDoc?: string;
  targetDoc?: string;
}): Promise<{ success: boolean; proposal: JarvisProposal }> {
  const res = await fetch(`${API_BASE}/jarvis/proposals/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to generate proposal');
  return res.json();
}

export async function acceptJarvisProposal(id: string): Promise<{ success: boolean; proposal: JarvisProposal; commitHash?: string }> {
  const res = await fetch(`${API_BASE}/jarvis/proposals/${encodeURIComponent(id)}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error((await res.json()).error || `Failed to accept proposal ${id}`);
  return res.json();
}

export async function rejectJarvisProposal(id: string, reason?: string): Promise<{ success: boolean; proposal: JarvisProposal }> {
  const res = await fetch(`${API_BASE}/jarvis/proposals/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) throw new Error(`Failed to reject proposal ${id}`);
  return res.json();
}

// Agent API
export async function fetchOllamaModels(refresh = false): Promise<OllamaStatus> {
  const res = await fetch(`${API_BASE}/agent/models${refresh ? '?refresh=1' : ''}`, { signal: AbortSignal.timeout(8000) });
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
  context?: JarvisStageContext;
}): Promise<{ success: boolean; message?: ChatMessage; sessionFilename?: string; error?: string; proposals?: JarvisProposal[] }> {
  const res = await fetch(`${API_BASE}/agent/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to communicate with agent');
  return res.json();
}

export type ChatProvider = 'ollama' | 'copilot' | 'openai' | 'anthropic';
export interface JarvisSettings {
  model: string; instructions: string; name: string; provider: ChatProvider; embeddingModel: string;
  credentials?: Partial<Record<ChatProvider, boolean>>;
}
export type JarvisSettingsUpdate = JarvisSettings & { apiKey?: string; clearKey?: boolean; rebuildEmbeddings?: boolean };
export const defaultAssistantSettings: JarvisSettings = { model: '', instructions: '', name: 'Jarvis', provider: 'ollama', embeddingModel: 'nomic-embed-text' };
export async function fetchJarvisSettings(): Promise<JarvisSettings> {
  const res = await fetch(API_BASE + '/agent/settings');
  if (!res.ok) throw new Error('Could not load Jarvis settings.');
  return res.json();
}
export async function saveJarvisSettings(settings: JarvisSettingsUpdate): Promise<JarvisSettings> {
  const res = await fetch(API_BASE + '/agent/settings', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'Could not save Jarvis settings.');
  return res.json();
}

export async function discoverProviderModels(provider: ChatProvider, apiKey?: string): Promise<Array<{ id: string; name: string }>> {
  const res = await fetch(API_BASE + '/agent/provider-models', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, apiKey }),
    signal: AbortSignal.timeout(65000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not discover models.');
  return data.models;
}
export async function embeddingRebuild(retry = false): Promise<{ state: string; error?: string }> {
  const res = await fetch(API_BASE + '/agent/embedding-rebuild', { method: retry ? 'POST' : 'GET' });
  if (!res.ok) throw new Error('Could not check embedding rebuild.');
  return res.json();
}
