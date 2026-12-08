// Authentic Windows XP & QQ 2008 synthesized sound effects via Web Audio API

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private captureDest: MediaStreamAudioDestinationNode | null = null;
  public volume = 0.7;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || this.volume <= 0) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOut(ctx: AudioContext): AudioNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  /** Returns a MediaStream containing all synthesized Windows 7 & QQ 2010 audio for video recording */
  public getCaptureStream(): MediaStream | null {
    const ctx = this.getCtx();
    if (!ctx) return null;
    const out = this.getOut(ctx);
    if (!this.captureDest && typeof ctx.createMediaStreamDestination === 'function') {
      this.captureDest = ctx.createMediaStreamDestination();
      out.connect(this.captureDest);
    }
    return this.captureDest ? this.captureDest.stream : null;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.25,
    attack = 0.015,
    detune = 0
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (detune) osc.detune.setValueAtTime(detune, now);

    const effectivePeak = gainPeak * this.volume;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(effectivePeak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.getOut(ctx));

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // Iconic Windows XP Startup chime (Eb major warm electric piano arpeggio: Eb5 - Bb4 - Ab4 - Eb5 - Bb5)
  public playXpStartup() {
    const ctx = this.getCtx();
    if (!ctx) return;
    // Notes approximate Brian Eno / Bill Brown XP Startup chord progression
    const notes: Array<[number, number, number, number]> = [
      [622.25, 0.0, 0.55, 0.16],  // Eb5
      [311.13, 0.0, 0.9, 0.12],   // Eb4 warm pad
      [466.16, 0.22, 0.5, 0.15],  // Bb4
      [415.30, 0.45, 0.65, 0.16], // Ab4
      [622.25, 0.72, 0.85, 0.18], // Eb5
      [932.33, 0.72, 1.35, 0.13], // Bb5 shimmer
      [311.13, 0.72, 1.4, 0.14],  // Eb4 resolve
      [392.00, 0.74, 1.35, 0.10], // G4 major warmth
    ];
    for (const [f, t, d, g] of notes) {
      this.playTone(f, t, d, 'triangle', g, 0.02);
      this.playTone(f * 2, t, d * 0.7, 'sine', g * 0.28, 0.02);
    }
  }

  // Iconic Windows XP Shutdown descending chime (Ab5 - Eb5 - Bb4 - Ab4)
  public playXpShutdown() {
    const notes: Array<[number, number, number, number]> = [
      [830.61, 0.0, 0.45, 0.15],  // Ab5
      [622.25, 0.25, 0.45, 0.15], // Eb5
      [466.16, 0.50, 0.55, 0.15], // Bb4
      [415.30, 0.75, 1.0, 0.17],  // Ab4
      [207.65, 0.75, 1.05, 0.12], // Ab3
    ];
    for (const [f, t, d, g] of notes) {
      this.playTone(f, t, d, 'triangle', g, 0.02);
      this.playTone(f * 2, t, d * 0.5, 'sine', g * 0.22, 0.02);
    }
  }

  // Windows XP Ding / Default Beep
  public playXpDing() {
    this.playTone(880, 0, 0.35, 'sine', 0.18, 0.005);
    this.playTone(1760, 0, 0.25, 'sine', 0.08, 0.005);
  }

  // Windows XP Error (Critical Stop chord)
  public playXpError() {
    this.playTone(196, 0, 0.28, 'sawtooth', 0.12, 0.005);
    this.playTone(233.08, 0, 0.28, 'triangle', 0.15, 0.005);
    this.playTone(146.83, 0.04, 0.32, 'triangle', 0.14, 0.005);
  }

  // Windows XP Balloon Popup
  public playXpBalloon() {
    this.playTone(587.33, 0, 0.12, 'sine', 0.12, 0.005);
    this.playTone(880, 0.07, 0.18, 'sine', 0.12, 0.005);
  }

  // Windows XP Recycle Bin paper crumple
  public playXpRecycle() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const bufferSize = ctx.sampleRate * 0.28;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI) * (Math.random() > 0.4 ? 1 : 0.3);
      data[i] = (Math.random() * 2 - 1) * env * 0.35;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = ctx.createGain();
    gain.gain.value = 0.35 * this.volume;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOut(ctx));
    noise.start();
  }

  // Subtle tactile 2010 membrane/mechanical keyboard tap for ghost typing
  public playKeystroke(isSpaceOrEnter = false) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * 0.022);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.25));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isSpaceOrEnter ? 920 : 1850 + Math.random() * 550;
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.value = (isSpaceOrEnter ? 0.11 : 0.075) * this.volume;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOut(ctx));
    src.start();
  }

  // Crisp subtle desktop mouse micro-switch click
  public playMouseClick() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * 0.014);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.18));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2200;
    const gain = ctx.createGain();
    gain.gain.value = 0.09 * this.volume;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOut(ctx));
    src.start();
  }

  // ICONIC QQ 2008 "滴滴滴滴" (didi-didi) classic message sound!
  public playQQMessage() {
    // Authentic rapid high-pitched dual-pulse "di-di-di-di" (~1050Hz & ~1380Hz crisp square/sine blend)
    const pulses = [
      { t: 0.0, f: 1120, d: 0.055 },
      { t: 0.075, f: 1420, d: 0.055 },
      { t: 0.155, f: 1120, d: 0.055 },
      { t: 0.23, f: 1420, d: 0.075 },
    ];
    for (const p of pulses) {
      this.playTone(p.f, p.t, p.d, 'sine', 0.22, 0.004);
      this.playTone(p.f * 2, p.t, p.d * 0.8, 'triangle', 0.07, 0.004);
    }
  }

  // ICONIC QQ 2008 Friend Online "敲门声" (Knock-knock-knock!)
  public playQQOnlineKnock() {
    const knocks = [0.0, 0.11, 0.23];
    for (const t of knocks) {
      this.playTone(220, t, 0.055, 'triangle', 0.24, 0.003);
      this.playTone(480, t, 0.035, 'sine', 0.15, 0.002);
    }
  }

  // ICONIC QQ 2008 Login Success cheerful chime
  public playQQLogin() {
    const notes: Array<[number, number, number]> = [
      [523.25, 0.0, 0.12],  // C5
      [659.25, 0.09, 0.12], // E5
      [783.99, 0.18, 0.14], // G5
      [1046.5, 0.28, 0.30], // C6
    ];
    for (const [f, t, d] of notes) {
      this.playTone(f, t, d, 'triangle', 0.18, 0.008);
      this.playTone(f * 2, t, d * 0.6, 'sine', 0.06, 0.008);
    }
  }

  // ICONIC QQ 2008 Window Nudge (窗口抖动) sound!
  public playQQNudge() {
    const ctx = this.getCtx();
    if (!ctx) return;
    for (let i = 0; i < 6; i++) {
      this.playTone(180 + (i % 2) * 90, i * 0.055, 0.05, 'sawtooth', 0.12, 0.002);
      this.playTone(640 - i * 40, i * 0.055, 0.045, 'triangle', 0.10, 0.002);
    }
  }

  // Classic QQ System notification (short double chime)
  public playQQSystem() {
    this.playTone(880, 0, 0.09, 'sine', 0.14, 0.005);
    this.playTone(1174.66, 0.1, 0.16, 'sine', 0.14, 0.005);
  }
}

export const soundEngine = new SoundEngine();
