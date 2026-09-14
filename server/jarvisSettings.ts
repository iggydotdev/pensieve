import fs from 'fs-extra';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getVaultPath } from './gitService';
import { vaultStateDir, withVaultWrite } from './vaultStorage';

export interface JarvisSettings { model: string; instructions: string }
export const defaultJarvisSettings: JarvisSettings = { model: '', instructions: '' };
export async function readJarvisSettings(vault = getVaultPath()): Promise<JarvisSettings> {
  try {
    return validateJarvisSettings(await fs.readJson(path.join(vaultStateDir(vault), 'jarvis-settings.json')));
  } catch (err: any) {
    if (err.code === 'ENOENT') return { ...defaultJarvisSettings };
    throw err;
  }
}
export function validateJarvisSettings(value: any): JarvisSettings {
  if (!value || typeof value.model !== 'string' || typeof value.instructions !== 'string' ||
      value.model.length > 200 || value.instructions.length > 8000) {
    throw new Error('Choose a model and keep instructions under 8,000 characters.');
  }
  return { model: value.model.trim(), instructions: value.instructions.trim() };
}
export async function writeJarvisSettings(value: unknown, vault = getVaultPath()) {
  const settings = validateJarvisSettings(value);
  return withVaultWrite(vault, async () => {
    const directory = vaultStateDir(vault);
    await fs.mkdirp(directory);
    const target = path.join(directory, 'jarvis-settings.json');
    const temporary = target + '.' + randomUUID();
    try {
      await fs.writeJson(temporary, settings, { spaces: 2 });
      await fs.rename(temporary, target);
    } finally { await fs.remove(temporary); }
    return settings;
  });
}
