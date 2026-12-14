import type { OfflineTimeline } from '../../../director/offlineStage';
import { createStagePainter } from '../../../director/offlineStageClock';
import { EXPORT_FRAME_RATE, MIX_RATE, type StageFrames } from '../../../director/stageApi';

/** Use the same cut and picture as preview. The encoder drives time without playing the story. */
export function createOfflineCut(): OfflineTimeline {
  const abort = new AbortController();
  let frames: StageFrames;
  let canvas: HTMLCanvasElement;
  let paint: () => Promise<void>;
  return {
    get canvas() { return canvas; },
    async prepareTimeline(director, script, width, height) {
      if (!director.prepareFrames) throw Error('舞台未提供逐帧渲染接口');
      abort.signal.addEventListener('abort', () => director.stop(), { once: true });
      frames = await director.prepareFrames(script);
      await frames.draw(0);
      const doc = document.querySelector<HTMLIFrameElement>('.cut-picture iframe')?.contentDocument;
      const root = doc?.querySelector<HTMLElement>('canvas > [drawable]');
      const surface = doc?.querySelector('canvas');
      if (!root || !surface) throw Error('成片画布未就绪');
      canvas = surface;
      canvas.width = width;
      canvas.height = height;
      paint = createStagePainter(canvas, root, abort.signal);
      return frames.durationMs;
    },
    async draw(frame) {
      if (frame !== 0) await frames.draw(Math.floor(frame * 1000 / EXPORT_FRAME_RATE));
      await paint();
    },
    mix: (start, end) => frames.mix(start * 1000 / MIX_RATE, end * 1000 / MIX_RATE),
    stop: () => abort.abort(),
  };
}
