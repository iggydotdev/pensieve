export interface Document {
  id: string;
  path: string;
  title: string;
  content: string;
  tags: string[];
  links: string[];
  frontmatter: Record<string, any>;
  updatedAt: Date;
  commitHash: string;
}

export interface IndexStructures {
  fullTextSearch: Record<string, any>;
  knowledgeGraph: {
    nodes: any[];
    links: any[];
  };
  embeddings: any[];
}

export interface IndexState {
  repositoryCommit: string;
  indexedAt: Date;
  structure: IndexStructures;
}

export interface KnowledgeSource {
  documentId: string;
  path: string;
  title: string;
  contentPreview: string;
  commitHash: string;
  relevanceScore?: number;
  type: 'document' | 'embedding' | 'graph';
}

export type VaultItemType = 'note' | 'task' | 'chat' | 'diagram';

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

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
}

export interface MemoryIndex {
  stats: {
    totalNotes: number;
    totalTasks: number;
    activeTasks: number;
    totalChats: number;
    totalDiagrams?: number;
    generatedAt: string;
  };
  systemPersona: string;
  recentNotes: Array<{ filename: string; title: string; summary: string; tags: string[] }>;
  activeTasks: Array<{ filename: string; title: string; status: string; priority?: string; due?: string }>;
  topLinkedNotes: Array<{ filename: string; title: string; linkCount: number }>;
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
  createdAt: string;
}

export interface VaultsListResponse {
  activeId: string;
  activeVault: VaultConfig;
  vaults: VaultConfig[];
}