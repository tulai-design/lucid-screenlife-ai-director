import { matchesStage, stageBinding } from '../stages/registry.ts';
import { STAGE_CHECK_MAX_SCRIPT, STAGE_CHECK_MESSAGE, type StageCheckRequest, type StageCheckReport } from './stageCheckProtocol';
import type { DirectorStageApi } from './stageApi';

export function startStageCheckFrame(api: DirectorStageApi, soundEngine: { outputMuted: boolean; muted: boolean; preparePlayback(): Promise<void> }) {
  const binding = stageBinding(api.stageId);
  if (!matchesStage(api, binding)) throw new Error('试跑引擎版本不匹配');
  soundEngine.outputMuted = true;
  let active = false;
  const send = (value: { type: 'ready' } | { type: 'report'; checkId: string; report: StageCheckReport }) => {
    window.parent.postMessage({ channel: STAGE_CHECK_MESSAGE, stageBinding: binding, ...value }, location.origin);
  };
  async function receive(event: MessageEvent) {
    if (event.source !== window.parent || event.origin !== location.origin || event.data?.channel !== STAGE_CHECK_MESSAGE || event.data.type !== 'run' || active) return;
    const request = event.data.check as StageCheckRequest | undefined;
    if (!request || !matchesStage(request.stageBinding, binding) || typeof request.checkId !== 'string' || typeof request.script !== 'string' || request.script.length > STAGE_CHECK_MAX_SCRIPT + 100000) return;
    active = true;
    let checkedSteps = 0;
    let line = 0;
    const unsubscribe = api.subscribe(progress => {
      checkedSteps = Math.max(checkedSteps, progress.stepIndex + 1);
      line = progress.line;
    });
    let report: StageCheckReport;
    try {
      soundEngine.muted = request.mode !== 'playback';
      if (request.mode === 'playback') await soundEngine.preparePlayback();
      const result = await api.run(request.script, { throughLine: request.throughLine, validate: request.mode !== 'playback', evidence: request.capture });
      if (result.status === 'failed') {
        report = {
          status: 'failed', checkedSteps, evidence: result.evidence, throughLine: request.throughLine, failedAtLine: result.line,
          issues: [{ line: result.line, code: result.diagnostic?.code ?? 'step', target: result.diagnostic?.target?.slice(0, 250), message: result.message.slice(0, 500) }],
        };
      } else if (result.status === 'completed') {
        report = { status: 'passed', evidence: result.evidence, checkedSteps, throughLine: request.throughLine, issues: [] };
      } else {
        report = { status: 'unavailable', checkedSteps, throughLine: request.throughLine,
          issues: [{ line: Math.max(0, line), code: 'stage', message: '舞台试跑已停止' }] };
      }
    } catch {
      report = { status: 'unavailable', checkedSteps, throughLine: request.throughLine,
        issues: [{ line: Math.max(0, line), code: 'stage', message: '舞台运行未能返回结果' }] };
    } finally { unsubscribe(); }
    send({ type: 'report', checkId: request.checkId, report });
  }
  const listen = (event: MessageEvent) => { void receive(event); };
  window.addEventListener('message', listen);
  const ready = () => send({ type: 'ready' });
  if (document.readyState === 'complete') ready();
  else window.addEventListener('load', ready, { once: true });
  return () => {
    window.removeEventListener('message', listen);
    window.removeEventListener('load', ready);
  };
}
