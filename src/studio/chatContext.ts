import { productionStageFor } from '../stages/production.ts';
import { reviewDubbing, voiceReviewSummary } from './dubbingReview.ts';
import { stageBinding } from '../stages/registry.ts';
import { reviewTarget } from './manuscriptReview.ts';
import { creativeMode, prosePaste, wantsProse, writingMode } from '../director/creationIntent.ts';
import { authorBrief, creativeBrief, creativeBriefSchema } from '../director/creativeBrief.ts';
import { PRODUCTION_PROTOCOL } from '../director/productionContract.ts';
import { AGENT_ASSET_CATALOG_LIMIT, EPISODE_TITLE_LIMIT, MANUSCRIPT_CATALOG_LIMIT, MANUSCRIPT_REASON_LIMIT, MANUSCRIPT_TEXT_LIMIT, SPECIALIST_ROLES, STUDIO_ROLES,
  isSpecialistRole, type AgentAsset, type AgentInput, type AgentMessage, type RoleSettings, type SpecialistRole,
} from '../director/agentProtocol.ts';
import { LOCAL_SKILL_ID, selectedRoleSkills, type DirectorSkill } from '../director/capabilities.ts';
import { MAX_COMPACTION_BATCH_CHARS, MAX_CONTEXT_HISTORY_CHARS, MAX_CONTEXT_MESSAGES, estimateTokens, compactionBudget,
  type ContextSummary, type CompactionInput, type CompactionResult, MAX_CONTEXT_SUMMARY_CHARS } from '../director/contextProtocol.ts';
import type { StageFraming, VideoExportOptions } from '../director/stageApi.ts';
import type { ReasoningEffort } from '../director/modelReasoning.ts';
import type { ProjectAsset, ProjectMessage, ProjectResource, StudioChat, StudioEpisode, StudioProject } from './projectStore.ts';
import { passedCandidates } from './projectStore.ts';
import { wantsDirectScript, wantsManuscriptFinalization } from '../director/creationIntent.ts';

export type BundledAgentAsset = Omit<AgentAsset, 'image'> & { src: string };

interface InputContext {
  project: StudioProject;
  episode: StudioEpisode;
  assets: ProjectAsset[];
  bundled: ReadonlyMap<string, BundledAgentAsset>;
  resources: ProjectResource[];
  manuscriptEpisodes: ReadonlyMap<string, number>;
  framing?: StageFraming;
  videoExport?: VideoExportOptions;
  roles: RoleSettings;
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
  reasoningEffort?: ReasoningEffort | 'default';
}

export function compactedPrefix(chat: StudioChat) {
  if (!chat.contextSummary) return 0;
  const end = chat.messages.findIndex(message => message.id === chat.contextSummary?.throughMessageId);
  return end < 0 ? 0 : end + 1;
}

export function activeSummary(chat: StudioChat) {
  return compactedPrefix(chat) ? chat.contextSummary : undefined;
}

function messageContext(message: ProjectMessage): AgentMessage | undefined {
  if (message.role === 'assistant' && message.member && message.member !== 'director') {
    const outcome = message.handoff?.outcome;
    const refs = message.artifactDeliveries?.map(item => item.ref) ?? [];
    const card = message.manuscriptProposal;
    if (!outcome && !refs.length && !card) return;
    return { role: 'assistant', member: message.member, text: JSON.stringify({ role: message.member, status: outcome?.status ?? '交付已保存', summary: outcome?.summary, artifacts: outcome?.outputArtifacts ?? refs, manuscript: card && { artifact: card.artifact, status: card.status }, issues: outcome?.issues ?? [] }) };
  }
  if (message.role === 'system' || !message.text.trim() && !message.attachments?.length && !message.tools?.length &&
      !message.proposal && !message.manuscriptProposal && !message.failure && !message.videoExport) return;
  // Keep user decisions, file references and tool receipts available even in a
  // round where a member delivered exclusively through tools.
  const details = [
    message.attachments?.length ? `引用资源：${JSON.stringify(message.attachments)}` : '',
    message.tools?.length ? `工具回执：${JSON.stringify(message.tools.map(({ name, state }) => ({
      name, state,
    })))}` : '',
    message.designPlan ? `拍摄方案 v${message.designPlan.versions.length}（${Object.keys(message.designPlan.sections).join('、')}）` : '',
    message.proposal ? `剧本提案：${message.proposal.summary}（${message.proposal.status}）` : '',
    message.manuscriptProposal ? `定稿建议：${JSON.stringify({ resourceId: message.manuscriptProposal.resourceId, artifact: message.manuscriptProposal.artifact,
      status: message.manuscriptProposal.status, reason: message.manuscriptProposal.reason })}` : '',
    message.videoExport ? `${message.videoExport.options.format === 'wav' ? 'WAV' : 'MP4'} 导出记录 ${JSON.stringify({ options: message.videoExport.options, status: message.videoExport.status, job: message.videoExport.job?.status, error: message.videoExport.error })}` : '',
    message.failure ? `本次处理问题：${message.failure}` : '',
  ].filter(Boolean);
  return { role: message.role, member: message.role === 'assistant' ? message.member : undefined,
    text: [message.text, ...details].filter(Boolean).join('\n') };
}

export function contextHistory(chat: StudioChat): AgentMessage[] {
  // The oldest prefix is represented by the summary. Original messages stay
  // in the same IndexedDB record and remain available to the chat renderer.
  const start = compactedPrefix(chat);
  const retained = chat.messages.slice(0, start).flatMap(message => {
    // Pending approvals and render jobs can change independently of chat
    // messages. Their latest state remains visible even after compaction.
    const proposal = message.proposal;
    const finalization = message.manuscriptProposal;
    const video = message.videoExport;
    if (!proposal && !finalization && !video) return [];
    const state = messageContext({ ...message, text: '', attachments: undefined, tools: undefined, failure: undefined });
    return state ? [{ ...state, text: `已整理历史消息 ${message.id} 的当前状态：\n${state.text}` }] : [];
  });
  const recent = chat.messages.slice(start).flatMap(item => {
    const message = messageContext(item);
    return message ? [message] : [];
  });
  return [...retained, ...recent];
}

export function historyTooLarge(messages: AgentMessage[]) {
  return messages.length > MAX_CONTEXT_MESSAGES ||
    messages.reduce((total, item) => total + item.text.length, 0) > MAX_CONTEXT_HISTORY_CHARS;
}

export function compactionPlan(chat: StudioChat) {
  const start = compactedPrefix(chat);
  const turns = chat.messages.flatMap((message, index) => message.role === 'user' && index >= start ? [index] : []);
  // Keep the latest complete exchange verbatim when there is an older one.
  // A chat with one exchange can still be compacted if the exchange is long.
  const end = turns.length > 1 ? turns.at(-1)! : chat.messages.at(-1)?.role === 'user' ? chat.messages.length - 1 : chat.messages.length;
  if (end <= start) return;
  const older = chat.messages.slice(start, end).flatMap(message => {
    const context = messageContext(message);
    return context ? [{ id: message.id, text: `【${message.role === 'user' ? '群主' : STUDIO_ROLES[message.member ?? 'director'].name}】\n${context.text}` }] : [];
  });
  if (!older.length) return;
  if (turns.length <= 1 && !activeSummary(chat) && estimateTokens(older.map(item => item.text).join('\n')) < 600) return;
  const through = chat.messages[end - 1];
  return { throughMessageId: through.id, coveredMessages: (activeSummary(chat)?.coveredMessages ?? 0) + older.length, entries: older,
    remaining: chat.messages.slice(end).filter(item => messageContext(item)).length };
}

export function compactionBatches(entries: { id: string; text: string }[], limit = MAX_COMPACTION_BATCH_CHARS) {
  const batches: string[] = [];
  let batch = '';
  for (const entry of entries) {
    const text = `[消息 ${entry.id}]\n${entry.text}\n\n`;
    for (let offset = 0; offset < text.length; offset += limit) {
      const fragment = text.slice(offset, offset + limit);
      if (batch.length && batch.length + fragment.length > limit) {
        batches.push(batch);
        batch = '';
      }
      batch += fragment;
    }
  }
  if (batch) batches.push(batch);
  return batches;
}

export function summaryStillMatches(chat: StudioChat, previous: ContextSummary | undefined, plan: NonNullable<ReturnType<typeof compactionPlan>>) {
  if (activeSummary(chat)?.id !== previous?.id) return false;
  const current = compactionPlan(chat);
  return current?.throughMessageId === plan.throughMessageId && current.entries.length === plan.entries.length &&
    current.entries.every((entry, index) => entry.id === plan.entries[index].id && entry.text === plan.entries[index].text);
}

export function prepareContextInput(context: InputContext, chat: StudioChat, profileId: string, history: AgentMessage[],
  assets: AgentAsset[], research: Extract<ProjectResource, { kind: 'research' }>[], mentions: SpecialistRole[],
  scriptCandidates = passedCandidates(chat),
): AgentInput {
  const { project, episode, resources, manuscriptEpisodes, bundled, roles, skills, disabledSkills, videoExport } = context;
  const manuscript = resources.find(resource => resource.kind === 'manuscript' && resource.id === episode.selectedManuscriptId);
  const manuscriptCatalog = resources.flatMap(resource => {
    if (resource.kind !== 'manuscript') return [];
    return [{ id: resource.id, title: resource.title, artifact: resource.artifact, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT),
      episodeNumber: manuscriptEpisodes.get(resource.chatId) }];
  }).sort((first, second) => Number(second.episodeNumber === episode.number) - Number(first.episodeNumber === episode.number)).slice(0, MANUSCRIPT_CATALOG_LIMIT);
  const enabled = new Set(skills.filter(skill => !disabledSkills.includes(skill.id)).map(skill => skill.id));
  const activeRoles: RoleSettings = Object.fromEntries((['director', ...SPECIALIST_ROLES] as const).map(role => [
    role, { ...roles[role], skillIds: selectedRoleSkills(role, roles[role]?.skillIds).filter(id => enabled.has(id)) },
  ]));
  const assigned = new Set(Object.values(activeRoles).flatMap(role => role.skillIds ?? []));
  const assetCatalog = [
    ...[...bundled.values()].map(({ ref, name, type }) => ({ ref, name, type })),
    ...context.assets.map(({ id, name, type }) => ({ ref: `asset:${id}`, name: name.slice(0, 255), type })),
  ].slice(0, AGENT_ASSET_CATALOG_LIMIT);
  const raw = history.at(-1)?.text ?? '';
  const { request, reference } = prosePaste(raw);
  const messages = history.map(message => message.role === 'user'
    ? { ...message, text: prosePaste(message.text).request } : message);
  // Compaction keeps the original messages locally. Only reuse a sample on explicit request.
  let proseReference = reference;
  if (!reference && wantsProse(request) && /(?:^|[，。！,\s])(?:还是|继续|请)?(?:沿用|按|照|用|参考)(?:我们)?(?:之前|上次|刚才|前面)的(?:文风|范文|参考文章)/.test(request)) {
    for (const item of chat.messages.slice().reverse()) {
      if (item.role !== 'user') continue;
      proseReference = prosePaste(item.text).reference;
      if (proseReference) break;
    }
  }
  const target = reviewTarget(chat.messages, resources, episode, request);
  if (episode.stageId !== project.stageId || episode.projectId !== project.id) throw new Error('当前剧集与项目舞台不一致');
  const input: AgentInput = {
    stageBinding: stageBinding(project.stageId),
    reviewDraft: target.selected?.artifact,
    chatId: chat.id, creativeBrief: authorBrief(request),
    protocolVersion: PRODUCTION_PROTOCOL, artifacts: [], artifactScope: { projectId: project.id, episodeId: episode.id, runId: crypto.randomUUID() }, profileId, reasoningEffort: context.reasoningEffort, title: project.title, projectDescription: project.description, script: episode.script, messages, proseReference, assets,
    contextSummary: activeSummary(chat)?.text,
    scriptCandidates,
    episode: {
      baseRevision: episode.revision, number: episode.number, title: episode.title, summary: episode.summary,
      directScript: episode.directScript || wantsDirectScript([...chat.messages.flatMap(message => message.role === 'user' ? [{ role: 'user' as const, text: prosePaste(message.text).request }] : []),
        ...messages.slice(-1)]),
      manuscript: manuscript?.kind === 'manuscript' ? { title: manuscript.title, text: manuscript.text, artifact: manuscript.artifact } : undefined,
    },
    research: research.map(({ title, url, snippet }) => ({ title, url, snippet })),
    voiceProfiles: project.voiceProfiles, assetCatalog, stageCheck: true, stageFraming: context.framing, manuscriptStorage: true, manuscriptCatalog, videoExport,
    team: { members: chat.members, removedMembers: chat.removedMembers, mentions: mentions.filter(isSpecialistRole), roles: activeRoles },
    skills: skills.filter(skill => LOCAL_SKILL_ID.test(skill.id) && assigned.has(skill.id)),
  };
  const stage = productionStageFor(episode.stageId);
  if ('dubbing' in stage && episode.script.trim()) {
    const sheet = stage.dubbing.read(episode.script);
    if (!sheet.error) input.voiceReview = voiceReviewSummary(reviewDubbing(sheet, episode, project.voiceProfiles, context.assets));
  }
  const mode = creativeMode(input);
  if (mode === 'explore' || writingMode(mode)) {
    // Keep author choices across compaction, excluding assistant suggestions, dialogue and transient commands.
    const prior = chat.messages.filter(item => item.role === 'user' && !item.visualDecision && !item.manuscriptDecision && !item.designPick);
    let brief = input.creativeBrief;
    if (prior.at(-1)?.text === raw) prior.pop();
    if (/^(?:新故事|换个故事|另起一个故事|忘掉之前的要求)/.test(request.trim())) return input;
    for (const item of prior.reverse()) {
      if (/^(?:请)?(?:忘掉|取消|清除|忽略)(?:之前|原来|原有)的?(?:要求|限制|禁区|取舍)|^(?:新故事|换个故事|另起一个故事)/.test(item.text.trim())) break;
      const part = authorBrief(prosePaste(item.text).request);
      const combined = creativeBriefSchema.safeParse({ creativeIntent: [...new Set([part.creativeIntent, brief.creativeIntent].filter(Boolean))].join('\n'), doNotDo: [...new Set([...part.doNotDo, ...brief.doNotDo])] });
      if (combined.success) brief = creativeBrief(combined.data);
    }
    input.creativeBrief = brief;
  }
  return input;
}

export async function compactChat(chat: StudioChat, profileId: string, contextWindow: number | undefined,
  signal: AbortSignal, progress: (completed: number, total: number) => void,
  request: (input: CompactionInput, signal: AbortSignal) => Promise<CompactionResult>,
  commit: (change: (stored: StudioChat) => StudioChat) => Promise<StudioChat>,
) {
  const plan = compactionPlan(chat);
  if (!plan) throw new Error('尚无需要压缩的聊天记录');
  const previous = activeSummary(chat);
  const budget = compactionBudget(contextWindow);
  if (contextWindow && contextWindow < 2048) throw new Error('请选择上下文容量更大的模型来压缩聊天');
  let text = previous?.text ?? '';
  if (contextWindow && estimateTokens(text) > contextWindow * 0.4) throw new Error('已有摘要较长，请选择容量更大的压缩模型');
  const batches = compactionBatches(plan.entries, budget.batchChars);
  let modelLabel = '';
  progress(0, batches.length);
  for (const [index, transcript] of batches.entries()) {
    signal.throwIfAborted();
    const next = await request({ profileId, previous: text || undefined, transcript }, signal);
    if (typeof next.text !== 'string' || !next.text.trim() || next.text.length > MAX_CONTEXT_SUMMARY_CHARS || !next.modelLabel) {
      throw new Error('模型未返回可用的聊天摘要');
    }
    text = next.text;
    modelLabel = next.modelLabel;
    progress(index + 1, batches.length);
  }
  signal.throwIfAborted();
  const originalTokens = estimateTokens([previous?.text ?? '', ...batches].join('\n'));
  if (estimateTokens(text) >= originalTokens) throw new Error('模型生成的摘要没有缩小上下文，请换一个压缩模型重试');
  const summary: ContextSummary = {
    id: crypto.randomUUID(), throughMessageId: plan.throughMessageId, coveredMessages: plan.coveredMessages,
    text, modelLabel, createdAt: Date.now(),
  };
  await commit(stored => {
    signal.throwIfAborted();
    if (!summaryStillMatches(stored, previous, plan)) throw new Error('压缩期间聊天记录发生变化，请重新压缩');
    return { ...stored, contextSummary: summary };
  });
}
