export type VaultItemType = 'note' | 'task' | 'chat' | 'diagram';

export type ActionType =
  | 'modify_document'
  | 'create_document'
  | 'delete_document'
  | 'create_task'
  | 'add_link'
  | 'resolve_contradiction';

export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'applied';

export interface ProposalDiff {
  path: string;
  originalContent: string;
  proposedContent: string;
  diffText: string;
}

export interface JarvisProposal {
  id: string;
  title: string;
  reason: string;
  actionType: ActionType;
  status: ProposalStatus;
  createdAt: string;
  targetPath: string;
  diff: ProposalDiff;
  commitMessage: string;
  auditTrail?: {
    reviewedAt?: string;
    commitHash?: string;
    decision?: 'accepted' | 'rejected';
  };
}

export interface Document {
  id: string;
  path: string;
  title: string;
  content: string;
  tags: string[];
  links: string[];
  frontmatter: Record<string, any>;
  updatedAt: string;
  commitHash: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  content: string;
  startIndex: number;
  endIndex: number;
  relevanceScore?: number;
}

export interface IndexStructures {
  fullTextSearch: {
    documentCount: number;
    terms?: Record<string, string[]>;
  };
  knowledgeGraph: {
    nodes: GraphNode[];
    links: GraphLink[];
  };
  embeddings: Array<{
    documentId: string;
    terms: Record<string, number>;
  }>;
}

export interface IndexState {
  repositoryCommit: string;
  indexedAt: string;
  documentCount: number;
  structure?: IndexStructures;
}

export interface KnowledgeSource {
  documentId: string;
  path: string;
  title: string;
  contentPreview: string;
  commitHash: string;
  relevanceScore?: number;
  type: 'document' | 'embedding' | 'graph' | 'chunk';
}

export interface KnowledgeResponse {
  query: string;
  answer: string;
  sources: KnowledgeSource[];
  confidence: number;
  relationships: Array<{ source: string; target: string; relationship: string }>;
  context?: {
    chunks: DocumentChunk[];
    repositoryCommit: string;
    indexedAt: string;
  };
}

export interface ContradictionResult {
  id: string;
  topic: string;
  documentA: {
    id: string;
    title: string;
    statement: string;
    commitHash: string;
    updatedAt?: string;
  };
  documentB: {
    id: string;
    title: string;
    statement: string;
    commitHash: string;
    updatedAt?: string;
  };
  conflictReason: string;
  confidence: number;
  suggestedResolution?: string;
}

export interface JarvisInsight {
  id: string;
  type: 'contradiction' | 'connection' | 'unlinked_mention' | 'stale_note' | 'orphan_note';
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'alert';
  documents: string[];
  suggestedAction?: string;
  metadata?: Record<string, any>;
}

export interface NoteMetadata {
  filename: string;
  title: string;
  type: VaultItemType;
  status: string;
  createdAt?: string;
  updatedAt?: string;
  tags: string[];
  keywords: string[];
  links: string[];
  wikiLinks: string[];
  priority?: string;
  due?: string;
  model?: string;
}

export interface NoteFile extends NoteMetadata {
  content: string;
  raw: string;
  backlinks: Array<{ filename: string; title: string }>;
}

export interface GraphNode {
  id: string;
  filename: string;
  title: string;
  type: VaultItemType;
  status: string;
  tags: string[];
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface GitCommit {
  hash: string;
  fullHash: string;
  date: string;
  message: string;
  author_name: string;
  author_email: string;
}

export interface GitStatus {
  modified: string[];
  staged: string[];
  not_added: string[];
  currentBranch?: string;
  ahead?: number;
  behind?: number;
}

export interface JarvisStageContext {
  filename?: string;
  view?: string;
  title?: string;
}

export interface ChatMessage {
  assistantName?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
  sources?: KnowledgeSource[];
  proposals?: JarvisProposal[];
  contradictions?: ContradictionResult[];
  confidence?: number;
}

export interface MemoryIndexStats {
  totalNotes: number;
  totalTasks: number;
  activeTasks: number;
  totalChats: number;
  totalDiagrams?: number;
  generatedAt: string;
}

export interface MemoryIndex {
  stats: MemoryIndexStats;
  systemPersona: string;
  recentNotes: Array<{ filename: string; title: string; summary: string; tags: string[] }>;
  activeTasks: Array<{ filename: string; title: string; status: string; priority?: string; due?: string }>;
  topLinkedNotes: Array<{ filename: string; title: string; linkCount: number }>;
}

export interface OllamaStatus {
  available: boolean; error?: string; models: OllamaModel[];
  embedding?: { model: string; available: boolean };
  embeddingModels?: OllamaModel[];
}
export interface OllamaModel {
  name: string;
  size: number;
  modified_at: string;
}

export interface VaultConfig {
  id: string;
  name: string;
  path: string;
  remoteUrl?: string;
  branch?: string;
  createdAt: string;
}

export interface VaultsListResponse {
  activeId: string;
  activeVault: VaultConfig;
  vaults: VaultConfig[];
}