// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { useLibrarySearch } from '../src/hooks/useLibrarySearch';
import { searchVaultApi } from '../src/api';
vi.mock('../src/api', () => ({ searchVaultApi: vi.fn() }));

it('keeps the collection intact and ignores old search responses after query or vault changes', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  const host = document.createElement('div');
  const root = createRoot(host);
  const notes = [{ filename: 'note.md' }, { filename: 'task.md' }] as any;
  let result: ReturnType<typeof useLibrarySearch>;
  const requests: { resolve: (items: any) => void; signal: AbortSignal }[] = [];
  vi.mocked(searchVaultApi).mockImplementation((_query, signal) => new Promise(resolve => {
    requests.push({ resolve, signal: signal! });
  }));
  function Harness({ query, vault = 'a' }: { query: string; vault?: string }) {
    result = useLibrarySearch(notes, query, vault);
    return null;
  }
  try {
    await act(async () => root.render(<Harness query="old"/>));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    await act(async () => root.render(<Harness query="new"/>));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(requests[0].signal.aborted).toBe(true);
    await act(async () => requests[1].resolve([notes[1]]));
    await act(async () => requests[0].resolve([notes[0]]));
    expect(result!.items).toEqual([notes[1]]);
    expect(notes).toHaveLength(2);
    await act(async () => root.render(<Harness query="new" vault="b"/>));
    expect(result!.items).toEqual([]);
    await act(async () => root.render(<Harness query=""/>));
    expect(result!.items).toBe(notes);
  } finally { await act(async () => root.unmount()); vi.useRealTimers(); }
});
