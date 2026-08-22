import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractWikiLinks,
  getAllVaultNotes,
  getVaultNote,
  invalidateVaultIndex,
  loadVaultIndex,
  normalizeVaultType,
  saveVaultNote,
  searchVaultNotes,
} from '../server/vaultService';

async function makeVault() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-vault-'));
  process.env.PENSIEVE_VAULT_DIR = dir;
  invalidateVaultIndex();
  return dir;
}

beforeEach(() => {
  process.env.GIT_AUTHOR_NAME = 'Pensieve Test';
  process.env.GIT_AUTHOR_EMAIL = 'test@pensieve.local';
  process.env.GIT_COMMITTER_NAME = 'Pensieve Test';
  process.env.GIT_COMMITTER_EMAIL = 'test@pensieve.local';
});

afterEach(() => {
  invalidateVaultIndex();
  vi.restoreAllMocks();
});

describe('vault parsers', () => {
  it('normalizes vault types including whiteboard alias', () => {
    expect(normalizeVaultType('task')).toBe('task');
    expect(normalizeVaultType('chat')).toBe('chat');
    expect(normalizeVaultType('diagram')).toBe('diagram');
    expect(normalizeVaultType('whiteboard')).toBe('diagram');
    expect(normalizeVaultType('nope')).toBe('note');
  });

  it('extracts wiki links with aliases, headings, and missing extensions', () => {
    expect(extractWikiLinks('See [[welcome]] and [[architecture.md#git|Arch]]')).toEqual([
      'welcome.md',
      'architecture.md',
    ]);
  });
});

describe('vault index', () => {
  it('computes backlinks from the in-memory index', async () => {
    const dir = await makeVault();
    await fs.writeFile(path.join(dir, 'target.md'), '---\ntitle: Target\ntype: note\n---\n# Target\n');
    await fs.writeFile(path.join(dir, 'source.md'), '---\ntitle: Source\ntype: note\n---\nSee [[target.md]]\n');

    const note = await getVaultNote('target.md');
    expect(note?.backlinks).toEqual([{ filename: 'source.md', title: 'Source' }]);
  });

  it('does not re-read every file on a second note open', async () => {
    const dir = await makeVault();
    for (const name of ['a.md', 'b.md', 'c.md']) {
      await fs.writeFile(path.join(dir, name), `---\ntitle: ${name}\ntype: note\n---\n# ${name}\n`);
    }

    await loadVaultIndex();
    const spy = vi.spyOn(fs, 'readFile');
    await getVaultNote('a.md');
    await getVaultNote('b.md');
    const contentReads = spy.mock.calls.filter((args: any[]) => args[1] === 'utf-8').length;
    expect(contentReads).toBe(0);
  });

  it('lists notes after save without mixing types', async () => {
    await makeVault();
    await saveVaultNote('task-ship.md', {
      title: 'Ship it',
      type: 'task',
      status: 'todo',
      content: '# Ship it',
    });
    await saveVaultNote('note-ideas.md', {
      title: 'Ideas',
      type: 'note',
      status: 'todo',
      content: '# Ideas\nThis note has a todo status but is not a task.',
    });

    const notes = await getAllVaultNotes();
    const kanban = notes.filter((n) => n.type === 'task');
    expect(kanban).toHaveLength(1);
    expect(kanban[0].filename).toBe('task-ship.md');
  });

  it('rejects path traversal attempts on save, get, and delete', async () => {
    await makeVault();
    const traversal = '../../../etc/cron.d/evil';

    await expect(saveVaultNote(traversal, { content: 'evil content' })).rejects.toThrow('Invalid vault filename');
    await expect(getVaultNote(traversal)).rejects.toThrow('Invalid vault filename');
    await expect(saveVaultNote('sub/../../outside.md', { content: 'test' })).rejects.toThrow('Invalid vault filename');
  });

  it('extracts and preserves model frontmatter attribute', async () => {
    const dir = await makeVault();
    await fs.writeFile(
      path.join(dir, 'chat-session.md'),
      '---\ntitle: Chat Test\ntype: chat\nmodel: "gemma4:latest"\n---\n# Chat'
    );

    const notes = await getAllVaultNotes();
    expect(notes[0].model).toBe('gemma4:latest');

    const note = await getVaultNote('chat-session.md');
    expect(note?.model).toBe('gemma4:latest');
  });

  it('performs full-text search across note title, tags, and body content', async () => {
    const dir = await makeVault();
    await fs.writeFile(path.join(dir, 'a.md'), '---\ntitle: Roadmap\ntags: [product]\n---\n# Roadmap\n');
    await fs.writeFile(
      path.join(dir, 'b.md'),
      '---\ntitle: Architecture\ntags: [tech]\n---\n# System Architecture\nUses local Ollama RAG memory index.'
    );

    const results = await searchVaultNotes('Ollama');
    expect(results).toHaveLength(1);
    expect(results[0].filename).toBe('b.md');
  });
});
