import type { PublishedEpisode, PublishedWork } from './publication';

export const PROGRESS_KEY = 'screenlife:watch-progress';
export const WATCHLIST_KEY = 'screenlife:watchlist';

export interface WatchProgress {
  workId: string;
  episodeId: string;
  version: number;
  position: number;
  duration: number;
  updatedAt: number;
}

export function readProgress(): WatchProgress[] {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return [];
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return [];
    return entries.filter(
      (entry): entry is WatchProgress =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as WatchProgress).workId === 'string' &&
        typeof (entry as WatchProgress).episodeId === 'string' &&
        Number.isFinite((entry as WatchProgress).position) &&
        Number.isFinite((entry as WatchProgress).duration) &&
        (entry as WatchProgress).duration > 0
    );
  } catch {
    return [];
  }
}

export function saveWatchProgress(
  work: PublishedWork,
  episode: PublishedEpisode,
  position: number,
  duration: number
): WatchProgress[] {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) {
    return readProgress();
  }
  const rows = readProgress().filter(
    (row) => row.workId !== work.id || row.episodeId !== episode.id
  );
  if (position > 1 && position < duration - 0.75) {
    rows.unshift({
      workId: work.id,
      episodeId: episode.id,
      version: episode.updatedAt,
      position,
      duration,
      updatedAt: Date.now(),
    });
  }
  const next = rows.slice(0, 60);
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
  } catch {
    // Playback remains functional even when localStorage is unavailable.
  }
  return next;
}

export function clearWorkEpisodeProgress(workId: string, episodeId: string): WatchProgress[] {
  const next = readProgress().filter(
    (row) => row.workId !== workId || row.episodeId !== episodeId
  );
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures.
  }
  return next;
}

export function readWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function toggleWatchlistId(workId: string): string[] {
  const current = readWatchlist();
  const exists = current.includes(workId);
  const next = exists ? current.filter((id) => id !== workId) : [workId, ...current];
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures.
  }
  return next;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatEpisodeCount(count: number): string {
  return count > 1 ? `共 ${count} 集` : '精选单集';
}

export function formatReleaseYear(updatedAt: number): string {
  if (!updatedAt || updatedAt <= 0) return '2010';
  const year = new Date(updatedAt).getUTCFullYear();
  return Number.isFinite(year) && year > 1990 ? String(year) : '2026';
}
