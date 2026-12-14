import type { EditClip, EditTimeline, OpenTimeline } from '../../../director/editTimeline.ts';
import { compileStory } from '../engine/compile.ts';
import { compileTimeline, type Timeline } from '../engine/timeline.ts';
import { readProduction } from '../production.ts';

/** All timing decisions, including minimum dialogue lengths, come from the actual cut. */
export function cutTracks(cut: Timeline, source: ReturnType<typeof readProduction>): EditTimeline {
  const clips: EditClip[] = [];
  const rows = new Map(source.steps.flatMap(row => 'id' in row.step ? [[row.step.id, row] as const] : []));
  const active = new Map<string, EditClip>();
  const slots = { left: '左', center: '中', right: '右' };
  for (const beat of cut.beats) {
    const { frame: { node, time: start, prompt, world, visited }, endMs, minimumMs, voiceMs } = beat;
    const { line, step } = rows.get(node)!;
    const length = endMs - start;
    if (prompt.kind === 'say' && step.op === 'say') {
      const hold = step.holdMs ?? 0;
      const name = prompt.speaker ? source.info!.actors[prompt.speaker].name : '旁白';
      clips.push({ track: '对白', color: 'blue', line, start, length, label: `${name} · ${prompt.text}`,
        trim: { key: 'durationMs', label: '主体时长', min: minimumMs, value: length - hold, resettable: step.durationMs !== undefined },
        tail: { key: 'holdMs', label: '句尾停顿', min: 0, value: hold } });
      if (voiceMs) clips.push({ track: '配音', color: 'teal', line, start, length: voiceMs, label: name });
      if (prompt.direction?.camera) clips.push({ track: '镜头', color: 'violet', line, start, length, label: prompt.direction.camera });
    } else if (prompt.kind === 'wait') {
      clips.push({ track: '对白', color: 'slate', line, start, length, label: '等待', trim: { key: 'ms', label: '等待时长', min: 1, max: 60_000, value: length } });
    }
    // Extend a continuous state until it changes. Restarting the same music is a new clip.
    function span(track: string, label: string | undefined, color: EditClip['color'], changed?: number) {
      const last = active.get(track);
      if (!label) { active.delete(track); return; }
      if (last && !changed && last.label === label) { last.length = endMs - last.start; return; }
      const clip = { track, label, color, line: changed ?? line, start, length };
      clips.push(clip); active.set(track, clip);
    }
    const changes = new Map<string, number>();
    for (const id of visited) {
      const row = rows.get(id)!;
      const op = row.step;
      if (op.op === 'bg.show') changes.set('bg', row.line);
      if (op.op === 'actor.show') changes.set(op.slot, row.line);
      if (op.op === 'audio.play') changes.set(op.track, row.line);
    }
    span('背景', world.background, 'amber', changes.get('bg'));
    for (const slot of ['left', 'center', 'right'] as const) {
      const actor = world.actors[slot]?.actor;
      span(`角色 · ${slots[slot]}`, actor && source.info!.actors[actor].name, 'violet', changes.get(slot));
    }
    for (const track of ['bgm', 'bgs'] as const) span(track === 'bgm' ? '配乐' : '环境声', world.loops[track]?.asset, 'teal', changes.get(track));
  }
  for (const sound of cut.sounds) clips.push({ track: '音效', color: 'teal', line: rows.get(sound.node)!.line, start: sound.atMs, length: 0, label: sound.asset });
  return { duration: cut.durationMs, clips, positioning: 'time' };
}

export const openCutTimeline: OpenTimeline = async (resolved, signal) => {
  const { loadProductionCut } = await import('./productionCut.ts');
  const { work, durations } = await loadProductionCut(resolved, signal);
  // Timing edits cannot change media. Keep the verified hashes and measured voice lengths for this dialog.
  return async source => {
    const parsed = readProduction(source);
    if (parsed.errors.length) throw Error(parsed.errors[0].message);
    const timeline = await compileTimeline(await compileStory(work.story.manifest, parsed.script), parsed.edits, durations);
    return cutTracks(timeline, parsed);
  };
};
