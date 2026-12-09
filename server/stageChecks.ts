import { randomUUID } from 'node:crypto';
import type { AgentEvent } from '../src/director/agentProtocol';
import { isStageCheckReport, STAGE_CHECK_LIMIT, STAGE_CHECK_TIMEOUT, type StageCheckReport, type StageCheckRequest } from '../src/director/stageCheckProtocol.ts';

type PendingCheck = (report: StageCheckReport) => void;
export type RequestStageCheck = (messageId: string, request: Omit<StageCheckRequest, 'checkId'>, signal: AbortSignal) => Promise<StageCheckReport>;

export function stageChecks() {
  const pending = new Map<string, PendingCheck>();

  function accept(checkId: string, value: unknown) {
    if (!isStageCheckReport(value)) return 'invalid';
    const report = pending.get(checkId);
    if (!report) return 'missing';
    report(value);
    return 'ok';
  }

  function runner(emit: (event: AgentEvent) => void): RequestStageCheck {
    let attempts = 0;
    let active = false;
    return async (messageId, request, signal) => {
      if (active) throw new Error('本轮已有场次在试跑，请等待它返回后再开始下一次');
      if (attempts >= STAGE_CHECK_LIMIT) throw new Error(`本轮最多试跑 ${STAGE_CHECK_LIMIT} 次，请汇报已核验的结果`);
      signal.throwIfAborted();
      attempts++;
      active = true;
      const checkId = randomUUID();
      try {
        return await new Promise<StageCheckReport>((resolve, reject) => {
          function release() {
            clearTimeout(timeout);
            pending.delete(checkId);
            signal.removeEventListener('abort', abort);
          }
          function abort() { release(); reject(signal.reason); }
          const timeout = setTimeout(() => {
            release();
            resolve({ status: 'unavailable', checkedSteps: 0, issues: [{ line: 0, code: 'timeout', message: '浏览器舞台没有在规定时间内返回结果' }] });
          }, STAGE_CHECK_TIMEOUT + 6000);
          pending.set(checkId, report => { release(); resolve(report); });
          signal.addEventListener('abort', abort, { once: true });
          try { emit({ type: 'stage-check', id: messageId, check: { ...request, checkId } }); }
          catch (error) { release(); reject(error); }
        });
      } finally { active = false; }
    };
  }

  return { accept, runner };
}
