import type { StageStepEvidence } from '../../../director/stageEvidence.ts';

/** Shared defaults for the runtime and the timeline inspector. */
export const defaultDuration = {
  'camera.focus': 820, 'camera.fit': 620, 'camera.macro': 480, 'camera.reset': 800, 'camera.restore': 620, 'camera.fade': 700,
  'camera.creep': 5000, 'camera.shake': 320, 'camera.spotlight': 450, 'camera.follow': 450,
  'cursor.move': 620, 'cursor.hover': 520, 'cursor.click': 540, 'cursor.dblclick': 580,
  'cursor.drag': 720, 'cursor.select': 950, scroll: 480, 'audio.volume': 0, subtitle: 2600,
} as const;

/** Timeline durations are declared or estimated, never accelerated wall time. */
export function declaredStepDuration(step: Record<string, unknown>): { ms: number; timing: StageStepEvidence['timing'] } {
  const op = step.op;
  if (op === 'wait') return { ms: Number(step.ms), timing: 'exact' };
  if (op === 'subtitle') return { ms: step.blocking ? Number(step.duration ?? defaultDuration.subtitle) : 0, timing: 'exact' };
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
  if (op === 'scroll') return { ms: Number(step.duration ?? defaultDuration.scroll), timing: 'exact' };
  if (op === 'audio.play') return { ms: 0, timing: step.wait ? 'unavailable' : 'estimated' };
  if (op === 'audio.volume') return { ms: Number(step.duration ?? 0), timing: 'exact' };
  if (op === 'audio.silence') return { ms: 0, timing: 'exact' };
  if (op === 'video.play') return { ms: 0, timing: step.wait ? 'unavailable' : 'estimated' };
  return { ms: 0, timing: 'unavailable' };
}

/** Keep the chat delay in the editor identical to the one the desktop plays. */
export function incomingTiming(step: { text: string; readMs?: number; typingMs?: number; cps?: number }) {
  const readMs = step.readMs ?? Math.min(1100, Math.max(420, 350 + Math.round(step.text.length * 18)));
  const count = step.text.replace(/\[[^\]]+\]/g, 'X').length;
  const typingMs = step.typingMs ?? Math.min(9500, Math.max(1100, Math.round(650 + count / Math.max(2, step.cps ?? 5.2) * 1000)));
  return { readMs, typingMs };
}
