import { STUDIO_DEMO_PATH, STUDIO_PATH } from '../director/stageApi.ts';

// Hosted deployments decide at runtime, even when the build enabled the demo.
const runtime = typeof window === 'undefined' ? false : window.__ENV__?.STUDIO_DEMO_ENABLED;
export const studioDemoEnabled = runtime === undefined ? import.meta.env.VITE_STUDIO_DEMO_ENABLED === 'true' : runtime === true;
export const demoStudioPath = `${STUDIO_DEMO_PATH}${STUDIO_PATH}`;
const path = typeof window === 'undefined' ? '' : window.location.pathname;
export const demoWorkspace = studioDemoEnabled && (path === demoStudioPath || path.startsWith(`${demoStudioPath}/`));
export const studioBasePath = demoWorkspace ? demoStudioPath : STUDIO_PATH;

// Demo tabs never share browser preferences, even when the owner is signed in.
const preferences = new Map<string, string>();
export const studioPreferences = {
  getItem(key: string) { return demoWorkspace ? preferences.get(key) ?? null : localStorage.getItem(key); },
  setItem(key: string, value: string) {
    if (demoWorkspace) preferences.set(key, value);
    else localStorage.setItem(key, value);
  },
};

export async function directorFetch(path: string, init?: RequestInit) {
  if (demoWorkspace) throw new Error('自由体验仅使用示例数据，请进入正式导演台连接服务。');
  return fetch(path, init);
}
