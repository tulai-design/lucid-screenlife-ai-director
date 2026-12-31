import { SIMULATOR_PATH } from '../stages/registry.ts';
import { WORK_PATH, workHref } from './publication.ts';
import type { PublicCatalog } from './works.ts';

export interface PortfolioSnapshot extends PublicCatalog {
  route: RouteState;
  demoEnabled: boolean;
  origin: string;
}

export type NavTab = 'home' | 'catalog' | 'watchlist' | 'history' | 'simulator';

export interface RouteState {
  tab: NavTab;
  unavailable?: boolean;
  workId?: string;
  episodeId?: string;
  autoPlay: boolean;
}

export function parseRoute(url: Pick<URL, 'pathname' | 'search'>, previousTab?: NavTab): RouteState {
  const path = url.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(url.search);
  let workId: string | undefined;
  if (path.startsWith(`${WORK_PATH}/`)) {
    const value = path.slice(WORK_PATH.length + 1);
    try { workId = decodeURIComponent(value); } catch { workId = value; }
  }
  if (path && path !== WORK_PATH && !workId) {
    return { tab: 'simulator', autoPlay: false, unavailable: path !== SIMULATOR_PATH };
  }
  const tab = workId ? previousTab : params.get('tab');
  return {
    tab: tab === 'catalog' || tab === 'watchlist' || tab === 'history' || (workId && tab === 'simulator') ? tab : 'home',
    workId,
    episodeId: params.get('episode') ?? undefined,
    autoPlay: params.get('play') === '1',
  };
}

export function tabHref(tab: NavTab) {
  if (tab === 'simulator') return SIMULATOR_PATH;
  return tab === 'home' ? '/' : `/?tab=${tab}`;
}

export function buildRouteUrl(workId: string, episodeId?: string, play?: boolean): string {
  const base = workHref(workId, episodeId);
  if (!play) return base;
  return base.includes('?') ? `${base}&play=1` : `${base}?play=1`;
}
