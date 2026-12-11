import { useRef, useState } from 'react';
import { Image as ImageIcon, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MediaPreviewDialog, { useObjectUrl, type MediaEntry } from './MediaPreviewDialog';
import type { ProjectAsset, ProjectMessage } from './projectStore';

function imageRatio(value?: string) {
  const [width, height] = (value ?? '').split(':').map(Number);
  return width > 0 && height > 0 ? width / height : 16 / 9;
}

function ImagePreview({ asset, ratio, onOpen }: { asset: ProjectAsset; ratio?: string; onOpen(button: HTMLButtonElement): void }) {
  const src = useObjectUrl(asset.file);
  const [dimensions, setDimensions] = useState<{ file: Blob; width: number; height: number }>();
  const [failedSrc, setFailedSrc] = useState<string>();
  const known = dimensions?.file === asset.file ? dimensions : undefined;
  const aspectRatio = known ? known.width / known.height : imageRatio(ratio);
  const width = Math.min(440, aspectRatio * 340, known?.width ?? Infinity);

  return <figure className="studio-chat-image">
    <Button variant="ghost" className="studio-chat-image-open" aria-label={`放大查看 ${asset.name}`} title={asset.name}
      style={{ aspectRatio, width: `min(100%, ${width}px)` }} onClick={event => onOpen(event.currentTarget)}>
      {src && failedSrc !== src ? <img src={src} alt={asset.name} loading="lazy"
        onLoad={event => setDimensions({ file: asset.file, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        onError={() => setFailedSrc(src)} /> : <span className="studio-chat-image-fallback"><ImageIcon size={22} />{failedSrc ? '图片无法显示' : '正在读取图片'}</span>}
      <span className="studio-chat-image-expand" aria-hidden="true"><Maximize2 size={15} /></span>
    </Button>
  </figure>;
}

export default function ChatImages({ message, assets, streaming, onAssets }: {
  message: ProjectMessage; assets: ProjectAsset[]; streaming: boolean; onAssets(): void;
}) {
  const [previewId, setPreviewId] = useState<string>();
  const opener = useRef<HTMLButtonElement>(null);
  if (message.role !== 'assistant') return null;
  const tools = message.tools?.filter(tool => tool.name === 'generate_image') ?? [];
  const referenced = new Set(message.attachments?.flatMap(attachment => typeof attachment === 'string' ? [] : [attachment.ref]));
  const available = new Map(assets.filter(asset => asset.type.startsWith('image/') && referenced.has(`asset:${asset.id}`))
    .map(asset => [`asset:${asset.id}`, asset]));
  const refs = [...new Set([...tools.flatMap(tool => tool.image?.assetRef ?? []), ...referenced])];
  const outputs = new Map(refs.flatMap(ref => { const asset = available.get(ref); return asset ? [[ref, asset] as const] : []; }));
  const rendered = new Set<string>();
  const items: MediaEntry[] = [...outputs.values()].map(asset => ({
    key: asset.id, kind: 'local', asset, name: asset.name, type: asset.type, isImage: true, isAudio: false,
  }));
  const openImage = (asset: ProjectAsset, button: HTMLButtonElement) => { opener.current = button; setPreviewId(asset.id); };
  const cards = tools.flatMap(tool => {
    const ref = tool.image?.assetRef;
    if (ref && rendered.has(ref)) return [];
    const asset = ref && outputs.get(ref);
    if (asset) {
      outputs.delete(ref);
      rendered.add(ref);
      return [<ImagePreview key={tool.id} asset={asset} ratio={tool.image?.size} onOpen={button => openImage(asset, button)} />];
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
  for (const [ref, asset] of outputs) cards.push(<ImagePreview key={ref} asset={asset} onOpen={button => openImage(asset, button)} />);
  const previewIndex = items.findIndex(item => item.key === previewId);
  return cards.length ? <>
    <div className="studio-chat-media">{cards}</div>
    {previewIndex >= 0 && <MediaPreviewDialog items={items} index={previewIndex}
      onChangeIndex={next => setPreviewId(items[next]?.key)} onClose={() => setPreviewId(undefined)}
      onOpenLibrary={onAssets} restoreFocus={() => opener.current?.focus()} />}
  </> : null;
}
