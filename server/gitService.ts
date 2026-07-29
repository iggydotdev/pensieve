import simpleGit, { SimpleGit } from 'simple-git';
import path from 'path';

const vaultPath = path.resolve(process.cwd(), 'vault');
const rootPath = process.cwd();
const git: SimpleGit = simpleGit(rootPath);

function formatTimestamp(): string {
  const now = new Date();
  return now.toISOString().replace('T', ' ').substring(0, 19);
}

export async function initGitRepo() {
  try {
    const isRepo = await git.checkIsRepo();
    if (!isRepo) {
      await git.init();
      console.log('[Git] Initialized Git repository');
    }
  } catch (err) {
    console.error('[Git] Error checking/initializing repo:', err);
  }
}

export async function gitAutoCommit(filename: string, action: string = 'Update') {
  try {
    const relativePath = path.join('vault', filename);
    await git.add(relativePath);
    const timestamp = formatTimestamp();
    const cleanTitle = filename.replace(/\.md$/, '');
    const commitMsg = `${action} ${cleanTitle} - ${timestamp}`;
    await git.commit(commitMsg, [relativePath], { '--allow-empty': null });
    console.log(`[Git Auto-Commit] ${commitMsg}`);
    return { success: true, message: commitMsg };
  } catch (err: any) {
    console.error('[Git Auto-Commit Error]:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

export async function gitManualCheckpoint(customMessage?: string) {
  try {
    await git.add('.');
    const timestamp = formatTimestamp();
    const commitMsg = customMessage && customMessage.trim().length > 0
      ? `${customMessage.trim()} - ${timestamp}`
      : `checkpoint - ${timestamp}`;
    
    await git.commit(commitMsg, undefined, { '--allow-empty': null });
    console.log(`[Git Checkpoint] ${commitMsg}`);
    return { success: true, message: commitMsg };
  } catch (err: any) {
    console.error('[Git Checkpoint Error]:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

export async function getGitStatus() {
  try {
    const status = await git.status();
    return {
      modified: status.modified,
      staged: status.staged,
      not_added: status.not_added,
      currentBranch: status.current,
      ahead: status.ahead,
      behind: status.behind,
    };
  } catch (err: any) {
    return { error: err?.message || String(err) };
  }
}

export async function getGitLog(limit: number = 30) {
  try {
    const log = await git.log({ maxCount: limit });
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
