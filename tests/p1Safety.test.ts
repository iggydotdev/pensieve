import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import fs from 'fs-extra';
import path from 'node:path';
import os from 'node:os';
import { saveVaultNote, updateTaskStatus, getVaultNote, deleteVaultNote, getAllVaultNotes } from '../server/vaultService';
import { saveChatToVault } from '../server/agentService';
import { ProposalService, getProposalService } from '../server/proposalService';
import { getIndexerService, IndexerService } from '../server/indexerService';
import { initGitRepo, getGit } from '../server/gitService';
import { vaultContext } from '../server/vaultContext';
import { setInMemoryVaultDir } from '../server/vaultManager';
import { getEmbeddingService } from '../server/embeddingService';
import matter from 'gray-matter';

let root: string;
let vault: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-p1-'));
  vault = path.join(root, 'vault');
  await fs.mkdirp(vault);
  process.env.PENSIEVE_VAULT_DIR = vault;
  await initGitRepo(vault);
});
afterEach(async () => { await fs.remove(root); });
const change = (targetFilename = 'note.md') => ({
  title: 'Reviewed change', reason: 'Test', actionType: 'modify_document' as const,
  targetFilename, proposedContent: 'Proposed content',
});

describe('P1 data safety', () => {
  it('rejects external edits and deleted files instead of overwriting or recreating them', async () => {
    await saveVaultNote('edit.md', { content: 'Original' });
    const original = (await getVaultNote('edit.md'))!;
    await fs.writeFile(path.join(vault, 'edit.md'), 'External edit');
    await expect(saveVaultNote('edit.md', { content: 'Stale draft', expectedRaw: original.raw })).rejects.toMatchObject({ code: 'SAVE_CONFLICT' });
    expect(await fs.readFile(path.join(vault, 'edit.md'), 'utf8')).toBe('External edit');
    await fs.remove(path.join(vault, 'edit.md'));
    await expect(saveVaultNote('edit.md', { content: 'Stale draft', expectedRaw: original.raw })).rejects.toMatchObject({ code: 'SAVE_CONFLICT' });
    expect(await fs.pathExists(path.join(vault, 'edit.md'))).toBe(false);
  });

  it('allows exactly one competing save and returns its precise saved revision', async () => {
    await saveVaultNote('edit.md', { content: 'Original' });
    const original = (await getVaultNote('edit.md'))!;
    const results = await Promise.allSettled([
      saveVaultNote('edit.md', { content: 'First', expectedRaw: original.raw }),
      saveVaultNote('edit.md', { content: 'Second', expectedRaw: original.raw }),
    ]);
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
    const saved = (results[0] as PromiseFulfilledResult<any>).value;
    expect(saved.raw).toBe(await fs.readFile(path.join(vault, 'edit.md'), 'utf8'));
    const next = await saveVaultNote('edit.md', { content: 'Next revision', expectedRaw: saved.raw });
    expect(matter(next.raw).content).toContain('Next revision');
  });

  it('refuses capture undo if the note changed after the receipt was created', async () => {
    await saveVaultNote('capture.md', { content: 'Original capture' });
    const original = (await getVaultNote('capture.md'))!.raw;
    await saveVaultNote('capture.md', { content: 'Edited after capture' });
    await expect(deleteVaultNote('capture.md', original)).rejects.toThrow('edited');
    const current = (await getVaultNote('capture.md'))!;
    expect(current.content).toContain('Edited after capture');
    await deleteVaultNote('capture.md', current.raw);
    expect(await getVaultNote('capture.md')).toBeNull();
  });

  it('changes task status without replacing its body or custom metadata', async () => {
    const raw = matter.stringify(`# Details

Keep this checklist:
- [ ] Important
`, {
      type: 'task', title: 'Task', status: 'todo', custom: { owner: 'Alice' }, links: ['other.md'],
    });
    await fs.writeFile(path.join(vault, 'task.md'), raw);
    await updateTaskStatus('task.md', 'done');
    const saved = matter(await fs.readFile(path.join(vault, 'task.md'), 'utf8'));
    expect(saved.content).toBe(matter(raw).content);
    expect(saved.data).toMatchObject({ status: 'done', custom: { owner: 'Alice' }, links: ['other.md'] });
    expect((await getGit(vault).log()).latest?.message).toContain('task status');
  });

  it('refuses to change non-tasks and invalid statuses', async () => {
    await saveVaultNote('note.md', { type: 'note', content: 'Keep' });
    await expect(updateTaskStatus('note.md', 'done')).rejects.toThrow('not a task');
    await expect(updateTaskStatus('note.md', 'invalid')).rejects.toThrow('Invalid task status');
    expect((await getVaultNote('note.md'))?.content.trim()).toBe('Keep');
  });

  it('atomically rejects duplicate creates, even when requests overlap', async () => {
    const results = await Promise.allSettled([
      saveVaultNote('same.md', { content: 'First' }, { createOnly: true }),
      saveVaultNote('same.md', { content: 'Second' }, { createOnly: true }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect((await getVaultNote('same.md'))?.content.trim()).toBe('First');
  });

  it.each(['../outside.md', '/tmp/outside.md', 'sub/note.md', 'sub\\note.md'])('blocks unsafe chat and proposal paths: %s', async (name) => {
    await expect(saveChatToVault(name, [])).rejects.toThrow('Invalid vault filename');
    await expect(new ProposalService(vault).createProposal(change(name))).rejects.toThrow('Invalid vault filename');
    await expect(getIndexerService(vault).getDocument(name)).rejects.toThrow('Invalid vault filename');
  });

  it('rejects symlink reads and writes across every vault entry point', async () => {
    const outside = path.join(root, 'outside.md');
    await fs.writeFile(outside, 'Outside data');
    await fs.symlink(outside, path.join(vault, 'link.md'));
    await expect(saveVaultNote('link.md', { content: 'Bad' })).rejects.toThrow();
    await expect(getVaultNote('link.md')).rejects.toThrow();
    await expect(deleteVaultNote('link.md')).rejects.toThrow();
    await expect(saveChatToVault('link.md', [])).rejects.toThrow();
    await expect(new ProposalService(vault).createProposal(change('link.md'))).rejects.toThrow();
    expect(await fs.readFile(outside, 'utf8')).toBe('Outside data');
  });

  it('rejects proposals when the reviewed file was edited, deleted, or newly created', async () => {
    const service = new ProposalService(vault);
    await fs.writeFile(path.join(vault, 'note.md'), 'Original');
    const edited = await service.createProposal(change());
    await fs.writeFile(path.join(vault, 'note.md'), 'New user work');
    await expect(service.acceptProposal(edited.id)).rejects.toThrow('stale');
    expect(await fs.readFile(path.join(vault, 'note.md'), 'utf8')).toBe('New user work');
    await fs.remove(path.join(vault, 'note.md'));
    await expect(service.acceptProposal(edited.id)).rejects.toThrow('stale');
    const created = await service.createProposal(change('new.md'));
    await fs.writeFile(path.join(vault, 'new.md'), '');
    await expect(service.acceptProposal(created.id)).rejects.toThrow('stale');
  });

  it('rolls back a failed Git commit and never records a false acceptance', async () => {
    await saveVaultNote('note.md', { content: 'Original' });
    const original = await fs.readFile(path.join(vault, 'note.md'), 'utf8');
    const service = new ProposalService(vault);
    const proposal = await service.createProposal(change());
    await fs.writeFile(path.join(vault, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await expect(service.acceptProposal(proposal.id)).rejects.toThrow('commit failed');
    expect(await fs.readFile(path.join(vault, 'note.md'), 'utf8')).toBe(original);
    expect((await service.getProposal(proposal.id))?.status).toBe('pending');
    expect(await getGit(vault).diff(['--cached'])).toBe('');
  });

  it('does not include unrelated staged files in a proposal commit', async () => {
    await saveVaultNote('note.md', { content: 'Original' });
    await fs.writeFile(path.join(vault, 'other.md'), 'Unrelated');
    await getGit(vault).add('other.md');
    const service = new ProposalService(vault);
    const proposal = await service.createProposal(change());
    await service.acceptProposal(proposal.id);
    expect((await getGit(vault).raw(['show', '--pretty=', '--name-only', 'HEAD'])).trim()).toBe('note.md');
    expect((await getGit(vault).status()).staged).toContain('other.md');
  });

  it('preserves concurrent proposal creations and accepts each proposal only once', async () => {
    const service = new ProposalService(vault);
    const [a, b] = await Promise.all([service.createProposal(change('a.md')), service.createProposal(change('b.md'))]);
    expect(await service.listProposals()).toHaveLength(2);
    const results = await Promise.allSettled([service.acceptProposal(a.id), service.acceptProposal(a.id)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await service.getProposal(b.id))?.status).toBe('pending');
  });

  it('isolates search, proposals, and embeddings across committed vaults', async () => {
    const other = path.join(root, 'other');
    await fs.mkdirp(other);
    await initGitRepo(other);
    await saveVaultNote('a.md', { content: 'Alpha' }, { vaultPath: vault });
    await saveVaultNote('b.md', { content: 'Beta' }, { vaultPath: other });
    const index = new IndexerService(vault);
    await index.fullIndex();
    index.setVaultPath(other);
    await index.incrementalIndex();
    expect((await index.getAllDocuments()).map((d) => d.id)).toEqual(['b.md']);
    expect(getIndexerService(vault)).not.toBe(getIndexerService(other));
    expect(getEmbeddingService(vault)).not.toBe(getEmbeddingService(other));
    const proposal = await getProposalService(vault).createProposal(change('a.md'));
    expect(await getProposalService(other).listProposals()).toEqual([]);
    await expect(getProposalService(other).acceptProposal(proposal.id)).rejects.toThrow('not found');
    await getProposalService(vault).acceptProposal(proposal.id);
    expect(await fs.readFile(path.join(other, 'b.md'), 'utf8')).toContain('Beta');
  });

  it('keeps an in-flight operation in its original vault after switching', async () => {
    delete process.env.PENSIEVE_VAULT_DIR;
    const other = path.join(root, 'other');
    await fs.mkdirp(other);
    let proceed!: () => void;
    const gate = new Promise<void>((resolve) => { proceed = resolve; });
    const work = vaultContext.run(vault, async () => {
      await gate;
      await saveVaultNote('captured.md', { content: 'Vault A' });
      return getAllVaultNotes();
    });
    setInMemoryVaultDir(other);
    proceed();
    expect((await work).map((n) => n.filename)).toContain('captured.md');
    expect(await fs.pathExists(path.join(other, 'captured.md'))).toBe(false);
  });
});
