import { TULAI_PICTURE, type StudioIdentity, type StudioOrders, type StudioWallet, type TurnReceipt } from '../director/tulai.ts';
import { directorFetch, studioIdentity, tulaiWorkspace } from './demoConfig.ts';
import { AGENT_PATH } from '../director/agentProtocol.ts';
import { STUDIO_SESSION_EXPIRED, STUDIO_SESSION_PATH } from '../director/studioAuth.ts';

// A signed-in document belongs to one verified workspace. Never persist a
// cached balance or try to reconstruct it by subtracting stream receipts.
const listeners = new Set<() => void>();
let account: Readonly<StudioIdentity> | undefined;
let recent: TurnReceipt[] = [];
let revision = 0;
let applied = 0;
function notify() { for (const update of listeners) update(); }
export function observeOrders(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}
export function latestOrders() { return recent; }
export function currentWallet() { return tulaiWorkspace ? account ?? studioIdentity() : undefined; }

// A receipt may arrive while a visibility check or a popover read is in flight.
function walletSnapshot() {
  const request = ++revision;
  return (wallet: StudioWallet | StudioIdentity) => {
    if (request <= applied) return;
    applied = request;
    const { available, sharedUnits, exclusiveUnits, held, pendingChat } = wallet;
    const prior = currentWallet()!;
    const { nickname, avatar, picture, pictureKey } = 'view' in wallet ? wallet : prior;
    if (prior.available === available && prior.sharedUnits === sharedUnits && prior.exclusiveUnits === exclusiveUnits &&
        prior.held === held && prior.pendingChat === pendingChat && prior.nickname === nickname && prior.avatar === avatar && prior.picture === picture) return;
    account = { ...prior, available, sharedUnits, exclusiveUnits, held, pendingChat, nickname, avatar, picture, pictureKey };
    notify();
  };
}

export async function refreshWallet() {
  if (!tulaiWorkspace) return;
  const apply = walletSnapshot();
  const prior = currentWallet()!;
  const response = await directorFetch(STUDIO_SESSION_PATH, {
    cache: 'no-store', signal: AbortSignal.timeout(12_000),
    headers: prior.picture && prior.pictureKey ? { [TULAI_PICTURE]: prior.pictureKey } : {},
  });
  if (!response.ok) throw Error('暂时无法刷新积分。');
  const user: StudioIdentity = await response.json();
  if (user.view !== prior.view) {
    window.dispatchEvent(new CustomEvent(STUDIO_SESSION_EXPIRED, { detail: 'signed-out' }));
    throw Error('请重新登录图来账号。');
  }
  if (user.pictureKey && user.pictureKey === prior.pictureKey) user.picture = prior.picture;
  apply(user);
}

export async function refreshOrders(signal: AbortSignal) {
  if (!studioIdentity()?.tasks) return refreshWallet();
  const before = recent;
  const apply = walletSnapshot();
  const response = await directorFetch(AGENT_PATH + '/receipts', { signal, cache: 'no-store' });
  if (!response.ok) throw Error('暂时无法读取使用记录。');
  const data: StudioOrders = await response.json();
  signal.throwIfAborted();
  if (before === recent) {
    recent = data.items;
    notify();
  }
  apply(data);
}

export function recordReceipt(receipt: TurnReceipt) {
  applied = ++revision;
  recent = [receipt, ...recent.filter(item => item.order !== receipt.order)].slice(0, 50);
  notify();
}
