import { STUDIO_DEMO_PATH, STUDIO_PATH } from '../director/stageApi.ts';
import { TULAI_VIEW, type StudioIdentity } from '../director/tulai.ts';
import { STUDIO_SESSION_EXPIRED } from '../director/studioAuth.ts';

// Hosted deployments decide at runtime, even when the build enabled the demo.
const runtime = typeof window === 'undefined' ? false : window.__ENV__?.STUDIO_DEMO_ENABLED;
export const studioDemoEnabled = runtime === undefined ? import.meta.env.VITE_STUDIO_DEMO_ENABLED === 'true' : runtime === true;
export const demoStudioPath = `${STUDIO_DEMO_PATH}${STUDIO_PATH}`;
const path = typeof window === 'undefined' ? '' : window.location.pathname;
export const demoWorkspace = studioDemoEnabled && (path === demoStudioPath || path.startsWith(`${demoStudioPath}/`));
export const studioBasePath = demoWorkspace ? demoStudioPath : STUDIO_PATH;

// A document belongs to exactly one workspace. A different login must start
// a fresh document before any of its IndexedDB connections or events are used.
export const tulaiWorkspace = !demoWorkspace && (path === STUDIO_PATH || path.startsWith(STUDIO_PATH + '/')) &&
  window.__ENV__?.STUDIO_TULAI === true;
let identity: Readonly<StudioIdentity> | undefined;
let closed = false;
const lifetime = new AbortController();
export function bindWorkspace(value: StudioIdentity) {
  if (!tulaiWorkspace || identity || closed || !/^[a-f0-9]{64}$/.test(value.workspace) || !value.view) throw Error('请重新登录图来账号。');
  identity = Object.freeze(value);
}
export function studioIdentity() {
  if (tulaiWorkspace && (!identity || closed)) throw Error('图来账号已变化，请重新登录。');
  return identity;
}
export function closeWorkspace() { closed = true; lifetime.abort(); }
export function workspaceKey(key: string) {
  return tulaiWorkspace ? key + ':tulai:' + studioIdentity()!.workspace : key;
}

// Only a tab's unsent text survives the round trip to the account centre.
// File objects stay in the tab's memory, outside the login request and URL.
export function draftForChat(id: string) {
  if (!tulaiWorkspace || closed) return;
  try {
    const text = sessionStorage.getItem(workspaceKey('lucid:draft:' + id));
    if (text) return { text, files: [] as File[] };
  } catch { /* Local storage may be disabled. */ }
}

export function rememberDraft(id: string, text = '') {
  if (!tulaiWorkspace || closed) return;
  try {
    const key = workspaceKey('lucid:draft:' + id);
    if (text) sessionStorage.setItem(key, text);
    else sessionStorage.removeItem(key);
  } catch { /* The in-memory draft is still available until navigation. */ }
}

// Demo tabs never share browser preferences, even when the owner is signed in.
const preferences = new Map<string, string>();
export const studioPreferences = {
  getItem(key: string) { return demoWorkspace ? preferences.get(key) ?? null : localStorage.getItem(workspaceKey(key)); },
  setItem(key: string, value: string) {
    if (demoWorkspace) preferences.set(key, value);
    else localStorage.setItem(workspaceKey(key), value);
  },
};

export async function directorFetch(path: string, init?: RequestInit) {
  if (demoWorkspace) throw new Error('自由体验仅使用示例数据，请进入正式导演台连接服务。');
  if (!tulaiWorkspace) return fetch(path, init);
  if (new URL(path, location.origin).origin !== location.origin) throw Error('无效的导演台地址。');
  const current = studioIdentity()!;
  const headers = new Headers(init?.headers);
  headers.set(TULAI_VIEW, current.view);
  const signal = init?.signal ? AbortSignal.any([init.signal, lifetime.signal]) : lifetime.signal;
  const response = await fetch(path, { ...init, headers, signal, redirect: 'error' });
  if (response.status === 401) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
  if (closed) throw Error('图来账号已变化。');
  return response;
}
