import { useEffect, useMemo, useRef, useState } from 'react';
import { Slider } from '@base-ui/react/slider';
import { Clapperboard, Columns2, Maximize, Pause, PenLine, Play, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { FRAME_PRESETS, INITIAL_STAGE_PROGRESS, type DirectorStageApi, type StageFraming } from '../director/stageApi';
import { productionStageFor } from '../stages/production';
import { assetsForScript, type ProjectAsset, type ProjectMessage, type StudioProject } from './projectStore';
import { useObjectUrl } from './MediaPreviewDialog';
import { clock, cutArtwork, shotCue, shotReference, type ShotReference } from './shotReference';
import StageMonitor from './StageMonitor';

export function ShotQuote({ shot, assets, onRemove }: { shot: ShotReference; assets: ProjectAsset[]; onRemove(): void }) {
  const url = useObjectUrl(assets.find(a => a.id === shot.artwork.assetId)?.file) || shot.artwork.url;
  return <div className="creation-quote" role="group" aria-label="修改位置" title={shot.cue}>
    {url ? <img src={url} alt="" /> : <Clapperboard size={16} />}
    <strong>{shot.version}</strong><time>{shot.position}</time>
    <span>{shot.cue.split(' · ').at(-1)}</span>
    <Button variant="ghost" size="icon-xs" aria-label="移除修改位置" onClick={onRemove}><X /></Button>
  </div>;
}

interface Cut {
  id: string;
  version: number;
  proposal: Pick<NonNullable<ProjectMessage['proposal']>, 'script' | 'checkFraming' | 'status' | 'kept'>;
}
interface Props {
  project: StudioProject;
  assets: ProjectAsset[];
  framing: StageFraming;
  cut: Cut;
  previous?: Cut;
  active: boolean;
  disabled: boolean;
  canApply: boolean;
  onApply(): void;
  onActivate(): void;
  onViewed?(id: string): void;
  onStage(id: string, positionMs?: number): void;
  onPin(shot: ShotReference): void;
}

export default function InlineCut(props: Props) {
  const { cut, previous, active } = props;
  const [compare, setCompare] = useState(false);
  const [startMs, setStartMs] = useState<number>();
  const current = active && compare && previous ? previous : cut;
  const [replay, setReplay] = useState(0);
  return <CutView {...props} key={`${current.id}:${active}:${replay}`} current={current}
    other={current === cut ? previous : cut} startMs={active ? startMs : undefined}
    onPlay={() => { setStartMs(undefined); if (!active) setCompare(false); setReplay(n => n + 1); props.onActivate(); }}
    onCompare={ms => { setStartMs(ms); setCompare(current === cut); }} />;
}

function CutView({ project, assets, framing, cut, current, other, active, disabled, canApply, startMs, onCompare, onPlay,
  onViewed, onStage, onPin, onApply }: Props & {
  current: Cut; other?: Cut; startMs?: number; onCompare(ms: number): void; onPlay(): void;
}) {
  const { proposal, version, id } = current;
  const { script } = proposal;
  const { stageId, baseUrl } = project;
  const frame = proposal.checkFraming ?? framing;
  const { width, height } = FRAME_PRESETS[frame.preset];
  const art = useMemo(() => cutArtwork(stageId, script, assets), [stageId, script, assets]);
  const url = useObjectUrl(assets.find(a => a.id === art.assetId)?.file) || art.url;
  const [api, setApi] = useState<DirectorStageApi>();
  const [progress, setProgress] = useState(INITIAL_STAGE_PROGRESS);
  const [error, setError] = useState('');
  const resume = useRef(false);
  const remember = useRef(onViewed);
  remember.current = onViewed;
  // Snapshot the files when playback starts. A new asset delivered mid-review must not restart the scene.
  const files = useRef(assets);
  useEffect(() => {
    if (!api || !active) return;
    let disposed = false, viewed = false;
    const urls = new Map<string, string>();
    const unsubscribe = api.subscribe(value => {
      setProgress(value);
      if (!viewed && value.line) { viewed = true; remember.current?.(id); }
    });
    async function run(player: DirectorStageApi) {
      try {
        for (const asset of assetsForScript(stageId, script, files.current)) urls.set(asset.id, URL.createObjectURL(asset.file));
        const resolved = productionStageFor(stageId).resolveProjectAssets(script, assetId => urls.get(assetId));
        player.enableAudio?.();
        const result = await player.run(resolved, { baseUrl, startMs, startPaused: startMs != null });
        if (!disposed && result.status === 'failed') setError(result.message);
      } catch (failure) { if (!disposed) setError(failure instanceof Error ? failure.message : '预览失败'); }
    }
    void run(api);
    return () => {
      disposed = true;
      unsubscribe();
      api.stop();
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [api, active, stageId, script, baseUrl, startMs, id]);

  const { status, line, beatStartMs, durationMs, elapsedMs = 0, totalSteps, stepIndex } = progress;
  const playing = status === 'playing';
  const cue = useMemo(() => shotCue(stageId, script, line), [stageId, script, line]);
  const label = `粗剪 V${version}`;
  const state = proposal.status === 'applied' ? '已应用' : proposal.status === 'rejected' ? '已舍弃' : proposal.kept ? '已保留' : '待审阅';
  return <div className="creation-film" data-version={version} data-comparing={current !== cut}>
    <div className="creation-frame" style={{ aspectRatio: `${width}/${height}` }}>
      {active ? <StageMonitor stageId={stageId} framing={frame} picking={false} onPick={() => {}} onReady={setApi} /> :
        <Button className="creation-poster" variant="ghost" aria-label={`在对话中播放${label}`} disabled={disabled} onClick={onPlay}>
          {url ? <img src={url} alt="" loading="lazy" /> : <span className="creation-poster-caption">{productionStageFor(stageId).name}</span>}<Play fill="currentColor" />
        </Button>}
      <span className="creation-film-state">{label}　·　{state}</span>
      <Button className="creation-enlarge" variant="ghost" size="icon-sm" title="打开舞台" aria-label={`在舞台播放粗剪 v${version}`} disabled={disabled} onClick={() => onStage(id, api?.seek && status === 'paused' ? elapsedMs : undefined)}>
        <Maximize /><span className="sr-only">播放粗剪 v{version}</span>
      </Button>
    </div>
    {active && <div className="creation-transport">
      <Button variant="ghost" size="icon-sm" aria-label={playing ? '暂停粗剪' : '继续播放粗剪'} disabled={!api && !error}
        onClick={() => playing ? api?.pause() : status === 'paused' ? api?.resume() : onPlay()}>
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </Button>
      {api?.seek && durationMs ? <>
        <Slider.Root className="studio-cut-slider" value={elapsedMs} step={10} largeStep={1000} max={durationMs}
          onValueChange={ms => { if (playing) { resume.current = true; api.pause(); } api.seek?.(ms); }}
          onValueCommitted={ms => { if (resume.current && ms < durationMs) api.resume(); resume.current = false; }}>
          <Slider.Control><Slider.Track><Slider.Indicator /><Slider.Thumb aria-label="对话粗剪时间" getAriaValueText={() => clock(elapsedMs)} /></Slider.Track></Slider.Control>
        </Slider.Root>
        <time>{clock(elapsedMs).slice(0, 5)} / {clock(durationMs).slice(0, 5)}</time>
      </> : <><Progress aria-label="对话回放进度" value={totalSteps ? (stepIndex + 1) / totalSteps * 100 : 0} />
        <span>{totalSteps ? `${Math.max(stepIndex + 1, 0)} / ${totalSteps} 步` : error ? '播放失败' : '加载中'}</span></>}
    </div>}
    {error && <p role="alert" className="studio-member-error">{error}</p>}
    <div className="creation-actions">
      {other && api?.seek && durationMs && <Button variant="ghost" onClick={() => onCompare(elapsedMs)}><Columns2 />{current === cut ? '对比' : '回到'} V{other.version}</Button>}
      {api?.seek && beatStartMs != null && <Button variant="ghost" onClick={() => { api.seek?.(beatStartMs); api.resume(); }}><RotateCcw />重播本句</Button>}
      {cue && proposal.status !== 'rejected' && <Button variant="secondary" title={cue} onClick={() => { api?.pause(); onPin(shotReference(label, cue, progress, art)); }}><PenLine />改这里</Button>}
      {current === cut && proposal.status === 'pending' && <Button disabled={!canApply} onClick={onApply}>应用到本集剧本</Button>}
    </div>
  </div>;
}
