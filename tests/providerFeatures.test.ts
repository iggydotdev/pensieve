
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { defaultJarvisSettings, writeJarvisSettings, readJarvisSettings, publicJarvisSettings, providerKey } from '../server/jarvisSettings';
import { generateReply } from '../server/chatProviders';
import { getEmbeddingService } from '../server/embeddingService';
import { parseNoteCapture } from '../src/jarvis/capture';
const copilot = vi.hoisted(() => ({
  options: null as any, sessionConfig: null as any,
  start: vi.fn().mockResolvedValue(undefined), forceStop: vi.fn().mockResolvedValue(undefined),
  disconnect: vi.fn().mockResolvedValue(undefined),
  sendAndWait: vi.fn().mockResolvedValue({ data: { content: 'Copilot reply' } }),
}));
vi.mock('@github/copilot-sdk', () => ({ CopilotClient: class {
  constructor(options: any) { copilot.options = options; }
  start = copilot.start; forceStop = copilot.forceStop;
  async createSession(config: any) {
    copilot.sessionConfig = config;
    return { sendAndWait: copilot.sendAndWait, disconnect: copilot.disconnect };
  }
} }));
afterEach(() => { vi.restoreAllMocks(); });
const messages = [{ role: 'system', content: 'You are Atlas. Cite sources.' }, { role: 'user', content: 'Hello' }];
describe('assistant configuration', () => {
  it('supports a custom name literally while keeping /note', () => {
    expect(parseNoteCapture('Hey A.I., take a note: Keep this', 'A.I.')?.content).toBe('Keep this');
    expect(parseNoteCapture('/note Keep this', 'Atlas')?.content).toBe('Keep this');
    expect(parseNoteCapture('Hey Atlas, take a note: Keep this', 'Atlas')?.content).toBe('Keep this');
    expect(parseNoteCapture('Hey Atlas, find my notes', 'Atlas')).toBeNull();
  });
  it('redacts credentials, isolates vaults, and can remove saved keys', async () => {
    const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-keys-'));
    try {
      const input = { ...defaultJarvisSettings, name: 'Atlas', provider: 'openai', model: 'chosen-model', apiKey: 'test-secret' };
      await writeJarvisSettings(input, vault);
      const visible = await publicJarvisSettings(vault);
      expect(visible.credentials.openai).toBe(true);
      expect(JSON.stringify(visible)).not.toContain('test-secret');
      expect(await providerKey('openai', vault)).toBe('test-secret');
      expect((await readJarvisSettings(vault)).name).toBe('Atlas');
      expect((await publicJarvisSettings(vault + '-other')).credentials.openai).toBe(false);
      await writeJarvisSettings({ ...input, apiKey: undefined, clearKey: true }, vault);
      expect((await publicJarvisSettings(vault)).credentials.openai).toBe(false);
    } finally { await fs.remove(vault); }
  });
  it('never shares embedding vectors across models or vaults', async () => {
    const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-models-'));
    try {
      const first = getEmbeddingService(vault);
      await writeJarvisSettings({ ...defaultJarvisSettings, embeddingModel: 'another-embed' }, vault);
      const next = getEmbeddingService(vault);
      expect(next).not.toBe(first);
      expect(next.getModel()).toBe('another-embed');
      expect(next.getCachedEmbeddings()).toEqual([]);
      expect(getEmbeddingService(vault + '-other').getModel()).toBe(defaultJarvisSettings.embeddingModel);
    } finally { await fs.remove(vault); }
  });
});
describe('chat adapters', () => {
  it('uses OpenAI Responses with history, instructions, and storage disabled', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-openai-key');
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'OpenAI reply' }] }] }) } as any);
    expect(await generateReply({ ...defaultJarvisSettings, provider: 'openai', model: 'chosen-model' }, messages)).toBe('OpenAI reply');
    const [url, options] = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(JSON.parse(options!.body as string)).toMatchObject({ model: 'chosen-model', instructions: messages[0].content, store: false, input: [messages[1]] });
  });
  it('uses Anthropic Messages and reports authentication failures', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-anthropic-key');
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ content: [{ type: 'text', text: 'Claude reply' }] }) } as any);
    const settings = { ...defaultJarvisSettings, provider: 'anthropic' as const, model: 'chosen-model' };
    expect(await generateReply(settings, messages)).toBe('Claude reply');
    expect(JSON.parse(vi.mocked(fetch).mock.calls.at(-1)![1]!.body as string)).toMatchObject({ system: messages[0].content, messages: [messages[1]], max_tokens: 4096 });
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 401 } as any);
    await expect(generateReply(settings, messages)).rejects.toThrow('HTTP 401');
  });
  it('isolates Copilot and denies all direct tools', async () => {
    vi.stubEnv('COPILOT_GITHUB_TOKEN', 'test-copilot-token');
    copilot.start.mockResolvedValue(undefined);
    copilot.forceStop.mockResolvedValue(undefined);
    copilot.disconnect.mockResolvedValue(undefined);
    copilot.sendAndWait.mockResolvedValue({ data: { content: 'Copilot reply' } });
    expect(await generateReply({ ...defaultJarvisSettings, provider: 'copilot', model: 'chosen-model' }, messages)).toBe('Copilot reply');
    expect(copilot.options).toMatchObject({ mode: 'empty', useLoggedInUser: false });
    expect(copilot.sessionConfig).toMatchObject({ availableTools: [], enableConfigDiscovery: false, memory: { enabled: false } });
    expect(copilot.sessionConfig.onPermissionRequest().kind).toBe('denied-interactively-by-user');
    expect(copilot.forceStop).toHaveBeenCalled();
    expect(await fs.pathExists(copilot.options.workingDirectory)).toBe(false);
  });
});
