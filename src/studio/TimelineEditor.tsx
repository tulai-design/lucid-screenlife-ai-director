import { useEffect, useRef, useState } from 'react';
import { Check, Download, Maximize2, Minus, Pause, Play, Plus, Redo2, Scissors, Square, StepBack, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { trimScript, trimValue, type EditClip, type EditTimeline, type OpenTimeline, type TimelineBuilder, type TrimField } from '../director/editTimeline';
import { INITIAL_STAGE_PROGRESS, type DirectorStageApi, type StageFraming } from '../director/stageApi';
import { productionStageFor } from '../stages/production';
import { assetsForScript, type ProjectAsset, type StudioEpisode } from './projectStore';
import StageMonitor from './StageMonitor';
import TimelineTracks, { timecode } from './TimelineTracks';

interface Props {
  episode: StudioEpisode;
  assets: ProjectAsset[];
  title: string;
  baseUrl: string | null;
  framing: StageFraming;
  open: OpenTimeline;
  onSave: (base: StudioEpisode, script: string) => Promise<void>;
  onDownload: (script: string) => void;
  onClose: () => void;
}
interface Cut { timeline: EditTimeline; source: string; resolved: string }
const message = (error: unknown) => error instanceof Error ? error.message : '无法读取这段剪辑';
const scales = [20, 40, 80, 120, 200, 320, 640];

/** A fresh monitor isolates the draft from both the saved episode and the normal player. */
export default function TimelineEditor(props: Props) {
  const [{ episode: base, assets, open, framing, baseUrl, title }] = useState(props);
  const [cut, setCut] = useState<Cut>();
  const build = useRef<TimelineBuilder | undefined>(undefined);
  const urls = useRef(new Map<string, string>());
  const [history, setHistory] = useState({ items: [base.script], index: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const [scale, setScale] = useState(80);
  const [selection, setSelection] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [progress, setProgress] = useState(INITIAL_STAGE_PROGRESS);
  const [api, setApi] = useState<DirectorStageApi>();
  const [replay, setReplay] = useState<{ id: number; target?: { throughLine?: number } }>({ id: 0 });
  const [runError, setRunError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [pending, setPending] = useState<{ field: TrimField; text: string }>();
  const adapter = productionStageFor(base.stageId);
  const resolve = (source: string) => adapter.resolveProjectAssets(source, id => urls.current.get(id));
  const timeline = cut?.timeline;
  const selected = timeline?.clips[selection];
  const dirty = cut && cut.source !== base.script;
  const sequential = timeline?.positioning === 'replay';
  const playing = progress.status === 'playing';
  const locked = busy || !!pending || discard;

  function fit(layout: EditTimeline) {
    const extent = layout.clips.reduce((end, c) => Math.max(end, c.start + c.length), layout.duration);
    const available = Math.min(1480, window.innerWidth - (window.innerWidth <= 740 ? 10 : 24)) - 136;
    setScale(Math.min(640, Math.max(1, Math.floor(available * 1000 / Math.max(1, extent)))));
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const links = urls.current;
    void (async () => {
      for (const asset of assetsForScript(base.stageId, base.script, assets)) links.set(asset.id, URL.createObjectURL(asset.file));
      const resolved = resolve(base.script);
      const builder = await open(resolved, signal);
      signal.throwIfAborted();
      const timeline = await builder(base.script);
      signal.throwIfAborted();
      if (!timeline.clips.length) throw Error('没有可定位的片段');
      build.current = builder;
      // Start at a legible scale even for a feature-length script.
      if (timeline.duration < 60_000) fit(timeline);
      else setScale(40);
      setSelection(Math.max(0, timeline.clips.findIndex(c => !!c.trim)));
      setCut({ source: base.script, resolved, timeline });
    })().catch(e => { if (!signal.aborted) setError(message(e)); });
    return () => { controller.abort(); links.forEach(url => URL.revokeObjectURL(url)); links.clear(); };
  }, []);

  useEffect(() => {
    if (!api || !cut) return;
    let live = true;
    // A desktop reports steps. Interpolate only inside the current step and resync at every boundary.
    const starts = new Map<number, number>();
    const ends = new Map<number, number>();
    if (sequential) {
      for (const clip of cut.timeline.clips) starts.set(clip.line, clip.start);
      let previous: number | undefined;
      for (const [line, start] of starts) {
        if (previous !== undefined) ends.set(previous, start);
        previous = line;
      }
      if (previous !== undefined) ends.set(previous, cut.timeline.duration);
    }
    let active = -1, elapsed = 0, since = 0, frame = 0;
    const unsubscribe = api.subscribe(next => {
      setProgress(next);
      if (next.elapsedMs !== undefined) { setPreparing(false); setCursor(next.elapsedMs); }
      else if (next.line > 0) {
        setPreparing(false);
        if (active !== next.line) { active = next.line; elapsed = 0; }
        else if (since) elapsed += performance.now() - since;
        since = next.status === 'playing' ? performance.now() : 0;
        cancelAnimationFrame(frame);
        const start = starts.get(active) ?? 0, end = ends.get(active) ?? start;
        const tick = () => {
          const ms = Math.min(end, start + Math.floor(elapsed + (since ? performance.now() - since : 0)));
          setCursor(ms);
          if (since && ms < end) frame = requestAnimationFrame(tick);
        };
        tick();
      }
    });
    if (!sequential || replay.target) {
      setRunError(''); setPreparing(true);
      void api.run(cut.resolved, { baseUrl, throughLine: replay.target?.throughLine, startMs: cursor, startPaused: !sequential }).then(result => {
        if (!live) return;
        setPreparing(false);
        if (result.status === 'failed') setRunError(`第 ${result.line} 行 · ${result.message}`);
        if (result.status === 'completed' && sequential) {
          setCursor(ends.get(replay.target?.throughLine ?? -1) ?? cut.timeline.duration);
        }
      }).catch(e => { if (live) { setPreparing(false); setRunError(message(e)); } });
    } else setPreparing(false);
    return () => { live = false; cancelAnimationFrame(frame); unsubscribe(); api.stop(); };
  }, [api, cut, replay]);

  function restart(throughLine?: number) {
    setApi(undefined); setPreparing(true); setCursor(0);
    setReplay(old => ({ id: old.id + 1, target: { throughLine } }));
  }
  function locate(ms: number) {
    if (!timeline) return;
    if (sequential && progress.status !== 'idle') api?.stop();
    else if (playing) api?.pause();
    setCursor(ms);
    if (!sequential) api?.seek?.(ms);
  }
  function select(clip: EditClip) {
    setSelection(timeline!.clips.indexOf(clip)); locate(clip.start);
  }
  function scrub(ms: number) {
    if (!timeline) return;
    // Keep the active beat selected even when a cue sounds halfway through a line.
    if (!sequential) {
      const time = Math.min(ms, timeline.duration - 1);
      const beat = timeline.clips.findIndex(c => c.trim && c.start <= time && time < c.start + c.length);
      if (beat >= 0) { setSelection(beat); locate(ms); return; }
    }
    // For a replay stage the latest instruction is the target.
    let index = 0;
    for (const [i, clip] of timeline.clips.entries()) {
      if (clip.start <= ms && (clip.start > timeline.clips[index].start || clip.start === timeline.clips[index].start && clip.trim)) index = i;
    }
    setSelection(index); locate(ms);
  }
  async function change(next: typeof history, clip = selected) {
    if (!build.current || !timeline || busy) return;
    setBusy(true); setError('');
    try {
      const source = next.items[next.index];
      const layout = await build.current(source);
      const resolved = resolve(source);
      const index = Math.max(0, layout.clips.findIndex(c => clip?.line === c.line && clip.track === c.track));
      setSelection(index); setCursor(layout.clips[index].start);
      if (sequential) { setApi(undefined); setReplay(old => ({ id: old.id + 1 })); }
      setProgress(INITIAL_STAGE_PROGRESS); setRunError('');
      setHistory(next); setPending(undefined); setCut({ source, timeline: layout, resolved });
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  function edit(clip: EditClip, field: TrimField, value?: number) {
    if (!cut || busy || playing) return;
    if (value !== undefined && trimValue(field, value) === field.value) { setPending(undefined); return; }
    const source = trimScript(cut.source, clip.line, field, value);
    const items = [...history.items.slice(0, history.index + 1), source].slice(-51);
    void change({ items, index: items.length - 1 }, clip);
  }
  function save() {
    if (!cut || locked || !dirty) return;
    setBusy(true); setError('');
    void props.onSave(base, cut.source).catch(e => { setError(message(e)); setBusy(false); });
  }
  function close() {
    if (busy) return;
    if (pending || dirty) { api?.pause(); setDiscard(true); }
    else props.onClose();
  }
  function numeric(clip: EditClip, field: TrimField) {
    const changing = pending?.field === field;
    const value = changing ? pending.text : String(field.value);
    const valid = value !== '' && Number.isSafeInteger(+value) && +value >= field.min && +value <= (field.max ?? 86_400_000);
    return <div className="tl-number" key={field.key}>
      <label><span>{field.label}</span><div className="tl-input-wrap"><Input type="number" inputMode="numeric" min={field.min} max={field.max} step={1} value={value}
        disabled={busy || playing || (!!pending && !changing)} aria-label={field.label} aria-invalid={!valid}
        onChange={e => setPending({ field, text: e.target.value })} onKeyDown={e => {
          if (e.key === 'Enter' && valid) edit(clip, field, +value);
          if (e.key === 'Escape') { e.stopPropagation(); setPending(undefined); }
        }} /><em>ms</em></div></label>
      <div className="tl-number-actions">
        {changing ? <><Button size="icon-sm" aria-label="应用数值" disabled={!valid || busy} onClick={() => edit(clip, field, +value)}><Check size={14} /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="取消数值" onClick={() => setPending(undefined)}><X size={14} /></Button></> :
          field.resettable && <Button size="xs" variant="ghost" disabled={locked || playing} onClick={() => edit(clip, field)}>自动</Button>}
      </div>
      {!valid && <small>{field.min}–{field.max ?? 86_400_000} ms</small>}
    </div>;
  }
  return <Dialog open onOpenChange={value => { if (!value) close(); }}>
    <DialogContent className="studio-dialog tl-editor" showCloseButton={false} onEscapeKeyDown={e => {
      if (discard || pending) { e.preventDefault(); if (discard) setDiscard(false); else setPending(undefined); }
    }}>
      <header>
        <div className="tl-head-title">
          <DialogTitle><Scissors size={15} />剪辑轨道</DialogTitle>
          <DialogDescription>{title} · v{base.revision}{dirty ? ' · 未保存' : ''}</DialogDescription>
        </div>
        <div className="tl-head-actions">
          <Button size="icon-sm" variant="ghost" title="下载当前草稿" aria-label="下载剪辑草稿" disabled={!cut || !!pending} onClick={() => props.onDownload(cut!.source)}><Download size={15} /></Button>
          <Button size="sm" disabled={!dirty || locked} onClick={save}>保存到本集</Button>
          <Button size="icon-sm" variant="ghost" aria-label="关闭剪辑" onClick={close}><X size={15} /></Button>
        </div>
      </header>
      {cut && timeline && selected ? <>
        <div className="tl-workspace">
          <StageMonitor key={replay.id} stageId={base.stageId} framing={framing} picking={false} onReady={setApi} onPick={() => {}} />
          <aside>
            <div className="tl-meta" data-color={selected.color}>
              <i aria-hidden="true" />
              <span>{selected.track}</span>
              <em>L{selected.line} · {timecode(selected.start)}</em>
            </div>
            <strong title={selected.label}>{selected.label}</strong>
            {selected.trim && <div className="tl-fields">{numeric(selected, selected.trim)}{selected.tail && numeric(selected, selected.tail)}</div>}
            <Button size="sm" variant="ghost" className="tl-play-clip" disabled={locked || !api || preparing} onClick={() => {
              if (sequential) restart(selected.line);
              else { api?.seek?.(selected.start); api?.resume(); }
            }}><StepBack size={14} />{sequential ? '回放至此' : '从片段开头播放'}</Button>
          </aside>
        </div>
        <div className="tl-bar">
          <div className="tl-bar-group">
            <Button size="icon-sm" variant="ghost" aria-label="撤销剪辑" title="撤销" disabled={locked || playing || !history.index} onClick={() => void change({ ...history, index: history.index - 1 })}><Undo2 size={15} /></Button>
            <Button size="icon-sm" variant="ghost" aria-label="重做剪辑" title="重做" disabled={locked || playing || history.index === history.items.length - 1} onClick={() => void change({ ...history, index: history.index + 1 })}><Redo2 size={15} /></Button>
          </div>
          <div className="tl-bar-transport">
            <Button size="icon-sm" className="tl-play-btn" aria-label={playing ? '暂停剪辑' : '播放剪辑'} disabled={locked || !api || preparing} onClick={() => {
              if (playing) api?.pause();
              else if (sequential && progress.status !== 'paused') restart();
              else api?.resume();
            }}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</Button>
            <Button size="icon-sm" variant="ghost" aria-label="停止剪辑回放" disabled={locked || !api} onClick={() => {
              if (sequential) { api?.stop(); setCursor(0); }
              else locate(0);
            }}><Square size={13} fill="currentColor" /></Button>
            <output>{timecode(cursor)} <span>/ {sequential && '约 '}{timecode(timeline.duration)}</span></output>
          </div>
          <div className="tl-bar-group">
            <Button size="icon-sm" variant="ghost" aria-label="缩小轨道" disabled={scale <= scales[0]} onClick={() => setScale(scales.filter(n => n < scale).at(-1)!)}><Minus size={14} /></Button>
            <Button size="icon-sm" variant="ghost" aria-label="放大轨道" disabled={scale >= scales.at(-1)!} onClick={() => setScale(scales.find(n => n > scale)!)}><Plus size={14} /></Button>
            <Button size="icon-sm" variant="ghost" aria-label="适应窗口" title="适应窗口" onClick={() => fit(timeline)}><Maximize2 size={14} /></Button>
          </div>
        </div>
        <TimelineTracks timeline={timeline} selected={selected} position={cursor} scale={scale} playing={playing} locked={locked || (preparing && !sequential)}
          select={select} locate={scrub} edit={edit} />
      </> : <div className="tl-loading">{error || '正在读取剧本与素材…'}</div>}
      {cut && (error || runError) && <div role="alert" className="tl-error">{error || runError}</div>}
      {discard && <div className="tl-discard"><strong>放弃未保存的剪辑？</strong>
        <Button size="sm" variant="outline" onClick={() => setDiscard(false)}>继续编辑</Button>
        <Button size="sm" variant="destructive" onClick={props.onClose}>放弃修改</Button></div>}
    </DialogContent>
  </Dialog>;
}
