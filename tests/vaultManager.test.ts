import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createOrAddVault,
  getAllVaults,
  loadPensieveConfig,
  removeVault,
  savePensieveConfig,
  switchVault,
} from '../server/vaultManager';
import { invalidateVaultIndex } from '../server/vaultService';

async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-vm-'));
  return dir;
}

beforeEach(async () => {
  process.env.GIT_AUTHOR_NAME = 'Pensieve Test';
  process.env.GIT_AUTHOR_EMAIL = 'test@pensieve.local';
  process.env.GIT_COMMITTER_NAME = 'Pensieve Test';
  process.env.GIT_COMMITTER_EMAIL = 'test@pensieve.local';
  try {
    await switchVault('default');
  } catch {}
});

afterEach(() => {
  invalidateVaultIndex();
});

describe('vaultManager multi-vault system', () => {
  it('loads default config and registers vaults', async () => {
    const config = await loadPensieveConfig();
    expect(config.activeVaultId).toBe('default');
    expect(config.vaults.length).toBeGreaterThanOrEqual(1);
    expect(config.vaults[0].id).toBe('default');
  });

  it('creates a new vault and switches to it', async () => {
    const tempDir = await makeTempDir();
    const result = await createOrAddVault('Work Notes', tempDir, 'git@github.com:user/work-notes.git');
    expect(result.success).toBe(true);
    expect(result.vault.name).toBe('Work Notes');
    expect(result.vault.remoteUrl).toBe('git@github.com:user/work-notes.git');

    const vaults = await getAllVaults();
    expect(vaults.activeId).toBe(result.vault.id);
    expect(vaults.activeVault.path).toBe(tempDir);
  });

  it('switches between registered vaults', async () => {
    const tempDir1 = await makeTempDir();
    const tempDir2 = await makeTempDir();

    const v1 = await createOrAddVault('Vault One', tempDir1);
    const v2 = await createOrAddVault('Vault Two', tempDir2);

    expect((await getAllVaults()).activeId).toBe(v2.vault.id);

    await switchVault(v1.vault.id);
    expect((await getAllVaults()).activeId).toBe(v1.vault.id);
  });

  it('prevents removing default vault', async () => {
    await expect(removeVault('default')).rejects.toThrow('Cannot remove the default vault');
  });
});
