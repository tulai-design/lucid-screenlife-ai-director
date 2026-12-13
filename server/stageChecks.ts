import { matchesStage } from '../src/stages/registry.ts';
import { stageBindingSchema, hashContract } from '../src/director/productionContract.ts';
import { sameStageFraming } from '../src/director/stageApi.ts';
import { randomUUID } from 'node:crypto';
import type { AgentEvent } from '../src/director/agentProtocol';
import { stageCheckTimeout, isStageCheckReport, type StageCheckReport, type StageCheckRequest } from '../src/director/stageCheckProtocol.ts';

type PendingCheck = (report: StageCheckReport) => void;
export type RequestStageCheck = (messageId: string, request: Omit<StageCheckRequest, 'checkId'>, signal: AbortSignal, checkId?: string) => Promise<StageCheckReport>;

export function stageChecks() {
  const pending = new Map<string, { resolve: PendingCheck; stageBinding: StageCheckRequest['stageBinding']; hash: string; mode: StageCheckRequest['mode']; framing: StageCheckRequest['framing']; purpose: StageCheckRequest['purpose'] }>();

  function accept(checkId: string, value: unknown) {
    if (!isStageCheckReport(value)) return 'invalid';
    const report = pending.get(checkId);
    if (!report) return 'missing';
    if (report.purpose === 'probe' && (value.artifacts || value.audit || value.auditHash)) return 'invalid';
    if (value.evidence && (!matchesStage(value.evidence, report.stageBinding) || value.evidence.mode !== (report.mode ?? 'validation') || value.evidence.sourceHash !== report.hash || !sameStageFraming(value.evidence.framing, report.framing ?? { preset: '16:9' }))) return 'invalid';
    report.resolve(value);
    return 'ok';
  }

  function runner(emit: (event: AgentEvent) => void): RequestStageCheck {
    let queue = Promise.resolve();
    async function start(messageId: string, request: Omit<StageCheckRequest, 'checkId'>, signal: AbortSignal, checkId: string) {
      const stageBinding = stageBindingSchema.parse(request.stageBinding);
      const hash = await hashContract(request.script);
      signal.throwIfAborted();
      return new Promise<StageCheckReport>((resolve, reject) => {
        function release() {
          clearTimeout(timeout);
          pending.delete(checkId);
          signal.removeEventListener('abort', abort);
        }
        function abort() { release(); reject(signal.reason); }
        const timeout = setTimeout(() => {
          release();
          resolve({ status: 'unavailable', checkedSteps: 0, issues: [{ line: 0, code: 'timeout', message: '浏览器舞台没有在规定时间内返回结果' }] });
        }, stageCheckTimeout(request.mode) + 6000);
        pending.set(checkId, { stageBinding, resolve: report => { release(); resolve(report); }, hash, mode: request.mode, framing: request.framing, purpose: request.purpose });
        signal.addEventListener('abort', abort, { once: true });
        try { emit({ type: 'stage-check', id: messageId, check: { ...request, checkId } }); }
        catch (error) { release(); reject(error); }
      });
    }
    return (messageId, request, signal, checkId = randomUUID()) => {
      signal.throwIfAborted();
      const result = queue.then(() => start(messageId, request, signal, checkId));
      queue = result.then(() => {}, () => {});
      return result;
    };
  }

  return { accept, runner };
}
