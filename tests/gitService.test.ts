import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import simpleGit from 'simple-git';
import { beforeEach, describe, expect, it } from 'vitest';
import { gitAutoCommit, gitManualCheckpoint, initGitRepo } from '../server/gitService';
import { invalidateVaultIndex } from '../server/vaultService';

async function makeVault() {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-git-'));
  const vault = path.join(parent, 'vault');
  await fs.mkdirp(vault);
  process.env.PENSIEVE_VAULT_DIR = vault;
  invalidateVaultIndex();
  return { parent, vault };
}

beforeEach(() => {
  process.env.GIT_AUTHOR_NAME = 'Pensieve Test';
  process.env.GIT_AUTHOR_EMAIL = 'test@pensieve.local';
  process.env.GIT_COMMITTER_NAME = 'Pensieve Test';
  process.env.GIT_COMMITTER_EMAIL = 'test@pensieve.local';
});

describe('vault-scoped git', () => {
  it('initializes a repo inside vault/, not the project root', async () => {
    const { parent, vault } = await makeVault();
    await initGitRepo();

    expect(await fs.pathExists(path.join(vault, '.git'))).toBe(true);
    expect(await fs.pathExists(path.join(parent, '.git'))).toBe(false);

    const git = simpleGit({ baseDir: vault });
    expect(await git.checkIsRepo('root')).toBe(true);
  });

  it('skips no-op commits instead of --allow-empty', async () => {
    const { vault } = await makeVault();
    await fs.writeFile(path.join(vault, 'note.md'), '# Hello\n');
    await initGitRepo();

    await fs.writeFile(path.join(vault, 'note.md'), '# Hello world\n');
    const changed = await gitAutoCommit('note.md', 'Update');
    expect(changed.success).toBe(true);
    expect(changed.skipped).toBeFalsy();

    const git = simpleGit({ baseDir: vault });
    const afterChange = await git.log();

    const noop = await gitAutoCommit('note.md', 'Update');
    expect(noop.success).toBe(true);
    expect(noop.skipped).toBe(true);

    const afterNoop = await git.log();
    expect(afterNoop.total).toBe(afterChange.total);
  });

  it('does not sweep files outside the vault on checkpoint', async () => {
    const { parent, vault } = await makeVault();
    await fs.writeFile(path.join(vault, 'welcome.md'), '# Welcome\n');
    await fs.writeFile(path.join(parent, 'secret.js'), 'console.log("nope")\n');
    await initGitRepo();

    await gitManualCheckpoint('manual checkpoint');

    const git = simpleGit({ baseDir: vault });
    const files = (await git.raw(['ls-files'])).trim().split('\n').filter(Boolean);
    expect(files).toContain('welcome.md');
    expect(files.some((f) => f.includes('secret.js'))).toBe(false);
  });
});
