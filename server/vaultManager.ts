import fs from 'fs-extra';
import path from 'path';
import { vaultContext } from './vaultContext';
import { invalidateVaultIndex } from './vaultService';
import { initGitRepo, getGitStatus, pullGitRemote, pushGitRemote, syncGitRemote } from './gitService';
import { buildMemoryIndex } from './agentService';

export interface VaultConfig {
  id: string;
  name: string;
  path: string;
  remoteUrl?: string;
  branch?: string;
  createdAt: string;
}

export interface PensieveConfigFile {
  activeVaultId: string;
  vaults: VaultConfig[];
}

function getPensieveConfigPath(): string {
  return path.resolve(process.env.PENSIEVE_STATE_DIR || path.join(process.cwd(), '.pensieve'), 'config.json');
}

export function getDefaultVaultDir(): string {
  return path.resolve(process.env.PENSIEVE_VAULT_DIR || path.join(process.cwd(), 'vault'));
}

export async function loadPensieveConfig(): Promise<PensieveConfigFile> {
  const configPath = getPensieveConfigPath();
  const defaultDir = getDefaultVaultDir();

  const defaultVault: VaultConfig = {
    id: 'default',
    name: 'Default Vault',
    path: defaultDir,
    createdAt: new Date().toISOString(),
  };

  try {
    if (await fs.pathExists(configPath)) {
      const data: PensieveConfigFile = await fs.readJson(configPath);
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
  } catch (err) {
    console.warn('[VaultManager] Error reading config, falling back to default:', err);
  }

  const initialConfig: PensieveConfigFile = {
    activeVaultId: 'default',
    vaults: [defaultVault],
  };

  await savePensieveConfig(initialConfig);
  return initialConfig;
}

export async function savePensieveConfig(config: PensieveConfigFile): Promise<void> {
  const configPath = getPensieveConfigPath();
  await fs.mkdirp(path.dirname(configPath));
  await fs.writeJson(configPath, config, { spaces: 2 });
}

let activeVaultPathMemory: string | null = null;

export function setInMemoryVaultDir(dirPath: string) {
  activeVaultPathMemory = path.resolve(dirPath);
}

export function getActiveVaultDirSync(): string {
  const captured = vaultContext.getStore();
  if (captured) return captured;
  if (activeVaultPathMemory) {
    return activeVaultPathMemory;
  }
  return getDefaultVaultDir();
}

export async function getActiveVaultDir(): Promise<string> {
  const config = await loadPensieveConfig();
  const active = config.vaults.find((v) => v.id === config.activeVaultId);
  const resolvedPath = active ? path.resolve(active.path) : getDefaultVaultDir();
  setInMemoryVaultDir(resolvedPath);
  return resolvedPath;
}

export async function getAllVaults(): Promise<{ activeId: string; activeVault: VaultConfig; vaults: VaultConfig[] }> {
  const config = await loadPensieveConfig();
  const activeVault = config.vaults.find((v) => v.id === config.activeVaultId) || config.vaults[0];
  setInMemoryVaultDir(path.resolve(activeVault.path));

  return {
    activeId: config.activeVaultId,
    activeVault,
    vaults: config.vaults,
  };
}

export async function getVaultById(vaultId: string): Promise<VaultConfig | null> {
  const config = await loadPensieveConfig();
  return config.vaults.find((v) => v.id === vaultId) || null;
}

export async function switchVault(vaultId: string): Promise<{ success: boolean; activeVault: VaultConfig }> {
  const config = await loadPensieveConfig();
  const target = config.vaults.find((v) => v.id === vaultId);
  if (!target) {
    throw new Error(`Vault with ID '${vaultId}' not found`);
  }

  config.activeVaultId = target.id;
  await savePensieveConfig(config);

  const resolvedPath = path.resolve(target.path);
  await fs.mkdirp(resolvedPath);
  setInMemoryVaultDir(resolvedPath);

  // Invalidate server cache & re-init components for new vault
  invalidateVaultIndex();
  await initGitRepo(resolvedPath);
  await vaultContext.run(resolvedPath, () => buildMemoryIndex()).catch((err) => console.warn('[VaultManager] Memory index rebuild warning:', err));

  return { success: true, activeVault: target };
}

export async function createOrAddVault(
  name: string,
  customPath?: string,
  remoteUrl?: string
): Promise<{ success: boolean; vault: VaultConfig }> {
  const config = await loadPensieveConfig();
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Vault name cannot be empty');

  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const id = `vault-${slug}-${Date.now().toString(36)}`;

  let targetDir: string;
  if (customPath && customPath.trim()) {
    targetDir = path.resolve(customPath.trim());
  } else {
    targetDir = path.resolve(process.cwd(), 'vaults', slug || 'new-vault');
  }

  await fs.mkdirp(targetDir);

  const newVault: VaultConfig = {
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
  invalidateVaultIndex();
  await initGitRepo(targetDir);
  await vaultContext.run(targetDir, () => buildMemoryIndex()).catch((err) => console.warn('[VaultManager] Memory index rebuild warning:', err));

  return { success: true, vault: newVault };
}

export async function removeVault(vaultId: string): Promise<{ success: boolean }> {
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

export async function updateVaultRemote(vaultId: string, remoteUrl: string): Promise<{ success: boolean; vault: VaultConfig }> {
  const config = await loadPensieveConfig();
  const vault = config.vaults.find((v) => v.id === vaultId);
  if (!vault) {
    throw new Error(`Vault with ID '${vaultId}' not found`);
  }

  vault.remoteUrl = remoteUrl.trim() || undefined;
  await savePensieveConfig(config);

  return { success: true, vault };
}

export async function getVaultGitStatus(vaultId: string) {
  const vault = await getVaultById(vaultId);
  if (!vault) throw new Error(`Vault '${vaultId}' not found`);
  return getGitStatus(vault.path);
}

export async function pullVault(vaultId: string, remoteName = 'origin', branch = 'main') {
  const vault = await getVaultById(vaultId);
  if (!vault) throw new Error(`Vault '${vaultId}' not found`);
  return pullGitRemote(remoteName, branch, vault.path);
}

export async function pushVault(vaultId: string, remoteName = 'origin', branch = 'main') {
  const vault = await getVaultById(vaultId);
  if (!vault) throw new Error(`Vault '${vaultId}' not found`);
  return pushGitRemote(remoteName, branch, vault.path);
}

export async function syncVault(vaultId: string, remoteName = 'origin', branch = 'main') {
  const vault = await getVaultById(vaultId);
  if (!vault) throw new Error(`Vault '${vaultId}' not found`);
  return syncGitRemote(remoteName, branch, vault.path);
}
