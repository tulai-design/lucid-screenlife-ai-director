import { EXPORT_FRAME_RATE, type DirectorStageApi } from './stageApi';
import { createStagePainter, installOfflineStageClock } from './offlineStageClock';
import { OfflineStageAudio, type OfflineSoundSink } from './offlineStageAudio';

interface OfflineOutput {
  readonly canvas: HTMLCanvasElement;
  draw(frame: number): Promise<void>;
  mix(startSample: number, endSample: number): Promise<AudioBuffer>;
  stop(): void;
}

export interface OfflineTimeline extends OfflineOutput {
  /** Prepare a resolved script and return its exact length in milliseconds. */
  prepareTimeline(director: DirectorStageApi, script: string, width: number, height: number): Promise<number>;
}

interface OfflinePlayback extends OfflineOutput {
  prepare(width: number, height: number, audioUrls: string[]): Promise<void>;
}

export type OfflineStage = OfflinePlayback | OfflineTimeline;

export function createOfflineStage(root: HTMLElement, soundEngine: { offlineSink?: OfflineSoundSink; outputMuted: boolean }): OfflineStage {
  const abort = new AbortController();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('content', 'drawable');
  Object.assign(canvas.style, { width: '100vw', height: '100vh', display: 'block' });
  Object.assign(root.style, { width: '100vw', height: '100vh' });
  root.setAttribute('drawable', '');
  document.body.append(canvas);
  canvas.append(root);
  const paint = createStagePainter(canvas, root, abort.signal);
  const clock = installOfflineStageClock(1000 / EXPORT_FRAME_RATE, abort.signal);
  const audio = new OfflineStageAudio(() => clock.now() / 1000, abort.signal);
  soundEngine.offlineSink = audio;
  soundEngine.outputMuted = true;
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
      canvas.width = width;
      canvas.height = height;
      await Promise.all([document.fonts.ready, ...audioUrls.map(source => audio.preload(source))]);
    },
    async draw(frame) {
      await clock.advance(frame * 1000 / EXPORT_FRAME_RATE, () => updateMedia(false));
      await updateMedia(true);
      await paint();
    },
    mix: (start, end) => audio.mix(start, end),
    stop() {
      abort.abort();
      clock.dispose();
    },
  };
}
