import { stageBindingSchema } from '../director/productionContract.ts';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { DEFAULT_VIDEO_OPTIONS, INITIAL_STAGE_PROGRESS, isStageFraming, STAGE_READY, type DirectorStageApi } from '../director/stageApi';
import { resolveStage, simulatorPath, matchesStage, studioStagePath, productionManifest } from '../stages/registry';
import { useStageFit } from '../director/useStageFit';
import { PORTFOLIO_API, REPLAY_ID, REPLAY_PATH, type PublishedReplay } from './publication';
import { BUNDLED_REPLAYS } from './works';
import './replay.css';

// Bundled stories autoplay inside the simulator and have no published framing.
export function SimulatorReplay({ src, title, coverUrl }: { src: string; title: string; coverUrl?: string }) {
  const [loaded, setLoaded] = useState(false);
  const { surface, orientation, frameStyle, iframeStyle } = useStageFit(DEFAULT_VIDEO_OPTIONS);
  return (
    <div className="cinema-simulator-surface" data-stage-orientation={orientation} ref={surface}>
      <div className="cinema-simulator-shell" style={frameStyle}>
        {!loaded && coverUrl && (
          <div className="cinema-simulator-loading">
            <img src={coverUrl} alt="" className="cinema-simulator-poster" />
            <div className="cinema-simulator-scrim">
              <div className="cinema-theater-spinner" aria-hidden="true"><span /></div>
              <p>正在启动屏幕电影舞台…</p>
            </div>
          </div>
        )}
        <iframe src={src} title={title} style={iframeStyle} allow="autoplay; fullscreen"
          className={`cinema-simulator-iframe ${loaded ? 'is-ready' : ''}`} onLoad={() => setLoaded(true)} />
      </div>
    </div>
  );
}

export function ReplayPlayer({ id, coverUrl }: { id: string; coverUrl?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const api = useRef<DirectorStageApi | undefined>(undefined);
  const [replay, setReplay] = useState<PublishedReplay>();
  const { surface, orientation, frameStyle, iframeStyle } = useStageFit(replay?.framing ?? DEFAULT_VIDEO_OPTIONS);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [finished, setFinished] = useState(false);
  const [started, setStarted] = useState(false);
  const [progress, setProgress] = useState(INITIAL_STAGE_PROGRESS);
  const [loadError, setLoadError] = useState('');
  const [playError, setPlayError] = useState('');
  const reloadAndPlay = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const bundled = BUNDLED_REPLAYS.get(id);
      if (bundled) {
        const response = await fetch(bundled.src, { signal: controller.signal });
        if (!response.ok) throw new Error('无法加载内置剧本');
        const script = await response.text();
        if (!controller.signal.aborted) setReplay({ script, stageBinding: bundled.stageBinding, framing: bundled.framing });
        return;
      }
      if (!REPLAY_ID.test(id)) throw new Error('回放不存在');
      const response = await fetch(`${PORTFOLIO_API}/media/${id}.json`, { cache: 'no-store', signal: controller.signal });
      if (response.status === 404) throw new Error('这个版本已下架或更新，请从作品页重新打开');
      if (!response.ok) throw new Error('无法加载剧本，请稍后重试');
      const data: Partial<PublishedReplay> = await response.json();
      if (typeof data.script !== 'string' || !isStageFraming(data.framing)) throw new Error('回放数据无效');
      const binding = stageBindingSchema.safeParse(data.stageBinding);
      if (!binding.success) throw new Error('回放所需的舞台或版本不可用');
      if (!controller.signal.aborted) setReplay({ stageBinding: binding.data, script: data.script, framing: data.framing });
    }
    void load().catch(error => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : '无法加载回放');
    });
    return () => controller.abort();
  }, [id, loadAttempt]);

  useEffect(() => {
    if (!replay) return;
    const data = replay;
    let live = true;
    let initialized: DirectorStageApi | undefined;
    let unsubscribe: (() => void) | undefined;
    const timeout = window.setTimeout(() => setPlayError('舞台加载超时，请重新加载'), 15_000);
    function attach() {
      const current = frame.current?.contentWindow?.__SIM_DIRECTOR__;
      if (!current || current === initialized) return;
      if (!matchesStage(current, data.stageBinding)) {
        window.clearTimeout(timeout);
        setPlayError('播放舞台与发布时的版本不一致');
        return;
      }
      window.clearTimeout(timeout);
      initialized = current;
      unsubscribe?.();
      api.current = current;
      unsubscribe = current.subscribe(setProgress);
      setReady(true);
      setPlayError('');
      if (reloadAndPlay.current) {
        reloadAndPlay.current = false;
        start(current, data, () => live);
      }
    }
    function onReady(event: MessageEvent) {
      if (event.origin === location.origin && event.source === frame.current?.contentWindow && event.data === STAGE_READY) attach();
    }
    const element = frame.current;
    window.addEventListener('message', onReady);
    element?.addEventListener('load', attach);
    attach();
    return () => {
      live = false;
      window.clearTimeout(timeout);
      window.removeEventListener('message', onReady);
      element?.removeEventListener('load', attach);
      unsubscribe?.();
      api.current = undefined;
    };
  }, [replay, attempt]);

  function start(current: DirectorStageApi, data: PublishedReplay, isCurrent = () => current === api.current) {
    setFinished(false);
    setStarted(true);
    current.enableAudio?.();
    void current.run(data.script).then(result => {
      if (!isCurrent()) return;
      if (result.status === 'completed') setFinished(true);
      else if (result.status === 'failed') {
        current.stop();
        setPlayError(result.line ? `第 ${result.line} 行播放失败：${result.message}` : result.message);
      }
    }).catch(() => { if (isCurrent()) setPlayError('舞台播放中断，请重播'); });
  }

  function reset(play: boolean) {
    reloadAndPlay.current = play;
    setReady(false);
    setStarted(false);
    setFinished(false);
    setProgress(INITIAL_STAGE_PROGRESS);
    setPlayError('');
    setAttempt(value => value + 1);
  }

  function togglePlayback() {
    const current = api.current;
    if (!current || !replay) return;
    if (finished) reset(true);
    else if (progress.status === 'playing') current.pause();
    else if (progress.status === 'paused') current.resume();
    else start(current, replay);
  }

  const error = loadError || playError;
  const playing = progress.status === 'playing';
  const showCover = !started || !ready;
  const currentStep = finished ? progress.totalSteps : Math.max(0, progress.stepIndex + 1);
  return (
    <section className="published-replay" data-stage-orientation={replay && orientation} aria-label="浏览器回放">
      <div className="published-replay-surface" ref={surface}>
        {replay && <div className="published-replay-frame" style={frameStyle}>
          <iframe key={attempt} ref={frame} src={studioStagePath('replay', replay.stageBinding.stageId)} title={`${productionManifest(replay.stageBinding.stageId).name} 舞台`} allow="autoplay"
            tabIndex={-1} style={iframeStyle} />
        </div>}
        {(showCover || error) && <div className="published-replay-overlay">
          {coverUrl && showCover && <img src={coverUrl} alt="" />}
          {error ? <div className="published-replay-problem" role="alert">
            <p>{error}</p>
            <button type="button" onClick={() => {
              if (loadError) { setLoadError(''); setLoadAttempt(value => value + 1); }
              else reset(started);
            }}><RotateCcw size={17} />重新加载</button>
          </div> : ready ? <button type="button" onClick={togglePlayback}><Play size={19} />播放本集</button>
            : <p role="status">正在准备舞台…</p>}
        </div>}
      </div>
      <footer className="published-replay-toolbar">
        <button type="button" onClick={togglePlayback} disabled={!ready || Boolean(error)} aria-label={playing ? '暂停' : finished ? '重播' : progress.status === 'paused' ? '继续播放' : '播放'}>
          {playing ? <Pause size={17} /> : finished ? <RotateCcw size={17} /> : <Play size={17} />}
        </button>
        {progress.totalSteps > 0 && <>
          <progress aria-label="剧本步骤进度" value={currentStep} max={progress.totalSteps} />
          <span>{currentStep} / {progress.totalSteps} 步</span>
        </>}
        {started && !finished && <button type="button" onClick={() => reset(true)} disabled={!ready || Boolean(error)} aria-label="重新播放">
          <RotateCcw size={16} />
        </button>}
      </footer>
    </section>
  );
}

export default function ReplayPage() {
  const stage = resolveStage(location.pathname.replace(/\/+$/, ''), new URLSearchParams(location.search));
  const id = location.pathname.slice(REPLAY_PATH.length + 1).replace(/\/$/, '');
  return <main className="published-replay-page"><div className="replay-layout">
    {stage?.mode === 'simulator'
      ? <SimulatorReplay src={`${simulatorPath(stage.id)}${location.search}`} title="屏幕电影舞台" />
      : <ReplayPlayer key={id} id={id} />}
  </div></main>;
}
