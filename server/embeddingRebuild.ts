import { getIndexerService } from './indexerService';
const jobs = new Map<string, { state: 'running' | 'ready' | 'failed'; error?: string }>();
export function embeddingRebuildStatus(vault: string) { return jobs.get(vault) || { state: 'ready' }; }
export function startEmbeddingRebuild(vault: string) {
  if (jobs.get(vault)?.state === 'running') return;
  jobs.set(vault, { state: 'running' });
  getIndexerService(vault).rebuildEmbeddings().then(
    () => jobs.set(vault, { state: 'ready' }),
    () => jobs.set(vault, { state: 'failed', error: 'Rebuild failed. Check Ollama and the embedding model, then retry.' }),
  );
}

const updates = new Map<string, Promise<unknown>>();
export async function withAssistantSettingsUpdate<T>(vault: string, work: () => Promise<T>): Promise<T> {
  const pending = (updates.get(vault) || Promise.resolve()).catch(() => {}).then(work);
  updates.set(vault, pending);
  try { return await pending; } finally { if (updates.get(vault) === pending) updates.delete(vault); }
}
