import fs from 'fs-extra';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getVaultPath } from './gitService';
import { vaultStateDir, withVaultWrite } from './vaultStorage';
export type ChatProvider = 'ollama' | 'copilot' | 'openai' | 'anthropic';
export interface JarvisSettings {
  model: string; instructions: string; name: string; provider: ChatProvider; embeddingModel: string;
}
type Secrets = Partial<Record<'openai' | 'anthropic' | 'copilot', string>>;
interface StoredSettings extends JarvisSettings { secrets?: Secrets }
export const defaultJarvisSettings: JarvisSettings = {
  model: '', instructions: '', name: 'Jarvis', provider: 'ollama',
  embeddingModel: process.env.JARVIS_EMBED_MODEL || 'nomic-embed-text',
};
function settingsPath(vault: string) { return path.join(vaultStateDir(vault), 'jarvis-settings.json'); }
async function readStored(vault: string): Promise<StoredSettings> {
  try {
    const data = await fs.readJson(settingsPath(vault));
    return { ...validateJarvisSettings(data), secrets: data.secrets || {} };
  } catch (err: any) {
    if (err.code === 'ENOENT') return { ...defaultJarvisSettings };
    throw err;
  }
}
export async function readJarvisSettings(vault = getVaultPath()): Promise<JarvisSettings> {
  return validateJarvisSettings(await readStored(vault));
}
export function configuredEmbeddingModel(vault: string): string {
  try { return fs.readJsonSync(settingsPath(vault)).embeddingModel || defaultJarvisSettings.embeddingModel; }
  catch { return defaultJarvisSettings.embeddingModel; }
}
export async function providerKey(provider: ChatProvider, vault = getVaultPath()): Promise<string> {
  if (provider === 'ollama') return '';
  const stored = await readStored(vault);
  return stored.secrets?.[provider] || process.env[provider === 'copilot' ? 'COPILOT_GITHUB_TOKEN' : provider.toUpperCase() + '_API_KEY'] || '';
}
export async function publicJarvisSettings(vault = getVaultPath()) {
  const settings = await readJarvisSettings(vault);
  return { ...settings, credentials: {
    openai: !!await providerKey('openai', vault), anthropic: !!await providerKey('anthropic', vault),
    copilot: !!await providerKey('copilot', vault),
  } };
}
export function validateJarvisSettings(value: any): JarvisSettings {
  if (!value || typeof value.model !== 'string' || typeof value.instructions !== 'string' ||
      value.model.length > 200 || value.instructions.length > 8000) throw new Error('Invalid model or instructions (maximum 8,000 characters).');
  const name = value.name ?? 'Jarvis';
  const provider = value.provider ?? 'ollama';
  const embeddingModel = value.embeddingModel ?? defaultJarvisSettings.embeddingModel;
  if (typeof name !== 'string' || !name.trim() || name.length > 40 || /[\r\n<>]/.test(name)) throw new Error('Use an assistant name between 1 and 40 characters, without line breaks or angle brackets.');
  if (!['ollama', 'copilot', 'openai', 'anthropic'].includes(provider)) throw new Error('Unknown chat provider.');
  if (typeof embeddingModel !== 'string' || !embeddingModel.trim() || embeddingModel.length > 200) throw new Error('Choose an embedding model.');
  if (provider !== 'ollama' && !value.model.trim()) throw new Error('Enter or select a chat model for this provider.');
  return { model: value.model.trim(), instructions: value.instructions.trim(), name: name.trim(), provider, embeddingModel: embeddingModel.trim() };
}
export async function writeJarvisSettings(value: any, vault = getVaultPath()) {
  const settings = validateJarvisSettings(value);
  return withVaultWrite(vault, async () => {
    const old = await readStored(vault);
    const secrets = { ...old.secrets };
    if (value.apiKey !== undefined) {
      if (settings.provider === 'ollama' || typeof value.apiKey !== 'string' || value.apiKey.length > 4096) throw new Error('Invalid credential.');
      if (value.apiKey.trim()) secrets[settings.provider] = value.apiKey.trim();
    }
    if (value.clearKey && settings.provider !== 'ollama') delete secrets[settings.provider];
    const target = settingsPath(vault);
    await fs.mkdirp(path.dirname(target));
    const temporary = target + '.' + randomUUID();
    try {
      await fs.writeFile(temporary, JSON.stringify({ ...settings, secrets }, null, 2), { mode: 0o600 });
      await fs.rename(temporary, target);
    } finally { await fs.remove(temporary); }
    return settings;
  });
}
