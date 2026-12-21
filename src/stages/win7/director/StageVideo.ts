import { soundEngine } from '../utils/sound';
import type { DirectorStep } from './types';

type VideoStep = Extract<DirectorStep, { op: 'video.play' }>;
type VideoTrack = { element: HTMLVideoElement; abort: AbortController; resumeLoad?: () => void; finish?: () => void; disconnect?: () => void; paused: boolean; error?: string };
export class StageVideo {
  private tracks = new Map<string, VideoTrack>();
  private loading = new Map<string, VideoTrack>();
  private paused = false;
  constructor(private root: () => HTMLElement | null) {}

  async play(step: VideoStep, src: string, validation: boolean, parentSignal: AbortSignal) {
    this.cancelLoad(step.id);
    const root = this.root();
    if (!root) throw new Error('舞台尚未就绪');
    const element = document.createElement('video');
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
      // Above the simulated taskbar, below the camera cursor, subtitles and fade.
      objectFit: 'contain', background: '#000', visibility: 'hidden', zIndex: '99978', pointerEvents: 'none' });
    const abort = new AbortController();
    const signal = AbortSignal.any([parentSignal, abort.signal]);
    const track: VideoTrack = { element, abort, paused: false };
    // The offline clock waits for videos in the DOM. Don't cover the current
    // picture or remove a same-id predecessor until the first frame is decoded.
    this.loading.set(step.id, track);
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
      // A decode can finish while the viewer is studying the previous frame.
      // Keep it offscreen until playback resumes or the load is cancelled.
      while (this.paused && !signal.aborted) {
        await new Promise<void>(resolve => {
          const release = () => {
            signal.removeEventListener('abort', release);
            track.resumeLoad = undefined;
            resolve();
          };
          track.resumeLoad = release;
          signal.addEventListener('abort', release, { once: true });
        });
      }
      signal.throwIfAborted();
      this.loading.delete(step.id);
      this.stopTrack(step.id);
      this.tracks.set(step.id, track);
      element.dataset.directorId = 'video:' + step.id;
      element.style.visibility = 'visible';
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
      if (this.loading.get(step.id) === track) this.cancelLoad(step.id);
      if (this.tracks.get(step.id) === track) this.stopTrack(step.id);
      if (parentSignal.aborted) throw parentSignal.reason;
      if (!wasStopped) throw error;
    }
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    for (const track of this.tracks.values()) {
      track.paused = !track.element.paused || Boolean(soundEngine.offlineSink);
      track.element.pause();
      track.element.dataset.directorVideoPausedAt = String(performance.now());
    }
  }
  resume() {
    this.paused = false;
    for (const track of this.loading.values()) track.resumeLoad?.();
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
    if (id === undefined) this.paused = false;
    this.cancelLoad(id);
    this.stopTrack(id);
  }
  private cancelLoad(id?: string) {
    for (const [key, track] of this.loading) {
      if (id !== undefined && key !== id) continue;
      track.abort.abort(new Error('视频已停止'));
      track.element.removeAttribute('src'); track.element.load(); track.element.remove();
      this.loading.delete(key);
    }
  }
  private stopTrack(id?: string) {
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
