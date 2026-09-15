// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { JarvisContext } from '../src/jarvis/JarvisContext';
import { JarvisSettingsPanel } from '../src/jarvis/JarvisSettingsPanel';

it('allows settings changes while offline and submits them explicitly', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const saveSettings = vi.fn().mockResolvedValue(undefined);
  const closeSettings = vi.fn();
  try {
    await act(async () => root.render(<JarvisContext.Provider value={{
      settings: { model: 'saved-model', instructions: 'Old instructions' },
      settingsLoading: false, settingsError: '', saveSettings, closeSettings,
      refreshModels: vi.fn(), ollamaStatus: { available: false, models: [] },
    } as any}><JarvisSettingsPanel/></JarvisContext.Provider>));
    expect(host.textContent).toContain('Ollama offline');
    expect(host.querySelector<HTMLSelectElement>('#jarvis-model')!.value).toBe('saved-model');
    await act(async () => {
      const input = host.querySelector('textarea')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Be concise');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(saveSettings).not.toHaveBeenCalled();
    await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ name: 'Jarvis', provider: 'ollama', model: 'saved-model', instructions: 'Be concise' }));
    expect(closeSettings).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
