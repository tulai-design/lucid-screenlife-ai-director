// Meting-API Client (NetEase / Tencent) with Multi-Mirror Failover, Real LRC Sync,
// and Runtime Configurable Override (`window.__ENV__.METING_API_URL` / `VITE_METING_API_URL` / localStorage).

import type { LyricLine } from './musicPlayer';

export type MetingServer = 'netease' | 'tencent';

export interface MetingSongMeta {
  server: MetingServer;
  id: string;
  title: string;
  artist: string;
  pic?: string;
  lrcUrl?: string;
  directUrl?: string;
}

const STORAGE_KEY = 'win7_meting_api_url';

// Verified live public Meting-API mirrors (ordered by reliability & full-stream availability).
// If any mirror goes offline, the player automatically fails over to the next mirror,
// and falls back gracefully to built-in WebAudio accompaniment if all mirrors are unreachable.
const DEFAULT_STREAM_MIRRORS = [
  'https://api.injahow.cn/meting/',
  'https://api.qijieya.cn/meting/',
];

const DEFAULT_SEARCH_MIRRORS = [
  'https://api.i-meto.com/meting/api',
];

function normalizeBaseUrl(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  return s.replace(/[?&]+$/, '');
}

export function getCustomMetingApiUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = normalizeBaseUrl(window.localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
    const envWin = (window as unknown as { __ENV__?: Record<string, string> }).__ENV__;
    const runtimeUrl = normalizeBaseUrl(envWin?.METING_API_URL);
    if (runtimeUrl) return runtimeUrl;
  }
  return normalizeBaseUrl(import.meta.env.VITE_METING_API_URL);
}

export function setCustomMetingApiUrl(url: string) {
  if (typeof window === 'undefined') return;
  try {
    const clean = normalizeBaseUrl(url);
    if (clean) window.localStorage.setItem(STORAGE_KEY, clean);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildMetingUrl(base: string, server: MetingServer, type: string, id: string): string {
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}server=${encodeURIComponent(server)}&type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;
}

export function getStreamMirrors(): string[] {
  const custom = getCustomMetingApiUrl();
  const list = custom ? [custom, ...DEFAULT_STREAM_MIRRORS] : [...DEFAULT_STREAM_MIRRORS];
  return Array.from(new Set(list));
}

export function getSearchMirrors(): string[] {
  const custom = getCustomMetingApiUrl();
  const list = custom ? [custom, ...DEFAULT_SEARCH_MIRRORS] : [...DEFAULT_SEARCH_MIRRORS];
  return Array.from(new Set(list));
}

/** Ordered list of candidate direct audio stream URLs for a Meting track (for automatic failover). */
export function getMetingAudioCandidates(server: MetingServer, id: string, directUrl?: string): string[] {
  const urls: string[] = [];
  for (const base of getStreamMirrors()) {
    urls.push(buildMetingUrl(base, server, 'url', id));
  }
  if (directUrl && !urls.includes(directUrl)) {
    urls.push(directUrl);
  }
  return urls;
}

/** Parse standard `[mm:ss.xx]` / `[mm:ss.xxx]` LRC lyrics into sorted `LyricLine[]`. */
export function parseLrcText(raw: string): LyricLine[] {
  if (!raw || typeof raw !== 'string') return [];
  const result: LyricLine[] = [];
  const timeTagRe = /\[(\d{1,3}):(\d{1,2})(?:\.(\d{1,3}))?\]/g;

  for (const line of raw.split(/\r?\n/)) {
    const tags: number[] = [];
    let match: RegExpExecArray | null;
    timeTagRe.lastIndex = 0;
    while ((match = timeTagRe.exec(line)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracStr = match[3] || '0';
      const frac = Number(fracStr) / Math.pow(10, fracStr.length);
      if (Number.isFinite(mins) && Number.isFinite(secs)) {
        tags.push(mins * 60 + secs + frac);
      }
    }
    if (!tags.length) continue;
    const text = line.replace(timeTagRe, '').trim();
    if (!text) continue;
    for (const t of tags) {
      result.push({ time: Number(t.toFixed(2)), text });
    }
  }

  result.sort((a, b) => a.time - b.time);
  return result;
}

const metaCache = new Map<string, { pic?: string; lyrics?: LyricLine[] }>();

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/** Fetch real album cover (`pic`) & synced LRC lyrics (`lyrics`) for a track via Meting-API. */
export async function fetchMetingExtras(
  server: MetingServer,
  id: string,
  hintPic?: string,
  hintLrcUrl?: string
): Promise<{ pic?: string; lyrics?: LyricLine[] }> {
  const cacheKey = `${server}:${id}`;
  const cached = metaCache.get(cacheKey);
  if (cached) return cached;

  let pic = hintPic;
  let lyrics: LyricLine[] | undefined;

  for (const base of getStreamMirrors()) {
    try {
      if (!pic) {
        const songRes = await fetchWithTimeout(buildMetingUrl(base, server, 'song', id), 5500);
        if (songRes.ok) {
          const data = await songRes.json();
          const item = Array.isArray(data) ? data[0] : data;
          if (item?.pic && typeof item.pic === 'string') {
            pic = item.pic;
          }
          if (!hintLrcUrl && item?.lrc && typeof item.lrc === 'string') {
            hintLrcUrl = item.lrc;
          }
        }
      }

      const lrcEndpoint = hintLrcUrl || buildMetingUrl(base, server, 'lrc', id);
      const lrcRes = await fetchWithTimeout(lrcEndpoint, 5500);
      if (lrcRes.ok) {
        const lrcText = await lrcRes.text();
        const parsed = parseLrcText(lrcText);
        if (parsed.length >= 2) {
          lyrics = parsed;
        }
      }

      if (pic || lyrics) break;
    } catch {
      // Try next mirror
    }
  }

  const out = { pic, lyrics };
  if (pic || lyrics) {
    metaCache.set(cacheKey, out);
  }
  return out;
}

function extractSongIdFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get('id');
  } catch {
    const m = url.match(/[?&]id=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }
}

/** Online keyword search via Meting-API (returns playable tracks with NetEase IDs). */
export async function searchMetingSongs(
  keyword: string,
  server: MetingServer = 'netease'
): Promise<MetingSongMeta[]> {
  const q = keyword.trim();
  if (!q) return [];

  for (const base of getSearchMirrors()) {
    try {
      const url = buildMetingUrl(base, server, 'search', q);
      const res = await fetchWithTimeout(url, 7500);
      if (!res.ok) continue;
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) continue;

      const results: MetingSongMeta[] = [];
      for (const raw of data.slice(0, 20)) {
        const title = String(raw?.title || raw?.name || '').trim();
        const artist = String(raw?.author || raw?.artist || '未知歌手').trim();
        const rawUrl = String(raw?.url || '');
        const id = String(raw?.id || extractSongIdFromUrl(rawUrl) || '').trim();
        if (!title || !id) continue;
        results.push({
          server,
          id,
          title,
          artist,
          pic: typeof raw?.pic === 'string' && raw.pic ? raw.pic : undefined,
          lrcUrl: typeof raw?.lrc === 'string' && raw.lrc ? raw.lrc : undefined,
          directUrl: rawUrl || undefined,
        });
      }
      if (results.length > 0) return results;
    } catch {
      // Fail over to next search mirror
    }
  }

  return [];
}
