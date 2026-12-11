import type { OfflineSoundSink } from '../utils/sound';

export const EXPORT_SAMPLE_RATE = 48_000;

type Clip = { start: number; stop: number; buffer: Promise<AudioBuffer>; gain: number; rate: number; loop: boolean; id?: string; finish?: () => void };

export class OfflineStageAudio implements OfflineSoundSink {
  private readonly decoder = new OfflineAudioContext(2, 1, EXPORT_SAMPLE_RATE);
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private clips: Clip[] = [];
  unsupportedFeature?: string;

  constructor(private readonly now: () => number, private readonly signal: AbortSignal) {}

  unsupported(feature: string) { this.unsupportedFeature ??= feature; }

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

  async mix(startSample: number, endSample: number) {
    const output = this.decoder.createBuffer(2, endSample - startSample, EXPORT_SAMPLE_RATE);
    const next: Clip[] = [];
    for (const clip of this.clips) {
      const first = Math.round(clip.start * EXPORT_SAMPLE_RATE);
      if (first >= endSample) { next.push(clip); continue; }
      const buffer = await clip.buffer;
      const end = Math.min(Math.round(clip.stop * EXPORT_SAMPLE_RATE), clip.loop ? Infinity : first + Math.ceil(buffer.length / clip.rate));
      if (end > endSample) next.push(clip);
      for (let channel = 0; channel < 2; channel++) {
        const data = output.getChannelData(channel);
        const source = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
        for (let sample = Math.max(first, startSample); sample < Math.min(end, endSample); sample++) {
          const position = (sample - first) * clip.rate;
          const index = Math.floor(position) % buffer.length;
          const fraction = position % 1;
          const after = source[index + 1] ?? (clip.loop ? source[0] : 0);
          data[sample - startSample] += (source[index] + (after - source[index]) * fraction) * clip.gain;
        }
      }
    }
    this.clips = next;
    return output;
  }
}
