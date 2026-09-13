import fs from 'fs-extra';
import path from 'path';
import { createHash, randomUUID } from 'node:crypto';

// Vaults are deliberately flat: no directories, traversal, or symlink aliases.
export function safeVaultPath(vault: string, filename: string): string {
  if (typeof filename !== 'string' || !filename.trim() || /[\\/\0:]/.test(filename) ||
      filename.startsWith('.') || filename.startsWith('-')) {
    throw new Error('Invalid vault filename');
  }
  const name = filename.endsWith('.md') ? filename : filename + '.md';
  const target = path.resolve(vault, name);
  try {
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Invalid vault filename');
  } catch (err: any) {
    if (err.code !== 'ENOENT') throw err;
  }
  return target;
}

export function vaultStateDir(vault: string): string {
  const id = createHash('sha256').update(path.resolve(vault)).digest('hex');
  return path.resolve(process.env.PENSIEVE_STATE_DIR || path.join(process.cwd(), '.pensieve'), 'vaults', id);
}

const pending = new Map<string, Promise<unknown>>();
export async function withVaultWrite<T>(vault: string, work: () => Promise<T>): Promise<T> {
  const key = path.resolve(vault);
  const previous = pending.get(key) || Promise.resolve();
  const next = previous.catch(() => {}).then(work);
  pending.set(key, next);
  try { return await next; }
  finally { if (pending.get(key) === next) pending.delete(key); }
}

export async function writeVaultFile(vault: string, filename: string, content: string, createOnly = false) {
  const target = safeVaultPath(vault, filename);
  await fs.mkdirp(vault);
  const temporary = path.join(vault, '.write-' + randomUUID());
  try {
    await fs.writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    safeVaultPath(vault, filename);
    if (createOnly) {
      // Linking an already-written file publishes it atomically and fails on collision.
      await fs.link(temporary, target);
    } else {
      await fs.rename(temporary, target);
    }
  } finally {
    await fs.remove(temporary);
  }
}
