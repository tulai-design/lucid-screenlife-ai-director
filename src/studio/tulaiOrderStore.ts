import type { TurnReceipt, TurnReview } from '../director/tulai.ts';
import { directorFetch } from './demoConfig.ts';
import { AGENT_PATH } from '../director/agentProtocol.ts';

export class ReviewCancelled extends Error {
  constructor() { super('已取消本次确认，未发起新的调用。'); }
}

export type Decision = { review: TurnReview; subject: string; decide(limit: number): void };
const queue: Decision[] = [];
const listeners = new Set<() => void>();
function notify() { for (const update of listeners) update(); }
export function observeOrders(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}
export function currentReview() { return queue[0]; }

export function requestReview(review: TurnReview, subject: string, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<number>(resolve => {
    function decide(limit: number) {
      const index = queue.indexOf(item);
      if (index < 0) return;
      queue.splice(index, 1);
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      resolve(Date.now() < review.expiresAt ? limit : 0);
      notify();
    }
    const cancel = () => decide(0);
    const item = { review, subject, decide };
    const timer = setTimeout(cancel, Math.max(0, review.expiresAt - Date.now()));
    signal.addEventListener('abort', cancel, { once: true });
    queue.push(item);
    notify();
  });
}

let recent: TurnReceipt[] = [];
export function latestOrders() { return recent; }
export async function refreshOrders(signal: AbortSignal) {
  const before = recent;
  const response = await directorFetch(AGENT_PATH + '/receipts', { signal, cache: 'no-store' });
  if (!response.ok) throw Error('暂时无法核对用分。');
  const data = await response.json() as { items: TurnReceipt[]; available: number };
  signal.throwIfAborted();
  // Do not replace more recent stream events with an older snapshot.
  if (before !== recent) return;
  recent = data.items;
  notify();
  return data.available;
}
export function recordReceipt(receipt: TurnReceipt) {
  recent = [receipt, ...recent.filter(item => item.order !== receipt.order)].slice(0, 50);
  notify();
}
