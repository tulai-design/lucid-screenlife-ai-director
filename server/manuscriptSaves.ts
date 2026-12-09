import { randomUUID } from 'node:crypto';
import { isManuscriptSaveResult, type AgentEvent, type ManuscriptDraft, type ManuscriptSaveResult } from '../src/director/agentProtocol.ts';

export type RequestManuscriptSave = (messageId: string, draft: ManuscriptDraft, signal: AbortSignal) => Promise<ManuscriptSaveResult>;
const SAVE_TIMEOUT = 15_000;

export function manuscriptSaves() {
  const pending = new Map<string, (result: ManuscriptSaveResult) => void>();

  function accept(id: string, value: unknown) {
    const finish = pending.get(id);
    if (!finish) return 'missing';
    if (!isManuscriptSaveResult(value)) return 'invalid';
    finish(value);
    return 'ok';
  }

  function runner(emit: (event: AgentEvent) => void): RequestManuscriptSave {
    return async (messageId, draft, signal) => {
      signal.throwIfAborted();
      const saveId = randomUUID();
      return new Promise<ManuscriptSaveResult>((resolve, reject) => {
        function release() {
          clearTimeout(timeout);
          pending.delete(saveId);
          signal.removeEventListener('abort', abort);
        }
        function abort() { release(); reject(signal.reason); }
        const timeout = setTimeout(() => {
          release();
          reject(new Error('浏览器未能及时确认原稿保存，请在资源库查看结果'));
        }, SAVE_TIMEOUT);
        pending.set(saveId, result => { release(); resolve(result); });
        signal.addEventListener('abort', abort, { once: true });
        try { emit({ type: 'save-manuscript', id: messageId, saveId, draft }); }
        catch (error) { release(); reject(error); }
      });
    };
  }

  return { accept, runner };
}
