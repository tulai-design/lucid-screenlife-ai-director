import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { INITIAL_STAGE_PROGRESS, STAGE_READY, type DirectorStageApi, type StageProgress } from '../../director/stageApi';
import { startStageCheckFrame } from '../../director/stageCheckFrame';
import { stageBinding, type StageProps } from '../registry';
import { PlayerAudio } from './audio';
import { defaults } from './progress';
import { galgame } from './manifest';
import { StoryError } from './engine/protocol';
import { sampleTimeline } from './engine/timeline';
import { prepareCutFrames } from './cut/frames';
import { CutPicture } from './cut/CutPicture';
import { Playback, type Position } from './cut/playback';
import { loadProductionCut, type ProductionCut } from './cut/productionCut';
import { cutEvidence, type Observation } from './cut/evidence';
import './cut/review.css';

type Picture = Position & Pick<ProductionCut, 'work'>;
const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
function createApi(display: (p?: Picture) => void, mode: StageProps['mode']): DirectorStageApi {
  const listeners = new Set<(state: StageProgress) => void>();
  let progress = INITIAL_STAGE_PROGRESS;
  let player: Playback | undefined, request: AbortController | undefined;
  function emit(state: StageProgress) { progress = state; listeners.forEach(fn => fn(state)); }
  function stop() {
    request?.abort(); request = undefined;
    player?.dispose(); player = undefined;
    emit(INITIAL_STAGE_PROGRESS);
  }
  const api: DirectorStageApi = {
    ...stageBinding(galgame.id), stop, getStatus: () => progress.status,
    subscribe(fn) { listeners.add(fn); fn(progress); return () => listeners.delete(fn); },
    pause() { player?.pause(); }, resume() { player?.play(); },
    seek(ms) { if (Number.isFinite(ms)) player?.seek(ms); },
    openStudio() {}, async playStory() { return false; },
    async playJsonl(script) { return (await api.run(script)).status === 'completed'; },
    prepareFrames(source) {
      stop();
      request = new AbortController();
      return prepareCutFrames(source, request.signal, display);
    },
    async run(source, options = {}) {
      stop();
      request = new AbortController();
      const { signal } = request;
      let current = 1;
      try {
        const lines = source.split(/\r?\n/);
        const partial = options.evidence?.coverage === 'partial' || !!options.throughLine && options.throughLine < lines.length;
        const production = await loadProductionCut(lines.slice(0, options.throughLine).join('\n'), signal, partial, mode === 'replay' ? 'replay' : 'local');
        signal.throwIfAborted();
        const { steps, cut, work } = production;
        const indexById = new Map(steps.flatMap(({step}, i) => 'id' in step ? [[step.id, i] as const] : []));
        const observations = new Map<string, Observation>();
        const validate = !!options.validate;
        const logs: { line: number; message: string }[] = [];
        const update = (p: Position) => {
          if (signal.aborted) return;
          const done = p.ms >= cut.durationMs;
          const frame = sampleTimeline(cut, Math.min(p.ms, cut.durationMs - 1))!.frame;
          const stepIndex = done && options.evidence ? steps.length - 1 : indexById.get(frame.node)!;
          current = steps[stepIndex].line;
          display({ ...p, work });
          emit({ status: done ? 'idle' : p.playing || validate ? 'playing' : 'paused', stepIndex, totalSteps: steps.length,
            line: current, beatStartMs: frame.time, durationMs: cut.durationMs, elapsedMs: p.ms, logs: [...logs] });
        };
        if (options.evidence || validate) {
          // Sample the fully typeset frame of each beat in the actual 1280 × 720 renderer.
          for (const beat of cut.beats) {
            signal.throwIfAborted();
            const start = performance.now();
            flushSync(() => update({ cut, ms: beat.endMs - 1, playing: false }));
            const root = () => document.querySelector<HTMLIFrameElement>('.cut-picture iframe')?.contentDocument?.querySelector<HTMLElement>('.vn');
            while (root()?.dataset.node !== beat.frame.node && performance.now() - start < 4000) {
              await paint(); signal.throwIfAborted();
            }
            const frame = root();
            if (frame?.dataset.node !== beat.frame.node) throw Error(`画面 ${beat.frame.node} 未就绪`);
            const text = frame.querySelector<HTMLElement>('.vn-dialogue p');
            const visibleText: Observation['visibleText'] = [];
            if (beat.frame.prompt.kind === 'say') {
              if (!text || text.getAttribute('aria-label') !== beat.frame.prompt.text) throw Error(`未呈现对白 ${beat.frame.node}`);
              const { x, y, width, height } = text.getBoundingClientRect();
              if (!width || !height || y < -1 || y + height > 721 || text.scrollHeight > text.clientHeight + 2 || text.scrollWidth > text.clientWidth + 2) throw Error(`节点 ${beat.frame.node} 台词超出画面，请拆句`);
              visibleText.push({ anchor: 'dialogue', text: beat.frame.prompt.text, bounds: { x, y, width, height } });
            }
            observations.set(beat.frame.node, { visibleText, elapsedWallMs: Math.round(performance.now() - start) });
          }
        }
        if (validate) update({ cut, ms: cut.durationMs, playing: false });
        else {
          const audio = new PlayerAudio(work.url, message => { logs.push({ line: current, message }); });
          audio.configure({ ...defaults, mute: !!options.evidence });
          await new Promise<void>(resolve => {
            signal.addEventListener('abort', () => resolve(), { once: true });
            const starts = new Map<string, number>();
            player = new Playback(cut, audio, p => {
              update(p);
              if (options.evidence) {
                const frame = sampleTimeline(cut, p.ms)?.frame;
                if (frame && !starts.has(frame.node)) starts.set(frame.node, performance.now());
                for (const [node, start] of starts) if (frame?.node !== node) {
                  const seen = observations.get(node);
                  if (seen) seen.elapsedWallMs = Math.round(performance.now() - start);
                  starts.delete(node);
                }
              }
              if (p.ms >= cut.durationMs) resolve();
            });
            player.seek(options.startMs ?? 0, !options.startPaused);
          });
        }
        signal.throwIfAborted();
        if (logs.length && options.evidence) throw Error(logs[0].message);
        return { status: 'completed', ...(options.evidence && { evidence: cutEvidence(production, options.evidence, validate, observations) }) };
      } catch (err) {
        if (signal.aborted) return { status: 'stopped' };
        stop();
        const issue = err instanceof StoryError && err.issues[0];
        return { status: 'failed', line: issue ? issue.line : current, message: err instanceof Error ? err.message : '粗剪播放失败' };
      }
    },
  };
  return api;
}

export default function DirectorStage({ mode }: StageProps) {
  const [picture, setPicture] = useState<Picture>();
  useEffect(() => {
    const api = createApi(setPicture, mode);
    window.__SIM_DIRECTOR__ = api;
    const close = mode === 'check' ? startStageCheckFrame(api, { outputMuted: true, muted: true, async preparePlayback() {} }) : undefined;
    if (!close) window.parent.postMessage(STAGE_READY, location.origin);
    return () => { close?.(); api.stop(); delete window.__SIM_DIRECTOR__; };
  }, [mode]);
  return <div className="cut-director">{picture ? <CutPicture work={picture.work} cut={picture.cut} drawable={mode === 'offline-export'}
    sample={sampleTimeline(picture.cut, Math.min(picture.ms, picture.cut.durationMs - 1))!} /> : <span>等待播放 · 视觉小说</span>}</div>;
}
