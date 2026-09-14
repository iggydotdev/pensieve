// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { App } from '../src/App';
vi.mock('../src/api', () => ({
  fetchVaults: vi.fn().mockResolvedValue({ activeId: 'a', vaults: [] }),
  fetchVault: vi.fn().mockResolvedValue([{ filename: 'note.md', type: 'note', title: 'Ready' }]),
  fetchNote: vi.fn().mockResolvedValue({ filename: 'note.md', type: 'note' }),
  fetchGraph: vi.fn().mockResolvedValue({ nodes: [], links: [] }),
  fetchGitStatus: vi.fn().mockResolvedValue({}),
  fetchGitLog: vi.fn().mockResolvedValue([]),
  fetchOllamaModels: vi.fn(() => new Promise(() => {})),
  fetchMemoryIndex: vi.fn(() => new Promise(() => {})),
}));
vi.mock('../src/jarvis/JarvisProvider', () => ({ JarvisProvider: ({ children }: any) => children }));
vi.mock('../src/jarvis/JarvisContext', () => ({ useJarvis: () => ({ loadSession: vi.fn() }) }));
vi.mock('../src/components/Header', () => ({ Header: () => null }));
vi.mock('../src/components/Sidebar', () => ({ Sidebar: () => null }));
vi.mock('../src/jarvis/JarvisOverlay', () => ({ JarvisOverlay: () => null }));
vi.mock('../src/components/JarvisHome', () => ({ JarvisHome: ({ notes }: any) => <p>Capture ready: {notes[0]?.title}</p> }));
it('opens the workspace even when model and memory discovery never finish', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<App/>));
    expect(host.textContent).toContain('Capture ready: Ready');
    expect(host.textContent).not.toContain('Initializing');
  } finally { await act(async () => root.unmount()); }
});
