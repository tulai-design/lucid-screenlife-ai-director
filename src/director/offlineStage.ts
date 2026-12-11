import { EXPORT_FRAME_RATE } from './stageApi';
import { installOfflineStageClock } from './offlineStageClock';
import { OfflineStageAudio } from './offlineStageAudio';
import { soundEngine } from '../utils/sound';

export interface OfflineStage {
  readonly canvas: HTMLCanvasElement;
  prepare(width: number, height: number, audioUrls: string[]): Promise<void>;
  draw(frame: number): Promise<void>;
  mix(startSample: number, endSample: number): Promise<AudioBuffer>;
  stop(): void;
}

export function createOfflineStage(root: HTMLElement): OfflineStage {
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
  const ctx = canvas.getContext('2d', { alpha: false }) as (CanvasRenderingContext2D & { drawElementImage?(el: Element, x: number, y: number): void }) | null;

  return {
    canvas,
    async prepare(width, height, audioUrls) {
      if (!ctx?.drawElementImage) throw new Error('当前浏览器无法绘制舞台 DOM');
      canvas.width = width;
      canvas.height = height;
      await Promise.all([document.fonts.ready, ...audioUrls.map(source => audio.preload(source))]);
    },
    async draw(frame) {
      await clock.advance(frame * 1000 / EXPORT_FRAME_RATE);
      if (audio.unsupportedFeature) throw new Error(`该片段使用了浏览器逐帧导出尚未支持的功能（${audio.unsupportedFeature}）`);
      await clock.paint(canvas);
      ctx!.resetTransform();
      ctx!.setTransform(canvas.width / innerWidth, 0, 0, canvas.height / innerHeight, 0, 0);
      ctx!.drawElementImage!(root, 0, 0);
    },
    mix: (start, end) => audio.mix(start, end),
    stop() {
      abort.abort();
      clock.dispose();
    },
  };
}
