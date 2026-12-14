import { MIX_RATE } from '../../../director/stageApi';
import { voiceDucking } from '../audio';
import { connectEffect } from '../effects/AudioRack';
import { strikeKey } from '../effects/typing';
import { defaults } from '../progress';
import type { ProductionCut } from './productionCut';

const samples = (ms: number) => ms * MIX_RATE / 1000;

// Render in bounded windows. Pre-roll covers the longest convolution, echo and synthesized tone.
// Loop offsets are measured from the original audio.play, even across beats and speed changes.
export function mixCut({ work, cut }: ProductionCut, signal: AbortSignal) {
  const buffers = new Map<string, AudioBuffer>();
  const durations = new Map<string, number>();
  return async (startMs: number, endMs: number) => {
    signal.throwIfAborted();
    const from = Math.max(0, startMs - 2200);
    const used = new Set<string>();
    const ctx = new OfflineAudioContext(2, samples(endMs - from), MIX_RATE);
    const seconds = (ms: number) => (ms - from) / 1000;
    async function buffer(id: string) {
      used.add(id);
      const cached = buffers.get(id);
      if (cached) return cached;
      const res = await fetch(work.url(id), { signal, mode: 'same-origin', redirect: 'error' });
      const decoded = await ctx.decodeAudioData(await res.arrayBuffer()).catch(() => { throw Error(`无法解码音频 ${id}`); });
      buffers.set(id, decoded);
      durations.set(id, decoded.duration * 1000);
      return decoded;
    }
    const sounds = [];
    for (const cue of cut.sounds) {
      if (cue.atMs >= endMs) break;
      if (cue.atMs + (durations.get(cue.asset) ?? Infinity) <= from) continue;
      const audio = await buffer(cue.asset);
      if (cue.atMs + audio.duration * 1000 > from) sounds.push({ ...cue, audio });
    }
    for (const { frame, endMs: out, voiceMs, keys } of cut.beats) {
      if (frame.time >= endMs) break;
      if (out <= from) continue;
      const { time, prompt } = frame;
      const effect = prompt.kind === 'say' ? prompt.direction?.audio : undefined;
      const at = Math.max(from, time), begin = seconds(at), stop = seconds(Math.min(endMs, out));
      const input = ctx.createGain(), output = ctx.createGain(), synth = ctx.createGain();
      synth.gain.value = defaults.se;
      synth.connect(output);
      output.gain.setValueAtTime(0, stop);
      output.connect(ctx.destination);
      connectEffect(ctx, effect, input, output, synth, begin, at - time);
      for (const key of keys) {
        const when = time + key.atMs;
        if (when >= from && when < endMs) strikeKey(ctx, synth, key.index, seconds(when));
      }
      function play(audio: AudioBuffer, track: 'bgm' | 'bgs' | 'voice' | 'se', since: number) {
        const t = Math.max(at, since);
        const loop = track === 'bgm' || track === 'bgs';
        if (t >= out || t >= endMs || (!loop && t - since >= audio.duration * 1000)) return;
        const source = ctx.createBufferSource(), level = ctx.createGain();
        source.buffer = audio;
        source.loop = loop;
        source.connect(level).connect(input);
        level.gain.value = defaults[track];
        if (track === 'bgm') {
          if (effect === 'stop' || (effect === 'tape' && at >= time + 960)) return;
          if (time + voiceMs > at) {
            level.gain.setValueAtTime(defaults.bgm * voiceDucking, begin);
            level.gain.setValueAtTime(defaults.bgm, seconds(time + voiceMs));
          }
          if (effect === 'slow') source.playbackRate.value = .73;
          if (effect === 'tape') {
            for (let i = 0; i < 16; i++) source.playbackRate.setValueAtTime(1 - .045 * i, Math.max(begin, seconds(time + i * 60)));
          }
        }
        const offset = (t - since) * .001 - (track === 'bgm' && effect === 'slow' ? (at - time) * .00027 : 0);
        source.start(seconds(t), offset % audio.duration);
        source.stop(track === 'bgm' && effect === 'tape' ? Math.min(stop, seconds(time + 960)) : stop);
      }
      for (const track of ['bgm', 'bgs'] as const) {
        const loop = frame.world.loops[track];
        if (loop) play(await buffer(loop.asset), track, loop.since);
      }
      if (prompt.kind === 'say' && prompt.voice) play(await buffer(prompt.voice), 'voice', time);
      for (const cue of sounds) play(cue.audio, 'se', cue.atMs);
    }
    for (const id of buffers.keys()) if (!used.has(id)) buffers.delete(id);
    const result = await ctx.startRendering();
    signal.throwIfAborted();
    const mixed = new AudioBuffer({ numberOfChannels: 2, length: samples(endMs - startMs), sampleRate: MIX_RATE });
    for (let channel = 0; channel < 2; channel++) {
      const data = result.getChannelData(channel).subarray(samples(startMs - from));
      const out = mixed.getChannelData(channel);
      for (let i = 0; i < data.length; i++) out[i] = Math.max(-1, Math.min(1, data[i]));
    }
    return mixed;
  };
}

/** Only the server transport needs interleaved PCM16 encoded as text. */
export function encodePcm(mixed: AudioBuffer) {
  const pcm = new DataView(new ArrayBuffer(mixed.length * 4));
  for (let channel = 0; channel < 2; channel++) {
    const data = mixed.getChannelData(channel);
    for (let i = 0; i < data.length; i++) pcm.setInt16(i * 4 + channel * 2, Math.round(data[i] * 32767), true);
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(binary);
}
