import { STAGE_EVIDENCE_VERSION, stageStepLocation, type EvidenceRunInput, type StageAudioState, type StageEvidence, type StageStepEvidence } from '../../../director/stageEvidence.ts';
import { stageBinding } from '../../registry.ts';
import { galgame } from '../manifest.ts';
import type { ProductionCut } from './productionCut.ts';

export type Observation = { visibleText: StageStepEvidence['visibleText']; elapsedWallMs: number };
export function cutEvidence({ work, cut, steps }: ProductionCut, input: EvidenceRunInput, validate: boolean, observations: Map<string, Observation>): StageEvidence {
  const result: StageEvidence = { ...stageBinding(galgame.id), version: STAGE_EVIDENCE_VERSION,
    sourceHash: input.sourceHash, framing: input.framing, totalSteps: input.totalSteps, coverage: input.coverage,
    steps: [], sceneStates: [], mode: validate ? 'validation' : 'playback',
    limitations: ['sampling_not_continuous', 'speaker_output_not_measured', 'audio_not_observed', ...(validate ? ['accelerated_timing'] as const : []),
      ...(input.coverage === 'partial' ? ['partial_coverage'] as const : [])] };
  const beats = new Map(cut.beats.map(b => [b.frame.node, b]));
  const camera = { scale: 1, x: 0, y: 0 };
  const tracks = new Map<string, StageAudioState>();
  // The check iframe never sends its audio to the author's speakers, even at normal speed.
  const mode = 'validation_silent';
  const cast = new Map<'left' | 'center' | 'right', { actor: string; expression: string }>();
  let background: string | null = null, time = 0;
  for (const [index, { line, step }] of steps.entries()) {
    const node = 'id' in step ? step.id : 'work';
    const { sceneId, beatId } = stageStepLocation(input, line);
    const beat = step.op === 'work' ? undefined : beats.get(node);
    const seen = beat && observations.get(node);
    const audioEvents: StageStepEvidence['audioEvents'] = [];
    if (step.op === 'bg.show') background = step.asset;
    if (step.op === 'actor.show' || step.op === 'actor.hide') {
      for (const [slot, a] of cast) if (a.actor === step.actor) cast.delete(slot);
      if (step.op === 'actor.show') cast.set(step.slot, { actor: step.actor, expression: step.expression ?? work.story.manifest.actors[step.actor].default });
    }
    if (step.op === 'audio.play') {
      const sourceRef = work.url(step.asset);
      audioEvents.push({ action: 'play', sourceRef, mode });
      if (step.track !== 'se') tracks.set(step.track, { trackId: step.track, sourceRef, startedAtMs: time, loop: true, mode, volume: step.track === 'bgm' ? .5 : .25 });
    } else if (step.op === 'audio.stop') {
      const track = tracks.get(step.track);
      if (track) audioEvents.push({ action: 'stop', sourceRef: track.sourceRef, mode });
      tracks.delete(step.track);
    } else if (step.op === 'say') {
      if (step.voice) audioEvents.push({ action: 'play', sourceRef: work.url(step.voice), mode });
      for (const cue of step.direction?.cues ?? []) if (cue.sound && audioEvents.length < 20) audioEvents.push({ action: 'play', sourceRef: work.url(cue.sound), mode });
    }
    const endMs = beat?.endMs ?? time;
    result.steps.push({ line, op: step.op, sceneId, beatId,
      ...(step.op === 'say' && step.direction?.camera && { cameraMotion: true }), startMs: time, endMs, timing: 'exact', elapsedWallMs: seen?.elapsedWallMs ?? 0,
      beforeCamera: camera, afterCamera: camera, beforeText: result.steps.at(-1)?.visibleText ?? [], visibleText: seen?.visibleText ?? [],
      subtitleBounds: null, declaredSubtitle: null, subtitle: { text: '', position: 'bottom', visible: false }, audioEvents });
    time = endMs;
    const next = steps[index + 1];
    if (!next || stageStepLocation(input, next.line).sceneId !== sceneId) result.sceneStates.push({ sceneId, beatId, line, logicalTimeMs: time,
      candidateHash: input.sourceHash, camera, audioTracks: [...tracks.values()], sceneMuted: true,
      world: { node, background, cast: [...cast].map(([slot, actor]) => ({ slot, ...actor })), cutDigest: cut.digest, durationMs: cut.durationMs } });
  }
  return result;
}
