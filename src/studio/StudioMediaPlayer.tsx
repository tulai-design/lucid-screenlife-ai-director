import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function StudioMediaPlayer({ src, video = false, name }: { src: string; video?: boolean; name: string }) {
  const media = useRef<HTMLMediaElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const format = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const props = {
    src, preload: 'metadata', onPlay: () => setPlaying(true), onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false), onTimeUpdate: () => setTime(media.current?.currentTime ?? 0),
    onLoadedMetadata: () => { const value = media.current?.duration; setDuration(value && Number.isFinite(value) ? value : 0); },
    onError: () => setError('媒体无法播放，可下载后查看'),
  };
  function seek(delta: number) {
    if (media.current && duration) media.current.currentTime = Math.max(0, Math.min(duration, media.current.currentTime + delta));
  }
  return <div className="studio-media-player" aria-label={name}>
    {video ? <video ref={element => { media.current = element; }} {...props} playsInline /> : <audio ref={element => { media.current = element; }} {...props} />}
    <div className="studio-media-player-controls">
      <Button variant="ghost" size="icon-sm" aria-label={playing ? '暂停媒体' : '播放媒体'} onClick={() => {
        if (playing) media.current?.pause(); else void media.current?.play().catch(() => setError('播放未能开始，请重试'));
      }}>{playing ? <Pause size={16} /> : <Play size={16} />}</Button>
      <Button variant="ghost" size="icon-sm" aria-label="后退 10 秒" disabled={!duration} onClick={() => seek(-10)}><RotateCcw size={15} /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="前进 10 秒" disabled={!duration} onClick={() => seek(10)}><RotateCw size={15} /></Button>
      <span>{format(time)} / {format(duration)}</span>
      <Button variant="ghost" size="icon-sm" aria-label={muted ? '取消静音' : '静音'} onClick={() => { if (media.current) media.current.muted = !muted; setMuted(!muted); }}>{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</Button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
