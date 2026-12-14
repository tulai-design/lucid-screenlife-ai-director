import { z } from 'zod';
import { hashContract } from '../../../utils/contractHash.ts';
import { ENGINE, id, StoryError, type Source, type Story } from './protocol.ts';
import { advance, startRun, type Frame } from './run.ts';
import { cueState, revealTimes, typeset, typingCues } from './typeset.ts';

const maxMs = 86_400_000;
export const timingFields = {
  durationMs: z.number().int().min(1).max(maxMs).optional(),
  actionMs: z.number().int().min(0).max(maxMs).optional(),
  holdMs: z.number().int().min(0).max(maxMs).optional(),
};
const timingSchema = z.record(id, z.strictObject(timingFields));

type Line = ReturnType<typeof typeset>;
interface Beat {
  frame: Frame;
  endMs: number;
  minimumMs: number;
  voiceMs: number;
  line?: Line;
  revealMs: number[];
  keys: ReturnType<typeof typingCues>;
}

function fail(at: Source, code: string, message: string): never {
  throw new StoryError([{ ...at, code, message, severity: 'error' }]);
}

/** The editor supplies beat timing. Only decoded assets supply voice lengths, keyed by SHA-256. */
export async function compileTimeline(story: Story, timing: unknown = {}, voiceByHash: ReadonlyMap<string, number> = new Map()) {
  const source = (node: string): Source => story.locations[story.index.get(node) ?? -1] ?? { file: 'timing.json', line: 1, node };
  const parsed = timingSchema.safeParse(timing);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(source(String(issue.path[0] ?? '')), 'TIMING', `剪辑参数 ${issue.path.join('.')} 无效，${issue.message}`);
  }
  const edits = new Map(Object.entries(parsed.data));
  for (const node of edits.keys()) {
    if (story.steps[story.index.get(node) ?? -1]?.op !== 'say') fail(source(node), 'TIMING_TARGET', `找不到可调时长的台词 ${node}`);
  }

  const beats: Beat[] = [];
  // Seeking reconstructs the picture and continuing tracks. One-shots belong to the playback cursor only.
  const sounds: { node: string; atMs: number; asset: string }[] = [];
  const reached = new Set<string>();
  let run = startRun(story);
  while (run.frame.prompt.kind !== 'end') {
    const frame = run.frame;
    const { node, prompt, time } = frame;
    const at = source(node);
    if (prompt.kind === 'choice') fail(at, 'CHOICE', '线性成片需要明确的剧情路径，不能自动代选');
    if (reached.has(node)) fail(at, 'REPEATED_BEAT', '同一节拍重复出现，请先明确每次演出的剪辑位置');
    reached.add(node);
    for (const asset of frame.sounds) sounds.push({ node, atMs: time, asset });
    const beat: Beat = { frame: { ...frame, sounds: [] }, endMs: time, minimumMs: 1, voiceMs: 0, revealMs: [], keys: [] };
    if (prompt.kind === 'wait') {
      beat.endMs += prompt.ms;
    } else if (prompt.kind === 'say') {
      const edit = edits.get(node);
      if (prompt.voice) {
        const ms = voiceByHash.get(story.manifest.assets[prompt.voice].sha256);
        if (ms === undefined || !Number.isSafeInteger(ms) || ms <= 0) fail(at, 'VOICE_DURATION', `缺少配音 ${prompt.voice} 的有效时长`);
        beat.voiceMs = ms;
      }
      const line = typeset(prompt.text, prompt.direction);
      beat.line = line;
      beat.revealMs = revealTimes(line);
      if (story.manifest.typingSound && !prompt.direction?.muteTyping) beat.keys = typingCues(line, beat.revealMs);
      for (const { start, cue } of line.spans) {
        if (cue?.sound) sounds.push({ node, atMs: time + beat.revealMs[start], asset: cue.sound });
      }
      // The last visible character needs at least one instant inside this half-open beat.
      const reveal = beat.revealMs.at(-1) ?? 0;
      const minimum = Math.max(reveal + 1, beat.voiceMs, edit?.actionMs ?? 0);
      beat.minimumMs = minimum;
      const reading = reveal + 1250 + Array.from(prompt.text).length * 42;
      const duration = edit?.durationMs ?? Math.max(reading, minimum);
      if (duration < minimum) fail(at, 'BEAT_TOO_SHORT', `台词、配音或动作至少需要 ${minimum} ms，当前仅有 ${duration} ms`);
      beat.endMs += duration + (edit?.holdMs ?? 0);
    }
    if (beat.endMs > maxMs) fail(at, 'TIMELINE_LIMIT', '成片时长超出制作时间范围');
    beats.push(beat);
    run = advance(story, run, { node, elapsed: beat.endMs - time });
  }
  for (const node of edits.keys()) {
    if (!reached.has(node)) fail(source(node), 'TIMING_TARGET', `本次演出未经过剪辑节点 ${node}`);
  }
  if (!beats.length) fail(source(run.frame.node), 'EMPTY_CUT', '成片没有可播放的台词或停留画面');
  if (run.frame.sounds.length) fail(source(run.frame.node), 'END_SOUND', '片尾音效需要在 end 之前留出播放时间');
  const digest = await hashContract({ format: 'galgame-timeline/1', engine: ENGINE, story: story.digest,
    timing: parsed.data, inputs: run.inputs, sounds, beats: beats.map(({ voiceMs, revealMs }) => ({ voiceMs, revealMs })) });
  return { digest, storyDigest: story.digest, durationMs: run.frame.time, beats, sounds, inputs: run.inputs, ending: run.frame.node };
}

export type Timeline = Awaited<ReturnType<typeof compileTimeline>>;

/** Sample [start, end) without firing any audio or reading a player's preferences. */
export function sampleTimeline(cut: Timeline, timeMs: number) {
  if (!Number.isFinite(timeMs) || timeMs < 0 || timeMs >= cut.durationMs) return;
  let low = 0, high = cut.beats.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (cut.beats[mid].endMs <= timeMs) low = mid + 1;
    else high = mid;
  }
  const { frame, revealMs, voiceMs, line, keys } = cut.beats[low];
  const offsetMs = timeMs - frame.time;
  const pending = revealMs.findIndex(at => at > offsetMs);
  const shown = pending < 0 ? revealMs.length : pending;
  return { index: low, frame, offsetMs, line, shown, typingSound: keys.length > 0, ...cueState(line, shown), voiceOffsetMs: offsetMs < voiceMs ? offsetMs : undefined };
}

export type CutSample = NonNullable<ReturnType<typeof sampleTimeline>>;
