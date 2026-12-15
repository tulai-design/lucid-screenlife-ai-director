import { studioPreferences } from './demoConfig';
import { useEffect, useState } from 'react';

export type StudioTheme = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'studio.theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function readStoredTheme(): StudioTheme {
  try {
    const raw = studioPreferences.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch { /* ignore */ }
  return 'system';
}

function resolveTheme(mode: StudioTheme): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  return typeof window !== 'undefined' && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

export function useStudioTheme() {
  const [mode, setMode] = useState<StudioTheme>(readStoredTheme);
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(readStoredTheme()));

  useEffect(() => {
    const update = () => {
      const next = resolveTheme(mode);
      setResolved(next);
      applyTheme(next);
    };
    update();
    try { studioPreferences.setItem(STORAGE_KEY, mode); } catch { /* ignore */ }
    if (mode !== 'system') return;
    const media = window.matchMedia(DARK_QUERY);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [mode]);

  function cycle() {
    setMode(current => current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light');
  }

  return { mode, resolved, setMode, cycle };
}
