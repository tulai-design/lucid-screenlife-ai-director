import { soundEngine } from '../utils/sound';
import type { DirectorStep } from './types';

type VideoStep = Extract<DirectorStep, { op: 'video.play' }>;
type VideoTrack = { element: HTMLVideoElement; abort: AbortController; finish?: () => void; disconnect?: () => void; paused: boolean; error?: string };
export class StageVideo {
  private tracks = new Map<string, VideoTrack>();
  constructor(private root: () => HTMLElement | null) {}

  async play(step: VideoStep, src: string, validation: boolean, parentSignal: AbortSignal) {
    this.stop(step.id);
    const root = this.root();
    if (!root) throw new Error('舞台尚未就绪');
    const element = document.createElement('video');
    element.dataset.directorId = 'video:' + step.id;
    element.dataset.directorVideo = step.id;
    element.dataset.directorVideoStart = String(performance.now());
    element.playsInline = true;
    element.preload = 'auto';
    element.crossOrigin = 'anonymous';
    element.loop = Boolean(step.loop);
    element.muted = Boolean(step.muted || validation || soundEngine.offlineSink);
    element.volume = step.volume ?? 1;
    Object.assign(element.style, { position: 'absolute', left: (step.x ?? 0) + 'px', top: (step.y ?? 0) + 'px',
      width: step.width === undefined ? '100%' : step.width + 'px', height: step.height === undefined ? '100%' : step.height + 'px',
      objectFit: 'contain', background: '#000', zIndex: '9999', pointerEvents: 'none' });
    const abort = new AbortController();
    const signal = AbortSignal.any([parentSignal, abort.signal]);
    const track: VideoTrack = { element, abort, paused: false };
    this.tracks.set(step.id, track);
    root.append(element);
    try {
      await new Promise<void>((resolve, reject) => {
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
        const cleanup = () => { element.removeEventListener('loadeddata', ready); element.removeEventListener('error', fail); deadline.removeEventListener('abort', fail); };
        const ready = () => { cleanup(); resolve(); };
        const fail = () => { cleanup(); reject(signal.aborted ? signal.reason : new Error('视频无法读取或解码：' + step.id)); };
        element.addEventListener('loadeddata', ready, { once: true });
        element.addEventListener('error', fail, { once: true });
        deadline.addEventListener('abort', fail, { once: true });
        if (deadline.aborted) { fail(); return; }
        element.src = src;
      });
      signal.throwIfAborted();
      if (validation) { element.pause(); return; }
      element.dataset.directorVideoStart = String(performance.now());
      if (soundEngine.offlineSink) {
        if (!step.muted) await soundEngine.offlineSink.play('video:' + step.id, src, (step.volume ?? 1) * soundEngine.volume, Boolean(step.loop), false);
        element.pause();
      } else {
        const routing = soundEngine.getAudioRouting();
        if (!step.muted && routing) {
          const node = routing.ctx.createMediaElementSource(element);
          const gain = routing.ctx.createGain();
          gain.gain.value = soundEngine.muted ? 0 : soundEngine.volume;
          node.connect(gain); gain.connect(routing.out);
          track.disconnect = () => { node.disconnect(); gain.disconnect(); };
        }
        await element.play();
      }
      element.onerror = () => { track.error = '视频播放中断：' + step.id; };
      if (step.wait && !step.loop) {
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => { track.finish = undefined; element.removeEventListener('ended', done); element.removeEventListener('error', failed); signal.removeEventListener('abort', aborted); };
          const done = () => { cleanup(); resolve(); };
          const failed = () => { cleanup(); reject(new Error('视频播放中断：' + step.id)); };
          const aborted = () => { cleanup(); reject(signal.reason); };
          if (element.ended) { resolve(); return; }
          track.finish = done;
          element.addEventListener('ended', done, { once: true });
          element.addEventListener('error', failed, { once: true });
          signal.addEventListener('abort', aborted, { once: true });
          if (signal.aborted) aborted();
        });
      }
    } catch (error) {
      const wasStopped = abort.signal.aborted;
      if (this.tracks.get(step.id) === track) this.stop(step.id);
      if (parentSignal.aborted) throw parentSignal.reason;
      if (!wasStopped) throw error;
    }
  }

  pause() {
    for (const track of this.tracks.values()) {
      track.paused = !track.element.paused || Boolean(soundEngine.offlineSink);
      track.element.pause();
      track.element.dataset.directorVideoPausedAt = String(performance.now());
    }
  }
  resume() {
    for (const track of this.tracks.values()) {
      if (!track.paused) continue;
      const pausedAt = Number(track.element.dataset.directorVideoPausedAt);
      if (Number.isFinite(pausedAt)) track.element.dataset.directorVideoStart = String(Number(track.element.dataset.directorVideoStart) + performance.now() - pausedAt);
      delete track.element.dataset.directorVideoPausedAt;
      if (!soundEngine.offlineSink) void track.element.play().catch(() => { track.error = '视频无法恢复播放'; });
      track.paused = false;
    }
  }
  check() {
    for (const track of this.tracks.values()) if (track.error) throw new Error(track.error);
  }
  stop(id?: string) {
    for (const [key, track] of this.tracks) {
      if (id !== undefined && key !== id) continue;
      track.finish?.();
      track.abort.abort(new Error('视频已停止'));
      soundEngine.offlineSink?.stop('video:' + key);
      track.element.pause(); track.disconnect?.();
      track.element.removeAttribute('src'); track.element.load(); track.element.remove();
      this.tracks.delete(key);
    }
  }
  snapshot() {
    return [...this.tracks].map(([id, track]) => ({ id, sourceRef: track.element.currentSrc || track.element.src,
      currentTime: track.element.currentTime, paused: track.element.paused, loop: track.element.loop, muted: track.element.muted }));
  }
}
