import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Camera, Clock, Image, Layers, MessageSquare, Monitor, Music2, Subtitles, User, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { trimValue, type EditClip, type EditTimeline, type TrimField } from '../director/editTimeline';

export const timecode = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${(ms % 60000 / 1000).toFixed(3).padStart(6, '0')}`;
const TRACK_HEADER_W = 104;

function trackIcon(name: string) {
  if (name.includes('对白') || name.includes('消息')) return MessageSquare;
  if (name.includes('字幕')) return Subtitles;
  if (name.includes('背景')) return Image;
  if (name.includes('桌面')) return Monitor;
  if (name.includes('配乐')) return Music2;
  if (name.includes('音效') || name.includes('声音')) return Volume2;
  if (name.includes('镜头')) return Camera;
  if (name.includes('角色')) return User;
  if (name.includes('等待')) return Clock;
  return Layers;
}

interface Props {
  timeline: EditTimeline;
  selected: EditClip;
  position: number;
  playing: boolean;
  scale: number;
  locked: boolean;
  select: (clip: EditClip) => void;
  locate: (time: number) => void;
  edit: (clip: EditClip, field: TrimField, value: number) => void;
}

// Stack colliding clips instead of hiding simultaneous commands behind one another.
function lanes(clips: EditClip[], unit: number) {
  const groups = new Map<string, { rows: number[]; items: { clip: EditClip; row: number }[] }>();
  for (const clip of clips) {
    if (!groups.has(clip.track)) groups.set(clip.track, { rows: [], items: [] });
    const group = groups.get(clip.track)!;
    let row = group.rows.findIndex(end => end <= clip.start);
    if (row === -1) row = group.rows.length;
    group.rows[row] = clip.start + Math.max(clip.length, 14 / unit);
    group.items.push({ clip, row });
  }
  return [...groups];
}

type Drag = { clip: EditClip; field: TrimField; origin: number; value: number };
export default function TimelineTracks({ timeline, selected, position, playing, scale, locked, select, locate, edit }: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>();
  const [region, setRegion] = useState({ x: 0, width: 1000 });
  const unit = scale / 1000;
  const groups = useMemo(() => lanes(timeline.clips, unit), [timeline, unit]);
  const extent = useMemo(() => timeline.clips.reduce((end, c) => Math.max(end, c.start + c.length), timeline.duration), [timeline]);
  const width = Math.max(extent * unit + 36, region.width - TRACK_HEADER_W);
  const tick = [500, 1000, 2000, 5000, 10000, 30000, 60000, 120000].find(n => n * unit >= 85)!;
  const first = Math.max(0, region.x - 300), last = region.x + region.width + 300;
  const times = [];
  for (let ms = Math.floor(first / (tick * unit)) * tick; ms <= extent && ms * unit <= last; ms += tick) times.push(ms);
  useEffect(() => {
    const view = scroll.current!;
    const update = () => setRegion({ x: view.scrollLeft, width: view.clientWidth });
    const observer = new ResizeObserver(update);
    observer.observe(view);
    view.addEventListener('scroll', update);
    return () => { observer.disconnect(); view.removeEventListener('scroll', update); };
  }, []);
  useEffect(() => {
    const view = scroll.current!;
    const px = position * unit;
    if (px < view.scrollLeft || px > view.scrollLeft + view.clientWidth - 90) view.scrollLeft = Math.max(0, px - view.clientWidth * .3);
  }, [position, unit]);

  function timeAt(event: PointerEvent<HTMLButtonElement>) {
    return Math.max(0, Math.min(timeline.duration, Math.round((event.clientX - event.currentTarget.getBoundingClientRect().left) / unit)));
  }
  function valueAt(event: PointerEvent<HTMLButtonElement>, d: Drag) {
    const step = event.altKey ? 1 : 50;
    return trimValue(d.field, d.field.value + Math.round((event.clientX - d.origin) / unit / step) * step);
  }
  function handle(clip: EditClip, field: TrimField, tail: boolean) {
    return <Button variant="ghost" size="icon-xs" className="tl-handle" data-tail={tail} disabled={locked || playing}
      aria-label={`调整第 ${clip.line} 行${field.label}`} title={`拖动调整${field.label}，方向键微调`}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault(); edit(clip, field, field.value + (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 500 : 50));
      }} onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ clip, field, origin: event.clientX, value: field.value });
      }} onPointerMove={event => {
        if (drag && event.currentTarget.hasPointerCapture(event.pointerId)) setDrag({ ...drag, value: valueAt(event, drag) });
      }} onPointerUp={event => {
        if (drag && event.currentTarget.hasPointerCapture(event.pointerId)) edit(clip, field, valueAt(event, drag));
        setDrag(undefined);
      }} onPointerCancel={() => setDrag(undefined)} onLostPointerCapture={() => setDrag(undefined)} />;
  }
  return <div className="tl-scroll" ref={scroll}>
    <div className="tl-grid" data-scale={scale} style={{ width: width + TRACK_HEADER_W }}>
      <div className="tl-row tl-ruler"><strong aria-hidden="true" />
        <Button variant="ghost" className="tl-scale" aria-label="定位时间" style={{ backgroundSize: `${unit * tick / 5}px 6px` }}
          disabled={locked} onPointerDown={event => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId); locate(timeAt(event));
          }} onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) locate(timeAt(event)); }}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault(); locate(Math.max(0, Math.min(timeline.duration, position + (event.key === 'ArrowLeft' ? -100 : 100))));
            }
          }}>
          {times.map(ms => <span key={ms} style={{ left: ms * unit }}>{timecode(ms).slice(0, tick === 500 ? -2 : -4)}</span>)}
        </Button>
      </div>
      {groups.map(([track, { rows, items }]) => {
        const Icon = trackIcon(track);
        return <div key={track} className="tl-row"><strong><Icon size={13} aria-hidden="true" /><span>{track}</span></strong>
        <div className="tl-lane" style={{ height: rows.length * 36 + 6 }}>
          {items.map(({ clip, row }, index) => {
            const moving = drag?.clip === clip;
            if (!moving && (clip.start * unit > last || (clip.start + clip.length) * unit < first)) return null;
            const active = clip === selected;
            const length = clip.length + (moving ? drag.value - drag.field.value : 0);
            const tail = moving && drag.field === clip.tail ? drag.value : clip.tail?.value ?? 0;
            const size = Math.max(12, length * unit - 2);
            const title = `L${clip.line} · ${clip.label} · ${timecode(clip.start)}`;
            return <div className="tl-item" data-color={clip.color} data-selected={active} data-moving={moving} key={index}
              style={{ left: clip.start * unit, top: 4 + row * 36, width: size }}>
              <Button variant="ghost" className="tl-block" aria-pressed={active} aria-label={title} title={title} disabled={locked} onClick={() => select(clip)}>
                {tail > 0 && <i style={{ width: `${100 * tail / Math.max(length, 1)}%` }} />}
                {size < 32 ? <b aria-hidden="true" /> : <span>{clip.label}</span>}
              </Button>
              {clip.trim && (active || moving || size > 32) && handle(clip, clip.trim, false)}
              {active && clip.tail && handle(clip, clip.tail, true)}
              {moving && <output>{drag.field.label} {drag.value} ms</output>}
            </div>;
          })}
        </div>
      </div>;
      })}
      <div className="tl-playhead" style={{ left: TRACK_HEADER_W + position * unit }} />
    </div>
  </div>;
}
