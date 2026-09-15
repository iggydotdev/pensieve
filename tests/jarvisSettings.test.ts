import { describe, it, expect } from 'vitest';
import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { readJarvisSettings, writeJarvisSettings, defaultJarvisSettings } from '../server/jarvisSettings';

describe('Jarvis settings', () => {
  it('persists preferences independently for each vault and supports resetting', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-settings-'));
    try {
      const a = path.join(root, 'a'), b = path.join(root, 'b');
      expect(await readJarvisSettings(a)).toEqual({ ...defaultJarvisSettings, model: '', instructions: '' });
      await writeJarvisSettings({ model: ' local-model ', instructions: ' Be concise. ' }, a);
      expect(await readJarvisSettings(a)).toEqual({ ...defaultJarvisSettings, model: 'local-model', instructions: 'Be concise.' });
      expect(await readJarvisSettings(b)).toEqual({ ...defaultJarvisSettings, model: '', instructions: '' });
      await writeJarvisSettings({ model: '', instructions: '' }, a);
      expect(await readJarvisSettings(a)).toEqual({ ...defaultJarvisSettings, model: '', instructions: '' });
    } finally { await fs.remove(root); }
  });
  it('rejects invalid settings without replacing saved preferences', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-settings-'));
    try {
      await writeJarvisSettings({ model: 'local', instructions: 'Keep this.' }, root);
      await expect(writeJarvisSettings({ model: null, instructions: '' }, root)).rejects.toThrow();
      await expect(writeJarvisSettings({ model: '', instructions: 'x'.repeat(8001) }, root)).rejects.toThrow();
      expect((await readJarvisSettings(root)).instructions).toBe('Keep this.');
    } finally { await fs.remove(root); }
  });
});
