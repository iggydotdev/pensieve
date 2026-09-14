// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { NoteEditor } from '../src/components/NoteEditor';
import { NoteFile } from '../src/types';

vi.mock('../src/jarvis/JarvisContext', () => ({
  useJarvis: () => ({ pendingFor: () => [], acceptProposal: vi.fn(), rejectProposal: vi.fn() }),
}));
vi.mock('../src/hooks/useDictation', () => ({
  useDictation: () => ({ isSupported: false }),
}));

let container: HTMLDivElement;
let root: Root;
const note = {
  filename: 'note.md', title: 'New Note', type: 'note', status: 'active',
  tags: [], keywords: [], content: 'Original', raw: 'original revision',
  updatedAt: '2026-09-14T00:00:00Z', backlinks: [], wikiLinks: [],
} as unknown as NoteFile;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
async function type(text: string) {
  await act(async () => {
    const input = container.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function save() {
  await act(async () => {
    container.querySelector<HTMLButtonElement>('.save-note')!.click();
  });
}

describe('editor save revisions', () => {
  it('does not repeatedly autosave normalized tags and keywords', async () => {
    vi.useFakeTimers();
    try {
      const onSave = vi.fn().mockResolvedValue({ raw: 'saved revision', updatedAt: '2026-09-14T00:00:01Z' });
      await act(async () => root.render(<NoteEditor note={note} onSave={onSave} onNavigateToNote={() => {}} />));
      await act(async () => {
        const labels = Array.from(container.querySelectorAll('label'));
        for (const name of ['Tags', 'Keywords']) {
          const input = labels.find(label => label.textContent?.startsWith(name))!.querySelector('input')!;
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' work,ideas, ');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const select = labels.find(label => label.textContent?.startsWith('Autosave'))!.querySelector('select')!;
        select.value = 'true';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await act(async () => vi.advanceTimersByTimeAsync(3000));
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(container.querySelector('.save-state')!.textContent).toBe('Saved locally');
      await act(async () => vi.advanceTimersByTimeAsync(12000));
      expect(onSave).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('keeps newer typing after a delayed save and uses the acknowledged version for the next save', async () => {
    let complete!: (value: { raw: string; updatedAt: string }) => void;
    const onSave = vi.fn().mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }))
      .mockResolvedValue({ raw: 'revision 3', updatedAt: '2026-09-14T00:00:02Z' });
    await act(async () => root.render(<NoteEditor note={note} onSave={onSave} onNavigateToNote={() => {}} />));
    await type('Submitted');
    await save();
    await type('Submitted plus newer typing');
    // A second keyboard save while the first is pending must not submit stale state.
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true })));
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => {
      complete({ raw: 'revision 2', updatedAt: '2026-09-14T00:00:01Z' });
      root.render(<NoteEditor note={{ ...note, content: 'Submitted', raw: 'revision 2', updatedAt: '2026-09-14T00:00:01Z' }} onSave={onSave} onNavigateToNote={() => {}} />);
    });
    expect(container.querySelector('textarea')!.value).toBe('Submitted plus newer typing');
    expect(container.querySelector('.save-state')!.textContent).toBe('Unsaved changes');
    await save();
    expect(onSave.mock.calls[1][1]).toMatchObject({ expectedRaw: 'revision 2', content: 'Submitted plus newer typing' });
    expect(container.querySelector('.save-state')!.textContent).toBe('Saved locally');
  });

  it('keeps the draft and original revision after a conflict', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('This item changed since you opened it.'));
    await act(async () => root.render(<NoteEditor note={note} onSave={onSave} onNavigateToNote={() => {}} />));
    await type('My draft');
    await save();
    expect(container.querySelector('textarea')!.value).toBe('My draft');
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('changed');
    await save();
    expect(onSave.mock.calls[1][1].expectedRaw).toBe(note.raw);
  });
});
