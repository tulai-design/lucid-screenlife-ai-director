import { lazy, Suspense, useCallback, useRef, useState } from 'react';
import { Image as ImageIcon, Maximize2 } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { Button } from '@/components/ui/button';
import MediaPreviewDialog, { useObjectUrl, type MediaEntry } from './MediaPreviewDialog';
import MediaGenerationState, { generationRatio } from './MediaGenerationState';
import type { ProjectAsset, ProjectMessage } from './projectStore';
import ArtifactLibrary from './ArtifactLibrary';
import type { ArtifactRef } from '../director/artifactProtocol';

const ChatImageGenerationEffect = lazy(() => import('./ChatImageGenerationEffect'));

function ImagePreview({ asset, ratio, detail, onOpen, projectId, delivery }: {
  asset?: ProjectAsset; projectId?: string; delivery?: { ref: ArtifactRef; summary: string };
  ratio?: string;
  detail?: string;
  onOpen?(button: HTMLButtonElement): void;
}) {
  const src = useObjectUrl(asset?.file);
  const reducedMotion = useReducedMotion();
  const hadPendingState = useRef(!asset);
  const [dimensions, setDimensions] = useState<{ file: Blob; width: number; height: number }>();
  const [failedSrc, setFailedSrc] = useState<string>();
  const [revealed, setRevealed] = useState(false);
  const finishReveal = useCallback(() => setRevealed(true), []);
  const known = dimensions?.file === asset?.file ? dimensions : undefined;
  const useEffectOverlay = hadPendingState.current && !reducedMotion && !revealed && !failedSrc;
  const aspectRatio = useEffectOverlay || !known ? generationRatio(ratio, hadPendingState.current ? 1 : 16 / 9) : known.width / known.height;
  const width = Math.min(440, aspectRatio * 340, known?.width ?? Infinity);

  return <figure className="studio-chat-image" style={{ width: `min(100%, ${width}px)` }}>
    <div className="studio-chat-image-frame" style={{ aspectRatio }}>
      {asset ? <Button variant="ghost" className="studio-chat-image-open" aria-label={`放大查看 ${asset.name}`} title={asset.name}
        onClick={event => onOpen?.(event.currentTarget)}>
        {src && failedSrc !== src ? <img src={src} alt={asset.name} loading={hadPendingState.current ? 'eager' : 'lazy'}
          onLoad={event => setDimensions({ file: asset.file, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
          onError={() => setFailedSrc(src)} /> : <span className="studio-chat-image-fallback"><ImageIcon size={22} />{failedSrc ? '图片无法显示' : '正在读取图片'}</span>}
        <span className="studio-chat-image-expand" aria-hidden="true"><Maximize2 size={15} /></span>
      </Button> : <MediaGenerationState kind="image" detail={detail} />}
      {asset && delivery && projectId && <span className="studio-chat-image-artifact"><ArtifactLibrary projectId={projectId} initial={delivery.ref} label={`查看「${asset.name}」的制作工件`} iconOnly /></span>}
      {useEffectOverlay && <Suspense fallback={null}><ChatImageGenerationEffect src={known ? src : undefined} onRevealed={finishReveal} /></Suspense>}
    </div>
  </figure>;
}

export default function ChatImages({ message, assets, streaming, onAssets, projectId }: {
  message: ProjectMessage; assets: ProjectAsset[]; streaming: boolean; onAssets(): void; projectId: string;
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
  const deliveryOf = (asset: ProjectAsset) => message.artifactDeliveries?.find(row => row.ref.id === `asset:${asset.id}`);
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
      return [<ImagePreview key={tool.id} asset={asset} ratio={tool.image?.size} projectId={projectId} delivery={deliveryOf(asset)} onOpen={button => openImage(asset, button)} />];
    }

    if (streaming && (tool.state === 'running' || tool.state === 'done' && ref)) return [
      <ImagePreview key={tool.id} ratio={tool.image?.size} detail={tool.state === 'done' ? '正在保存图片' : tool.detail} />,
    ];
    if (tool.state === 'error' || tool.state === 'running' || ref) {
      const stopped = message.replyStatus === 'stopped';
      return [<p key={tool.id} className="studio-chat-media-status"><ImageIcon size={15} />
        {stopped ? '已停止等待图片' : tool.state === 'running' ? '生图已中断' : tool.state === 'done' ? '图片未保存到素材库' : '生图未完成'}
        {tool.state === 'error' && tool.detail && <span>· {tool.detail}</span>}
      </p>];
    }
    return [];
  });
  for (const [ref, asset] of outputs) cards.push(<ImagePreview key={ref} asset={asset} projectId={projectId} delivery={deliveryOf(asset)} onOpen={button => openImage(asset, button)} />);
  const previewIndex = items.findIndex(item => item.key === previewId);
  return cards.length ? <>
    <div className="studio-chat-media-list">{cards}</div>
    {previewIndex >= 0 && <MediaPreviewDialog items={items} index={previewIndex}
      onChangeIndex={next => setPreviewId(items[next]?.key)} onClose={() => setPreviewId(undefined)}
      onOpenLibrary={onAssets} restoreFocus={() => opener.current?.focus()} />}
  </> : null;
}
