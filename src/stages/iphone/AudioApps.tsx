import { useEffect, useState } from 'react';
import { Headphones, Pause, Play, RotateCcw, RotateCw, Search, Volume1, Volume2 } from 'lucide-react';
import { Slider } from 'radix-ui';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { duration, songs, type Device } from './phone';
import { MediaControls } from './SpringBoard';

function Timeline({ player, state, index }: Pick<Device,'player' | 'state'> & { index: number }) {
  const [{ position, length }, update] = useState({ position:0, length:0 });
  useEffect(() => {
    const audio = player.current!;
    const sync = () => update({ position: audio.currentTime, length: audio.duration || 0 });
    sync();
    audio.addEventListener('timeupdate',sync);
    audio.addEventListener('durationchange',sync);
    return () => {
      audio.removeEventListener('timeupdate',sync);
      audio.removeEventListener('durationchange',sync);
    };
  }, [player]);
  const active = state.song === index && length > 0;
  return <div className="ip-timeline">
    <Slider.Root className="ip-seek" disabled={!active} value={[active ? position : 0]} max={active ? length : 1} step={.01}
      onValueChange={([value]) => { player.current!.currentTime = value; }}>
      <Slider.Track><Slider.Range /></Slider.Track><Slider.Thumb aria-label="播放进度" />
    </Slider.Root>
    <small>{duration(active ? Math.floor(position) : 0)}</small>
    <small>{active ? '−' + duration(Math.ceil(length-position)) : '−−:−−'}</small>
  </div>;
}

export function AudioApps(d:Device) {
  const {state:s,dispatch,player}=d;
  const [query,search] = useState('');
  const track = songs[s.song];
  const source = s.app === 'podcasts' || s.app === 'memos' ? s.app : 'music';
  const toggle = (song:number) => dispatch({type:'patch',value:{song,source,playing:s.song!==song || !s.playing}});
  const playing = (i:number) => s.song===i && s.playing;
  const control = (i:number) => playing(i) ? <Pause fill="currentColor" /> : <Play fill="currentColor" />;
  if (s.app==='memos') return <div className="ip-page-body ip-memos"><h1>所有录音</h1>
    <label className="ip-filter"><Search size={18} /><Input placeholder="搜索" value={query} onChange={e=>search(e.target.value)} /></label>
    {['雨夜','栈桥的海浪'].map((title,i) => title.includes(query) &&
      <section key={i}>
        <Button onClick={() => toggle(4-i)}><span>{title}<small>6月{9-i}日</small></span>{control(4-i)}</Button>
        {s.song === 4-i && <Timeline {...d} index={4-i} />}
      </section>)}
  </div>;
  if (s.app==='podcasts') {
    const seek = (delta:number) => { const audio = player.current!; audio.currentTime = Math.max(0,audio.currentTime+delta); };
    return <div className="ip-page-body ip-podcast">
      <div style={{backgroundImage:'linear-gradient(transparent 30%, #102335),url('+songs[3].art+')'}} />
      <small>2025年6月8日</small><b>{songs[3].title}</b><span>{songs[3].artist}</span>
      <Timeline {...d} index={3} />
      <div className="ip-transport">
        <Button aria-label="后退 15 秒" disabled={s.song!==3} onClick={()=>seek(-15)}><RotateCcw />15</Button>
        <Button aria-label={playing(3)?'暂停':'播放'} onClick={()=>toggle(3)}>{control(3)}</Button>
        <Button aria-label="前进 30 秒" disabled={s.song!==3} onClick={()=>seek(30)}><RotateCw />30</Button>
      </div>
      <div className="ip-loudness"><Volume1 />
        <Slider.Root className="ip-seek" value={[s.prefs.volume]} max={1} step={.01}
          onValueChange={([volume])=>dispatch({type:'prefs',value:{volume}})}>
          <Slider.Track><Slider.Range /></Slider.Track><Slider.Thumb aria-label="音量" />
        </Slider.Root><Volume2 /></div>
    </div>;
  }
  return <div className="ip-page-body ip-music">
    <h1>音乐</h1><img src={track.art} alt="" /><h2>{track.title}</h2><p>{track.artist}</p>
    <Timeline {...d} index={s.song} /><MediaControls {...d} />
    <div className="ip-scroll">{songs.map((item,i) => <Button key={item.title} className="ip-row" aria-pressed={s.song===i} onClick={() => toggle(i)}>
      {playing(i) ? <Headphones /> : <Play />}{item.title}</Button>)}</div></div>;
}
