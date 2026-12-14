import { flushSync } from 'react-dom';
import type { StageFrames } from '../../../director/stageApi';
import { sampleTimeline } from '../engine/timeline';
import { loadProductionCut, type ProductionCut } from './productionCut';
import { mixCut, encodePcm } from './mix';
import type { Position } from './playback';

/** Only the encoder advances this clock. No rAF playback, UI, speech synthesis or player preferences. */
export async function prepareCutFrames(source: string, signal: AbortSignal,
  display: (p: Position & Pick<ProductionCut, 'work'>) => void): Promise<StageFrames> {
  const production = await loadProductionCut(source, signal);
  const { work, cut, steps } = production;
  const mix = mixCut(production, signal);
  const indices = new Map(steps.flatMap(({ step }, i) => 'id' in step ? [[step.id, i] as const] : []));
  const painted = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  let previous: string | undefined, expression: string | undefined;
  return {
    durationMs: cut.durationMs,
    mix,
    audio: async (start, end) => encodePcm(await mix(start, end)),
    async draw(ms) {
      signal.throwIfAborted();
      const sample = sampleTimeline(cut, ms);
      if (!sample) throw Error('采样时间超出成片范围');
      const { node } = sample.frame;
      flushSync(() => display({ work, cut, ms, playing: false }));
      if (node !== previous || expression !== sample.expression) {
        const start = performance.now();
        const host = document.querySelector<HTMLIFrameElement>('.cut-picture iframe');
        const root = () => host?.contentDocument?.querySelector<HTMLElement>('.vn');
        while (root()?.dataset.node !== node || !host?.getBoundingClientRect().width) {
          if (performance.now() - start > 5000) throw Error(`画面 ${node} 未就绪`);
          await painted(); signal.throwIfAborted();
        }
        const scene = root()!;
        await Promise.all([...scene.querySelectorAll('img')].map(img => img.decode()));
        const fonts = scene.ownerDocument.fonts;
        await fonts.ready;
        const failed = Array.from(fonts).filter(face => face.status === 'error');
        if (failed.length) throw Error(`画面 ${node} 字体加载失败：${failed.map(face => `${face.family}（${face.weight}）`).join('、')}`);
        await painted();
        if (scene.querySelector('.vn-missing')) throw Error(`画面 ${node} 素材缺失`);
        previous = node;
        expression = sample.expression;
      }
      const stepIndex = indices.get(node)!;
      return { stepIndex, totalSteps: steps.length, line: steps[stepIndex].line };
    },
  };
}
