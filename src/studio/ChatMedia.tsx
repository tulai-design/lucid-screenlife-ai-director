import { AudioLines, Film, Music2 } from 'lucide-react';
import type { ProjectAsset, ProjectMessage } from './projectStore';
import { useObjectUrl } from './MediaPreviewDialog';
import StudioMediaPlayer, { MusicPlayer, VoicePlayer } from './StudioMediaPlayer';
import MediaGenerationState, { generationRatio } from './MediaGenerationState';
import ArtifactLibrary from './ArtifactLibrary';
import type { ArtifactRef } from '../director/artifactProtocol';

export function chatMediaFiles(message: ProjectMessage, assets: ProjectAsset[]) {
  const refs = new Set(message.attachments?.flatMap(item => typeof item === 'string' ? [item] : [item.ref]) ?? []);
  return assets.filter(asset => refs.has('asset:' + asset.id) && /^(audio|video)\//.test(asset.type));
}

function Media({ asset, title, delivery, projectId, music: musicTask }: {
  asset: ProjectAsset; music: boolean; title: string; delivery?: { ref: ArtifactRef; summary: string }; projectId: string;
}) {
  const src = useObjectUrl(asset.file);
  const cover = useObjectUrl(asset.cover);
  const video = asset.type.startsWith('video/');
  const music = !video && (asset.source?.kind === 'generated' && asset.source.music === true || musicTask);
  const format = asset.name.split('.').pop()?.toUpperCase();
  const artifact = delivery && <ArtifactLibrary projectId={projectId} initial={delivery.ref} label={`查看「${title}」的制作工件`} iconOnly />;
  if (!src) return null;
  if (music) return <figure className="studio-media-card" data-kind="music">
    <MusicPlayer src={src} name={asset.name} title={title} cover={cover} kicker="AI 音乐" subtitle={`Suno${format ? ` · ${format}` : ''}`} />
    {artifact}
  </figure>;
  if (!video) return <figure className="studio-media-card" data-kind="audio">
    <div className="studio-voice-row"><VoicePlayer src={src} name={asset.name} seed={asset.id} />{artifact}</div>
    <figcaption title={asset.name}>{title}</figcaption>
  </figure>;
  return <figure className="studio-chat-media" data-kind="video">
    <figcaption>
      <Film size={15} aria-hidden="true" />
      <strong title={asset.name}>{title}</strong>
      {format && <span>{format}</span>}
      {artifact}
    </figcaption>
    <StudioMediaPlayer key={asset.id} src={src} name={asset.name} video />
  </figure>;
}

export default function ChatMedia({ message, assets, streaming, projectId }: {
  message: ProjectMessage; assets: ProjectAsset[]; streaming: boolean; projectId: string;
}) {
  const files = chatMediaFiles(message, assets);
  const deliveries = message.artifactDeliveries?.filter(item => item.ref.kind === 'asset') ?? [];
  const tasks = message.tools?.filter(tool => (tool.name === 'generate_media' || tool.name === 'generate_speech') && tool.state !== 'done') ?? [];
  if (!files.length && !tasks.length) return null;
  const isMusic = message.tools?.some(tool => tool.name === 'generate_media' && tool.media?.kind === 'music') ?? false;
  const total = new Map<string, number>();
  for (const file of files) total.set(file.name, (total.get(file.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  return <div className="studio-chat-media-list">
    {files.map(asset => {
      const base = asset.name.replace(/\.[^.]+$/, '');
      const nth = (seen.get(asset.name) ?? 0) + 1;
      seen.set(asset.name, nth);
      const title = (total.get(asset.name) ?? 0) > 1 ? `${base} · 版本 ${nth}` : base;
      return <Media key={asset.id} asset={asset} title={title} projectId={projectId} music={isMusic}
        delivery={deliveries.find(row => row.ref.id === 'asset:' + asset.id)} />;
    })}
    {tasks.map(tool => {
      const line = tool.media?.missingProfileText;
      if (line) {
        const audition = files.some(file => file.voiceTake?.text === line && !file.voiceTake.node);
        return <p key={tool.id} className="studio-chat-media-status"><AudioLines size={15} aria-hidden="true" />
          {audition ? '同句已有自由试音，未使用声音档案' : '缺少声音档案，本次未发起合成'}
          <span>· {line}</span>
        </p>;
      }
      const kind = tool.media?.kind ?? 'media';
      if (streaming && tool.state === 'running') return <MediaGenerationState key={tool.id} kind={kind} detail={tool.detail} startedAt={tool.startedAt}
        aspectRatio={kind === 'video' ? generationRatio(tool.media?.aspectRatio, 16 / 9) : undefined} />;
      const Icon = kind === 'audio' ? AudioLines : kind === 'music' ? Music2 : Film;
      const label = kind === 'audio' ? '音频' : kind === 'video' ? '视频' : kind === 'music' ? '音乐' : '媒体';
      return <p key={tool.id} className="studio-chat-media-status"><Icon size={15} aria-hidden="true" />
        {message.replyStatus === 'stopped' ? `已停止等待${label}` : `${label}生成未完成`}
        {tool.state === 'error' && tool.detail && <span>· {tool.detail}</span>}
      </p>;
    })}
  </div>;
}
