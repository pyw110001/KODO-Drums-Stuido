import { useCallback, useEffect, useRef, useState } from 'react';

export type LibraryTab = 'all' | 'favorites' | 'recent';
type LibraryMarks = { favorites: string[]; recent: string[] };

function read(key: string): LibraryMarks {
  const ids = (items: unknown): string[] => Array.isArray(items)
    ? [...new Set(items.filter((v): v is string => typeof v === 'string'))] : [];
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}');
    return { favorites: ids(data.favorites), recent: ids(data.recent) };
  } catch {
    return { favorites: [], recent: [] };
  }
}

/** Browsing never updates saved project dates or adds a play to the history. */
export function useLibrary(standalone: boolean) {
  const key = 'kodo.library.v1.' + (standalone ? 'standalone' : 'studio');
  const [marks, setMarks] = useState(() => read(key));
  const current = useRef(marks);
  const [tab, setTab] = useState<LibraryTab>('all');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const sync = (e?: StorageEvent) => {
      if (e?.key && e.key !== key) return;
      setMarks(current.current = read(key));
    };
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  const update = useCallback((field: keyof LibraryMarks, id: string) => {
    const value = current.current[field];
    if (field === 'recent' && value[0] === id) return;
    const rest = value.filter(item => item !== id);
    const next = field === 'recent' ? [id, ...rest].slice(0, 100)
      : rest.length === value.length ? [id, ...value] : rest;
    const data = { ...current.current, [field]: next };
    current.current = data;
    setMarks(data);
    try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* Session only. */ }
  }, [key]);
  const toggleFavorite = useCallback((id: string) => update('favorites', id), [update]);
  const recordPlay = useCallback((id: string) => update('recent', id), [update]);

  return { ...marks, toggleFavorite, recordPlay, tab, setTab, category, setCategory, query, setQuery };
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec)) return '–:––';
  // Match the player's whole-second time label.
  const total = Math.max(0, Math.floor(sec));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
