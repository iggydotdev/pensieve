"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDefaultVaultDir = getDefaultVaultDir;
exports.loadPensieveConfig = loadPensieveConfig;
exports.savePensieveConfig = savePensieveConfig;
exports.setInMemoryVaultDir = setInMemoryVaultDir;
exports.getActiveVaultDirSync = getActiveVaultDirSync;
exports.getActiveVaultDir = getActiveVaultDir;
exports.getAllVaults = getAllVaults;
exports.getVaultById = getVaultById;
exports.switchVault = switchVault;
exports.createOrAddVault = createOrAddVault;
exports.removeVault = removeVault;
exports.updateVaultRemote = updateVaultRemote;
exports.getVaultGitStatus = getVaultGitStatus;
exports.pullVault = pullVault;
exports.pushVault = pushVault;
exports.syncVault = syncVault;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const vaultContext_1 = require("./vaultContext");
const vaultService_1 = require("./vaultService");
const gitService_1 = require("./gitService");
const agentService_1 = require("./agentService");
function getPensieveConfigPath() {
    return path_1.default.resolve(process.env.PENSIEVE_STATE_DIR || path_1.default.join(process.cwd(), '.pensieve'), 'config.json');
}
function getDefaultVaultDir() {
    return path_1.default.resolve(process.env.PENSIEVE_VAULT_DIR || path_1.default.join(process.cwd(), 'vault'));
}
async function loadPensieveConfig() {
    const configPath = getPensieveConfigPath();
    const defaultDir = getDefaultVaultDir();
    const defaultVault = {
        id: 'default',
        name: 'Default Vault',
        path: defaultDir,
        createdAt: new Date().toISOString(),
    };
    try {
        if (await fs_extra_1.default.pathExists(configPath)) {
            const data = await fs_extra_1.default.readJson(configPath);
            if (data && Array.isArray(data.vaults) && data.vaults.length > 0) {
                // Ensure default vault is always present
                if (!data.vaults.some((v) => v.id === 'default')) {
                    data.vaults.unshift(defaultVault);
                }
                if (!data.activeVaultId || !data.vaults.some((v) => v.id === data.activeVaultId)) {
                    data.activeVaultId = data.vaults[0].id;
                }
                return data;
            }
        }
    }
    catch (err) {
        console.warn('[VaultManager] Error reading config, falling back to default:', err);
    }
    const initialConfig = {
        activeVaultId: 'default',
        vaults: [defaultVault],
    };
    await savePensieveConfig(initialConfig);
    return initialConfig;
}
async function savePensieveConfig(config) {
    const configPath = getPensieveConfigPath();
    await fs_extra_1.default.mkdirp(path_1.default.dirname(configPath));
    await fs_extra_1.default.writeJson(configPath, config, { spaces: 2 });
}
let activeVaultPathMemory = null;
function setInMemoryVaultDir(dirPath) {
    activeVaultPathMemory = path_1.default.resolve(dirPath);
}
function getActiveVaultDirSync() {
    const captured = vaultContext_1.vaultContext.getStore();
    if (captured)
        return captured;
    if (activeVaultPathMemory) {
        return activeVaultPathMemory;
    }
    return getDefaultVaultDir();
}
async function getActiveVaultDir() {
    const config = await loadPensieveConfig();
    const active = config.vaults.find((v) => v.id === config.activeVaultId);
    const resolvedPath = active ? path_1.default.resolve(active.path) : getDefaultVaultDir();
    setInMemoryVaultDir(resolvedPath);
    return resolvedPath;
}
async function getAllVaults() {
    const config = await loadPensieveConfig();
    const activeVault = config.vaults.find((v) => v.id === config.activeVaultId) || config.vaults[0];
    setInMemoryVaultDir(path_1.default.resolve(activeVault.path));
    return {
        activeId: config.activeVaultId,
        activeVault,
        vaults: config.vaults,
    };
}
async function getVaultById(vaultId) {
    const config = await loadPensieveConfig();
    return config.vaults.find((v) => v.id === vaultId) || null;
}
async function switchVault(vaultId) {
    const config = await loadPensieveConfig();
    const target = config.vaults.find((v) => v.id === vaultId);
    if (!target) {
        throw new Error(`Vault with ID '${vaultId}' not found`);
    }
    config.activeVaultId = target.id;
    await savePensieveConfig(config);
    const resolvedPath = path_1.default.resolve(target.path);
    await fs_extra_1.default.mkdirp(resolvedPath);
    setInMemoryVaultDir(resolvedPath);
    // Invalidate server cache & re-init components for new vault
    (0, vaultService_1.invalidateVaultIndex)();
    await (0, gitService_1.initGitRepo)(resolvedPath);
    await vaultContext_1.vaultContext.run(resolvedPath, () => (0, agentService_1.buildMemoryIndex)()).catch((err) => console.warn('[VaultManager] Memory index rebuild warning:', err));
    return { success: true, activeVault: target };
}
async function createOrAddVault(name, customPath, remoteUrl) {
    const config = await loadPensieveConfig();
    const cleanName = name.trim();
    if (!cleanName)
        throw new Error('Vault name cannot be empty');
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const id = `vault-${slug}-${Date.now().toString(36)}`;
    let targetDir;
    if (customPath && customPath.trim()) {
        targetDir = path_1.default.resolve(customPath.trim());
    }
    else {
        targetDir = path_1.default.resolve(process.cwd(), 'vaults', slug || 'new-vault');
    }
    await fs_extra_1.default.mkdirp(targetDir);
    const newVault = {
        id,
        name: cleanName,
        path: targetDir,
        remoteUrl: remoteUrl?.trim() || undefined,
        createdAt: new Date().toISOString(),
    };
    config.vaults.push(newVault);
    config.activeVaultId = id;
    await savePensieveConfig(config);
    setInMemoryVaultDir(targetDir);
    (0, vaultService_1.invalidateVaultIndex)();
    await (0, gitService_1.initGitRepo)(targetDir);
    await vaultContext_1.vaultContext.run(targetDir, () => (0, agentService_1.buildMemoryIndex)()).catch((err) => console.warn('[VaultManager] Memory index rebuild warning:', err));
    return { success: true, vault: newVault };
}
async function removeVault(vaultId) {
    if (vaultId === 'default') {
        throw new Error('Cannot remove the default vault');
    }
    const config = await loadPensieveConfig();
    const index = config.vaults.findIndex((v) => v.id === vaultId);
    if (index === -1) {
        throw new Error(`Vault with ID '${vaultId}' not found`);
    }
    config.vaults.splice(index, 1);
    if (config.activeVaultId === vaultId) {
        config.activeVaultId = 'default';
    }
    await savePensieveConfig(config);
    await switchVault(config.activeVaultId);
    return { success: true };
}
async function updateVaultRemote(vaultId, remoteUrl) {
    const config = await loadPensieveConfig();
    const vault = config.vaults.find((v) => v.id === vaultId);
    if (!vault) {
        throw new Error(`Vault with ID '${vaultId}' not found`);
    }
    vault.remoteUrl = remoteUrl.trim() || undefined;
    await savePensieveConfig(config);
    return { success: true, vault };
}
async function getVaultGitStatus(vaultId) {
    const vault = await getVaultById(vaultId);
    if (!vault)
        throw new Error(`Vault '${vaultId}' not found`);
    return (0, gitService_1.getGitStatus)(vault.path);
}
async function pullVault(vaultId, remoteName = 'origin', branch = 'main') {
    const vault = await getVaultById(vaultId);
    if (!vault)
        throw new Error(`Vault '${vaultId}' not found`);
    return (0, gitService_1.pullGitRemote)(remoteName, branch, vault.path);
}
async function pushVault(vaultId, remoteName = 'origin', branch = 'main') {
    const vault = await getVaultById(vaultId);
    if (!vault)
        throw new Error(`Vault '${vaultId}' not found`);
    return (0, gitService_1.pushGitRemote)(remoteName, branch, vault.path);
}
async function syncVault(vaultId, remoteName = 'origin', branch = 'main') {
    const vault = await getVaultById(vaultId);
    if (!vault)
        throw new Error(`Vault '${vaultId}' not found`);
    return (0, gitService_1.syncGitRemote)(remoteName, branch, vault.path);
}
