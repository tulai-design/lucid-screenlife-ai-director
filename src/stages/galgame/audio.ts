import { AudioRack } from './effects/AudioRack';
import type { Frame, Loop } from './engine/run.ts';
import { defaults, type Preferences } from './progress.ts';

export const voiceDucking = .42;

/** Each active player owns its media. Sampling a still frame never starts audio. */
export class PlayerAudio {
  private rack = new AudioRack();
  private loops = new Map<Loop, { asset: string; since: number; audio: HTMLAudioElement }>();
  private effects = new Set<HTMLAudioElement>();
  private voice?: HTMLAudioElement;
  private settings = defaults;
  private paused = false;
  private reading?: SpeechSynthesisUtterance;

  constructor(private resolve: (asset: string) => string, private warn: (message: string) => void) {}

  get speaking() { return !!this.voice || !!this.reading; }
  configure(settings: Preferences) {
    if (settings.typingSound && !this.settings.typingSound) {
      try { this.rack.prepare(); } catch { this.warn('当前环境无法播放打字音'); }
    }
    this.settings = settings;
    for (const [track, { audio }] of this.loops) this.mix(audio, track);
    for (const audio of this.effects) this.mix(audio, 'se');
    if (this.voice) this.mix(this.voice, 'voice');
    this.rack.mix(settings.mute, settings.se);
    if (this.reading && (settings.mute || !settings.narrate || !settings.voice)) this.stopVoice();
  }
  private mix(audio: HTMLAudioElement, track: Loop | 'voice' | 'se') {
    audio.muted = this.settings.mute;
    audio.volume = this.settings[track] * (track === 'bgm' && this.speaking ? voiceDucking : 1);
  }
  private play(audio: HTMLAudioElement) {
    audio.play().catch(error => {
      if (error.name === 'AbortError') return;
      this.effects.delete(audio);
      this.rack.release(audio);
      if (this.voice === audio) this.stopVoice();
      this.warn('音频暂时无法播放，可继续阅读');
    });
  }
  pause(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    this.rack.pause(paused);
    const sources = [...this.effects, ...Array.from(this.loops.values(), item => item.audio)];
    if (this.voice) sources.push(this.voice);
    for (const audio of sources) {
      if (paused) audio.pause();
      else if (!audio.ended) this.play(audio);
    }
    if (this.reading) {
      if (paused) speechSynthesis.pause();
      else speechSynthesis.resume();
    }
  }
  private start(asset: string, track: Loop | 'voice' | 'se', offset?: number) {
    const audio = new Audio(this.resolve(asset));
    this.mix(audio, track);
    if (offset !== undefined) {
      audio.loop = track === 'bgm' || track === 'bgs';
      if (offset > 0) audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = audio.loop ? (offset / 1000) % audio.duration : Math.min(offset / 1000, audio.duration);
        }
      };
    }
    try { this.rack.connect(audio); } catch { this.warn('当前环境无法应用音频特效'); }
    this.play(audio);
    return audio;
  }
  private release(audio: HTMLAudioElement) {
    this.rack.release(audio);
    audio.onloadedmetadata = audio.onended = audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  private stopVoice() {
    if (this.voice) this.release(this.voice);
    this.voice = undefined;
    if (this.reading) {
      this.reading = undefined;
      speechSynthesis.cancel();
      if (speechSynthesis.paused) speechSynthesis.resume();
    }
    for (const [track, { audio }] of this.loops) this.mix(audio, track);
  }
  dispose() { this.stop(); this.rack.dispose(); }
  stop() {
    this.rack.reset();
    this.paused = false;
    for (const { audio } of this.loops.values()) this.release(audio);
    for (const audio of this.effects) this.release(audio);
    this.loops.clear();
    this.effects.clear();
    this.stopVoice();
  }
  speak(frame: Frame, offset = 0) {
    this.stopVoice();
    const { prompt } = frame;
    if (prompt.kind !== 'say') return;
    if (prompt.voice) {
      const voice = this.voice = this.start(prompt.voice, 'voice', offset);
      voice.onended = voice.onerror = () => { if (this.voice === voice) this.stopVoice(); };
    } else if (this.settings.narrate && !this.settings.mute && this.settings.voice) {
      const voice = window.speechSynthesis?.getVoices().find(item => item.localService && /^zh[-_]CN/i.test(item.lang));
      if (!voice) { this.warn('未找到本机普通话语音'); return; }
      const line = this.reading = new SpeechSynthesisUtterance(prompt.text);
      line.voice = voice;
      line.lang = voice.lang;
      line.volume = this.settings.voice;
      line.rate = .94;
      line.onend = line.onerror = () => {
        if (this.reading !== line) return;
        this.reading = undefined;
        this.configure(this.settings);
      };
      speechSynthesis.speak(line);
    }
    this.configure(this.settings);
  }
  type(index: number) {
    if (!this.settings.mute && this.settings.se) this.rack.type(index);
  }
  sound(asset: string) {
    const audio = this.start(asset, 'se');
    this.effects.add(audio);
    audio.onended = () => { this.effects.delete(audio); this.rack.release(audio); };
  }
  sync(frame: Frame, restoring = false, elapsed = 0, cut?: { voiceOffsetMs?: number; typingSound?: boolean }) {
    if (restoring) this.stop();
    this.rack.pause(false);
    for (const track of ['bgm', 'bgs'] as const) {
      const current = this.loops.get(track), next = frame.world.loops[track];
      if (current?.asset === next?.asset && current?.since === next?.since) {
        // A preceding tape stop or slow motion may have shifted the music off the cut clock.
        if (cut && current && current.audio.playbackRate !== 1 && current.audio.duration > 0) {
          current.audio.currentTime = ((frame.time + elapsed - current.since) / 1000) % current.audio.duration;
        }
        continue;
      }
      if (current) this.release(current.audio);
      this.loops.delete(track);
      if (next) this.loops.set(track, { ...next, audio: this.start(next.asset, track, frame.time + elapsed - next.since) });
    }
    try {
      const { prompt } = frame;
      if (cut?.typingSound) this.rack.prepare();
      const effect = prompt.kind === 'say' ? prompt.direction?.audio : prompt.kind === 'choice' && prompt.timer ? 'heartbeat' : undefined;
      this.rack.apply(effect,
        this.loops.get('bgm')?.audio, [...Array.from(this.loops.values(), track => track.audio), ...this.effects], restoring && !cut, cut ? elapsed : 0);
    } catch { this.rack.reset(); this.warn('当前环境无法应用音频特效'); }
    this.configure(this.settings);
    if (cut) {
      if (cut.voiceOffsetMs !== undefined) this.speak(frame, cut.voiceOffsetMs);
      else this.stopVoice();
      return;
    }
    if (restoring) return;
    for (const asset of frame.sounds) this.sound(asset);
    this.speak(frame);
  }
}
