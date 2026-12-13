import { strikeKey } from './typing';
import type { Direction } from '../engine/protocol';

/** A shared Web Audio bus, allocated only when a scene requests sound design. */
export class AudioRack {
  private context?: AudioContext;
  private input?: GainNode;
  private output?: GainNode;
  private synth?: GainNode;
  private key?: AudioBufferSourceNode;
  private graph: AudioNode[] = [];
  private sources = new Map<HTMLAudioElement, MediaElementAudioSourceNode>();
  private tones: OscillatorNode[] = [];
  private tape?: number;
  private music?: HTMLAudioElement;
  private musicMuted = false;
  private paused = false;
  private effect?: Direction['audio'];

  prepare() {
    if (this.context || !window.AudioContext) return;
    const ctx = this.context = new AudioContext();
    this.input = ctx.createGain(); this.output = ctx.createGain(); this.synth = ctx.createGain();
    this.input.connect(this.output);
    this.synth.connect(this.output); this.output.connect(ctx.destination);
    this.pause(this.paused);
  }
  type(index: number) {
    if (this.context?.state !== 'running' || !this.synth || this.paused) return;
    this.key = strikeKey(this.context, this.synth, index, this.context.currentTime);
  }
  private stopTyping() {
    this.key?.disconnect();
    this.key = undefined;
  }
  connect(audio: HTMLAudioElement) {
    if (!this.input || !this.context || this.sources.has(audio)) return;
    const node = this.context.createMediaElementSource(audio);
    node.connect(this.input); this.sources.set(audio, node);
  }
  release(audio: HTMLAudioElement) {
    this.sources.get(audio)?.disconnect(); this.sources.delete(audio);
  }
  mix(mute: boolean, se: number) {
    if (this.output) this.output.gain.value = mute ? 0 : 1;
    if (this.synth) this.synth.gain.value = se;
    if (this.music && this.musicMuted) this.music.muted = true;
  }
  pause(value: boolean) {
    if (this.paused === value && this.context?.state === (value ? 'suspended' : 'running')) return;
    if (value) this.stopTyping();
    this.paused = value;
    if (this.context && this.context.state !== 'closed') {
      const task = value ? this.context.suspend() : this.context.resume();
      void task.catch(() => {});
    }
  }
  reset() {
    this.stopTyping();
    clearInterval(this.tape);
    if (this.music && this.effect) {
      this.music.playbackRate = 1; this.music.preservesPitch = true;
      if (this.musicMuted) this.music.muted = false;
    }
    this.music = undefined; this.musicMuted = false; this.effect = undefined;
    for (const tone of this.tones) { tone.stop(); tone.disconnect(); }
    this.tones = [];
    this.input?.disconnect();
    for (const node of this.graph) node.disconnect();
    this.graph = [];
    if (this.output) this.input?.connect(this.output);
  }
  dispose() {
    this.reset();
    if (this.context) void this.context.close().catch(() => {});
    this.context = undefined; this.input = this.output = this.synth = undefined;
    this.sources.clear();
  }
  apply(effect: Direction['audio'], music: HTMLAudioElement | undefined, sources: HTMLAudioElement[], instant: boolean, elapsedMs = 0) {
    this.reset(); this.effect = effect;
    if (!effect) return;
    this.music = music;
    if (music && ['tape','slow','stop'].includes(effect)) {
      music.preservesPitch = false;
      if (effect === 'slow') music.playbackRate = .73;
      else if (instant || effect === 'stop' || elapsedMs >= 960) this.musicMuted = music.muted = true;
      else {
        music.playbackRate = 1 - .045 * Math.floor(elapsedMs / 60);
        this.tape = window.setInterval(() => {
          if (this.paused) return;
          music.playbackRate = Math.max(.3, music.playbackRate - .045);
          if (music.playbackRate <= .3) { this.musicMuted = music.muted = true; clearInterval(this.tape); }
        }, 60);
      }
      return;
    }
    this.prepare();
    if (!this.context) return;
    const ctx = this.context, input = this.input!, output = this.output!, now = ctx.currentTime;
    this.pause(false);
    for (const source of sources) this.connect(source);
    input.disconnect();
    connectEffect(ctx, effect, input, output, this.synth!, now, elapsedMs, instant, this.graph, this.tones);
  }
}

/** Playback and the offline mix use the same nodes, envelopes and impulse response. */
export function connectEffect(ctx: BaseAudioContext, effect: Direction['audio'], input: GainNode, output: GainNode,
  synth: GainNode, now: number, elapsedMs: number, instant = false, graph: AudioNode[] = [], tones: OscillatorNode[] = []) {
  if (effect === 'lowpass' || effect === 'radio') {
    const filter = ctx.createBiquadFilter();
    filter.type = effect === 'radio' ? 'bandpass' : 'lowpass'; filter.frequency.value = effect === 'radio' ? 1450 : 380;
    filter.Q.value = effect === 'radio' ? 1.35 : .65;
    input.connect(filter); graph.push(filter);
    if (effect === 'radio') {
      const shape = ctx.createWaveShaper();
      shape.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i-128)/40)*.68);
      filter.connect(shape).connect(output); graph.push(shape);
    } else filter.connect(output);
  } else if (effect === 'pan') {
    const pan = ctx.createStereoPanner();
    const t = elapsedMs / 1000;
    pan.pan.setValueAtTime(t < 1.8 ? -.95 + 1.9*t/1.8 : Math.max(0, .95*(3.3-t)/1.5), now);
    if (t < 1.8) pan.pan.linearRampToValueAtTime(.95, now+1.8-t);
    if (t < 3.3) pan.pan.linearRampToValueAtTime(0, now+3.3-t);
    input.connect(pan).connect(output); graph.push(pan);
  } else {
    input.connect(output);
    if (effect === 'echo') {
      for (let i=1;i<=3;i++) {
        const delay = ctx.createDelay(2), gain = ctx.createGain();
        delay.delayTime.value = .32 * i; gain.gain.value = .52 ** i;
        input.connect(delay).connect(gain).connect(output); graph.push(delay,gain);
      }
    } else if (effect === 'hall') {
      const reverb = ctx.createConvolver(), gain = ctx.createGain(); gain.gain.value = .48;
      const tail = ctx.createBuffer(2, Math.floor(ctx.sampleRate*1.7),ctx.sampleRate);
      let seed = 281;
      for (let n=0;n<2;n++) {
        const data = tail.getChannelData(n);
        for (let i=0;i<data.length;i++) {
          seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
          data[i] = (seed/2147483648-1)*(1-i/data.length)**3;
        }
      }
      reverb.buffer = tail; input.connect(reverb).connect(gain).connect(output); graph.push(reverb,gain);
    } else if (!instant && (effect === 'heartbeat' || effect === 'ringing')) {
      const pulse = (offset: number, hz: number, volume: number, duration: number) => {
        offset -= elapsedMs / 1000;
        if (offset < 0) return;
        const tone = ctx.createOscillator(), gain = ctx.createGain(), start = now+offset;
        tone.frequency.value = hz; gain.gain.setValueAtTime(0,start).linearRampToValueAtTime(volume,start+.025)
          .exponentialRampToValueAtTime(.0001,start+duration);
        tone.connect(gain).connect(synth); tone.start(start); tone.stop(start+duration);
        tones.push(tone); graph.push(gain);
      };
      if (effect === 'ringing') pulse(0,2100,.038,2.1);
      else for (let i=0;i<5;i++) {
        const beat = .83*i-.042*i*i;
        pulse(beat,73,.19+.045*i,.28); pulse(beat+.19,56,.15+.035*i,.24);
      }
    }
  }
}
