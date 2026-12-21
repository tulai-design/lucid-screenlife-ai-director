import { sameArtifact, type ArtifactRef } from '../director/artifactProtocol.ts';
import { ordinalNumber } from '../director/manuscriptEditing.ts';
import { planFollowup, prosePaste, requestedEditorialNotes } from '../director/creationIntent.ts';
import type { AgentMessage } from '../director/agentProtocol.ts';
import type { ProjectMessage, ProjectResource, StudioEpisode, ManuscriptResource } from './projectStore.ts';

export function episodeDrafts(resources: ProjectResource[], episode: StudioEpisode) {
  return resources.filter((item): item is ManuscriptResource => item.kind === 'manuscript' &&
    item.projectId === episode.projectId && item.artifact.episodeId === episode.id &&
    (!item.shootingSource || item.id === episode.selectedManuscriptId));
}

export function continuationInfo(draft: ManuscriptResource, episodes: StudioEpisode[], resources: ProjectResource[]) {
  return (draft.episodeSources ?? []).map(({ episodeNumber, artifact }) => {
    const episode = episodes.find(item => item.id === artifact.episodeId && item.projectId === draft.projectId);
    const version = episode ? reviewVersions([], resources, episode).findIndex(ref => sameArtifact(ref, artifact)) + 1 : 0;
    const label = `第 ${episodeNumber} 集${version ? ` V${version}` : ''}`;
    const change = !episode ? '已移除' : !version ? '原稿已移除' :
      !episode.selectedManuscriptId ? '已取消定稿' : episode.selectedManuscriptId !== artifact.id ? '已换稿' : '';
    return { label, change };
  });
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
  const recent = messages.slice().reverse();
  const current = recent.find(item => item.manuscriptProposal)?.manuscriptProposal?.artifact;
  if (recent[0]?.role === 'user' && recent[0].text.trim() === request.trim()) recent.shift();
  const last = recent.find(item => item.role === 'user' || item.manuscriptProposal || item.designPlan || item.proposal);
  const openCard = last?.manuscriptProposal?.status !== 'rejected' && last?.manuscriptProposal?.artifact;
  const numbered = /第\s*([一二三四五六七八九十两零\d]+)\s*版|(?:原稿\s*|看\s*|改\s*|^)[vV]\s*(\d+)(?![\d.])/.exec(request);
  const title = /(?:看|打开|修改|重写|原稿|按|改编|拍|用).*?《([^》]+)》/.exec(request)?.[1];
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
  const active = current ?? available.find(item => item.id === episode.selectedManuscriptId)?.artifact ??
    (available.length === 1 ? available[0].artifact : undefined);
  return { selected, explicit, available, versions, active, openCard };
}

// A plan can use an unapproved manuscript without selecting it for the episode.
// A pasted premise or an unrelated idea must not inherit a dormant draft.
export function planDraft(target: ReturnType<typeof reviewTarget>, request: string, approved?: ArtifactRef) {
  const pointsToDraft = target.explicit || /这(?:一|个)?版|这(?:篇|份|个)(?:小说|原稿|故事|稿子)|按(?:当前|刚才的?)?(?:原稿|小说)|刚才(?:写的|那篇)|刚写的|最新(?:版|原稿)/.test(request);
  const followsCard = !approved && target.openCard && planFollowup(request);
  if (!pointsToDraft && !followsCard || !target.available.length && !target.explicit) return;
  if (!target.selected) throw Error('请指定拍摄方案要用的原稿版本。');
  if (approved && !sameArtifact(approved, target.selected.artifact)) {
    throw Error('指定版本与本集定稿不同。请先从原稿卡选择要改编的版本。');
  }
  return target.selected.artifact;
}

// Once a manuscript is selected it supplies the story. Keep subsequent direction
// and discussion, without replaying the writing session or the editor's verdict.
export function planningConversation(messages: ProjectMessage[], request: string): AgentMessage[] {
  const conversation: AgentMessage[] = [];
  const reviewing = new Set(messages.flatMap(message => message.editorialNotes?.length && message.roundId ? [message.roundId] : []));
  for (const message of messages.slice(0, -1).reverse()) {
    if (message.manuscriptProposal) break;
    if (message.editorialNotes || reviewing.has(message.id) || message.roundId && reviewing.has(message.roundId)) continue;
    if (message.role === 'user') {
      const { request: text, reference } = prosePaste(message.text);
      if (reference) break;
      if (text.trim()) conversation.push({ role: 'user', text });
    } else if (message.role === 'assistant' && message.member === 'director' && !message.failure && message.text.trim()) {
      conversation.push({ role: 'assistant', member: 'director', text: message.text });
    }
  }
  return [...conversation.reverse(), { role: 'user', text: request }];
}

export function selectedEditorialNotes(messages: ProjectMessage[], draft: ArtifactRef, request: string) {
  const numbers = requestedEditorialNotes(request);
  if (!numbers.length) return;
  const report = messages.slice().reverse().find(item => item.role === 'assistant' && item.member === 'director' && item.editorialNotes);
  return numbers.map(number => {
    const note = report?.editorialNotes?.find(item => item.number === number);
    if (!note) throw Error(`最近一次审稿里找不到第${number}条。请指出想改的原文。`);
    if (!note.artifact) throw Error(`第${number}条没能定位到唯一版本和原文。请点明要改哪一版、哪一句。`);
    if (!sameArtifact(note.artifact, draft)) throw Error(`第${number}条对应另一版原稿。请指定那一版，或对当前版本重新审稿。`);
    return note;
  });
}

// Resolve every requested version against the same numbering as the manuscript cards.
// An unavailable or ambiguous choice invalidates the whole comparison.
export function editorialDrafts(target: ReturnType<typeof reviewTarget>, request: string) {
  const { versions, active, available } = target;
  const activeIndex = active ? versions.findIndex(ref => sameArtifact(ref, active)) : -1;
  const indices = new Set<number>();
  const selectors = /第\s*([一二三四五六七八九十两零\d]+)\s*版|[vV]\s*(\d+)(?![\d.])|《([^》]+)》|上一版|上一个版本|最早的一版|最新版|最新原稿|这版|这一版|当前版/g;
  for (const [word, num, v, title] of request.matchAll(selectors)) {
    if (num || v) indices.add(ordinalNumber(num ?? v) - 1);
    else if (title) {
      const matches = available.filter(item => item.title === title);
      if (matches.length !== 1) return [];
      indices.add(versions.findIndex(ref => sameArtifact(ref, matches[0].artifact)));
    } else if (word.startsWith('上')) indices.add(activeIndex - 1);
    else if (word.startsWith('最早')) indices.add(0);
    else if (word.startsWith('最新')) indices.add(versions.length - 1);
    else indices.add(activeIndex);
  }
  const compare = /哪一?版|几版|各版|所有版本|几份原稿|所有原稿|两版|两个版本|排名|排序/.test(request);
  if (!indices.size && compare) {
    if (/两版|两个版本/.test(request) && versions.length !== 2) return [];
    versions.forEach((_, i) => indices.add(i));
  } else if (!indices.size && target.selected) {
    indices.add(versions.findIndex(ref => sameArtifact(ref, target.selected!.artifact)));
  } else if (indices.size === 1 && active && !/集/.test(request) && /对比|比较|比一比|哪一?版/.test(request)) {
    indices.add(activeIndex);
  }
  if ((compare || !/集/.test(request) && /对比|比较|比一比/.test(request)) && indices.size < 2) return [];
  const drafts = [];
  for (const index of indices) {
    const artifact = versions[index];
    if (!artifact || !available.some(item => sameArtifact(item.artifact, artifact))) return [];
    drafts.push({ version: index + 1, artifact });
  }
  return drafts;
}

export function reviewState(messages: ProjectMessage[]) {
  const latest = messages.slice().reverse().find(item => item.manuscriptProposal);
  if (!latest) return messages;
  return messages.map(item => item !== latest && item.manuscriptProposal?.status === 'pending'
    ? { ...item, manuscriptProposal: { ...item.manuscriptProposal, status: 'superseded' as const } } : item);
}
