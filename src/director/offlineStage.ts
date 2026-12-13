import { EXPORT_FRAME_RATE } from './stageApi';
import { installOfflineStageClock } from './offlineStageClock';
import { OfflineStageAudio, type OfflineSoundSink } from './offlineStageAudio';

export interface OfflineStage {
  readonly canvas: HTMLCanvasElement;
  prepare(width: number, height: number, audioUrls: string[]): Promise<void>;
  draw(frame: number): Promise<void>;
  mix(startSample: number, endSample: number): Promise<AudioBuffer>;
  stop(): void;
}

export function createOfflineStage(root: HTMLElement, soundEngine: { offlineSink?: OfflineSoundSink; outputMuted: boolean }): OfflineStage {
  const abort = new AbortController();
  const clock = installOfflineStageClock(1000 / EXPORT_FRAME_RATE, abort.signal);
  const audio = new OfflineStageAudio(() => clock.now() / 1000, abort.signal);
  soundEngine.offlineSink = audio;
  soundEngine.outputMuted = true;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('content', 'drawable');
  Object.assign(canvas.style, { width: '100vw', height: '100vh', display: 'block' });
  Object.assign(root.style, { width: '100vw', height: '100vh' });
  root.setAttribute('drawable', '');
  document.body.append(canvas);
  canvas.append(root);
  const ctx = canvas.getContext('2d', { alpha: false }) as (CanvasRenderingContext2D & {
    drawElementImage?(el: Element, x: number, y: number, width: number, height: number): void;
  }) | null;
  const videos = new WeakMap<HTMLVideoElement, { start: number; ended: boolean }>();

  function waitForMedia(video: HTMLVideoElement, event: string) {
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(10_000)]);
    return new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const cleanup = () => {
        video.removeEventListener(event, ready);
        video.removeEventListener('error', failed);
        signal.removeEventListener('abort', failed);
      };
      const ready = () => { cleanup(); resolve(); };
      const failed = () => {
        cleanup();
        reject(abort.signal.aborted ? abort.signal.reason : new Error('舞台视频无法读取或定位到当前帧'));
      };
      video.addEventListener(event, ready, { once: true });
      video.addEventListener('error', failed, { once: true });
      signal.addEventListener('abort', failed, { once: true });
    });
  }

  async function updateMedia(draw: boolean) {
    const pendingMusic = audio.settle();
    if (pendingMusic) await pendingMusic;
    await Promise.all(Array.from(root.querySelectorAll('video'), async video => {
      let playback = videos.get(video);
      if (!playback) {
        video.pause();
        playback = { start: clock.now(), ended: false };
        videos.set(video, playback);
        if (video.error) throw new Error('舞台视频无法读取');
        if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await waitForMedia(video, 'loadeddata');
      }
      const managed = Boolean(video.dataset.directorVideo);
      const start = managed ? Number(video.dataset.directorVideoStart) : playback.start;
      const now = managed && video.dataset.directorVideoPausedAt ? Number(video.dataset.directorVideoPausedAt) : clock.now();
      const elapsed = Math.max(0, (now - start) / 1000);
      const time = managed && video.loop && Number.isFinite(video.duration) && video.duration > 0 ? elapsed % video.duration : elapsed;
      if (Number.isFinite(video.duration) && time >= video.duration && !playback.ended) {
        playback.ended = true;
        video.dispatchEvent(new Event('ended'));
        await clock.flush();
      }
      const seekTime = managed && Number.isFinite(video.duration) ? Math.min(time, Math.max(0, video.duration - 1 / EXPORT_FRAME_RATE)) : time;
      if (draw && (!playback.ended || managed) && Math.abs(video.currentTime - seekTime) > .0001) {
        const ready = waitForMedia(video, 'seeked');
        video.currentTime = seekTime;
        await ready;
      }
    }));
  }

  return {
    canvas,
    async prepare(width, height, audioUrls) {
      if (!ctx?.drawElementImage) throw new Error('当前浏览器无法绘制舞台 DOM');
      canvas.width = width;
      canvas.height = height;
      await Promise.all([document.fonts.ready, ...audioUrls.map(source => audio.preload(source))]);
    },
    async draw(frame) {
      await clock.advance(frame * 1000 / EXPORT_FRAME_RATE, () => updateMedia(false));
      await updateMedia(true);
      await clock.paint(canvas);
      // The default element size already accounts for the canvas grid. Map the whole stage once.
      ctx!.drawElementImage!(root, 0, 0, canvas.width, canvas.height);
    },
    mix: (start, end) => audio.mix(start, end),
    stop() {
      abort.abort();
      clock.dispose();
    },
  };
}
