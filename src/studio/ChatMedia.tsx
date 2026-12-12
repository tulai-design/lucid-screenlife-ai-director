import { Loader2 } from 'lucide-react';
import type { ProjectAsset, ProjectMessage } from './projectStore';
import { useObjectUrl } from './MediaPreviewDialog';
import StudioMediaPlayer from './StudioMediaPlayer';

function Media({ asset }: { asset: ProjectAsset }) {
  const src = useObjectUrl(asset.file);
  return <figure className="studio-chat-media"><figcaption>{asset.name}</figcaption>{src && <StudioMediaPlayer key={asset.id} src={src} name={asset.name} video={asset.type.startsWith('video/')} />}</figure>;
}
export default function ChatMedia({ message, assets, streaming }: { message: ProjectMessage; assets: ProjectAsset[]; streaming: boolean }) {
  const refs = new Set(message.attachments?.flatMap(item => typeof item === 'string' ? [item] : [item.ref]) ?? []);
  const files = assets.filter(asset => refs.has('asset:' + asset.id) && /^(audio|video)\//.test(asset.type));
  const generating = streaming && message.tools?.find(tool => tool.name === 'generate_media' && tool.state === 'running');
  if (!files.length && !generating) return null;
  return <div className="studio-chat-media-list">
    {files.map(asset => <Media key={asset.id} asset={asset} />)}
    {generating && <div className="studio-media-generating" role="status"><Loader2 size={18} className="animate-spin" /><span>{generating.detail ?? '正在准备媒体'}</span></div>}
  </div>;
}
