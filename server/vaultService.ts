import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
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
}

const VAULT_TYPES: VaultItemType[] = ['note', 'task', 'diagram', 'chat'];

export function normalizeVaultType(raw: unknown): VaultItemType {
  if (raw === 'whiteboard') return 'diagram';
  if (typeof raw === 'string' && VAULT_TYPES.includes(raw as VaultItemType)) {
    return raw as VaultItemType;
  }
  return 'note';
}

export interface NoteFile extends NoteMetadata {
  content: string;
  raw: string;
  backlinks: Array<{ filename: string; title: string }>;
}

const VAULT_DIR = path.resolve(process.cwd(), 'vault');

export async function ensureVaultDir() {
  if (!await fs.pathExists(VAULT_DIR)) {
    await fs.mkdirp(VAULT_DIR);
  }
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

export async function getAllVaultNotes(): Promise<NoteMetadata[]> {
  await ensureVaultDir();
  const files = await fs.readdir(VAULT_DIR);
  const mdFiles = files.filter(f => f.endsWith('.md'));

  const notes: NoteMetadata[] = [];

  for (const filename of mdFiles) {
    try {
      const filePath = path.join(VAULT_DIR, filename);
      const rawContent = await fs.readFile(filePath, 'utf-8');
      const parsed = matter(rawContent);
      const data = parsed.data || {};

      const wikiLinks = extractWikiLinks(parsed.content);
      const explicitLinks: string[] = Array.isArray(data.links) ? data.links : [];
      const combinedLinks = Array.from(new Set([...explicitLinks, ...wikiLinks]));

      const noteType = normalizeVaultType(data.type);

      notes.push({
        filename,
        title: data.title || filename.replace(/\.md$/, ''),
        type: noteType,
        status: data.status || (noteType === 'task' ? 'todo' : 'active'),
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: data.updatedAt || new Date().toISOString(),
        tags: Array.isArray(data.tags) ? data.tags : [],
        keywords: Array.isArray(data.keywords) ? data.keywords : [],
        links: combinedLinks,
        wikiLinks,
        priority: data.priority,
        due: data.due,
      });
    } catch (err) {
      console.error(`Error reading ${filename}:`, err);
    }
  }

  return notes;
}

export async function getVaultNote(filename: string): Promise<NoteFile | null> {
  await ensureVaultDir();
  const cleanFilename = filename.endsWith('.md') ? filename : `${filename}.md`;
  const filePath = path.join(VAULT_DIR, cleanFilename);

  if (!await fs.pathExists(filePath)) {
    return null;
  }

  const rawContent = await fs.readFile(filePath, 'utf-8');
  const parsed = matter(rawContent);
  const data = parsed.data || {};

  const wikiLinks = extractWikiLinks(parsed.content);
  const explicitLinks: string[] = Array.isArray(data.links) ? data.links : [];
  const combinedLinks = Array.from(new Set([...explicitLinks, ...wikiLinks]));

  // Find backlinks across all files
  const allNotes = await getAllVaultNotes();
  const backlinks = allNotes
    .filter(n => n.filename !== cleanFilename && (
      n.links.includes(cleanFilename) || n.links.includes(cleanFilename.replace(/\.md$/, ''))
    ))
    .map(n => ({ filename: n.filename, title: n.title }));

  const noteType = normalizeVaultType(data.type);

  return {
    filename: cleanFilename,
    title: data.title || cleanFilename.replace(/\.md$/, ''),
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
    content: parsed.content,
    raw: rawContent,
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
  content: string;
}) {
  await ensureVaultDir();
  const cleanFilename = filename.endsWith('.md') ? filename : `${filename}.md`;
  const filePath = path.join(VAULT_DIR, cleanFilename);

  let existingFrontmatter: Record<string, any> = {};
  let isNew = !await fs.pathExists(filePath);

  if (!isNew) {
    try {
      const existingRaw = await fs.readFile(filePath, 'utf-8');
      existingFrontmatter = matter(existingRaw).data || {};
    } catch (e) {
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

  const newRawContent = matter.stringify(payload.content, frontmatter);
  await fs.writeFile(filePath, newRawContent, 'utf-8');

  // Trigger Git Auto-Commit
  const actionStr = isNew ? 'Create' : 'Update';
  const gitRes = await gitAutoCommit(cleanFilename, actionStr);

  return {
    filename: cleanFilename,
    git: gitRes,
  };
}

export async function deleteVaultNote(filename: string) {
  await ensureVaultDir();
  const cleanFilename = filename.endsWith('.md') ? filename : `${filename}.md`;
  const filePath = path.join(VAULT_DIR, cleanFilename);

  if (await fs.pathExists(filePath)) {
    await fs.remove(filePath);
    await gitAutoCommit(cleanFilename, 'Delete');
    return { success: true };
  }
  return { success: false, error: 'File not found' };
}
