import { useEffect, useState } from 'react';
import { Download, FolderOpen, Image as ImageIcon, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { ProjectAsset, ProjectMessage } from './projectStore';

function ImagePreview({ asset, onAssets }: { asset: ProjectAsset; onAssets(): void }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(asset.file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [asset.file]);

  if (!src) return null;
  return <figure className="studio-chat-image">
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" className="studio-chat-image-open" aria-label={`放大查看 ${asset.name}`}>
          <img src={src} alt={asset.name} loading="lazy" />
          <span className="studio-chat-image-expand" aria-hidden="true"><Maximize2 size={15} /></span>
        </Button>
      </DialogTrigger>
      <DialogContent className="studio-dialog studio-chat-image-viewer" aria-describedby={undefined}>
        <DialogTitle>{asset.name}</DialogTitle>
        <img src={src} alt={asset.name} />
        <div className="studio-chat-export-actions">
          <Button size="sm" variant="outline" asChild><a href={src} download={asset.name}><Download size={14} /> 下载图片</a></Button>
          <DialogClose asChild><Button size="sm" variant="ghost" onClick={onAssets}><FolderOpen size={14} /> 在资源库查看</Button></DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  </figure>;
}

export default function ChatImages({ message, assets, streaming, onAssets }: {
  message: ProjectMessage; assets: ProjectAsset[]; streaming: boolean; onAssets(): void;
}) {
  if (message.role !== 'assistant') return null;
  const tools = message.tools?.filter(tool => tool.name === 'generate_image') ?? [];
  const outputs = new Map(assets.filter(asset => asset.type.startsWith('image/') && message.attachments?.some(attachment =>
    typeof attachment !== 'string' && attachment.ref === `asset:${asset.id}`)).map(asset => [`asset:${asset.id}`, asset]));
  const cards = tools.flatMap(tool => {
    const ref = tool.image?.assetRef;
    const asset = ref && outputs.get(ref);
    if (asset) {
      outputs.delete(ref);
      return [<ImagePreview key={tool.id} asset={asset} onAssets={onAssets} />];
    }

    if (streaming && (tool.state === 'running' || tool.state === 'done' && ref)) {
      const [width, height] = (tool.image?.size ?? '1:1').split(':').map(Number);
      const aspectRatio = width > 0 && height > 0 ? width / height : 1;
      return [<figure key={tool.id} className="studio-chat-image" role="status">
        <figcaption className="sr-only"> {tool.state === 'done' ? '正在保存图片' : '正在生成图片'}</figcaption>
        <div className="studio-chat-image-loading" aria-hidden="true"
          style={{ aspectRatio, width: `min(100%, ${Math.min(440, aspectRatio * 340)}px)` }} />
      </figure>];
    }
    if (tool.state === 'error' || tool.state === 'running' || ref) {
      const stopped = message.replyStatus === 'stopped';
      return [<p key={tool.id} className="studio-chat-media-status"><ImageIcon size={15} />
        {stopped ? '已停止等待图片' : tool.state === 'running' ? '生图已中断' : tool.state === 'done' ? '图片未保存到素材库' : '生图未完成'}
        {tool.state === 'error' && tool.detail && <span>· {tool.detail}</span>}
      </p>];
    }
    return [];
  });
  for (const [ref, asset] of outputs) cards.push(<ImagePreview key={ref} asset={asset} onAssets={onAssets} />);
  return cards.length ? <div className="studio-chat-media">{cards}</div> : null;
}
