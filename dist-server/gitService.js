"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getVaultPath = getVaultPath;
exports.getGit = getGit;
exports.initGitRepo = initGitRepo;
exports.gitAutoCommit = gitAutoCommit;
exports.gitManualCheckpoint = gitManualCheckpoint;
exports.getGitStatus = getGitStatus;
exports.getGitLog = getGitLog;
exports.getGitRemotes = getGitRemotes;
exports.setGitRemote = setGitRemote;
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
function getGit() {
    return (0, simple_git_1.default)({ baseDir: getVaultPath() });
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
async function initGitRepo() {
    const vaultPath = getVaultPath();
    try {
        await fs_extra_1.default.mkdirp(vaultPath);
        const git = getGit();
        // Must detect a repo *rooted at vault/*, not a parent project repo git would walk up to.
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
async function stageVaultFile(filename) {
    const git = getGit();
    const filePath = path_1.default.join(getVaultPath(), filename);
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
async function gitAutoCommit(filename, action = 'Update') {
    try {
        await initGitRepo();
        await stageVaultFile(filename);
        const git = getGit();
        const status = await git.status();
        if (!hasStagedChanges(status)) {
            return { success: true, skipped: true, message: 'No vault changes to commit' };
        }
        const timestamp = formatTimestamp();
        const cleanTitle = filename.replace(/\.md$/, '');
        const commitMsg = `${action} ${cleanTitle} - ${timestamp}`;
        await git.commit(commitMsg);
        console.log(`[Git Auto-Commit] ${commitMsg}`);
        return { success: true, message: commitMsg };
    }
    catch (err) {
        console.error('[Git Auto-Commit Error]:', err?.message || err);
        return { success: false, error: err?.message || String(err) };
    }
}
async function gitManualCheckpoint(customMessage) {
    try {
        await initGitRepo();
        const git = getGit();
        await git.add('.');
        const status = await git.status();
        if (!hasStagedChanges(status)) {
            return { success: true, skipped: true, message: 'Vault is clean — nothing to checkpoint' };
        }
        const timestamp = formatTimestamp();
        const commitMsg = customMessage && customMessage.trim().length > 0
            ? `${customMessage.trim()} - ${timestamp}`
            : `checkpoint - ${timestamp}`;
        await git.commit(commitMsg);
        console.log(`[Git Checkpoint] ${commitMsg}`);
        return { success: true, message: commitMsg };
    }
    catch (err) {
        console.error('[Git Checkpoint Error]:', err?.message || err);
        return { success: false, error: err?.message || String(err) };
    }
}
async function getGitStatus() {
    try {
        await initGitRepo();
        const status = await getGit().status();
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
        return { error: err?.message || String(err) };
    }
}
async function getGitLog(limit = 30) {
    try {
        await initGitRepo();
        const log = await getGit().log({ maxCount: limit });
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
async function getGitRemotes() {
    try {
        await initGitRepo();
        const remotes = await getGit().getRemotes(true);
        return remotes;
    }
    catch (err) {
        return [];
    }
}
async function setGitRemote(remoteUrl, remoteName = 'origin') {
    try {
        await initGitRepo();
        const git = getGit();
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
async function syncGitRemote(remoteName = 'origin', branch = 'main') {
    try {
        await initGitRepo();
        const git = getGit();
        // Auto-commit uncommitted changes before sync
        await gitManualCheckpoint('Auto-checkpoint before remote sync');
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
            // Pull might fail if branch doesn't exist yet on remote, attempt fetch/push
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
