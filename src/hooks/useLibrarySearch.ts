import { useEffect, useState } from 'react';
import { NoteMetadata } from '../types';
import { searchVaultApi } from '../api';

export function useLibrarySearch(notes: NoteMetadata[], query: string, vaultId?: string) {
  const [result, setResult] = useState<{ query: string; vaultId?: string; items: NoteMetadata[]; error: string } | null>(null);
  useEffect(() => {
    setResult(null);
    if (!query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const items = await searchVaultApi(query, controller.signal);
        if (!controller.signal.aborted) setResult({ query, vaultId, items, error: '' });
      } catch (err: any) {
        if (!controller.signal.aborted) setResult({ query, vaultId, items: [], error: err.message || 'Search failed.' });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [notes, query, vaultId]);
  const current = result?.query === query && result?.vaultId === vaultId ? result : null;
  return {
    items: !query.trim() ? notes : current?.items || [],
    loading: !!query.trim() && !current,
    error: current?.error || '',
  };
}
