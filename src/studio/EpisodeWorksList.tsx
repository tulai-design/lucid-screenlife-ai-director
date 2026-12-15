import { useState } from 'react';
import { ArrowUpRight, AudioLines, Clapperboard, Download, FileText, Film, Image as ImageIcon, NotebookPen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MediaPreviewDialog, { useObjectUrl } from './MediaPreviewDialog';
import type { EpisodeWork } from './episodeWorks';

const icons = { manuscript: FileText, plan: NotebookPen, script: Clapperboard, image: ImageIcon, video: Film, audio: AudioLines, export: Download };
function WorkIcon({ item }: { item: EpisodeWork }) {
  const src = useObjectUrl(item.kind === 'image' ? item.asset?.file : item.asset?.cover);
  const Icon = icons[item.kind];
  return <span className="studio-inspector-output-icon" data-kind={item.kind}>{src ? <img loading="lazy" src={src} alt="" /> : <Icon size={18} />}</span>;
}

export default function EpisodeWorksList({ works, onOpen }: { works: EpisodeWork[]; onOpen(item: EpisodeWork): void }) {
  const [preview, setPreview] = useState<{ id: string; opener: HTMLElement }>();
  const items = works.flatMap(({ asset, kind }) => asset ? [{ key: asset.id, kind: 'local' as const, asset, name: asset.name,
    type: asset.type, isImage: kind === 'image', isAudio: kind === 'audio' }] : []);
  const index = items.findIndex(item => item.key === preview?.id);
  if (!works.length) return <p className="studio-live-empty">这一集的原稿、方案、素材和粗剪会收在这里。</p>;
  return <ul className="studio-inspector-outputs creation-works-list">
    {works.map(item => <li key={item.id}>
      <Button variant="ghost" className="studio-inspector-output-row" onClick={event => item.asset
        ? setPreview({ id: item.asset.id, opener: event.currentTarget }) : onOpen(item)}>
        <WorkIcon item={item} />
        <span className="studio-inspector-output-copy"><strong title={item.title}>{item.title}</strong><small>{item.meta}</small></span>
        {item.status && <span className="studio-inspector-output-state">{item.status}</span>}
      </Button>
      {item.asset && item.source && <Button size="icon-sm" variant="ghost" aria-label={`定位 ${item.title} 的对话`} onClick={() => onOpen(item)}><ArrowUpRight /></Button>}
    </li>)}
    {preview && index >= 0 && <MediaPreviewDialog items={items} index={index} onChangeIndex={i => setPreview({ ...preview, id: items[i].key })}
      onClose={() => setPreview(undefined)} restoreFocus={() => preview.opener.focus()} />}
  </ul>;
}
