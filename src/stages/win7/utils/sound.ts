import type { StageAudioState } from '../../../director/stageEvidence';
import type { OfflineSoundSink } from '../../../director/offlineStageAudio';
// Authentic Windows 7, QQ 2010 & Mechanical Keyboard/Mouse Foley Audio Engine
// Plays real PCM WAV / MP3 samples via Web Audio API AudioBuffers with capture stream fan-out.

import { SOUND_URLS, type SoundKey } from '../director/soundCatalog';
export type { SoundKey } from '../director/soundCatalog';

export interface PlaybackObservation { source: string; triggerId?: string; triggerAt: number | null; startAt: number | null; running: boolean }
class SoundEngine {
  public offlineSink?: OfflineSoundSink;
  private evidenceTrigger: { id: string; at: number } | null | undefined;
  public withEvidenceTrigger<T>(at: { id: string; at: number } | null, run: () => T): T { const previous = this.evidenceTrigger; this.evidenceTrigger = at; try { return run(); } finally { this.evidenceTrigger = previous; } }
  private observers = new Set<(event: PlaybackObservation) => void>();
  public observePlayback(listener: (event: PlaybackObservation) => void) { this.observers.add(listener); return () => { this.observers.delete(listener); }; }
  private reportPlayback(event: PlaybackObservation) { for (const listener of this.observers) listener(this.sceneSilent ? { ...event, running: false, startAt: null } : event); }
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bufferCache = new Map<SoundKey, AudioBuffer>();
  private loadingPromises = new Map<SoundKey, Promise<AudioBuffer | null>>();
  private customUrlCache = new Map<string, AudioBuffer>();
  private activeCustomTracks = new Map<string, AudioBufferSourceNode>();
  private customGains = new Map<string, GainNode>();
  private trackLoads = new Map<string, object>();
  private storyTracks = new Map<string, StageAudioState>();
  // Validation decodes without creating a playing source or firing onended.
  private validationRemaining = new Map<string, number>();
  public advanceValidation(elapsedMs: number) {
    for (const [id, remaining] of this.validationRemaining) {
      if (elapsedMs < remaining) this.validationRemaining.set(id, remaining - elapsedMs);
      else this.stopCustomUrl(id);
    }
  }
  public getStoryTracks() { return [...this.storyTracks.values()].map(track => ({ ...track,
    volume: this.customGains.has(track.trackId) && this.volume > 0 ? Math.max(0, Math.min(1, this.customGains.get(track.trackId)!.gain.value / this.volume)) : track.volume,
  })); }
  private corePreload?: Promise<unknown>;
  private playbackPaused = false;
  private lastKeyIdx = -1;

  public volume = 0.78;
  public muted = false;
  private muteOutput = false;
  private sceneSilent = false;
  private outputListeners = new Set<() => void>();
  public onOutputChange(listener: () => void) { this.outputListeners.add(listener); return () => { this.outputListeners.delete(listener); }; }
  public get sceneMuted() { return this.sceneSilent; }
  public setSceneMuted(muted: boolean) {
    this.sceneSilent = muted;
    this.offlineSink?.silence(muted);
    this.updateOutput();
  }
  private updateOutput() {
    if (this.masterGain) this.masterGain.gain.value = this.outputMuted ? 0 : 1;
    for (const listener of this.outputListeners) listener();
  }

  // Keep the audio graph running for timing evidence while silencing its speaker output.
  public get outputMuted() { return this.muteOutput || this.sceneSilent; }
  public set outputMuted(muted: boolean) {
    this.muteOutput = muted;
    this.updateOutput();
  }

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.getOut(this.ctx);
      }
    }
    if (!this.playbackPaused && this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.corePreload) this.corePreload = Promise.resolve().then(() => this.preloadCore());
    return this.ctx;
  }

  public enablePlayback() { this.getCtx(); }

  public async preparePlayback() {
    this.enablePlayback();
    await this.corePreload;
  }

  public setPlaybackPaused(paused: boolean) {
    this.playbackPaused = paused;
    if (!this.ctx) return;
    const change = paused ? this.ctx.suspend() : this.ctx.resume();
    void change.catch(() => {});
  }

  private getOut(ctx: AudioContext): AudioNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.outputMuted ? 0 : 1;
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  /** Preload high-frequency foley & QQ/Win7 sounds so playback has 0ms latency */
  private preloadCore() {
    const eagerKeys: SoundKey[] = [
      'win7-startup',
      'win7-logon',
      'win7-ding',
      'win7-balloon',
      'win7-error',
      'win7-recycle',
      'qq-msg',
      'qq-online',
      'qq-system',
      'key-1',
      'key-2',
      'key-3',
      'key-4',
      'key-5',
      'key-space',
      'key-enter',
      'key-backspace',
      'mouse-down',
      'mouse-up',
    ];
    return Promise.all(eagerKeys.map(key => this.loadBuffer(key)));
  }

  private async loadBuffer(key: SoundKey): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(key);
    if (cached) return cached;
    const inflight = this.loadingPromises.get(key);
    if (inflight) return inflight;

    const ctx = this.getCtx();
    if (!ctx) return null;

    const p = fetch(SOUND_URLS[key])
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((ab) => ctx.decodeAudioData(ab))
      .then((decoded) => {
        this.bufferCache.set(key, decoded);
        this.loadingPromises.delete(key);
        return decoded;
      })
      .catch(() => {
        this.loadingPromises.delete(key);
        return null;
      });

    this.loadingPromises.set(key, p);
    return p;
  }

  /** Returns the shared AudioContext & master output node so embedded apps (like QQMusic) mix into video capture */
  public getAudioRouting(): { ctx: AudioContext; out: AudioNode } | null {
    const ctx = this.getCtx();
    if (!ctx) return null;
    return { ctx, out: this.getOut(ctx) };
  }

  /** Returns a MediaStream containing all played Windows 7, QQ 2010 & foley audio for video capture */
  /** Play any real audio sample by key with optional gain, pitch rate, delay & max duration */
  public playSample(
    key: SoundKey,
    opts?: { gain?: number; rate?: number; delaySec?: number; durationSec?: number }
  ) {
    if (this.offlineSink) {
      if (!this.muted && this.volume > 0) this.offlineSink.sample(SOUND_URLS[key], (opts?.gain ?? 0.9) * this.volume, opts?.rate ?? 1, opts?.delaySec ?? 0, opts?.durationSec);
      return;
    }
    const triggerAt = this.evidenceTrigger === undefined ? performance.now() : this.evidenceTrigger?.at ?? null;
    const triggerId = this.evidenceTrigger?.id;
    if (this.muted || this.volume <= 0) { this.reportPlayback({ source: key, triggerId, triggerAt, startAt: null, running: false }); return; }
    const ctx = this.getCtx();
    if (!ctx) { this.reportPlayback({ source: key, triggerId, triggerAt, startAt: null, running: false }); return; }

    const trigger = (buf: AudioBuffer | null) => {
      if (!buf || this.muted || this.volume <= 0) { this.reportPlayback({ source: key, triggerId, triggerAt, startAt: null, running: false }); return; }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (opts?.rate) src.playbackRate.value = opts.rate;

      const gainNode = ctx.createGain();
      gainNode.gain.value = (opts?.gain ?? 0.9) * this.volume;

      src.connect(gainNode);
      gainNode.connect(this.getOut(ctx));

      const when = ctx.currentTime + (opts?.delaySec ?? 0);
      this.reportPlayback({ source: key, triggerId, triggerAt, startAt: ctx.state === 'running' && (opts?.gain ?? .9) > 0 ? performance.now() + (opts?.delaySec ?? 0) * 1000 : null, running: ctx.state === 'running' && (opts?.gain ?? .9) > 0 });
      if (opts?.durationSec) {
        src.start(when, 0, opts.durationSec);
      } else {
        src.start(when);
      }
    };

    const cached = this.bufferCache.get(key);
    if (cached) {
      trigger(cached);
    } else {
      void this.loadBuffer(key).then(trigger);
    }
  }

  // ==================== AUTHENTIC WINDOWS 7 SYSTEM SOUNDS ====================
  public playXpStartup() {
    this.playSample('win7-startup', { gain: 0.95 });
  }

  public playWin7Logon() {
    this.playSample('win7-logon', { gain: 0.9 });
  }

  public playWin7Logoff() {
    this.playSample('win7-logoff', { gain: 0.9 });
  }

  public playXpShutdown() {
    this.playSample('win7-shutdown', { gain: 0.95 });
  }

  public playXpDing() {
    this.playSample('win7-ding', { gain: 0.85 });
  }

  public playXpError() {
    this.playSample('win7-error', { gain: 0.9 });
  }

  public playWin7CriticalStop() {
    this.playSample('win7-critical', { gain: 0.9 });
  }

  public playWin7Exclamation() {
    this.playSample('win7-exclamation', { gain: 0.9 });
  }

  public playXpBalloon() {
    this.playSample('win7-balloon', { gain: 0.85 });
  }

  public playWin7Notify() {
    this.playSample('win7-notify', { gain: 0.85 });
  }

  public playXpRecycle() {
    this.playSample('win7-recycle', { gain: 0.9 });
  }

  public playWin7NavStart() {
    this.playSample('win7-nav', { gain: 0.65 });
  }

  public playWin7HwInsert() {
    this.playSample('win7-hw-insert', { gain: 0.85 });
  }

  public playWin7HwRemove() {
    this.playSample('win7-hw-remove', { gain: 0.85 });
  }

  // ==================== AUTHENTIC QQ 2010 SOUNDS ====================
  public playQQMessage() {
    this.playSample('qq-msg', { gain: 0.95 });
  }

  public playQQOnlineKnock() {
    this.playSample('qq-online', { gain: 0.95 });
  }

  public playQQLogin() {
    this.playSample('qq-online', { gain: 0.42, rate: 1.08 });
  }

  public playQQNudge() {
    // Gentle, authentic QQ 2010 subtle vibration/rattle buzz (no harsh cough!)
    if (this.muted || this.volume <= 0) return;
    if (this.offlineSink) {
      this.offlineSink.generate(this.volume, .32, this.scheduleQQNudge, 'qq-nudge');
      return;
    }
    const ctx = this.getCtx();
    if (!ctx) return;
    this.scheduleQQNudge(ctx, this.getOut(ctx), ctx.currentTime, this.volume);
  }

  private scheduleQQNudge(ctx: BaseAudioContext, out: AudioNode, now: number, volume: number) {
    const pulses = [0, 0.065, 0.13, 0.195, 0.26];
    pulses.forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx % 2 === 0 ? 155 : 132, now + offset);
      osc.frequency.exponentialRampToValueAtTime(92, now + offset + 0.045);

      const peak = 0.14 * volume * (1 - idx * 0.12);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(peak, now + offset + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.05);

      osc.connect(gain);
      gain.connect(out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.055);
    });
  }

  public playQQSystem() {
    this.playSample('qq-system', { gain: 0.55 });
  }

  // ==================== REAL MECHANICAL KEYBOARD & MOUSE FOLEY ====================
  public playKeystroke(kind: 'key' | 'space' | 'enter' | 'backspace' | boolean = 'key') {
    const resolved: 'key' | 'space' | 'enter' | 'backspace' =
      typeof kind === 'boolean' ? (kind ? 'space' : 'key') : kind;

    const pitchJitter = 0.96 + Math.random() * 0.08;
    const gainJitter = 0.52 + Math.random() * 0.14;

    if (resolved === 'space') {
      this.playSample('key-space', { gain: gainJitter * 1.1, rate: pitchJitter });
      return;
    }
    if (resolved === 'enter') {
      this.playSample('key-enter', { gain: gainJitter * 1.15, rate: pitchJitter });
      return;
    }
    if (resolved === 'backspace') {
      this.playSample('key-backspace', { gain: gainJitter * 1.05, rate: pitchJitter });
      return;
    }

    const keys: SoundKey[] = ['key-1', 'key-2', 'key-3', 'key-4', 'key-5'];
    let idx = Math.floor(Math.random() * keys.length);
    if (idx === this.lastKeyIdx) idx = (idx + 1) % keys.length;
    this.lastKeyIdx = idx;
    this.playSample(keys[idx], { gain: gainJitter, rate: pitchJitter });
  }

  public playMouseClick() {
    const rate = 0.97 + Math.random() * 0.06;
    this.playSample('mouse-down', { gain: 0.62, rate });
    this.playSample('mouse-up', { gain: 0.45, rate, delaySec: 0.065 });
  }

  // ==================== CUSTOM STORY AUDIO TRACKS (BGM / VOICEOVER) ====================
  public async playCustomUrl(
    url: string,
    opts?: { id?: string; volume?: number; loop?: boolean; wait?: boolean; validation?: boolean; logicalTimeMs?: number }
  ): Promise<void> {
    if (this.offlineSink) {
      await this.offlineSink.play(opts?.id || url, url, (opts?.volume ?? .85) * this.volume, Boolean(opts?.loop), Boolean(opts?.wait));
      return;
    }
    const triggerAt = this.evidenceTrigger === undefined ? performance.now() : this.evidenceTrigger?.at ?? null;
    const triggerId = this.evidenceTrigger?.id;
    const fail = () => this.reportPlayback({ source: url, triggerId, triggerAt, startAt: null, running: false });
    const trackId = opts?.id || url;
    this.stopCustomUrl(trackId);
    const load = {};
    this.trackLoads.set(trackId, load);
    const metadata: StageAudioState = { trackId, sourceRef: url, volume: opts?.volume ?? .85, loop: Boolean(opts?.loop), startedAtMs: opts?.logicalTimeMs ?? 0, mode: opts?.validation ? 'validation_silent' : 'audible' };
    if (!opts?.validation && (this.muted || this.volume <= 0)) { fail(); return; }
    const ctx = this.getCtx();
    if (!ctx) { if (opts?.validation) throw new Error('无法初始化音频解码'); fail(); return; }

    let buf = this.customUrlCache.get(url);
    if (!buf) {
      try {
        const res = await fetch(url);
        if (!res.ok) { if (opts?.validation) throw new Error('音频素材读取失败'); fail(); return; }
        const ab = await res.arrayBuffer();
        buf = await ctx.decodeAudioData(ab);
        this.customUrlCache.set(url, buf);
      } catch {
        if (opts?.validation) throw new Error('音频素材无法解码');
        fail(); return;
      }
    }

    if (this.trackLoads.get(trackId) !== load) return;
    this.trackLoads.delete(trackId);
    if (opts?.validation) {
      if (!opts.wait) {
        this.storyTracks.set(trackId, metadata);
        if (!opts.loop) this.validationRemaining.set(trackId, Math.ceil(buf.duration * 1000));
      }
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = Boolean(opts?.loop);

    const gainNode = ctx.createGain();
    gainNode.gain.value = (opts?.volume ?? 0.85) * this.volume;

    src.connect(gainNode);
    gainNode.connect(this.getOut(ctx));
    this.activeCustomTracks.set(trackId, src);
    this.customGains.set(trackId, gainNode);
    this.storyTracks.set(trackId, metadata);

    const done = new Promise<void>((resolve) => {
      src.onended = () => {
        if (this.activeCustomTracks.get(trackId) === src) {
          this.activeCustomTracks.delete(trackId);
          this.storyTracks.delete(trackId);
          this.customGains.delete(trackId);
        }
        src.disconnect(); gainNode.disconnect();
        resolve();
      };
    });

    this.reportPlayback({ source: url, triggerId, triggerAt, startAt: ctx.state === 'running' && (opts?.volume ?? .85) > 0 ? performance.now() : null, running: ctx.state === 'running' && (opts?.volume ?? .85) > 0 });
    src.start();
    if (opts?.wait && !src.loop) {
      await done;
    }
  }

  public stopCustomUrl(id?: string) {
    this.offlineSink?.stop(id);
    if (id) { this.trackLoads.delete(id); this.customGains.delete(id); }
    else { this.trackLoads.clear(); this.customGains.clear(); }
    if (id) { this.storyTracks.delete(id); this.validationRemaining.delete(id); }
    else { this.storyTracks.clear(); this.validationRemaining.clear(); }
    if (id) {
      const node = this.activeCustomTracks.get(id);
      if (node) {
        try { node.stop(); } catch { /* ignore */ }
        this.activeCustomTracks.delete(id);
      }
      return;
    }
    this.activeCustomTracks.forEach((node) => {
      try { node.stop(); } catch { /* ignore */ }
    });
    this.activeCustomTracks.clear();
  }

  public setTrackVolume(id: string, volume: number, durationMs = 0) {
    if (this.offlineSink) { this.offlineSink.volume(id, volume * this.volume, durationMs / 1000); return; }
    const metadata = this.storyTracks.get(id);
    if (!metadata) throw new Error(`音轨不存在或已结束：${id}`);
    this.storyTracks.set(id, { ...metadata, volume });
    const node = this.customGains.get(id), context = this.ctx;
    if (!node || !context) return;
    node.gain.cancelAndHoldAtTime(context.currentTime);
    if (durationMs) node.gain.linearRampToValueAtTime(volume * this.volume, context.currentTime + durationMs / 1000);
    else node.gain.setValueAtTime(volume * this.volume, context.currentTime);
  }
}

export const soundEngine = new SoundEngine();
