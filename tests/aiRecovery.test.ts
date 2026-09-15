import { it, expect, vi, afterEach } from 'vitest';
import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { fetchOllamaModels } from '../server/agentService';
import { EmbeddingService, getEmbeddingService } from '../server/embeddingService';
import { IndexerService } from '../server/indexerService';
import { writeJarvisSettings, defaultJarvisSettings } from '../server/jarvisSettings';
import { initGitRepo, getGit } from '../server/gitService';

afterEach(() => vi.restoreAllMocks());
const response = (data: unknown) => ({ ok: true, json: async () => data }) as Response;

it('excludes embedding and unverified models from chat discovery', async () => {
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    if (String(url).endsWith('/api/tags')) return response({ models: [{ name: 'nomic-embed-text:latest' }, { name: 'chat:latest' }, { name: 'unknown' }] });
    const name = JSON.parse(options!.body as string).model;
    return response({ capabilities: name === 'chat:latest' ? ['completion'] : name.startsWith('nomic') ? ['embedding'] : [] });
  });
  const status = await fetchOllamaModels();
  expect(status.models.map(model => model.name)).toEqual(['chat:latest']);
  expect(status.embeddingModels.map(model => model.name)).toEqual(['nomic-embed-text:latest']);
});

it('ends stalled model discovery when its deadline aborts', async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
  vi.mocked(fetch).mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options!.signal!.addEventListener('abort', () => reject(new Error('Timed out')));
  }));
  const pending = fetchOllamaModels();
  controller.abort();
  expect((await pending).available).toBe(false);
  expect(timeout).toHaveBeenCalledWith(5000);
});

it('rechecks embedding availability after a temporary failure and matches exact model tags', async () => {
  const embedder = new EmbeddingService('nomic-embed-text', '/tmp/pensieve-availability-test');
  let now = 1000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.mocked(fetch).mockRejectedValueOnce(new Error('Offline'));
  expect(await embedder.isAvailable()).toBe(false);
  vi.mocked(fetch).mockResolvedValue(response({ models: [{ name: 'nomic-embed-text:latest' }] }));
  expect(await embedder.isAvailable()).toBe(false);
  now += 10001;
  expect(await embedder.isAvailable()).toBe(true);
  embedder.resetAvailability();
  vi.mocked(fetch).mockResolvedValue(response({ models: [{ name: 'nomic-embed-text:other' }] }));
  expect(await embedder.isAvailable()).toBe(false);
});

it('repairs embeddings after recovery without requiring another commit', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-recovery-'));
  try {
    await initGitRepo(vault);
    await fs.writeFile(path.join(vault, 'note.md'), `# A thought

Remember the launch plan.`);
    await getGit(vault).add('note.md');
    await getGit(vault).commit('Fixture');
    const indexer = new IndexerService(vault);
    const embedder = getEmbeddingService(vault);
    vi.mocked(fetch).mockRejectedValue(new Error('Offline'));
    const original = await indexer.fullIndex();
    expect(embedder.getCachedEmbeddings()).toHaveLength(0);
    vi.mocked(fetch).mockImplementation(async (url) => response(String(url).endsWith('/api/tags')
      ? { models: [{ name: 'nomic-embed-text:latest' }] } : { embeddings: [[0.2, 0.8]] }));
    embedder.resetAvailability();
    const recovered = await indexer.incrementalIndex();
    expect(recovered.repositoryCommit).toBe(original.repositoryCommit);
    expect(embedder.getCachedEmbeddings().length).toBeGreaterThan(0);
  } finally { await fs.remove(vault); }
});

it('rebuilds every document with the newly selected embedding model', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-rebuild-'));
  try {
    await initGitRepo(vault);
    await fs.writeFile(path.join(vault, 'thought.md'), '# Thought\nRemember this plan.');
    const indexer = new IndexerService(vault);
    vi.mocked(fetch).mockRejectedValue(new Error('Offline'));
    await indexer.fullIndex();
    await writeJarvisSettings({ ...defaultJarvisSettings, embeddingModel: 'new-embed' }, vault);
    vi.mocked(fetch).mockImplementation(async url => response(String(url).endsWith('/api/tags')
      ? { models: [{ name: 'new-embed:latest' }] } : { embeddings: [[0.1, 0.2, 0.3]] }));
    await indexer.rebuildEmbeddings();
    const embedder = getEmbeddingService(vault);
    expect(embedder.getModel()).toBe('new-embed');
    expect(embedder.getCachedEmbeddings().length).toBeGreaterThan(0);
    const requests = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/api/embed'));
    expect(requests.length).toBeGreaterThan(0);
    expect(JSON.parse(requests.at(-1)![1]!.body as string).model).toBe('new-embed');
  } finally { await fs.remove(vault); }
});
