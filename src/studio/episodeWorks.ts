import { productionStageFor } from '../stages/production.ts';
import { mediaPreviewMessage } from './chatMediaAttachments.ts';
import { draftReviewStatus, episodeDrafts, reviewVersions } from './manuscriptReview.ts';
import { isProposalStale, type ProjectAsset, type ProjectResource, type StudioChat, type StudioEpisode } from './projectStore.ts';

export interface EpisodeWork {
  id: string;
  kind: 'manuscript' | 'plan' | 'script' | 'image' | 'video' | 'audio' | 'export';
  title: string;
  meta: string;
  status?: string;
  createdAt: number;
  source?: { chatId: string; messageId: string };
  asset?: ProjectAsset;
  manuscriptId?: string;
}

// Streaming text changes the conversation on every token. Reuse parsed references for unchanged scripts.
const references = new WeakMap<object, { script: string; stageId: string; ids: string[] }>();
function referencedAssets(owner: { script: string }, stageId: StudioEpisode['stageId']) {
  const entry = references.get(owner);
  if (entry?.script === owner.script && entry.stageId === stageId) return entry.ids;
  const ids = [...productionStageFor(stageId).referencedAssets(owner.script)];
  references.set(owner, { script: owner.script, stageId, ids });
  return ids;
}

// Only include assets delivered to this episode or used by one of its scripts.
export function episodeWorks(episode: StudioEpisode, chats: StudioChat[], resources: ProjectResource[], assets: ProjectAsset[]) {
  const works = new Map<string, EpisodeWork>();
  const media = new Map(assets.filter(a => a.projectId === episode.projectId).map(a => [`asset:${a.id}`, a]));
  const used = new Set(referencedAssets(episode, episode.stageId));
  let hasCurrentScript = false;
  function add(item: EpisodeWork) {
    const existing = works.get(item.id);
    if (!existing || existing.createdAt < item.createdAt || (item.asset && item.status && !existing.status)) works.set(item.id, item);
  }
  function addMedia(ref: string, source?: EpisodeWork['source'], status?: string) {
    const asset = media.get(ref);
    if (!asset) return;
    const [kind] = asset.type.split('/');
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio') return;
    add({ id: ref, kind, title: asset.name, createdAt: asset.addedAt, asset, source, status,
      meta: asset.voiceTake ? `配音 · ${asset.voiceTake.speaker || asset.voiceTake.text}` :
        kind === 'audio' ? '声音' : kind === 'video' ? '视频' : '画面' });
  }
  const drafts = new Map(episodeDrafts(resources, episode).map(item => [item.id, item]));
  const related = chats.filter(chat => chat.projectId === episode.projectId && chat.episodeId === episode.id);
  const versions = reviewVersions(related.flatMap(chat => chat.messages), resources, episode);
  const labels = new Map(versions.map((ref, i) => [ref.id, `原稿 V${i + 1}`]));
  for (const chat of related) {
    let version = 0;
    for (const msg of chat.messages) {
      const source = { chatId: chat.id, messageId: msg.id };
      const base = { source, createdAt: msg.startedAt ?? chat.updatedAt };
      const draft = msg.manuscriptProposal;
      if (draft && draft.episodeId === episode.id) {
        const resource = drafts.get(draft.resourceId);
        add({ ...base, id: `draft:${draft.resourceId}`, kind: 'manuscript', title: resource?.title || '故事原稿', meta: `${labels.get(draft.resourceId) ?? '原稿'} · ${chat.title}`,
          status: draftReviewStatus(draft, episode).label });
      }
      if (msg.designPlan) add({ ...base, id: `plan:${msg.id}`, kind: 'plan', title: '拍摄方案', meta: chat.title });
      const proposal = msg.proposal;
      if (proposal) {
        for (const id of referencedAssets(proposal, episode.stageId)) used.add(id);
        const current = proposal.status === 'applied' && proposal.script === episode.script && proposal.baseRevision + 1 === episode.revision;
        if (current) hasCurrentScript = true;
        add({ ...base, id: `script:${msg.id}`, kind: 'script', title: proposal.roughCut ? `粗剪 V${++version}` : '剧本候选', meta: chat.title,
          status: current ? '已应用' : proposal.status === 'applied' ? '应用时快照' : proposal.status === 'rejected' ? '已舍弃' :
            isProposalStale(episode, proposal) ? '需重新试跑' : proposal.kept ? '已保留' : '待审阅' });
      }
      const record = msg.videoExport;
      if (record) add({ ...base, id: `export:${record.requestId}`, kind: 'export', title: record.options.format === 'wav' ? '声音导出 · WAV' : '成片导出 · MP4',
        meta: chat.title, status: record.job?.status === 'completed' ? '已完成' : record.status === 'approval' ? '待确认' : record.status === 'failed' ? '失败' : '导出记录' });
      if (msg.role !== 'assistant') continue;
      for (const approval of chat.visualApprovals ?? []) if (approval.taskId === msg.id) addMedia(approval.target.id, source,
        ({ pending:'待确认', approved:'已采用', rejected:'已退回', superseded:'已替换' })[approval.status]);
      for (const entry of mediaPreviewMessage(msg, assets).attachments ?? []) addMedia(typeof entry === 'string' ? entry : entry.ref, source);
      for (const tool of msg.tools ?? []) {
        if (tool.image?.assetRef) addMedia(tool.image.assetRef, source);
        for (const ref of tool.media?.assetRefs ?? []) addMedia(ref, source);
      }
    }
  }
  if (episode.script.trim() && !hasCurrentScript) add({ id: `episode:${episode.id}`, kind: 'script', title: '本集剧本',
    createdAt: episode.updatedAt, meta: episode.scriptFile, status: episode.revision ? `第 ${episode.revision} 版` : undefined });
  for (const row of drafts.values()) if (!works.has(`draft:${row.id}`)) add({ id: `draft:${row.id}`, kind: 'manuscript', title: row.title,
    manuscriptId: row.id, createdAt: row.createdAt, meta: labels.get(row.id) ?? '原稿', status: row.id === episode.selectedManuscriptId ? '已定稿' : undefined });
  for (const [ref, asset] of media) if (used.has(asset.id) || asset.voiceTake?.episodeId === episode.id) addMedia(ref);
  return [...works.values()].sort((a, b) => b.createdAt - a.createdAt);
}
