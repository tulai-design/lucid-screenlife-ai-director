import { useMemo, useState } from 'react';
import { ArrowUpRight, AudioLines, Film, Image as ImageIcon, Mic, Music2, Paintbrush } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { generationNames, type MediaProposal } from '../director/tulaiMedia';
import { GenerationDialog, type Creation } from './TulaiGenerationDialog';
import { GenerationRow, useGenerationOrders } from './TulaiDeliveries';
import type { Submission } from './tulaiGenerationClient';
import type { ProjectAsset, ProjectMessage, StudioChat, StudioProject } from './projectStore';
import { tulaiWorkspace } from './demoConfig';
import ChatMedia from './ChatMedia';
import ChatImages from './ChatImages';

const icons = { portrait: ImageIcon, edit: Paintbrush, video: Film, speech: Mic, music: Music2, sound: AudioLines };

export function useChatGeneration({ project, chat, visible, assets, onAssets, onSaved, onLibrary }: {
  project: StudioProject; chat: StudioChat; visible: boolean; assets: ProjectAsset[];
  onAssets(): void; onSaved(asset: ProjectAsset): void; onLibrary(): void;
}) {
  const [creation, create] = useState<Creation>();
  const [submitted, submit] = useState<Submission>();
  const enabled = tulaiWorkspace && visible;
  const { jobs, remove, failure } = useGenerationOrders(enabled ? project.id : undefined, submitted);
  const outputs = useMemo(() => {
    const index = new Map<string, ProjectAsset[]>();
    if (enabled) for (const asset of assets) {
      if (asset.source?.kind !== 'generated' || !asset.source.proposalId || asset.projectId !== project.id) continue;
      const key = asset.source.proposalId;
      const list = index.get(key) ?? [];
      list.push(asset);
      index.set(key, list);
    }
    return index;
  }, [assets, project.id, enabled]);
  function suggestions(message: ProjectMessage) {
    if (!enabled || message.role !== 'assistant') return null;
    return message.tools?.map(tool => {
      const draft = tool.creation;
      if (!draft || tool.name !== 'prepare_media' || tool.state !== 'done') return null;
      const proposalId = [chat.id, message.id, tool.id].join('/');
      const job = jobs.find(item => item.proposalId === proposalId && item.chatId === chat.id);
      const files = outputs.get(proposalId);
      const Icon = icons[draft.kind];
      const preview = files && { ...message, tools: [], artifactDeliveries: [],
        attachments: files.map(({ id, name, type }) => ({ ref: 'asset:' + id, name, type })) };
      return <div className="studio-media-suggestion" key={proposalId}>
        {preview && <>
          <ChatImages message={preview} assets={assets} streaming={false} onAssets={onAssets} projectId={project.id} />
          <ChatMedia message={preview} assets={assets} streaming={false} projectId={project.id} />
        </>}
        {job ? <GenerationRow key={job.id} job={job} initial={submitted?.job.id === job.id ? submitted.status : undefined}
          onRemove={remove} onSaved={items => items.forEach(onSaved)} />
          : failure ? <Button size="sm" variant="outline" onClick={onLibrary}>到媒体素材核对订单<ArrowUpRight /></Button>
          : <Button size="sm" variant="outline" className="studio-media-draft" onClick={() => create({ ...draft, proposalId })}>
              <Icon />{files ? '重新制作' : '查看'}{generationNames[draft.kind]}{files ? '' : '草稿'}
              {!files && <span>{draft.prompt}</span>}<ArrowUpRight />
            </Button>}
      </div>;
    });
  }
  return {
    suggestions,
    artifactActions: tulaiWorkspace ? { episodeId: chat.episodeId, create: (draft: MediaProposal) => create(draft) } : undefined,
    dialog: enabled && creation && <GenerationDialog creation={creation} assets={assets}
      target={{ projectId: project.id, episodeId: chat.episodeId, chatId: chat.id, title: project.title }}
      onQueued={value => { if (creation.proposalId) submit(value); else onLibrary(); }} close={() => create(undefined)} />,
  };
}
