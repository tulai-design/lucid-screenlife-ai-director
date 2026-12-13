import type { StageStepEvidence } from '../../../director/stageEvidence.ts';

/** Timeline durations are declared or estimated, never accelerated wall time. */
export function declaredStepDuration(step: Record<string, unknown>): { ms: number; timing: StageStepEvidence['timing'] } {
  const op = step.op;
  if (op === 'wait') return { ms: Number(step.ms), timing: 'exact' };
  if (op === 'subtitle') return { ms: step.blocking ? Number(step.duration ?? 2600) : 0, timing: 'exact' };
  if (op === 'parallel' && Array.isArray(step.steps)) {
    const children = step.steps.map(child => declaredStepDuration(child));
    return { ms: Math.max(0, ...children.map(child => child.ms)), timing: children.every(child => child.timing === 'exact') ? 'exact' : 'estimated' };
  }
  if (op === 'type') {
    const count = Array.from(String(step.text ?? '')).length;
    const draft = Array.from(String(step.draft ?? '')).length;
    return { ms: Math.ceil((count + draft) * 1000 / Number(step.cps ?? 5.8) + (draft ? Number(step.hesitateMs ?? 1200) + draft * 1000 / Number(step.eraseCps ?? 13) + Number(step.afterErasePauseMs ?? 420) : 0)), timing: 'estimated' };
  }
  if (typeof op === 'string' && (op.startsWith('camera.') || op.startsWith('cursor.'))) return { ms: Number(step.duration ?? 800), timing: 'estimated' };
  if (op === 'audio.play') return { ms: 0, timing: step.wait ? 'unavailable' : 'estimated' };
  if (op === 'audio.volume') return { ms: Number(step.duration ?? 0), timing: 'exact' };
  if (op === 'audio.silence') return { ms: 0, timing: 'exact' };
  if (op === 'video.play') return { ms: 0, timing: step.wait ? 'unavailable' : 'estimated' };
  return { ms: 0, timing: 'unavailable' };
}
