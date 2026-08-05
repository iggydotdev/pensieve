export interface NoteMetadata {
  filename: string;
  title: string;
  type: 'note' | 'task' | 'diagram';
  status: string;
  createdAt?: string;
  updatedAt?: string;
  tags: string[];
  keywords: string[];
  links: string[];
  wikiLinks: string[];
  priority?: string;
  due?: string;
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
  type: 'note' | 'task' | 'diagram';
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
