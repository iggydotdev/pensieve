"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getVaultPath = getVaultPath;
exports.getGit = getGit;
exports.initGitRepo = initGitRepo;
exports.getLatestCommitHash = getLatestCommitHash;
exports.getChangedFilesBetweenCommits = getChangedFilesBetweenCommits;
exports.gitAutoCommit = gitAutoCommit;
exports.gitManualCheckpoint = gitManualCheckpoint;
exports.getGitStatus = getGitStatus;
exports.getGitLog = getGitLog;
exports.getGitRemotes = getGitRemotes;
exports.setGitRemote = setGitRemote;
exports.pullGitRemote = pullGitRemote;
exports.pushGitRemote = pushGitRemote;
exports.syncGitRemote = syncGitRemote;
const simple_git_1 = __importDefault(require("simple-git"));
const path_1 = __importDefault(require("path"));
const fs_extra_1 = __importDefault(require("fs-extra"));
const vaultManager_1 = require("./vaultManager");
function getVaultPath() {
    if (process.env.PENSIEVE_VAULT_DIR) {
        return path_1.default.resolve(process.env.PENSIEVE_VAULT_DIR);
    }
    return (0, vaultManager_1.getActiveVaultDirSync)();
}
function getGit(customBaseDir) {
    return (0, simple_git_1.default)({ baseDir: customBaseDir || getVaultPath() });
}
function formatTimestamp() {
    const now = new Date();
    return now.toISOString().replace('T', ' ').substring(0, 19);
}
function hasStagedChanges(status) {
    return (status.staged.length > 0 ||
        status.created.length > 0 ||
        status.deleted.length > 0 ||
        status.modified.length > 0 ||
        status.renamed.length > 0);
}
async function initGitRepo(customPath) {
    const vaultPath = customPath || getVaultPath();
    try {
        await fs_extra_1.default.mkdirp(vaultPath);
        const git = getGit(vaultPath);
        // Must detect a repo rooted at vaultPath, not parent repo
        if (await fs_extra_1.default.pathExists(path_1.default.join(vaultPath, '.git'))) {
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
        }
        catch (err) {
            console.warn('[Git] Vault initialized but initial commit skipped:', err?.message || err);
        }
    }
    catch (err) {
        console.error('[Git] Error checking/initializing vault repo:', err);
    }
}
async function stageVaultFile(filename, customPath) {
    const vaultPath = customPath || getVaultPath();
    const git = getGit(vaultPath);
    const filePath = path_1.default.join(vaultPath, filename);
    if (await fs_extra_1.default.pathExists(filePath)) {
        await git.add(filename);
        return;
    }
    try {
        await git.rm(filename);
    }
    catch {
        // File was never tracked
    }
}
async function getLatestCommitHash(customPath) {
    try {
        await initGitRepo(customPath);
        const git = getGit(customPath);
        const log = await git.log({ maxCount: 1 });
        return log.latest?.hash || 'initial';
    }
    catch {
        return 'initial';
    }
}
async function getChangedFilesBetweenCommits(fromCommit, toCommit = 'HEAD', customPath) {
    try {
        await initGitRepo(customPath);
        const git = getGit(customPath);
        if (!fromCommit || fromCommit === 'initial') {
            // Return all current files in the repository
            const status = await git.status();
            const files = [...status.files.map(f => f.path)];
            const dir = customPath || getVaultPath();
            const diskFiles = (await fs_extra_1.default.readdir(dir)).filter(f => f.endsWith('.md'));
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
        const added = [];
        const modified = [];
        const deleted = [];
        const all = [];
        for (const line of lines) {
            const parts = line.split(/\t+/);
            if (parts.length < 2)
                continue;
            const status = parts[0];
            const file = parts[1];
            all.push(file);
            if (status.startsWith('A')) {
                added.push(file);
            }
            else if (status.startsWith('D')) {
                deleted.push(file);
            }
            else {
                modified.push(file);
            }
        }
        return {
            added,
            modified,
            deleted,
            all,
        };
    }
    catch (err) {
        console.warn('[Git] Error diffing commits, returning empty changes:', err);
        return { added: [], modified: [], deleted: [], all: [] };
    }
}
async function gitAutoCommit(filename, action = 'Update', customPath) {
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
        if (!result.commit)
            throw new Error('Git did not create a commit');
        console.log(`[Git Auto-Commit] ${commitMsg}`);
        return { success: true, message: commitMsg, commitHash: result.commit };
    }
    catch (err) {
        console.error('[Git Auto-Commit Error]:', err?.message || err);
        return { success: false, error: err?.message || String(err) };
    }
}
async function gitManualCheckpoint(customMessage, customPath) {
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
    }
    catch (err) {
        console.error('[Git Checkpoint Error]:', err?.message || err);
        return { success: false, error: err?.message || String(err) };
    }
}
async function getGitStatus(customPath) {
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
    }
    catch (err) {
        return { error: err?.message || String(err), modified: [], staged: [], not_added: [] };
    }
}
async function getGitLog(limit = 30, customPath) {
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
    }
    catch (err) {
        return [];
    }
}
async function getGitRemotes(customPath) {
    try {
        await initGitRepo(customPath);
        const remotes = await getGit(customPath).getRemotes(true);
        return remotes;
    }
    catch (err) {
        return [];
    }
}
async function setGitRemote(remoteUrl, remoteName = 'origin', customPath) {
    try {
        await initGitRepo(customPath);
        const git = getGit(customPath);
        const remotes = await git.getRemotes(true);
        const existing = remotes.find((r) => r.name === remoteName);
        if (existing) {
            await git.remote(['set-url', remoteName, remoteUrl]);
        }
        else {
            await git.addRemote(remoteName, remoteUrl);
        }
        return { success: true, remoteName, remoteUrl };
    }
    catch (err) {
        return { success: false, error: err?.message || String(err) };
    }
}
async function pullGitRemote(remoteName = 'origin', branch = 'main', customPath) {
    try {
        await initGitRepo(customPath);
        const git = getGit(customPath);
        await git.pull(remoteName, branch, { '--no-rebase': null });
        return { success: true, message: `Successfully pulled from ${remoteName}/${branch}` };
    }
    catch (err) {
        return { success: false, error: err?.message || String(err) };
    }
}
async function pushGitRemote(remoteName = 'origin', branch = 'main', customPath) {
    try {
        await initGitRepo(customPath);
        const git = getGit(customPath);
        await git.push(remoteName, branch, { '-u': null });
        return { success: true, message: `Successfully pushed to ${remoteName}/${branch}` };
    }
    catch (err) {
        return { success: false, error: err?.message || String(err) };
    }
}
async function syncGitRemote(remoteName = 'origin', branch = 'main', customPath) {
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
        }
        catch (pullErr) {
            details += `Pull note: ${pullErr?.message || pullErr}. `;
        }
        try {
            await git.push(remoteName, branch, { '-u': null });
            pushSuccess = true;
        }
        catch (pushErr) {
            details += `Push error: ${pushErr?.message || pushErr}`;
        }
        return {
            success: pushSuccess || pullSuccess,
            pullSuccess,
            pushSuccess,
            message: pushSuccess ? `Successfully synced vault with ${remoteName}/${branch}` : `Sync status: ${details}`,
        };
    }
    catch (err) {
        return { success: false, error: err?.message || String(err) };
    }
}
