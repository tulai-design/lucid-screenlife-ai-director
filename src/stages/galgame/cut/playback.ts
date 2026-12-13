import type { PlayerAudio } from '../audio';
import { keyIntervalMs } from '../engine/typeset.ts';
import { sampleTimeline, type Timeline } from '../engine/timeline.ts';

export interface Position { cut: Timeline; ms: number; playing: boolean }

/** A seek is silent. Only forward playback consumes sound cues, including the first one at the in point. */
export class Playback {
  private request = 0;
  private origin = 0;
  private beat = -1;
  private sound = 0;
  private typingFrom = 0;
  position: Position;

  constructor(cut: Timeline, private audio: Pick<PlayerAudio, 'sync' | 'pause' | 'type' | 'sound' | 'stop' | 'dispose'>,
    private update: (next: Position) => void) {
    this.position = { cut, ms: 0, playing: false };
  }

  private publish(next: Position) {
    this.position = next;
    this.update(next);
  }

  private render(ms: number) {
    const { cut } = this.position;
    const sample = sampleTimeline(cut, ms);
    if (!sample) {
      this.seek(cut.durationMs, false);
      return;
    }
    if (sample.index !== this.beat) {
      this.audio.sync(sample.frame, false, sample.offsetMs, sample);
      this.beat = sample.index;
    }
    while (this.sound < cut.sounds.length && cut.sounds[this.sound].atMs <= ms) {
      this.audio.sound(cut.sounds[this.sound++].asset);
    }
    // A delayed paint may reveal a whole word. Play only the most recent fresh strike.
    const { frame, offsetMs } = sample;
    const keys = cut.beats[sample.index].keys;
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i];
      if (key.atMs > offsetMs) continue;
      if (frame.time + key.atMs >= this.typingFrom && offsetMs - key.atMs < keyIntervalMs) this.audio.type(key.index);
      break;
    }
    this.typingFrom = ms + 1;
    this.publish({ cut, ms, playing: true });
  }

  private tick = () => {
    const ms = Math.floor(performance.now() - this.origin);
    // Derive time from a monotonic clock even when compositing drops a frame.
    if (ms - this.position.ms >= 32 || ms >= this.position.cut.durationMs) this.render(ms);
    if (this.position.playing) this.request = requestAnimationFrame(this.tick);
  };

  play() {
    if (this.position.playing) return;
    const { cut, ms } = this.position;
    if (ms >= cut.durationMs) return this.seek(0, true);
    this.origin = performance.now() - ms;
    this.audio.pause(false);
    this.render(ms);
    this.request = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.position.playing) return;
    cancelAnimationFrame(this.request);
    this.render(Math.floor(performance.now() - this.origin));
    if (!this.position.playing) return;
    this.audio.pause(true);
    this.publish({ ...this.position, playing: false });
  }

  seek(target: number, play = this.position.playing, cut = this.position.cut) {
    cancelAnimationFrame(this.request);
    if (this.beat !== -1) this.audio.stop();
    this.beat = -1;
    const ms = Math.max(0, Math.min(Math.round(target), cut.durationMs));
    this.typingFrom = ms;
    this.sound = cut.sounds.findIndex(cue => cue.atMs >= ms);
    if (this.sound === -1) this.sound = cut.sounds.length;
    this.publish({ cut, ms, playing: false });
    if (play && ms < cut.durationMs) this.play();
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.audio.dispose();
  }
}
