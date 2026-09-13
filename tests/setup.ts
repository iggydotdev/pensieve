import { beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
let root: string;
beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-suite-'));
  vi.stubEnv('PENSIEVE_STATE_DIR', path.join(root, 'state'));
  vi.stubEnv('PENSIEVE_VAULT_DIR', path.join(root, 'vault'));
  vi.stubEnv('GIT_AUTHOR_NAME', 'Pensieve Test');
  vi.stubEnv('GIT_AUTHOR_EMAIL', 'test@pensieve.local');
  vi.stubEnv('GIT_COMMITTER_NAME', 'Pensieve Test');
  vi.stubEnv('GIT_COMMITTER_EMAIL', 'test@pensieve.local');
  await fs.mkdirp(path.join(root, 'vault'));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('Ollama offline in unit tests'); }));
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await fs.remove(root);
});
