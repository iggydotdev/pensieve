import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { safeVaultPath, withVaultWrite, writeVaultFile } from './vaultStorage';
import { gitAutoCommit } from './gitService';

export type VaultItemType = 'note' | 'task' | 'diagram' | 'chat';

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

export interface VaultIndexEntry extends NoteMetadata {
  content: string;
  raw: string;
}

const VAULT_TYPES: VaultItemType[] = ['note', 'task', 'diagram', 'chat'];

export function normalizeVaultType(raw: unknown): VaultItemType {
  if (raw === 'whiteboard') return 'diagram';
  if (typeof raw === 'string' && VAULT_TYPES.includes(raw as VaultItemType)) {
    return raw as VaultItemType;
  }
  return 'note';
}

import { getActiveVaultDirSync } from './vaultManager';

export function getVaultDir(): string {
  if (process.env.PENSIEVE_VAULT_DIR) {
    return path.resolve(process.env.PENSIEVE_VAULT_DIR);
  }
  return getActiveVaultDirSync();
}

export async function ensureVaultDir() {
  const dir = getVaultDir();
  if (!await fs.pathExists(dir)) {
    await fs.mkdirp(dir);
  }
}

export function resolveVaultFilePath(filename: string): string {
  return safeVaultPath(getVaultDir(), filename);
}

export function extractWikiLinks(body: string): string[] {
  const wikiLinkRegex = /\[\[([^\]]+)\]\]/g;
  const links = new Set<string>();
  let match;
  while ((match = wikiLinkRegex.exec(body)) !== null) {
    let target = match[1].trim();
    if (target.includes('#')) {
      target = target.split('#')[0].trim();
    }
    if (target.includes('|')) {
      target = target.split('|')[0].trim();
    }
    if (!target.endsWith('.md')) {
      target = `${target}.md`;
    }
    if (target) {
      links.add(target);
    }
  }
  return Array.from(links);
}

function toMetadata(entry: VaultIndexEntry): NoteMetadata {
  const { content: _content, raw: _raw, ...meta } = entry;
  return meta;
}

function parseRawNote(filename: string, rawContent: string): VaultIndexEntry {
  const parsed = matter(rawContent);
  const data = parsed.data || {};
  const wikiLinks = extractWikiLinks(parsed.content);
  const explicitLinks: string[] = Array.isArray(data.links) ? data.links : [];
  const combinedLinks = Array.from(new Set([...explicitLinks, ...wikiLinks]));
  const noteType = normalizeVaultType(data.type);

  return {
    filename,
    title: data.title || filename.replace(/\.md$/, ''),
    type: noteType,
    status: data.status || (noteType === 'task' ? 'todo' : 'active'),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    tags: Array.isArray(data.tags) ? data.tags : [],
    keywords: Array.isArray(data.keywords) ? data.keywords : [],
    links: combinedLinks,
    wikiLinks,
    priority: data.priority,
    due: data.due,
    model: typeof data.model === 'string' ? data.model : undefined,
    content: parsed.content,
    raw: rawContent,
  };
}

interface VaultIndex {
  signature: string;
  entries: Map<string, VaultIndexEntry>;
}

let cachedIndex: VaultIndex | null = null;

export function invalidateVaultIndex() {
  cachedIndex = null;
}

async function vaultSignature(dir: string): Promise<string> {
  await fs.mkdirp(dir);
  const files = (await fs.readdir(dir))
    .filter((f) => f.endsWith('.md'))
    .sort();
  const parts = await Promise.all(files.map(async (f) => {
    const st = await fs.lstat(path.join(dir, f));
    return `${f}:${st.size}:${Math.round(st.mtimeMs)}`;
  }));
  return dir + ':' + parts.join('|');
}

export async function loadVaultIndex(force = false): Promise<VaultIndexEntry[]> {
  const dir = getVaultDir();
  const signature = await vaultSignature(dir);
  if (!force && cachedIndex && cachedIndex.signature === signature) {
    return Array.from(cachedIndex.entries.values());
  }

  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.md'));
  const entries = new Map<string, VaultIndexEntry>();

  for (const filename of files) {
    try {
      const rawContent = await fs.readFile(safeVaultPath(dir, filename), 'utf-8');
      entries.set(filename, parseRawNote(filename, rawContent));
    } catch (err) {
      console.error(`Error reading ${filename}:`, err);
    }
  }

  cachedIndex = { signature, entries };
  return Array.from(entries.values());
}

export async function getAllVaultNotes(): Promise<NoteMetadata[]> {
  const entries = await loadVaultIndex();
  return entries.map(toMetadata);
}

export async function searchVaultNotes(query: string): Promise<NoteMetadata[]> {
  const entries = await loadVaultIndex();
  const cleanQ = query.trim().toLowerCase();
  if (!cleanQ) return entries.map(toMetadata);

  const tokens = cleanQ.split(/\s+/).filter((t) => t.length > 0);

  const scored = entries.map((entry) => {
    let score = 0;
    const titleLower = entry.title.toLowerCase();
    const filenameLower = entry.filename.toLowerCase();
    const bodyLower = entry.content.toLowerCase();

    tokens.forEach((t) => {
      if (titleLower.includes(t) || filenameLower.includes(t)) score += 5;
      if (entry.tags.some((tag) => tag.toLowerCase().includes(t))) score += 3;
      if (entry.keywords.some((k) => k.toLowerCase().includes(t))) score += 2;
      if (bodyLower.includes(t)) score += 1;
    });

    return { entry, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => toMetadata(s.entry));
}

export async function getVaultNote(filename: string): Promise<NoteFile | null> {
  const filePath = resolveVaultFilePath(filename);
  const cleanFilename = path.basename(filePath);
  const entries = await loadVaultIndex();
  const note = entries.find((entry) => entry.filename === cleanFilename);
  if (!note) {
    return null;
  }

  const backlinks = entries
    .filter((n) => n.filename !== cleanFilename && (
      n.links.includes(cleanFilename) || n.links.includes(cleanFilename.replace(/\.md$/, ''))
    ))
    .map((n) => ({ filename: n.filename, title: n.title }));

  return {
    ...toMetadata(note),
    content: note.content,
    raw: note.raw,
    backlinks,
  };
}

export async function saveVaultNote(filename: string, payload: {
  title?: string;
  type?: VaultItemType;
  status?: string;
  tags?: string[];
  keywords?: string[];
  priority?: string;
  due?: string;
  model?: string;
  content: string;
  expectedRaw?: string;
}, options: { createOnly?: boolean; vaultPath?: string } = {}) {
  const vault = options.vaultPath || getVaultDir();
  return withVaultWrite(vault, () => saveVaultNoteUnlocked(vault, filename, payload, options.createOnly));
}

async function saveVaultNoteUnlocked(vault: string, filename: string, payload: Parameters<typeof saveVaultNote>[1], createOnly = false) {
  await fs.mkdirp(vault);
  const filePath = safeVaultPath(vault, filename);
  const cleanFilename = path.basename(filePath);

  if (payload.expectedRaw !== undefined) {
    const currentRaw = await fs.readFile(filePath, 'utf8').catch((err) => {
      if (err.code === 'ENOENT') return null;
      throw err;
    });
    if (currentRaw !== payload.expectedRaw) {
      throw Object.assign(new Error('This item changed since you opened it. Your draft has been kept. Copy your changes before reopening the latest version.'), { code: 'SAVE_CONFLICT' });
    }
  }

  let existingFrontmatter: Record<string, any> = {};
  let isNew = !await fs.pathExists(filePath);

  if (!isNew) {
    try {
      const existingRaw = await fs.readFile(filePath, 'utf-8');
      existingFrontmatter = matter(existingRaw).data || {};
    } catch {
      existingFrontmatter = {};
    }
  }

  const wikiLinks = extractWikiLinks(payload.content);
  const now = new Date().toISOString();

  const frontmatter: Record<string, any> = {
    ...existingFrontmatter,
    title: payload.title !== undefined ? payload.title : (existingFrontmatter.title || cleanFilename.replace(/\.md$/, '')),
    type: payload.type !== undefined ? normalizeVaultType(payload.type) : normalizeVaultType(existingFrontmatter.type),
    status: payload.status !== undefined ? payload.status : (existingFrontmatter.status || (payload.type === 'task' ? 'todo' : 'active')),
    updatedAt: now,
    createdAt: existingFrontmatter.createdAt || now,
    tags: payload.tags !== undefined ? payload.tags : (existingFrontmatter.tags || []),
    keywords: payload.keywords !== undefined ? payload.keywords : (existingFrontmatter.keywords || []),
    links: wikiLinks,
  };

  if (payload.priority !== undefined || existingFrontmatter.priority) {
    frontmatter.priority = payload.priority !== undefined ? payload.priority : existingFrontmatter.priority;
  }
  if (payload.due !== undefined || existingFrontmatter.due) {
    frontmatter.due = payload.due !== undefined ? payload.due : existingFrontmatter.due;
  }
  if (payload.model !== undefined || existingFrontmatter.model) {
    frontmatter.model = payload.model !== undefined ? payload.model : existingFrontmatter.model;
  }

  const newRawContent = matter.stringify(payload.content, frontmatter);
  await writeVaultFile(vault, cleanFilename, newRawContent, createOnly);
  invalidateVaultIndex();

  const actionStr = isNew ? 'Create' : 'Update';
  const gitRes = await gitAutoCommit(cleanFilename, actionStr, vault);

  return {
    filename: cleanFilename,
    git: gitRes,
    raw: newRawContent,
    updatedAt: now,
  };
}

export async function updateTaskStatus(filename: string, status: string) {
  if (!['backlog', 'todo', 'in_progress', 'done'].includes(status)) throw new Error('Invalid task status');
  const vault = getVaultDir();
  return withVaultWrite(vault, async () => {
    const raw = await fs.readFile(safeVaultPath(vault, filename), 'utf8');
    const parsed = matter(raw);
    if (parsed.data.type !== 'task') throw new Error('Note is not a task');
    const content = matter.stringify(parsed.content, {
      ...parsed.data, status, updatedAt: new Date().toISOString(),
    });
    const cleanFilename = path.basename(safeVaultPath(vault, filename));
    await writeVaultFile(vault, cleanFilename, content);
    invalidateVaultIndex();
    return { filename: cleanFilename, git: await gitAutoCommit(cleanFilename, 'Update task status', vault) };
  });
}

export async function deleteVaultNote(filename: string, expectedRaw?: string) {
  const vault = getVaultDir();
  return withVaultWrite(vault, async () => {
    const filePath = safeVaultPath(vault, filename);
    if (!await fs.pathExists(filePath)) return { success: false, error: 'File not found' };
    if (expectedRaw !== undefined && await fs.readFile(filePath, 'utf8') !== expectedRaw) {
      throw new Error('This note has been edited. Open it to review your changes.');
    }
    await fs.remove(filePath);
    invalidateVaultIndex();
    await gitAutoCommit(path.basename(filePath), 'Delete', vault);
    return { success: true };
  });
}
