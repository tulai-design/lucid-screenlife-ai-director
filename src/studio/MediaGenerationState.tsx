import { useEffect, useState } from 'react';
import { AudioLines, Film, ImageIcon, Music2 } from 'lucide-react';

const media = {
  image: { label: '图片', Icon: ImageIcon },
  audio: { label: '音频', Icon: AudioLines },
  music: { label: '音乐', Icon: Music2 },
  video: { label: '视频', Icon: Film },
  media: { label: '媒体', Icon: Film },
} as const;

export function generationRatio(size: string | undefined, fallback: number) {
  const [width, height] = (size ?? '').split(':').map(Number);
  return width > 0 && height > 0 ? width / height : fallback;
}

function VideoWaitTime({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return <small aria-live="off" className="tabular-nums">已用 {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</small>;
}

export default function MediaGenerationState({ kind, detail, aspectRatio, startedAt }: {
  kind: keyof typeof media;
  detail?: string;
  aspectRatio?: number;
  startedAt?: number;
}) {
  const { label, Icon } = media[kind];
  const phase = detail?.split(' · ')[0];
  const stage = phase?.startsWith('正在保存') || phase?.startsWith('正在下载') ? 'saving' : phase?.includes('排队') ? 'queued' : 'running';
  const simulated = kind === 'image' && phase === '模拟生图';
  const title = simulated ? phase : phase?.startsWith('正在重查') ? '正在重查进度' : phase?.startsWith('正在下载') ? `正在下载${label}`
    : phase?.includes('参考素材') ? '正在准备素材' : detail?.includes('正在提交媒体任务') ? `正在提交${label}`
    : stage === 'saving' ? `正在保存${label}` : stage === 'queued' ? `${label}生成排队中` : `正在生成${label}`;
  const secondary = simulated ? detail?.split(' · ').slice(1).join(' · ') : phase && stage === 'running' && !phase.startsWith('正在生成') ? phase : undefined;
  const stageText = { queued: '排队中，轮到时自动开始', running: kind === 'music' ? '正在创作，通常需要 1–3 分钟' : '正在生成', saving: '正在保存到项目' }[stage];
  const width = aspectRatio ? Math.min(440, aspectRatio * 285) : undefined;

  if (kind === 'music') return <div className="studio-gen-music" data-generation-kind={kind} data-stage={stage} role="status">
    <div className="studio-gen-music-cover" aria-hidden="true"><i /><i /><i /><Music2 size={30} /></div>
    <div className="studio-gen-music-body">
      <span className="studio-gen-kicker"><span className="studio-music-eq" aria-hidden="true"><i /><i /><i /></span>AI 音乐 · {stage === 'queued' ? '排队中' : stage === 'saving' ? '保存中' : '创作中'}</span>
      <span className="studio-gen-skeleton" data-size="title" aria-hidden="true" />
      <span className="studio-gen-skeleton" data-size="sub" aria-hidden="true" />
      <span className="studio-gen-track" aria-hidden="true"><i /></span>
      <small>{secondary ?? stageText}</small>
    </div>
  </div>;

  if (kind === 'audio') return <div className="studio-gen-audio" data-generation-kind={kind} data-stage={stage} role="status">
    <div className="studio-gen-audio-pill" aria-hidden="true">
      <span className="studio-gen-audio-dot" />
      <span className="studio-gen-audio-wave">{Array.from({ length: 36 }, (_, index) =>
        <i key={index} style={{ animationDelay: `${-index * 90}ms`, height: `${28 + (index * 37) % 62}%` }} />)}</span>
      <span className="studio-gen-audio-time">{stage === 'saving' ? '保存中' : stage === 'queued' ? '排队中' : '生成中'}</span>
    </div>
    <small>{secondary ?? stageText}</small>
  </div>;

  return <div className="studio-media-generating" data-generation-kind={kind} data-stage={stage} role="status"
    style={width ? { width: `min(100%, ${width}px)`, aspectRatio } : undefined}>
    {kind === 'video' && <div className="studio-gen-video" aria-hidden="true">
      <span className="studio-gen-video-sheen" />
      <span className="studio-gen-video-corners"><i /><i /><i /><i /></span>
      <span className="studio-gen-video-holes">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</span>
      <span className="studio-gen-video-line"><i /></span>
    </div>}
    {kind === 'image' && <div className="studio-generation-image-fallback" aria-hidden="true" />}
    <div className="studio-generation-caption">
      <span className="studio-generation-icon"><Icon size={16} aria-hidden="true" /></span>
      <div><strong>{title}</strong>{kind === 'video' && startedAt !== undefined
        ? <VideoWaitTime startedAt={startedAt} /> : secondary && <small>{secondary}</small>}</div>
    </div>
  </div>;
}
