import simpleGit, { SimpleGit } from 'simple-git';
import path from 'path';
import fs from 'fs-extra';

import { getActiveVaultDirSync } from './vaultManager';

export function getVaultPath(): string {
  if (process.env.PENSIEVE_VAULT_DIR) {
    return path.resolve(process.env.PENSIEVE_VAULT_DIR);
  }
  return getActiveVaultDirSync();
}

export function getGit(customBaseDir?: string): SimpleGit {
  return simpleGit({ baseDir: customBaseDir || getVaultPath() });
}

function formatTimestamp(): string {
  const now = new Date();
  return now.toISOString().replace('T', ' ').substring(0, 19);
}

function hasStagedChanges(status: {
  staged: string[];
  created: string[];
  deleted: string[];
  modified: string[];
  renamed: Array<{ from: string; to: string }>;
}): boolean {
  return (
    status.staged.length > 0 ||
    status.created.length > 0 ||
    status.deleted.length > 0 ||
    status.modified.length > 0 ||
    status.renamed.length > 0
  );
}

export async function initGitRepo(customPath?: string) {
  const vaultPath = customPath || getVaultPath();
  try {
    await fs.mkdirp(vaultPath);
    const git = getGit(vaultPath);
    // Must detect a repo rooted at vaultPath, not parent repo
    if (await fs.pathExists(path.join(vaultPath, '.git'))) {
      return;
    }

    await git.init();
    console.log(`[Git] Initialized vault repository at ${vaultPath}`);

    try {
      await git.add('.');
      const status = await git.status();
      if (hasStagedChanges(status)) {
        await git.commit('Initialize vault');
      }
    } catch (err: any) {
      console.warn('[Git] Vault initialized but initial commit skipped:', err?.message || err);
    }
  } catch (err) {
    console.error('[Git] Error checking/initializing vault repo:', err);
  }
}

async function stageVaultFile(filename: string, customPath?: string) {
  const vaultPath = customPath || getVaultPath();
  const git = getGit(vaultPath);
  const filePath = path.join(vaultPath, filename);
  if (await fs.pathExists(filePath)) {
    await git.add(filename);
    return;
  }
  try {
    await git.rm(filename);
  } catch {
    // File was never tracked
  }
}

export async function getLatestCommitHash(customPath?: string): Promise<string> {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);
    const log = await git.log({ maxCount: 1 });
    return log.latest?.hash || 'initial';
  } catch {
    return 'initial';
  }
}

export async function getChangedFilesBetweenCommits(
  fromCommit: string,
  toCommit: string = 'HEAD',
  customPath?: string
): Promise<{ added: string[]; modified: string[]; deleted: string[]; all: string[] }> {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);

    if (!fromCommit || fromCommit === 'initial') {
      // Return all current files in the repository
      const status = await git.status();
      const files = [...status.files.map(f => f.path)];
      const dir = customPath || getVaultPath();
      const diskFiles = (await fs.readdir(dir)).filter(f => f.endsWith('.md'));
      const allFiles = Array.from(new Set([...files, ...diskFiles]));
      return {
        added: allFiles,
        modified: [],
        deleted: [],
        all: allFiles,
      };
    }

    const rawDiff = await git.raw(['diff', '--name-status', `${fromCommit}..${toCommit}`]);
    const lines = rawDiff.split('\n').map((l) => l.trim()).filter(Boolean);
    const added: string[] = [];
    const modified: string[] = [];
    const deleted: string[] = [];
    const all: string[] = [];

    for (const line of lines) {
      const parts = line.split(/\t+/);
      if (parts.length < 2) continue;
      const status = parts[0];
      const file = parts[1];
      all.push(file);
      if (status.startsWith('A')) {
        added.push(file);
      } else if (status.startsWith('D')) {
        deleted.push(file);
      } else {
        modified.push(file);
      }
    }

    return {
      added,
      modified,
      deleted,
      all,
    };
  } catch (err) {
    console.warn('[Git] Error diffing commits, returning empty changes:', err);
    return { added: [], modified: [], deleted: [], all: [] };
  }
}

export async function gitAutoCommit(filename: string, action: string = 'Update', customPath?: string) {
  try {
    await initGitRepo(customPath);
    await stageVaultFile(filename, customPath);

    const git = getGit(customPath);
    const staged = await git.diff(['--cached', '--name-only', '--', filename]);
    if (!staged.trim()) {
      return { success: true, skipped: true, message: 'No vault changes to commit' };
    }

    const timestamp = formatTimestamp();
    const cleanTitle = filename.replace(/\.md$/, '');
    const commitMsg = `${action} ${cleanTitle} - ${timestamp}`;
    const result = await git.commit(commitMsg, [filename]);
    if (!result.commit) throw new Error('Git did not create a commit');
    console.log(`[Git Auto-Commit] ${commitMsg}`);
    return { success: true, message: commitMsg, commitHash: result.commit };
  } catch (err: any) {
    console.error('[Git Auto-Commit Error]:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

export async function gitManualCheckpoint(customMessage?: string, customPath?: string) {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);
    await git.add('.');

    const status = await git.status();
    if (!hasStagedChanges(status)) {
      return { success: true, skipped: true, message: 'Vault is clean — nothing to checkpoint' };
    }

    const timestamp = formatTimestamp();
    const commitMsg = customMessage && customMessage.trim().length > 0
      ? `${customMessage.trim()} - ${timestamp}`
      : `checkpoint - ${timestamp}`;

    const result = await git.commit(commitMsg);
    console.log(`[Git Checkpoint] ${commitMsg}`);
    return { success: true, message: commitMsg, commitHash: result.commit };
  } catch (err: any) {
    console.error('[Git Checkpoint Error]:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

export async function getGitStatus(customPath?: string) {
  try {
    await initGitRepo(customPath);
    const status = await getGit(customPath).status();
    return {
      modified: status.modified,
      staged: status.staged,
      not_added: status.not_added,
      currentBranch: status.current,
      ahead: status.ahead,
      behind: status.behind,
    };
  } catch (err: any) {
    return { error: err?.message || String(err), modified: [], staged: [], not_added: [] };
  }
}

export async function getGitLog(limit: number = 30, customPath?: string) {
  try {
    await initGitRepo(customPath);
    const log = await getGit(customPath).log({ maxCount: limit });
    return log.all.map((item) => ({
      hash: item.hash.substring(0, 7),
      fullHash: item.hash,
      date: item.date,
      message: item.message,
      author_name: item.author_name,
      author_email: item.author_email,
    }));
  } catch (err: any) {
    return [];
  }
}

export async function getGitRemotes(customPath?: string) {
  try {
    await initGitRepo(customPath);
    const remotes = await getGit(customPath).getRemotes(true);
    return remotes;
  } catch (err: any) {
    return [];
  }
}

export async function setGitRemote(remoteUrl: string, remoteName = 'origin', customPath?: string) {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);
    const remotes = await git.getRemotes(true);
    const existing = remotes.find((r) => r.name === remoteName);

    if (existing) {
      await git.remote(['set-url', remoteName, remoteUrl]);
    } else {
      await git.addRemote(remoteName, remoteUrl);
    }
    return { success: true, remoteName, remoteUrl };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function pullGitRemote(remoteName = 'origin', branch = 'main', customPath?: string) {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);
    await git.pull(remoteName, branch, { '--no-rebase': null });
    return { success: true, message: `Successfully pulled from ${remoteName}/${branch}` };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function pushGitRemote(remoteName = 'origin', branch = 'main', customPath?: string) {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);
    await git.push(remoteName, branch, { '-u': null });
    return { success: true, message: `Successfully pushed to ${remoteName}/${branch}` };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function syncGitRemote(remoteName = 'origin', branch = 'main', customPath?: string) {
  try {
    await initGitRepo(customPath);
    const git = getGit(customPath);

    // Auto-commit uncommitted changes before sync
    await gitManualCheckpoint('Auto-checkpoint before remote sync', customPath);

    const remotes = await git.getRemotes(true);
    if (!remotes.some((r) => r.name === remoteName)) {
      return { success: false, error: `Remote '${remoteName}' is not configured for this vault.` };
    }

    let pullSuccess = false;
    let pushSuccess = false;
    let details = '';

    try {
      await git.pull(remoteName, branch, { '--no-rebase': null });
      pullSuccess = true;
    } catch (pullErr: any) {
      details += `Pull note: ${pullErr?.message || pullErr}. `;
    }

    try {
      await git.push(remoteName, branch, { '-u': null });
      pushSuccess = true;
    } catch (pushErr: any) {
      details += `Push error: ${pushErr?.message || pushErr}`;
    }

    return {
      success: pushSuccess || pullSuccess,
      pullSuccess,
      pushSuccess,
      message: pushSuccess ? `Successfully synced vault with ${remoteName}/${branch}` : `Sync status: ${details}`,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}
