import { Slider } from '@base-ui/react/slider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Music2, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

// Decode only short takes. Longer material still gets a seek bar without a second full audio buffer.
function TakeWaveform({ file, time, duration, onSeek }: { file: Blob; time: number; duration: number; onSeek(time: number): void }) {
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    if (!duration || duration > 120 || typeof OfflineAudioContext === 'undefined') return;
    let live = true;
    void file.arrayBuffer().then(async bytes => {
      if (!live) return;
      const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes);
      if (!live) return;
      const values = Array<number>(112).fill(0);
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const data = audio.getChannelData(channel);
        for (let i = 0; i < data.length; i++) {
          const index = Math.floor(i * values.length / data.length);
          values[index] = Math.max(values[index], Math.abs(data[i]));
        }
      }
      const max = Math.max(0.01, ...values);
      setPeaks(values.map(peak => Math.sqrt(peak / max)));
    }).catch(() => { /* The media player remains usable without waveform decoding. */ });
    return () => { live = false; };
  }, [file, duration]);
  if (!duration) return null;
  return <Slider.Root className="dub-wave" value={time} step={0.01} largeStep={0.5} max={duration} onValueChange={onSeek}>
    <Slider.Control><Slider.Track className="dub-wave-track">
      {peaks.map((level, i) => <i key={i} aria-hidden data-played={i < time / duration * peaks.length} style={{ height: `${Math.max(4, level * 92)}%` }} />)}
      <Slider.Thumb aria-label="录音试听进度" getAriaValueText={() => `${time.toFixed(2)} 秒`} />
    </Slider.Track></Slider.Control>
  </Slider.Root>;
}

export default function StudioMediaPlayer({ src, video = false, name, take }: { src: string; video?: boolean; name: string; take?: Blob }) {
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
    {take && <TakeWaveform file={take} time={time} duration={duration} onSeek={value => {
      if (media.current) media.current.currentTime = value;
      setTime(value);
    }} />}
    <div className="studio-media-player-controls">
      <Button variant="ghost" size="icon-sm" aria-label={playing ? '暂停媒体' : '播放媒体'} onClick={() => {
        if (playing) media.current?.pause(); else void media.current?.play().catch(() => setError('播放未能开始，请重试'));
      }}>{playing ? <Pause size={16} /> : <Play size={16} />}</Button>
      {!take && <><Button variant="ghost" size="icon-sm" aria-label="后退 10 秒" disabled={!duration} onClick={() => seek(-10)}><RotateCcw size={15} /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="前进 10 秒" disabled={!duration} onClick={() => seek(10)}><RotateCw size={15} /></Button></>}
      <span>{take ? `${time.toFixed(2)} / ${duration.toFixed(2)} 秒` : `${format(time)} / ${format(duration)}`}</span>
      <Button variant="ghost" size="icon-sm" aria-label={muted ? '取消静音' : '静音'} onClick={() => { if (media.current) media.current.muted = !muted; setMuted(!muted); }}>{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</Button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function useAudio(src: string) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const element = <audio ref={audio} src={src} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
    onEnded={() => { setPlaying(false); setTime(0); }} onTimeUpdate={() => setTime(audio.current?.currentTime ?? 0)}
    onLoadedMetadata={() => { const value = audio.current?.duration; setDuration(value && Number.isFinite(value) ? value : 0); }}
    onError={() => setError('音频无法播放，可下载后查看')} />;
  return {
    element, playing, time, duration, error, progress: duration ? Math.min(1, time / duration) : 0,
    toggle() { if (playing) audio.current?.pause(); else void audio.current?.play().catch(() => setError('播放未能开始，请重试')); },
    seekTo(ratio: number) { if (audio.current && duration) { audio.current.currentTime = Math.max(0, Math.min(1, ratio)) * duration; setTime(audio.current.currentTime); } },
  };
}

function seekRatio(event: React.MouseEvent<HTMLElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  return box.width ? (event.clientX - box.left) / box.width : 0;
}

/** 语音条风格：胶囊 + 圆形播放键 + 波形 + 时长，用于音效、对白等音频。 */
export function VoicePlayer({ src, name, seed: key = name }: { src: string; name: string; seed?: string }) {
  const player = useAudio(src);
  const bars = useMemo(() => {
    let seed = [...key].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
    return Array.from({ length: 36 }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return 18 + (seed >>> 8) % 82; });
  }, [key]);
  const active = Math.round(player.progress * bars.length);
  return <div className="studio-voice-player" data-playing={player.playing ? '' : undefined} aria-label={name}>
    {player.element}
    <Button variant="ghost" size="icon" className="studio-voice-play" aria-label={player.playing ? '暂停音频' : '播放音频'} onClick={player.toggle}>
      {player.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
    </Button>
    <Button variant="ghost" className="studio-voice-wave" aria-label="拖动播放进度" disabled={!player.duration} onClick={event => player.seekTo(seekRatio(event))}>
      {bars.map((height, index) => <i key={index} data-on={index < active ? '' : undefined} style={{ height: `${height}%` }} />)}
    </Button>
    <span className="studio-voice-time">{clock(player.playing || player.time ? player.time : player.duration)}</span>
    {player.error && <p role="alert">{player.error}</p>}
  </div>;
}

/** 音乐卡片风格：封面 + 标题 + 进度条。 */
export function MusicPlayer({ src, name, title, subtitle, cover, kicker }: {
  src: string; name: string; title: string; subtitle?: string; cover?: string; kicker?: string;
}) {
  const player = useAudio(src);
  return <div className="studio-music-player" data-playing={player.playing ? '' : undefined} aria-label={name}>
    {player.element}
    <div className="studio-music-cover">
      {cover ? <img src={cover} alt="" /> : <Music2 size={28} aria-hidden="true" />}
      <Button variant="ghost" size="icon" className="studio-music-play" aria-label={player.playing ? '暂停音乐' : '播放音乐'} onClick={player.toggle}>
        {player.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </Button>
    </div>
    <div className="studio-music-body">
      <span className="studio-music-kicker"><span className="studio-music-eq" aria-hidden="true"><i /><i /><i /></span>{player.playing ? '正在播放' : kicker ?? '音乐'}</span>
      <strong title={title}>{title}</strong>
      {subtitle && <small>{subtitle}</small>}
      <div className="studio-music-progress">
        <span>{clock(player.time)}</span>
        <Button variant="ghost" className="studio-music-seek" aria-label="拖动播放进度" disabled={!player.duration} onClick={event => player.seekTo(seekRatio(event))}>
          <Progress value={player.progress * 100} />
        </Button>
        <span>{clock(player.duration)}</span>
      </div>
      {player.error && <p role="alert">{player.error}</p>}
    </div>
  </div>;
}
