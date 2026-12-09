import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bookmark, Check, ExternalLink, Image as ImageIcon, Paperclip, Play, Settings2, Sparkles, UserRoundPlus } from 'lucide-react';
import AIChat, { type ChatStatus } from '@/components/kokonutui/ai-chat';
import AIComposer, { type ComposerMessage, type ComposerSource } from '@/components/kokonutui/ai-composer';
import AIDiffReview, { type DiffHunk } from '@/components/kokonutui/ai-diff-review';
import AIReasoning from '@/components/kokonutui/ai-reasoning';
import AIToolCalls from '@/components/kokonutui/ai-tool-calls';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  AGENT_ASSET_CATALOG_LIMIT, APIMART_TASK_ID, MANUSCRIPT_CATALOG_LIMIT, MANUSCRIPT_REASON_LIMIT, SPECIALIST_ROLES, STUDIO_ROLES, isSpecialistRole,
  type AgentMessage, type AgentToolCall, type GeneratedImage, type ManuscriptDraft, type ManuscriptSaveResult,
  type ModelProfile, type RoleSettings, type SearchSource, type SpecialistRole,
} from '../director/agentProtocol';
import { LOCAL_SKILL_ID, type DirectorSkill } from '../director/capabilities';
import { ASSET_TYPES, MAX_PROJECT_ASSET_BYTES, bundledAssetType } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import { loadBundledImage, prepareAgentAsset, recoverImage, requestDirector, submitManuscriptSave, submitStageCheck, type DirectorUpdate } from './agentClient';
import { checkStagePlayback } from './checkStagePlayback';
import type { FramePreset } from '../director/stageApi';
import MessageMarkdown from './MessageMarkdown';
import {
  isProposalStale, MAX_CHAT_TITLE_LENGTH, NEW_CHAT_TITLE, sourceUrl,
  type ManuscriptResource, type MessageThought, type ProjectAsset, type ProjectMessage, type ProjectResource, type StudioChat, type StudioEpisode, type StudioProject,
} from './projectStore';
import StudioTeam, { MemberIcon } from './StudioTeam';

const STREAM_PAINT_INTERVAL = 32;
const STREAM_SAVE_INTERVAL = 550;

const TOOL_LABELS: Record<string, [string, string]> = {
  read_script: ['正在读取剧本', '已读取剧本'],
  list_assets: ['正在查询项目素材', '已查询项目素材'],
  inspect_stage: ['正在查询舞台能力', '已查询舞台能力'],
  test_scene: ['正在试跑场次', '场次试跑通过'],
  propose_script_edits: ['正在校验改动', '已校验剧本改动'],
  save_manuscript: ['正在保存项目原稿', '已保存项目原稿'],
  propose_manuscript: ['正在评估定稿', '已提出定稿建议'],
  invite_member: ['正在邀请成员', '已邀请成员'],
  delegate_to_member: ['成员正在处理任务', '成员已交付'],
  read_skill: ['正在读取技能', '已读取技能'],
  web_search: ['正在搜索网页', '已返回搜索来源'],
  generate_image: ['正在生成图片', '已生成图片'],
};

interface Props {
  project: StudioProject;
  episode: StudioEpisode;
  chat: StudioChat;
  resources: ProjectResource[];
  manuscriptEpisodes: ReadonlyMap<string, number>;
  draft?: { text: string; files: File[] };
  suggestion?: { text: string };
  onSuggestionUsed(): void;
  onDraftChange(draft: { text: string; files: File[] }): void;
  assets: ProjectAsset[];
  framePreset: FramePreset;
  models: ModelProfile[];
  roles: RoleSettings;
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
  onDirectorModelChange(id: string): void;
  onSettings(): void;
  onAssets(): void;
  onImportImage(url: string): void;
  onSaveManuscript(messageId: string, saveId: string, draft: ManuscriptDraft): Promise<ManuscriptResource>;
  onSaveResearch(source: SearchSource): Promise<unknown>;
  onChatList(opener: HTMLButtonElement): void;
  onRename(title: string): Promise<unknown>;
  onAddFiles(files: File[]): Promise<ProjectAsset[]>;
  onGeneratedImage(image: GeneratedImage): Promise<ProjectAsset>;
  onCommit(change: (stored: StudioChat) => StudioChat): Promise<StudioChat>;
  onDecision(id: string, status: 'applied' | 'rejected'): Promise<unknown>;
  onManuscriptDecision(id: string, status: 'applied' | 'rejected'): Promise<unknown>;
  onPreview(script: string): void;
  previewBusy: boolean;
  projectPicker: ReactNode;
  authoring: ReactNode;
}

function joinedMessage(id: string, member: SpecialistRole, invitedBy: 'owner' | 'director'): ProjectMessage {
  return { id, role: 'system', member, text: `${invitedBy === 'owner' ? '你' : '导演'}邀请了${STUDIO_ROLES[member].name}加入群聊` };
}

function invitedMembers(messages: Iterable<ProjectMessage>) {
  const members: SpecialistRole[] = [];
  for (const message of messages) if (message.role === 'system' && isSpecialistRole(message.member)) members.push(message.member);
  return members;
}

function localReference(asset: ProjectAsset) {
  return { ref: `asset:${asset.id}`, name: asset.name, type: asset.type, file: asset.file };
}

function attachImage(message: ProjectMessage, asset: ProjectAsset) {
  const { ref, name, type } = localReference(asset);
  const attachments = message.attachments ?? [];
  if (attachments.some(item => typeof item !== 'string' && item.ref === ref)) return message;
  return { ...message, attachments: [...attachments, { ref, name, type }] };
}

function mergeMessages(stored: ProjectMessage[], live: ReadonlyMap<string, ProjectMessage>) {
  const known = new Set(stored.map(message => message.id));
  const invited = new Set(invitedMembers(stored));
  const messages = stored.map(message => message.replyStatus === 'streaming' ? live.get(message.id) ?? message : message);
  for (const message of live.values()) {
    if (known.has(message.id)) continue;
    if (message.role === 'system' && isSpecialistRole(message.member)) {
      if (invited.has(message.member)) continue;
      invited.add(message.member);
    }
    messages.push(message);
  }
  return messages;
}

function diffHunks(proposal: NonNullable<ProjectMessage['proposal']>): DiffHunk[] {
  const before = proposal.before.split(/\r?\n/);
  let adjustment = 0;
  return proposal.edits.map(edit => {
    const added = edit.replacement ? edit.replacement.split('\n') : [];
    const start = edit.startLine + adjustment;
    adjustment += added.length - edit.deleteCount;
    return {
      start,
      lines: [
        ...before.slice(edit.startLine - 1, edit.startLine - 1 + edit.deleteCount).map(text => ({ type: 'remove' as const, text })),
        ...added.map(text => ({ type: 'add' as const, text })),
      ],
    };
  });
}

function ToolTrace({ tools, savedUrls, onSave, onRecover }: {
  tools: AgentToolCall[];
  savedUrls: ReadonlySet<string>;
  onSave(source: SearchSource): Promise<unknown>;
  onRecover(tool: AgentToolCall, taskId: string): Promise<void>;
}) {
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const unique = new Map<string, SearchSource>();
  for (const source of tools.flatMap(tool => tool.sources ?? [])) {
    try {
      const url = sourceUrl(source.url);
      unique.set(url, { ...source, url });
    } catch { /* Only valid public links can be displayed or saved. */ }
  }
  const sources = [...unique.values()];
  const activeImage = tools.find(tool => tool.name === 'generate_image' && tool.state === 'running' && tool.detail);
  const failedImage = tools.find(tool => tool.name === 'generate_image' && tool.state === 'error' && /APIMart|生图任务/.test(tool.detail ?? ''));
  const taskId = failedImage?.detail?.split(' · ').at(-1);
  async function save(source: SearchSource) {
    setPending(source.url);
    setError('');
    try { await onSave(source); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '资料保存失败'); }
    finally { setPending(undefined); }
  }
  async function recover(tool: AgentToolCall, id: string) {
    setRecovering(true);
    setRecoveryError('');
    try { await onRecover(tool, id); }
    catch (failure) { setRecoveryError(failure instanceof Error ? failure.message : '图片取回失败'); }
    finally { setRecovering(false); }
  }
  return <><AIToolCalls className="studio-tool-trace" calls={tools.map(tool => {
    const [running, done] = TOOL_LABELS[tool.name] ?? [tool.name, tool.name];
    const finished = tool.state !== 'error' ? done : tool.name === 'generate_image' ? '图片任务未入库' : tool.name === 'test_scene' ? '试跑未通过' : '工具执行失败';
    return { id: tool.id, tool: tool.name, running, done: finished,
      result: tool.detail, error: tool.state === 'error' ? tool.detail : undefined,
      state: tool.state === 'running' ? 'input-available' : tool.state === 'done' ? 'output-available' : 'output-error' };
  })} />
    {activeImage && <p className="studio-tool-progress" role="status">{activeImage.detail}</p>}
    {failedImage && taskId?.startsWith('task_') && APIMART_TASK_ID.test(taskId) && <div className="studio-tool-recovery">
      <Button variant="ghost" size="xs" disabled={recovering} onClick={() => void recover(failedImage, taskId)}>
        {recovering ? '正在取回图片…' : '取回原图'}
      </Button>
      {recoveryError && <p className="studio-member-error" role="status">{recoveryError}</p>}
    </div>}
    {sources.length > 0 && <ul className="studio-search-sources" aria-label="搜索来源">{sources.map(source => <li key={source.url}>
      <Button variant="ghost" size="xs" asChild><a href={source.url} target="_blank" rel="noreferrer" title={source.snippet || source.url}><ExternalLink size={13} aria-hidden="true" /><span>{source.title}</span></a></Button>
      <Button variant="ghost" size="icon-xs" aria-label={`${savedUrls.has(source.url) ? '已保存资料' : '保存资料'} ${source.title}`}
        title={savedUrls.has(source.url) ? '已存入项目资源库' : '存入项目资源库'}
        disabled={Boolean(pending) || savedUrls.has(source.url)} onClick={() => void save(source)}>
        {savedUrls.has(source.url) ? <Check size={13} /> : <Bookmark size={13} />}
      </Button>
    </li>)}</ul>}
    {error && <p className="studio-member-error" role="status">{error}</p>}
  </>;
}

function GeneratedPreview({ asset, onAssets }: { asset: ProjectAsset; onAssets(): void }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(asset.file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [asset.file]);
  return <figure className="studio-generated-image">
    {src && <a href={src} target="_blank" rel="noreferrer" aria-label={`打开原图 ${asset.name}`}><img src={src} alt={asset.name} loading="lazy" /></a>}
    <Button variant="ghost" size="xs" aria-label={`在资源库查看 ${asset.name}`} onClick={onAssets}><ImageIcon size={13} />{asset.name}</Button>
  </figure>;
}

function ReasoningPanel({ thoughts, streaming }: { thoughts: MessageThought[]; streaming: boolean }) {
  const complete = thoughts.every(thought => thought.durationMs !== undefined);
  const seconds = complete ? thoughts.reduce((total, thought) => total + (thought.durationMs ?? 0), 0) / 1000 : undefined;
  return <AIReasoning className="studio-reasoning" streaming={streaming && !complete} seconds={seconds}
    steps={thoughts.map(({ step, text }) => ({ id: `thought-${step}`, kind: 'thought', text }))}
    renderThought={(step, live) => <MessageMarkdown text={step.text} streaming={live} />} />;
}

export default function DirectorConversation({
  project, episode, chat, resources, manuscriptEpisodes, draft, suggestion, onSuggestionUsed, onDraftChange, assets, framePreset, models, roles, skills,
  disabledSkills, onDirectorModelChange, onSettings, onAssets, onImportImage, onSaveManuscript, onSaveResearch, onChatList, onRename,
  onAddFiles, onGeneratedImage, onCommit, onDecision, onManuscriptDecision, onPreview, previewBusy, projectPicker, authoring,
}: Props) {
  const [status, setStatus] = useState<ChatStatus>('ready');
  const [error, setError] = useState('');
  const [liveMessages, setLiveMessages] = useState<ReadonlyMap<string, ProjectMessage> | null>(null);
  const [applying, setApplying] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const imageRecovery = useRef<AbortController | null>(null);
  const directorProfile = roles.director?.profileId;
  const model = directorProfile ? models.find(profile => profile.id === directorProfile) : models.find(profile => profile.configured) ?? models[0];
  const modelOptions = models.map(profile => ({ name: profile.id, label: profile.label, description: `${profile.model}${profile.configured ? '' : ' · 待连接'}` }));
  const bundled = useMemo(() => new Map<string, { ref: string; src: string; type: string; name: string }>(project.bundledAssets.flatMap(path => {
    const type = bundledAssetType(path);
    const src = project.baseUrl && /^\/stories\/[\w-]+\/$/.test(project.baseUrl) && resolveStoryAssetUrl(path, project.baseUrl);
    if (!type || !src) return [];
    const asset = { ref: path, src, type, name: path.split('/').pop() ?? path };
    return [[`bundled:${path}`, asset] as const];
  })), [project.baseUrl, project.bundledAssets]);

  const sources = useMemo<ComposerSource[]>(() => {
    const crew: ComposerSource[] = SPECIALIST_ROLES.map(member => ({ id: `member:${member}`, label: STUDIO_ROLES[member].name, kind: 'chat', detail: STUDIO_ROLES[member].description }));
    const labels = new Set(crew.map(source => source.label));
    const source = ({ label: name, ...metadata }: ComposerSource): ComposerSource => {
      const plain = name.replace(/[\s@]+/g, '·');
      let label = plain;
      for (let suffix = 2; labels.has(label); suffix++) label = `${plain}(${suffix})`;
      labels.add(label);
      return { ...metadata, label, searchText: name };
    };
    const media = [...assets].sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id)).map(asset => {
      const image = asset.type.startsWith('image/');
      return source({ id: asset.id, label: asset.name, kind: 'file', detail: image ? '项目图片' : '项目音频', image: image ? asset.file : undefined });
    });
    const library = Array.from(bundled, ([id, asset]) => source({ id, label: asset.name, kind: 'file', detail: `内置素材 · ${asset.ref}` }));
    const research = [...resources].reverse().flatMap(resource => resource.kind === 'research' ? [
      source({ id: resource.id, label: resource.title, kind: 'web', detail: '项目参考资料', tokens: Math.ceil((resource.snippet?.length ?? 0) / 4) }),
    ] : []);
    const recentMedia = media.slice(-2);
    const recentResearch = research.slice(-1);
    return [...recentMedia, ...recentResearch, ...crew, ...media.slice(0, -2), ...research.slice(0, -1), ...library];
  }, [assets, bundled, resources]);
  const savedUrls = useMemo(() => new Set(resources.flatMap(resource => resource.kind === 'research' ? [resource.url] : [])), [resources]);
  const conversation = useMemo(() => liveMessages ? mergeMessages(chat.messages, liveMessages) : chat.messages, [chat.messages, liveMessages]);
  const messages = useMemo(() => new Map(conversation.map(message => [message.id, message])), [conversation]);
  const members = useMemo(() => [...new Set([...chat.members, ...invitedMembers(conversation)])], [chat.members, conversation]);

  useEffect(() => () => {
    controller.current?.abort();
    imageRecovery.current?.abort();
  }, []);

  async function recoverOriginalImage(messageId: string, tool: AgentToolCall, taskId: string) {
    if (imageRecovery.current) throw new Error('正在取回另一张图片，请稍后再试');
    const recovery = new AbortController();
    imageRecovery.current = recovery;
    try {
      const image = await recoverImage(taskId, recovery.signal);
      recovery.signal.throwIfAborted();
      const asset = await onGeneratedImage(image);
      await onCommit(stored => ({
        ...stored,
        messages: stored.messages.map(message => message.id === messageId ? {
          ...attachImage(message, asset),
          tools: message.tools?.map(call => call.id === tool.id ? { ...call, state: 'done', detail: `已取回原图并保存 · ${taskId}` } : call),
        } : message),
      }));
    } finally { imageRecovery.current = null; }
  }

  async function invite(member: SpecialistRole) {
    await onCommit(stored => stored.members.includes(member) ? stored : {
      ...stored,
      members: [...stored.members, member],
      messages: [...stored.messages, joinedMessage(crypto.randomUUID(), member, 'owner')],
    });
  }

  async function send(message: ComposerMessage, composerSignal: AbortSignal) {
    if (controller.current) {
      setError('正在结束上一轮会话，请稍后再发。');
      throw new Error('上一轮会话尚未结束');
    }
    setError('');
    const chosen = models.find(profile => profile.id === message.model);
    if (!chosen?.configured) {
      setError('所选模型尚未连接，请打开模型设置。');
      throw new Error('所选模型尚未连接');
    }
    if (message.text.trim().length > 12000) {
      setError('每条群聊消息最多 12000 字符。');
      throw new Error('群聊消息过长');
    }
    const attempt = new AbortController();
    controller.current = attempt;
    const signal = AbortSignal.any([attempt.signal, composerSignal]);
    const run = new Map<string, ProjectMessage>();
    const stageLibrary = new Map(assets.map(asset => [asset.id, asset]));
    let paintTimer: number | undefined;
    let saveTimer: number | undefined;
    let checkpointed = false;
    let finished = false;
    const base = episode;

    function persist() {
      const snapshot = new Map(run);
      return onCommit(stored => ({
        ...stored,
        messages: mergeMessages(stored.messages, snapshot),
        members: [...new Set([...stored.members, ...invitedMembers(snapshot.values())])],
      }));
    }

    function receive(update: DirectorUpdate) {
      const current = run.get(update.id);
      switch (update.type) {
        case 'member-joined':
          run.set(update.id, joinedMessage(update.id, update.member, update.invitedBy));
          break;
        case 'message-start':
          run.set(update.id, { id: update.id, member: update.member, role: 'assistant', modelLabel: update.modelLabel, task: update.task, assignedBy: update.assignedBy, text: '', replyStatus: 'streaming' });
          break;
        case 'text-delta':
          if (current) run.set(update.id, { ...current, text: current.text + update.delta });
          break;
        case 'tool': {
          if (!current) break;
          const tools = new Map(current.tools?.map(tool => [tool.id, tool]));
          tools.set(update.tool.id, update.tool);
          run.set(update.id, { ...current, tools: [...tools.values()] });
          break;
        }
        case 'generated-image':
          return onGeneratedImage(update.image).then(asset => {
            stageLibrary.set(asset.id, asset);
            const reply = run.get(update.id);
            if (!reply) return;
            run.set(update.id, attachImage(reply, asset));
            setLiveMessages(new Map(run));
            void persist().catch(() => {});
          });
        case 'save-manuscript':
          return (async () => {
            let outcome: ManuscriptSaveResult;
            try {
              if (!current) throw new Error('当前群聊未收到原稿来源');
              await persist();
              signal.throwIfAborted();
              const resource = await onSaveManuscript(update.id, update.saveId, update.draft);
              outcome = { saved: true, id: resource.id, title: resource.title, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT), episodeNumber: base.number };
            } catch (failure) {
              signal.throwIfAborted();
              outcome = { saved: false, error: failure instanceof Error && failure.message.trim() ? failure.message.slice(0, 500) : '浏览器保存原稿失败' };
            }
            await submitManuscriptSave(update.saveId, outcome, signal);
          })();
        case 'manuscript-proposal':
          if (current?.member === 'director') {
            run.set(update.id, { ...current, manuscriptProposal: {
              ...update.proposal, episodeId: base.id, previousId: base.selectedManuscriptId ?? null, status: 'pending',
            } });
          }
          break;
        case 'stage-check':
          return checkStagePlayback(update.check, { baseUrl: project.baseUrl, library: stageLibrary, preset: framePreset }, signal)
            .then(report => submitStageCheck(update.check.checkId, report, signal));
        case 'reasoning-delta':
        case 'reasoning-end': {
          if (!current) break;
          const thoughts = new Map(current.thoughts?.map(thought => [thought.step, thought]));
          const previous = thoughts.get(update.step);
          if (update.type === 'reasoning-delta') {
            thoughts.set(update.step, { step: update.step, text: (previous?.text ?? '') + update.delta });
          } else if (previous) {
            thoughts.set(update.step, { ...previous, durationMs: update.durationMs });
          }
          run.set(update.id, { ...current, thoughts: [...thoughts.values()] });
          break;
        }
        case 'message-end':
          if (current) run.set(update.id, { ...current, replyStatus: undefined, text: update.text ?? current.text, failure: update.failure,
            proposal: update.proposal && {
              ...update.proposal, before: base.script, baseRevision: base.revision, episodeId: base.id,
              manuscriptId: base.selectedManuscriptId ?? null, status: 'pending',
            } });
          break;
      }
      if (paintTimer === undefined) paintTimer = window.setTimeout(() => {
        paintTimer = undefined;
        setStatus('streaming');
        setLiveMessages(new Map(run));
      }, STREAM_PAINT_INTERVAL);
      if (!checkpointed || update.type === 'member-joined' || update.type === 'message-end') {
        checkpointed = true;
        window.clearTimeout(saveTimer);
        saveTimer = undefined;
        void persist().catch(() => {});
      } else if (saveTimer === undefined) saveTimer = window.setTimeout(() => {
        saveTimer = undefined;
        void persist().catch(() => {});
      }, STREAM_SAVE_INTERVAL);
    }

    function cancelTimers() {
      window.clearTimeout(paintTimer);
      window.clearTimeout(saveTimer);
    }

    setStatus('submitted');
    setLiveMessages(null);
    try {
      const mentions = message.sources.flatMap(source => {
        const member = source.id.startsWith('member:') ? source.id.slice('member:'.length) : undefined;
        return isSpecialistRole(member) ? [member] : [];
      });
      const selected = message.sources.filter(source => source.kind === 'file');
      const selectedResearch = message.sources.filter(source => source.kind === 'web');
      if (selected.length + selectedResearch.length + message.files.length > 6) throw new Error('一条消息最多引用 6 项项目资源');
      const research = selectedResearch.map(source => {
        const resource = resources.find(resource => resource.kind === 'research' && resource.id === source.id);
        if (resource?.kind !== 'research') throw new Error(`找不到 ${source.label}，请重新选择资料。`);
        return resource;
      });
      const manuscript = resources.find(resource => resource.kind === 'manuscript' && resource.id === base.selectedManuscriptId);
      const manuscriptCatalog = resources.flatMap(resource => {
        if (resource.kind !== 'manuscript') return [];
        return [{ id: resource.id, title: resource.title, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT),
          episodeNumber: manuscriptEpisodes.get(resource.chatId) }];
      }).sort((first, second) => Number(second.episodeNumber === base.number) - Number(first.episodeNumber === base.number)).slice(0, MANUSCRIPT_CATALOG_LIMIT);
      const references = await Promise.all(selected.map(async source => {
        const builtin = bundled.get(source.id);
        if (builtin) {
          const { src, ...asset } = builtin;
          const file = asset.type.startsWith('image/') ? await loadBundledImage(src, asset.name, signal) : undefined;
          return prepareAgentAsset(asset, file, signal);
        }
        const asset = assets.find(candidate => candidate.id === source.id);
        if (!asset) throw new Error(`找不到 ${source.label}，请重新选择素材。`);
        const { file, ...metadata } = localReference(asset);
        return prepareAgentAsset(metadata, file, signal);
      }));
      const attachments = await Promise.all(message.files.map(async file => {
        const { image } = await prepareAgentAsset({ ref: '', name: file.name, type: file.type }, file, signal);
        return image;
      }));
      signal.throwIfAborted();
      const added = await onAddFiles(message.files);
      for (const asset of added) stageLibrary.set(asset.id, asset);
      const preparedAssets = [...references, ...added.map((asset, index) => ({ ref: `asset:${asset.id}`, name: asset.name, type: asset.type, image: attachments[index] }))];
      const user: ProjectMessage = {
        id: crypto.randomUUID(), role: 'user', text: message.text.trim() || '请查看我引用的资源。',
        attachments: [
          ...preparedAssets.map(({ ref, name, type }) => ({ ref, name, type })),
          ...research.map(resource => ({ ref: resource.id, name: resource.title, type: 'text/uri-list' })),
        ],
      };
      signal.throwIfAborted();
      const firstLine = user.text.trim().split(/\r?\n/, 1)[0];
      const title = [...firstLine].slice(0, MAX_CHAT_TITLE_LENGTH).join('');
      const saved = await onCommit(stored => ({ ...stored, title: stored.title === NEW_CHAT_TITLE && !stored.messages.some(item => item.role === 'user') ? title : stored.title,
        messages: [...stored.messages, user] }));
      const history = saved.messages.flatMap<AgentMessage>(item => item.role !== 'system' && item.text.trim() ? [{
        role: item.role, member: item.member, text: item.id === user.id ? item.text : item.text.slice(0, 12000),
      }] : []).slice(-20);
      const enabled = new Set(skills.filter(skill => !disabledSkills.includes(skill.id)).map(skill => skill.id));
      const activeRoles: RoleSettings = Object.fromEntries((['director', ...SPECIALIST_ROLES] as const).map(role => [
        role, { ...roles[role], skillIds: roles[role]?.skillIds?.filter(id => enabled.has(id)) },
      ]));
      const assigned = new Set(Object.values(activeRoles).flatMap(role => role.skillIds ?? []));
      const assetCatalog = [
        ...[...bundled.values()].map(({ ref, name, type }) => ({ ref, name, type })),
        ...assets.map(({ id, name, type }) => ({ ref: `asset:${id}`, name: name.slice(0, 255), type })),
      ].slice(0, AGENT_ASSET_CATALOG_LIMIT);
      await requestDirector({
        profileId: chosen.id, title: project.title, projectDescription: project.description, script: base.script, messages: history, assets: preparedAssets,
        episode: {
          number: base.number, title: base.title, summary: base.summary, allowLegacyScriptEditing: base.allowLegacyScriptEditing,
          manuscript: manuscript?.kind === 'manuscript' ? { title: manuscript.title, text: manuscript.text } : undefined,
        },
        research: research.map(({ title, url, snippet }) => ({ title, url, snippet })),
        assetCatalog, stageCheck: true, manuscriptStorage: true, manuscriptCatalog,
        team: { members: saved.members, mentions, roles: activeRoles },
        skills: skills.filter(skill => LOCAL_SKILL_ID.test(skill.id) && assigned.has(skill.id)),
      }, signal, receive);
      signal.throwIfAborted();
      cancelTimers();
      await persist();
      finished = true;
    } catch (failure) {
      cancelTimers();
      if (run.size) {
        for (const [id, reply] of run) if (reply.replyStatus === 'streaming') {
          const tools = reply.tools?.map(tool => tool.state === 'running'
            ? { ...tool, state: 'error' as const, detail: tool.detail ? `回复已中断 · ${tool.detail}` : '回复已中断' } : tool);
          run.set(id, { ...reply, tools, replyStatus: signal.aborted ? 'stopped' : 'interrupted' });
        }
        setLiveMessages(new Map(run));
        try { await persist(); finished = true; }
        catch { setError('当前回复尚未保存到浏览器。'); }
      }
      if (signal.aborted) return;
      setError(previous => previous || (failure instanceof Error ? failure.message : '导演请求失败'));
      throw failure;
    } finally {
      cancelTimers();
      if (controller.current === attempt) controller.current = null;
      setStatus('ready');
      if (finished) setLiveMessages(null);
    }
  }

  async function decide(message: ProjectMessage, status: 'applied' | 'rejected') {
    const proposal = message.proposal;
    if (proposal?.status !== 'pending' || applying) return;
    setApplying(true);
    setError('');
    try {
      await onDecision(message.id, status);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法应用剧本改动'); }
    finally { setApplying(false); }
  }

  async function decideManuscript(message: ProjectMessage, status: 'applied' | 'rejected') {
    if (message.manuscriptProposal?.status !== 'pending' || applying || active) return;
    setApplying(true);
    setError('');
    try { await onManuscriptDecision(message.id, status); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法处理定稿建议'); }
    finally { setApplying(false); }
  }

  const active = status === 'submitted' || status === 'streaming';
  const isStreaming = (message?: ProjectMessage) => active && message?.replyStatus === 'streaming' && Boolean(liveMessages?.has(message.id));
  const working = new Set(conversation.filter(isStreaming).map(message => message.member ?? 'director'));
  return <section className="studio-conversation" aria-label="创作群聊">
    <StudioTeam title={chat.title} members={members} roles={roles} profiles={models} director={model} working={working} busy={active}
      onInvite={invite} onSettings={onSettings} onChatList={onChatList} onRename={onRename} />
    <AIChat
      messages={conversation}
      status={active ? status : 'ready'}
      className="studio-thread"
      empty={<div className="studio-chat-welcome">
        <div className="studio-welcome-avatar"><MemberIcon member="director" /></div>
        <h2>这段故事，从哪一幕开始？</h2>
        <p>和导演聊聊你想拍的故事，也可以用 @ 点名成员。</p>
      </div>}
      isMessageStreaming={message => isStreaming(messages.get(message.id))}
      beforeMessage={message => {
        const item = messages.get(message.id);
        if (!item) return null;
        if (item.role === 'user') return <p className="studio-owner-name">你 <span>群主</span><MemberIcon member="owner" /></p>;
        if (item.role !== 'assistant') return null;
        const member = item.member ?? 'director';
        const streaming = isStreaming(item);
        return <>
          <p className="studio-message-model" data-author={member}><MemberIcon member={member} working={streaming} /><strong>{STUDIO_ROLES[member].name}</strong>{item.modelLabel && <span>{item.modelLabel}</span>}</p>
          {item.task && <p className="studio-member-brief">{item.assignedBy === 'owner' ? '群主点名' : <>导演派工 · {item.task}</>}</p>}
          {item.thoughts?.length ? <ReasoningPanel thoughts={item.thoughts} streaming={streaming} /> : null}
          {streaming && !item.text && !item.thoughts?.length && !item.tools?.length && <p className="studio-review-state" role="status">正在接收回复…</p>}
        </>;
      }}
      renderSystem={message => <p className="studio-group-event"><UserRoundPlus size={14} aria-hidden="true" /> {message.text}</p>}
      renderUser={message => <MessageMarkdown text={message.text} />}
      renderReply={(message, streaming) => <MessageMarkdown text={message.text} streaming={streaming} onSaveImage={onImportImage} />}
      afterMessage={message => {
        const item = messages.get(message.id);
        if (!item) return null;
        const proposal = item.proposal;
        const finalization = item.manuscriptProposal;
        const draftResource = finalization && resources.find(resource => resource.id === finalization.resourceId && resource.kind === 'manuscript');
        const staleFinalization = finalization && ((episode.selectedManuscriptId ?? null) !== finalization.previousId &&
          episode.selectedManuscriptId !== finalization.resourceId || episode.id !== finalization.episodeId);
        const stale = proposal?.status === 'pending' && isProposalStale(episode, proposal);
        const interrupted = item.replyStatus === 'interrupted' || item.replyStatus === 'streaming' && !isStreaming(item);
        const tools = interrupted ? item.tools?.map(tool => tool.state === 'running'
          ? { ...tool, state: 'error' as const, detail: tool.detail ? `回复已中断 · ${tool.detail}` : '回复已中断' } : tool) : item.tools;
        return <>
          {Boolean(item.attachments?.length) && <div className="studio-chat-attachments" data-owner={item.role === 'user'}>{item.attachments?.map((attachment, index) => {
            const name = typeof attachment === 'string' ? attachment : attachment.name;
            const ref = typeof attachment === 'string' ? undefined : attachment.ref;
            const Icon = typeof attachment !== 'string' && attachment.type.startsWith('image/') ? ImageIcon : Paperclip;
            const src = ref && bundled.get(`bundled:${ref}`)?.src;
            if (src) return <a key={`${ref}-${index}`} href={src} target="_blank" rel="noreferrer" title={ref}><Icon size={13} /> {name}</a>;
            const asset = ref?.startsWith('asset:') ? assets.find(asset => ref === `asset:${asset.id}`) : undefined;
            if (asset) {
              if (item.role === 'assistant' && asset.type.startsWith('image/')) return <GeneratedPreview key={asset.id} asset={asset} onAssets={onAssets} />;
              return <Button key={`${ref}-${index}`} variant="ghost" size="xs" aria-label={`在资源库查看 ${name}`} title={ref} onClick={onAssets}><Icon size={13} /> {name}</Button>;
            }
            const resource = ref?.startsWith('research:') && resources.find(item => item.id === ref);
            if (resource && resource.kind === 'research') return <a key={`${ref}-${index}`} href={resource.url} target="_blank" rel="noreferrer" title={resource.url}><ExternalLink size={13} /> {name}</a>;
            return <span key={`${ref ?? name}-${index}`} title={ref}><Icon size={13} /> {name}</span>;
          })}</div>}
          {tools && tools.length > 0 && <ToolTrace tools={tools} savedUrls={savedUrls} onSave={onSaveResearch}
            onRecover={(tool, taskId) => recoverOriginalImage(item.id, tool, taskId)} />}
          {item.failure && <p className="studio-member-error" role="status">{item.failure}</p>}
          {item.replyStatus === 'stopped' && <p className="studio-review-state">已停止，已保留收到的内容</p>}
          {interrupted && <p className="studio-review-state">回复中断，已保留收到的内容</p>}
          {finalization && <section className="studio-finalization-card" aria-label="定稿建议">
            <div className="studio-detail-heading">
              <div><p className="studio-episode-kicker">定稿建议 · {episode.title}</p><h3>{draftResource?.title ?? '原稿无法读取'}</h3></div>
            </div>
            <p className="studio-episode-summary">{finalization.reason}</p>
            {draftResource?.kind === 'manuscript' && <details className="studio-finalization-preview">
              <summary>预览原稿</summary>
              <div className="studio-resource-text"><MessageMarkdown text={draftResource.text} /></div>
            </details>}
            {finalization.status === 'pending' ? <div className="studio-proposal-actions">
              <Button size="sm" disabled={active || applying || !draftResource || Boolean(staleFinalization)}
                onClick={() => void decideManuscript(item, 'applied')}><Check size={15} /> 确认定稿</Button>
              <Button variant="ghost" size="sm" disabled={active || applying} onClick={() => void decideManuscript(item, 'rejected')}>暂不采用</Button>
              {staleFinalization && <p>本集定稿已有变化，请让导演重新建议。</p>}
            </div> : <p className="studio-review-state">{finalization.status === 'applied' ? '已确认定稿' : '未采用这份建议'}</p>}
          </section>}
          {proposal && <div className="studio-proposal">
            <AIDiffReview readOnly files={[{ path: episode.scriptFile, hunks: diffHunks(proposal) }]} />
            {proposal.status === 'pending' ? <div className="studio-proposal-actions">
              <Button variant="outline" size="sm" disabled={previewBusy} onClick={() => onPreview(proposal.script)}><Play size={15} /> 预览改动</Button>
              <Button variant="ghost" size="sm" disabled={applying} onClick={() => void decide(item, 'rejected')}>舍弃</Button>
              <Button size="sm" disabled={stale || applying} onClick={() => void decide(item, 'applied')}>应用到本集剧本</Button>
              {stale && <p>本集定稿或剧本已更新，可以请导演重新提议。</p>}
            </div> : <p className="studio-review-state">{proposal.status === 'applied' ? '已应用到本集剧本' : '已舍弃'}</p>}
          </div>}
        </>;
      }}
      composer={<div className="studio-conversation-footer">
        {error && <Alert variant="destructive" className="studio-agent-error">{error}</Alert>}
        <AIComposer className="studio-composer" defaultValue={draft?.text ?? ''} defaultFiles={draft?.files} onDraftChange={onDraftChange}
          suggestion={suggestion?.text} onSuggestionUsed={onSuggestionUsed}
          inputLabel="群聊消息" mentionLabel="点名成员或引用资源" sources={sources} selectedModel={model?.id ?? '选择导演模型'}
          contextHint="输入 @ 引用项目资源或点名成员" modelIcon={<Sparkles className="studio-composer-model-icon" aria-hidden="true" />}
          footer={<div className="studio-composer-footer-actions">{projectPicker}{authoring}</div>}
          models={modelOptions.length ? modelOptions : [{ name: '未配置模型' }]}
          placeholder={conversation.length ? '发消息给创作群…' : '聊聊你想拍的故事…'}
          onModelChange={id => { if (models.some(profile => profile.id === id)) onDirectorModelChange(id); }}
          accept={ASSET_TYPES.join(',')} maxFiles={6} maxFileSize={MAX_PROJECT_ASSET_BYTES}
          onSubmit={(message, { signal }) => send(message, signal)} onStop={() => controller.current?.abort()} />
        <div className="studio-conversation-context">
          {!model?.configured && <Button variant="ghost" size="sm" className="studio-connect-model" onClick={onSettings}><Settings2 size={14} /> 连接导演模型</Button>}
          <p className="studio-context-note" title="发送消息时，当前集定稿和引用的参考资料会发给执行任务的模型">对话保存在此浏览器</p>
        </div>
      </div>}
    />
  </section>;
}
