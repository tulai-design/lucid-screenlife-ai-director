import { sameArtifact, type ArtifactRef } from '../director/artifactProtocol.ts';
import { ordinalNumber } from '../director/manuscriptEditing.ts';
import type { ProjectMessage, ProjectResource, StudioEpisode, ManuscriptResource } from './projectStore.ts';

export function episodeDrafts(resources: ProjectResource[], episode: StudioEpisode) {
  return resources.filter((item): item is ManuscriptResource => item.kind === 'manuscript' &&
    item.projectId === episode.projectId && item.artifact.episodeId === episode.id &&
    (!item.shootingSource || item.id === episode.selectedManuscriptId));
}

export function draftReviewStatus(card: NonNullable<ProjectMessage['manuscriptProposal']>, episode: StudioEpisode) {
  const applied = episode.selectedManuscriptId === card.resourceId;
  const stale = episode.id !== card.episodeId || (episode.selectedManuscriptId ?? null) !== card.previousId && !applied;
  const label = applied ? '已定稿' : card.status === 'rejected' ? '未采用' : stale ? '历史原稿' :
    card.status === 'saved' ? '已保存' : card.status === 'pending' ? '待审阅' : '历史原稿';
  return { label, canReview: !applied && !stale && (card.status === 'saved' || card.status === 'pending') };
}

// UI labels and chat commands use the same chronological order, even after
// opening an older draft or branching off an earlier version in another chat.
export function reviewVersions(messages: ProjectMessage[], resources: ProjectResource[] = [], episode?: StudioEpisode) {
  const versions = new Map<string, { ref: ArtifactRef; createdAt: number }>();
  if (episode) for (const item of episodeDrafts(resources, episode)) {
    versions.set(item.id, { ref: item.artifact, createdAt: item.createdAt });
  }
  for (const message of messages) {
    const ref = message.manuscriptProposal?.artifact;
    if (ref && !versions.has(ref.id)) versions.set(ref.id, { ref, createdAt: message.startedAt ?? Number.MAX_SAFE_INTEGER });
  }
  return [...versions.values()].sort((a, b) => a.createdAt - b.createdAt).map(item => item.ref);
}

export function reviewTarget(messages: ProjectMessage[], resources: ProjectResource[], episode: StudioEpisode, request: string) {
  const available = episodeDrafts(resources, episode);
  const versions = reviewVersions(messages, resources, episode);
  const current = messages.slice().reverse().find(item => item.manuscriptProposal)?.manuscriptProposal?.artifact;
  const numbered = /第\s*([一二三四五六七八九十两零\d]+)\s*版|(?:原稿\s*|看\s*|改\s*|^)[vV]\s*(\d+)(?![\d.])/.exec(request);
  const title = /(?:看|打开|修改|重写|原稿).*?《([^》]+)》/.exec(request)?.[1];
  const previous = /上一版|上一个版本|最早的一版/.test(request);
  const explicit = Boolean(title || numbered || previous);
  let chosen = current;
  if (numbered) chosen = versions[ordinalNumber(numbered[1] ?? numbered[2]) - 1];
  else if (previous) {
    const index = current ? versions.findIndex(item => sameArtifact(item, current)) : versions.length - 1;
    chosen = versions[/最早/.test(request) ? 0 : index - 1];
  } else if (title) {
    const named = available.filter(item => item.title === title);
    chosen = named.length === 1 ? named[0].artifact : undefined;
  } else if (/最新版|最新的稿|最新原稿/.test(request)) chosen = versions.at(-1);
  const selected = chosen ? available.find(item => sameArtifact(item.artifact, chosen)) : explicit ? undefined :
    available.find(item => item.id === episode.selectedManuscriptId) ?? (available.length === 1 ? available[0] : undefined);
  return { selected, explicit, available, versions };
}

export function reviewState(messages: ProjectMessage[]) {
  const latest = messages.slice().reverse().find(item => item.manuscriptProposal);
  if (!latest) return messages;
  return messages.map(item => item !== latest && item.manuscriptProposal?.status === 'pending'
    ? { ...item, manuscriptProposal: { ...item.manuscriptProposal, status: 'superseded' as const } } : item);
}
