import { artifactRef, type ProductionArtifact } from './artifactProtocol.ts';

/** A view is explicitly not a new artifact: its hash always refers to the full source. */
export function artifactSlice(artifact: ProductionArtifact, scenes: readonly string[], compactCheck = false) {
  if (!scenes.length) scenes = artifact.sceneIds.length ? artifact.sceneIds : artifact.kind === 'manuscript' ? artifact.body.scenes.map(scene => scene.id) : [];
  const selected = new Set(scenes);
  let body: unknown = artifact.body;
  if (artifact.kind === 'manuscript') body = { ...artifact.body, scenes: artifact.body.scenes.filter(scene => selected.has(scene.id)) };
  if (artifact.kind === 'design_sheet') body = { ...artifact.body, blocks: artifact.body.blocks.filter(block => !block.sceneId || selected.has(block.sceneId)) };
  if (artifact.kind === 'storyboard') body = { ...artifact.body, scenes: artifact.body.scenes.filter(scene => selected.has(scene.sceneId)) };
  if (artifact.kind === 'audio_cue') body = { ...artifact.body, cues: artifact.body.cues.filter(cue => selected.has(cue.beat.sceneId)), silence: artifact.body.silence.filter(cue => selected.has(cue.beat.sceneId)) };
  if (artifact.kind === 'script_candidate') {
    const map = artifact.body.lineMap.filter(row => selected.has(row.beat.sceneId));
    const lines = artifact.body.script.split(/\r?\n/).flatMap((text, index) => map.some(row => row.lines.start <= index + 1 && row.lines.end >= index + 1) ? [{ line: index + 1, text }] : []);
    const { script: _script, creativeBrief, ...metadata } = artifact.body;
    body = { ...metadata, ...(!compactCheck && creativeBrief && { creativeBrief }), lineMap: map, lines };
  }
  if (artifact.kind === 'script_check') {
    const evidence = artifact.body.runtimeReport.evidence;
    const audit = artifact.body.runtimeReport.audit;
    body = { checkId: artifact.body.checkId, candidate: artifact.body.candidate, execution: artifact.body.execution,
      audit: compactCheck && audit ? { ...audit, evidence: audit.evidence.filter(item => selected.has(item.beat.sceneId)),
        issues: audit.issues.filter(item => selected.has(item.beat.sceneId)) } : audit,
      ...(!compactCheck && { auditHash: artifact.body.runtimeReport.auditHash }),
      sourceStatus: { status: artifact.body.status, coverage: artifact.body.coverage, checkedSteps: artifact.body.checkedSteps, totalSteps: artifact.body.totalSteps },
      issues: artifact.body.issues, sceneStates: artifact.body.sceneStates.filter(scene => selected.has(scene.sceneId)),
      evidence: evidence && (compactCheck ? {
        mode: evidence.mode, limitations: evidence.limitations, sourceHash: evidence.sourceHash,
        sampling: evidence.observation && { complete: evidence.observation.complete, maxSampleGapMs: evidence.observation.maxSampleGapMs },
        steps: evidence.steps.filter(step => selected.has(step.sceneId)).map(({ line, op, sceneId, beatId, startMs, endMs }) => ({ line, op, sceneId, beatId, startMs, endMs })),
      } : { ...evidence, steps: evidence.steps.filter(step => selected.has(step.sceneId)), sceneStates: evidence.sceneStates.filter(scene => selected.has(scene.sceneId)), viewScope: 'requested_scenes' }) };
  }
  return { ref: artifactRef(artifact), summary: artifact.summary, sceneScope: [...scenes], partial: artifact.sceneIds.some(scene => !selected.has(scene)), body };
}
