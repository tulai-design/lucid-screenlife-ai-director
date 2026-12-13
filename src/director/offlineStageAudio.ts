export interface OfflineSoundSink {
  sample(url: string, gain: number, rate: number, delaySec: number, durationSec?: number): void;
  play(id: string, url: string, gain: number, loop: boolean, wait: boolean): Promise<void>;
  stop(id?: string): void;
  volume(id: string, gain: number, duration: number): void;
  silence(muted: boolean): void;
  generate(gain: number, duration: number, schedule: (context: BaseAudioContext, output: AudioNode, at: number, gain: number) => void, key?: string): void;
  loadMusic(sources: string[], title: string): Promise<AudioBuffer>;
  setMusic(buffer?: AudioBuffer, offset?: number, gain?: number): void;
}

export const EXPORT_SAMPLE_RATE = 48_000;

type Clip = { start: number; stop: number; buffer: Promise<AudioBuffer>; gain: number; rate: number; loop: boolean; offset?: number; id?: string; finish?: () => void;
  levels?: { start: number; end: number; from: number; to: number }[] };

function gainAt(clip: Clip, time: number) {
  let gain = clip.gain;
  for (const level of clip.levels ?? []) {
    if (time < level.start) break;
    gain = time >= level.end ? level.to : level.from + (level.to - level.from) * (time - level.start) / (level.end - level.start);
  }
  return gain;
}
const MAX_MUSIC_BYTES = 32 * 1024 * 1024;

export class OfflineStageAudio implements OfflineSoundSink {
  private readonly decoder = new OfflineAudioContext(2, 1, EXPORT_SAMPLE_RATE);
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private clips: Clip[] = [];
  private silenceChanges: { at: number; muted: boolean }[] = [];
  silence(muted: boolean) { this.silenceChanges.push({ at: this.now(), muted }); }
  private music?: Clip;
  private musicKey?: string;
  private loadingMusic?: Promise<AudioBuffer>;

  constructor(private readonly now: () => number, private readonly signal: AbortSignal) {}

  preload(url: string) {
    let buffer = this.buffers.get(url);
    if (!buffer) {
      const source = new URL(url, location.origin);
      if (source.origin !== location.origin && source.protocol !== 'data:') throw new Error('请先把外部音频保存为本集素材');
      buffer = fetch(source, { signal: this.signal }).then(response => {
        if (!response.ok) throw new Error(`无法读取音源 ${source.pathname}`);
        return response.arrayBuffer();
      }).then(bytes => this.decoder.decodeAudioData(bytes));
      this.buffers.set(url, buffer);
      void buffer.catch(() => {});
    }
    return buffer;
  }

  sample(url: string, gain: number, rate: number, delaySec: number, durationSec?: number) {
    const start = this.now() + delaySec;
    this.clips.push({ start, stop: durationSec === undefined ? Infinity : start + durationSec, buffer: this.preload(url), gain, rate, loop: false });
  }

  generate(gain: number, duration: number, schedule: (context: BaseAudioContext, output: AudioNode, at: number, gain: number) => void, key?: string) {
    let buffer = key ? this.buffers.get(key) : undefined;
    if (!buffer) {
      const ctx = new OfflineAudioContext(1, Math.ceil(duration * EXPORT_SAMPLE_RATE), EXPORT_SAMPLE_RATE);
      schedule(ctx, ctx.destination, 0, 1);
      buffer = ctx.startRendering();
      if (key) this.buffers.set(key, buffer);
      void buffer.catch(() => {});
    }
    this.clips.push({ start: this.now(), stop: Infinity, buffer, gain, rate: 1, loop: false });
  }

  loadMusic(sources: string[], title: string) {
    const musicKey = JSON.stringify(sources);
    if (this.musicKey !== musicKey || !this.loadingMusic) {
      this.musicKey = musicKey;
      this.loadingMusic = this.decodeMusic(sources, title);
    }
    return this.loadingMusic;
  }

  settle() {
    return this.loadingMusic;
  }

  private async decodeMusic(sources: string[], title: string) {
    let oversized = false;
    for (const source of sources) {
      try {
        const url = new URL(source, location.origin);
        if (url.origin !== location.origin && url.protocol !== 'https:') continue;
        const signal = AbortSignal.any([this.signal, AbortSignal.timeout(15_000)]);
        const response = await fetch(url, { signal, mode: 'cors', credentials: 'omit' });
        if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_MUSIC_BYTES) {
          oversized ||= Number(response.headers.get('content-length')) > MAX_MUSIC_BYTES;
          await response.body?.cancel();
          continue;
        }
        let size = 0;
        const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            size += chunk.byteLength;
            if (size > MAX_MUSIC_BYTES) {
              oversized = true;
              throw new Error('歌曲文件超过 32 MB');
            }
            controller.enqueue(chunk);
          },
        }));
        const decoded = await this.decoder.decodeAudioData(await new Response(stream).arrayBuffer());
        this.signal.throwIfAborted();
        return decoded;
      } catch {
        this.signal.throwIfAborted();
      }
    }
    const reason = oversized ? '在线音源超过单曲 32 MB 的解码限制' : '在线音源无法在浏览器读取或解码';
    throw new Error(`音乐《${title}》${reason}。请检查音源，或把可用音频加入本集素材并用 audio.play 播放。`);
  }

  setMusic(buffer?: AudioBuffer, offset = 0, gain = 0) {
    const start = this.now();
    if (this.music) this.music.stop = start;
    this.music = undefined;
    if (buffer && offset < buffer.duration) {
      this.music = { start, stop: Infinity, buffer: Promise.resolve(buffer), offset, gain, rate: 1, loop: false };
      this.clips.push(this.music);
    }
  }

  async play(id: string, url: string, gain: number, loop: boolean, wait: boolean) {
    this.stop(id);
    const start = this.now();
    const buffer = this.preload(url);
    const clip: Clip = { id, start, stop: Infinity, buffer, gain, rate: 1, loop };
    this.clips.push(clip);
    if (wait && !loop) {
      const { duration } = await buffer;
      if (clip.stop <= this.now()) return;
      await new Promise<void>(resolve => {
        const timer = window.setTimeout(finish, Math.max(0, (start + duration - this.now()) * 1000));
        function finish() { window.clearTimeout(timer); clip.finish = undefined; resolve(); }
        clip.finish = finish;
      });
    }
  }

  stop(id?: string) {
    for (const clip of this.clips) {
      if (clip.id !== undefined && (id === undefined || clip.id === id)) {
        clip.stop = Math.min(clip.stop, this.now());
        clip.finish?.();
      }
    }
  }

  volume(id: string, gain: number, duration: number) {
    const clip = [...this.clips].reverse().find(clip => clip.id === id && clip.stop > this.now());
    if (!clip) throw new Error(`音轨不存在或已结束：${id}`);
    const start = this.now(), from = gainAt(clip, start);
    clip.levels ??= [];
    clip.levels.push({ start, end: start + duration, from, to: gain });
  }

  async mix(startSample: number, endSample: number) {
    const output = this.decoder.createBuffer(2, endSample - startSample, EXPORT_SAMPLE_RATE);
    const next: Clip[] = [];
    for (const clip of this.clips) {
      const first = Math.round(clip.start * EXPORT_SAMPLE_RATE);
      if (first >= endSample) { next.push(clip); continue; }
      const buffer = await clip.buffer;
      const offset = Math.round((clip.offset ?? 0) * EXPORT_SAMPLE_RATE);
      const end = Math.min(Math.round(clip.stop * EXPORT_SAMPLE_RATE), clip.loop ? Infinity : first + Math.ceil((buffer.length - offset) / clip.rate));
      if (end > endSample) next.push(clip);
      for (let channel = 0; channel < 2; channel++) {
        const data = output.getChannelData(channel);
        const source = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
        for (let sample = Math.max(first, startSample); sample < Math.min(end, endSample); sample++) {
          const position = offset + (sample - first) * clip.rate;
          const index = Math.floor(position) % buffer.length;
          const fraction = position % 1;
          const after = source[index + 1] ?? (clip.loop ? source[0] : 0);
          data[sample - startSample] += (source[index] + (after - source[index]) * fraction) * gainAt(clip, sample / EXPORT_SAMPLE_RATE);
        }
      }
    }
    this.clips = next;
    for (const channel of [0, 1]) {
      const data = output.getChannelData(channel);
      let index = 0, muted = false;
      for (let sample = startSample; sample < endSample; sample++) {
        while (index < this.silenceChanges.length && this.silenceChanges[index].at <= sample / EXPORT_SAMPLE_RATE) muted = this.silenceChanges[index++].muted;
        if (muted) data[sample - startSample] = 0;
      }
    }
    return output;
  }
}
