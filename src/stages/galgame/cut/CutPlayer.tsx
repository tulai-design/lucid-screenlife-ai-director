import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Slider } from '@base-ui/react/slider';
import { ArrowLeft, Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { PlayerAudio } from '../audio';
import { defaults } from '../progress';
import { sampleTimeline, type Timeline } from '../engine/timeline';
import type { Work } from '../work';
import { Playback, type Position } from './playback';
import { CutPicture } from './CutPicture';
import './review.css';

export type Edition = { label: string; cut: Timeline };
const two = (n: number) => String(n).padStart(2, '0');
const timecode = (ms: number) => `${two(Math.floor(ms / 60000))}:${two(Math.floor(ms / 1000) % 60)}.${two(Math.floor(ms / 10) % 100)}`;

const ShotList = memo(function ShotList({ work, cut, index, edit, player }: {
  work: Work; cut: Timeline; index: number; edit: number; player: Playback;
}) {
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => { active.current?.scrollIntoView({ block: 'nearest' }); }, [index]);
  return <aside className="cut-list" aria-label="分镜列表">
    <header><h2>分镜</h2><span>{two(index + 1)} / {two(cut.beats.length)}</span></header>
    <div>{cut.beats.map(({ frame }, i) => {
      const { prompt } = frame;
      const speaker = prompt.kind !== 'say' ? '停留' : prompt.speaker ? work.story.manifest.actors[prompt.speaker].name :
        prompt.direction?.layout === 'chapter' ? '章节' : prompt.direction?.layout === 'sfx' ? '拟声' : '旁白';
      return <Button key={frame.node} data-beat={frame.node} aria-current={index === i ? 'true' : undefined}
        ref={index === i ? active : undefined} onClick={() => player.seek(frame.time)}>
        <span className="cut-number">{two(i + 1)}</span>
        <span className="cut-script"><small><time>{timecode(frame.time)}</time>{speaker}
          {edit === i && <em>改动处</em>}</small>
          <span>{prompt.kind === 'wait' ? `停留 ${prompt.ms / 1000} 秒` : prompt.text}</span></span>
      </Button>;
    })}</div>
  </aside>;
});

export function CutPlayer({ work, editions, poster, onBack }: { work: Work; editions: Edition[]; poster?: string; onBack: () => void }) {
  const [{ cut, ms, playing }, setPosition] = useState<Position>({ cut: editions[0].cut, ms: 0, playing: false });
  const [cover, setCover] = useState(true);
  const [muted, setMuted] = useState(false);
  const [warning, warn] = useState('');
  const audio = useMemo(() => new PlayerAudio(work.url, warn), [work]);
  const player = useMemo(() => new Playback(editions[0].cut, audio, next => {
    if (next.playing || next.ms) setCover(false);
    setPosition(next);
  }), [editions, audio]);
  const resume = useRef(false);
  const edit = useMemo(() => editions[0].cut.beats.findIndex(({ endMs }, i) =>
    editions.some(version => version.cut.beats[i]?.endMs !== endMs)), [editions]);
  const { durationMs, beats } = cut;
  const ended = ms === durationMs;
  const sample = sampleTimeline(cut, ended ? ms - 1 : ms)!;
  const { index } = sample;
  const toggle = () => player.position.playing ? player.pause() : player.play();
  const move = (step: number) => {
    const beat = beats[index + step];
    if (beat) player.seek(beat.frame.time);
  };
  useEffect(() => {
    const visibility = () => { if (document.hidden) { resume.current = false; player.pause(); } };
    document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('visibilitychange', visibility); player.dispose(); };
  }, [player]);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (event.key === 'Escape') onBack();
      else if (target.closest('input')) return;
      else if (event.key === 'ArrowLeft') move(-1);
      else if (event.key === 'ArrowRight') move(1);
      else if (event.key === ' ' && !target.closest('button')) toggle();
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [index, cut, player, onBack]);
  const playLabel = playing ? '暂停' : ended ? '从头播放' : '播放';
  return <main className="cut-review" aria-label="剪辑预览" data-time={ms} data-playing={playing}>
    <header className="cut-header">
      <Button aria-label="返回鉴赏" title="返回鉴赏" onClick={onBack}><ArrowLeft /></Button>
      <h1>{work.story.manifest.title}</h1><span>剪辑预览</span>
      <div role="group" aria-label="版本对比">
        {editions.map(edition => <Button key={edition.label} aria-pressed={edition.cut === cut} onClick={() => {
          if (edition.cut !== cut) player.seek(player.position.ms, player.position.playing, edition.cut);
        }}>{edition.label}</Button>)}
      </div>
    </header>
    <div className="cut-workspace">
      <section className="cut-monitor" aria-label="试映">
        <CutPicture work={work} cut={cut} sample={sample}>
          {cover && poster && <Button className="cut-poster" onClick={toggle} aria-label="开始试映">
            <img alt="" src={work.url(poster)} />
            <span><strong>{work.story.manifest.title}</strong><span><Play />开始试映</span><small>含闪光与画面晃动</small></span>
          </Button>}
        </CutPicture>
        <div className="cut-console">
          <Slider.Root className="cut-slider" value={ms} step={10} largeStep={1000} max={durationMs}
            onValueChange={value => {
              if (player.position.playing) resume.current = true;
              player.seek(value, false);
            }} onValueCommitted={() => {
              if (resume.current && player.position.ms < durationMs) player.play();
              resume.current = false;
            }}>
            <Slider.Control className="cut-seek"><Slider.Track className="cut-track">
              <Slider.Indicator className="cut-progress" />
              {beats.slice(1).map(({ frame }) => <i key={frame.node} style={{ left: `${100 * frame.time / durationMs}%` }} />)}
              <Slider.Thumb className="cut-thumb" aria-label="播放进度" getAriaValueText={() => timecode(ms)} />
            </Slider.Track></Slider.Control>
          </Slider.Root>
          <div className="cut-tools">
            <Button title="上一幕" aria-label="上一幕" disabled={!index} onClick={() => move(-1)}><SkipBack /></Button>
            <Button className="cut-play" title={playLabel} aria-label={playLabel} onClick={toggle}>{playing ? <Pause /> : ended ? <RotateCcw /> : <Play />}</Button>
            <Button title="下一幕" aria-label="下一幕" disabled={index === beats.length - 1} onClick={() => move(1)}><SkipForward /></Button>
            <time>{timecode(ms)} <span>/ {timecode(durationMs)}</span></time>
            {beats[edit] && <Button className="cut-repeat" title="从改动处播放" aria-label="从改动处播放" onClick={() => player.seek(beats[edit].frame.time, true)}>
              <RotateCcw /><span>重看改动</span></Button>}
            <Button aria-label={muted ? '开启声音' : '静音'} title={muted ? '开启声音' : '静音'} onClick={() => {
              audio.configure({ ...defaults, mute: !muted }); setMuted(!muted);
            }}>{muted ? <VolumeX /> : <Volume2 />}</Button>
          </div>
          {warning && <span className="cut-warning" role="status">{warning}</span>}
        </div>
      </section>
      <ShotList work={work} cut={cut} index={index} edit={edit} player={player} />
    </div>
  </main>;
}
