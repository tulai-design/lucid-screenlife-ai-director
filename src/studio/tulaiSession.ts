import { STUDIO_AUTH_PATH, STUDIO_SESSION_EXPIRED, STUDIO_SESSION_PATH, studioLoginUrl } from '../director/studioAuth';
import { TULAI_AUTH, type StudioIdentity } from '../director/tulai';
import { bindWorkspace, closeWorkspace, directorFetch, tulaiWorkspace } from './demoConfig';
import { refreshWallet } from './tulaiOrderStore';
import { closeWorkspaceDatabase } from './workspaceDatabase';

const viewKey = 'lucid:current-view';
const here = () => location.pathname + location.search + location.hash;

export async function beginTulai(next = here(), purpose: 'login' | 'tasks' | 'renew' = 'login') {
  if (!tulaiWorkspace) throw Error('请从图来版导演台进入。');
  const send = purpose === 'login' ? fetch : directorFetch;
  const response = await send(TULAI_AUTH + '/begin', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ next, tasks: purpose === 'tasks', renew: purpose === 'renew' }), signal: AbortSignal.timeout(15_000),
  }).catch(() => { throw Error('暂时无法连接图来账号，请重试。'); });
  if (response.status === 409) { location.reload(); return; }
  if (response.status === 429) throw Error('请求较多，请稍后再试。');
  if (!response.ok) throw Error('暂时无法连接图来账号，请重试。');
  const { url } = await response.json();
  location.assign(url);
}

function announce(view: string) {
  // No credentials, project ids or user identifiers cross tabs.
  try { localStorage.setItem(viewKey, view); } catch { /* Also revalidate on focus. */ }
}

export async function signOutTulai() {
  const response = await directorFetch(STUDIO_AUTH_PATH + '/sign-out', { method: 'POST' });
  if (!response.ok) throw Error('未能退出登录，请重试。');
  announce('');
  window.dispatchEvent(new CustomEvent(STUDIO_SESSION_EXPIRED, { detail: 'signed-out' }));
}

export async function openTulai(unmount: () => void) {
  const response = await fetch(STUDIO_SESSION_PATH, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (response.status === 401) { location.replace(studioLoginUrl(here())); return false; }
  if (!response.ok) throw Error('无法核对账号。');
  const user: StudioIdentity = await response.json();
  bindWorkspace(user);
  let ended = false;
  function leave(switched = false) {
    if (ended) return;
    ended = true;
    document.documentElement.style.visibility = 'hidden';
    const next = switched ? studioLoginUrl('/studio') : studioLoginUrl(here()) + '&reason=expired';
    // During a slow navigation the old tree could still render a wallet
    // update. Detach its subscriptions before invalidating this identity.
    try { unmount(); }
    finally {
      closeWorkspace();
      closeWorkspaceDatabase();
      location.replace(next);
    }
  }
  window.addEventListener(STUDIO_SESSION_EXPIRED, event => leave((event as CustomEvent).detail === 'signed-out'));
  window.addEventListener('storage', event => {
    if (event.key === viewKey && event.newValue !== user.view) leave(true);
  });
  announce(user.view);
  let entered = false;
  let checking = false;
  async function visible() {
    if (ended || checking || document.visibilityState !== 'visible') return;
    if (Date.now() >= user.expiresAt) return leave();
    if (!entered) {
      entered = true;
      await directorFetch(TULAI_AUTH + '/enter', { method: 'POST' }).catch(() => {});
      return;
    }
    checking = true;
    try {
      await refreshWallet();
    } catch { /* A network outage should not delete local work. */ }
    finally { checking = false; }
  }
  document.addEventListener('visibilitychange', visible);
  window.addEventListener('pagehide', e => { if (e.persisted) document.documentElement.style.visibility = 'hidden'; });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  window.setTimeout(() => leave(), Math.max(0, user.expiresAt - Date.now()));
  window.setInterval(visible, 60_000);
  void visible();
  return true;
}
