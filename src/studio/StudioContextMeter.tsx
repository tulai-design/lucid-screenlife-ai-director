import { tulaiWorkspace } from './demoConfig';
import { visionUnavailable } from '../director/tulai';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, Layers2 } from 'lucide-react';
import AIContextMeter, { contextPercent, type ContextSegment } from '@/components/kokonutui/ai-context-meter';
import type { ComposerSource } from '@/components/kokonutui/ai-composer';
import { Button } from '@/components/ui/button';
import StudioModal from './StudioModal';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { STUDIO_ROLES, isSpecialistRole, type AgentAsset, type AgentMessage, type ModelProfile } from '../director/agentProtocol';
import { REASONING_LABELS } from '../director/modelReasoning';
import { capabilitiesFor, directorMessages } from '../director/agentPrompts';
import type { ToolSettings } from '../director/capabilities';
import { CONTEXT_BUCKETS, IMAGE_TOKEN_ESTIMATE, displayedContext, measureContext, sumContext,
  type ContextCounts, type ContextUsage, type ContextBucket } from '../director/contextProtocol';
import { passedCandidates, type ProjectResource, type StudioChat } from './projectStore';
import { activeSummary, compactionPlan, contextHistory, historyTooLarge, prepareContextInput } from './chatContext';
import type { useDirectorRuns } from './useDirectorRuns';
import { MemberIcon } from './StudioTeam';
import MessageMarkdown from './MessageMarkdown';

export interface ContextDraft { text: string; files: File[]; sources?: ComposerSource[] }

const SEGMENTS: Record<ContextBucket, { label: string; color: string }> = {
  system: { label: '系统指令与技能', color: 'bg-slate-300' },
  tools: { label: '工具定义', color: 'bg-violet-400' },
  project: { label: '项目与参考资料', color: 'bg-teal-400' },
  summary: { label: '已压缩摘要', color: 'bg-sky-300' },
  history: { label: '历史对话', color: 'bg-blue-500' },
  request: { label: '当前任务', color: 'bg-blue-300' },
  results: { label: '工具结果与交付', color: 'bg-amber-400' },
  output: { label: '生成与思考', color: 'bg-rose-400' },
};

type InputContext = Parameters<typeof prepareContextInput>[0];

function estimateNextContext(context: InputContext, chat: StudioChat, draft: ContextDraft, model: ModelProfile | undefined, settings: ToolSettings | undefined, candidates: ReturnType<typeof passedCandidates>) {
  const history = contextHistory(chat);
  const research: Extract<ProjectResource, { kind: 'research' }>[] = [];
  const assets: AgentAsset[] = [];
  let imageCount = 0;
  for (const source of draft.sources ?? []) {
    if (source.kind === 'web') {
      const resource = context.resources.find(item => item.id === source.id);
      if (resource?.kind === 'research') research.push(resource);
    } else if (source.kind === 'file') {
      const bundled = context.bundled.get(source.id);
      const asset = context.assets.find(item => item.id === source.id);
      if (asset) assets.push({ ref: `asset:${asset.id}`, name: asset.name, type: asset.type });
      else if (bundled) assets.push({ ref: bundled.ref, name: bundled.name, type: bundled.type });
      if (asset?.type.startsWith('image/') || bundled?.type.startsWith('image/')) imageCount++;
    }
  }
  for (const [index, file] of draft.files.entries()) {
    assets.push({ ref: `attachment:${index}`, name: file.name, type: file.type });
    if (file.type.startsWith('image/')) imageCount++;
  }
  const mentions = (draft.sources ?? []).flatMap(source => {
    const member = source.id.startsWith('member:') ? source.id.slice(7) : undefined;
    return isSpecialistRole(member) ? [member] : [];
  });
  const outgoing: AgentMessage = { role: 'user', text: draft.text.trim() || (assets.length || research.length ? '请查看我引用的资源。' : '') };
  const sentHistory = [...history, outgoing];
  const input = prepareContextInput(context, chat, model?.id ?? '', sentHistory, assets, research, mentions, candidates);
  const director = capabilitiesFor('director', input, settings);
  const counts = measureContext(directorMessages(input, director), director.tools);
  if (model?.tulai?.chat.vision && imageCount) counts.project = (counts.project ?? 0) + imageCount * IMAGE_TOKEN_ESTIMATE;
  return { counts, imageCount, tooLarge: historyTooLarge(sentHistory) };
}

function meterSegments(counts: ContextCounts): ContextSegment[] {
  return CONTEXT_BUCKETS.map(id => ({ id, tokens: counts[id] ?? 0, ...SEGMENTS[id] }));
}

function UsageDetails({ usage, active }: { usage: ContextUsage; active: boolean }) {
  const isLive = active && usage.status === 'streaming';
  const reported = usage.reportedInputTokens !== undefined;
  const label = isLive ? '正在生成 · 实时估算' : usage.status === 'interrupted' || !active && usage.status === 'streaming'
    ? '已中断 · 估算' : reported ? '供应商已返回用量' : '本次请求 · 估算';
  return <div className="studio-context-usage-detail">
    <strong>{usage.modelLabel} · {usage.resolvedModel ?? usage.model}</strong>
    <small>{label}</small>
    {usage.reasoningEffort && <small>思考强度 {REASONING_LABELS[usage.reasoningEffort]}</small>}
    {usage.l1Tokens !== undefined && <small>L1 估算 {usage.l1Tokens} / 1500 Token</small>}
    {usage.cacheStatus && <small>{usage.cacheStatus === 'not_reported' ? '供应商未返回缓存统计' : `缓存读取 ${usage.cachedInputTokens ?? 0} · 写入 ${usage.cacheWriteTokens ?? 0} Token`}</small>}
    {usage.reportedInputTokens !== undefined && <small>实际输入 {usage.reportedInputTokens.toLocaleString()} Token</small>}
    {usage.reportedOutputTokens !== undefined && <small>实际输出 {usage.reportedOutputTokens.toLocaleString()} Token</small>}
    {reported && <small>分类占比按请求内容估算。</small>}
  </div>;
}

export default function StudioContextMeter({ context, chat, draft, model, models, settings, runs, onCompact, onRestore, onConfigureCapacity }: {
  context: InputContext;
  chat: StudioChat;
  draft: ContextDraft;
  model?: ModelProfile;
  models: ModelProfile[];
  settings?: ToolSettings;
  runs: ReturnType<typeof useDirectorRuns>;
  onCompact(profile: ModelProfile): void;
  onRestore(): Promise<unknown>;
  onConfigureCapacity(profileId?: string): void;
}) {
  const meterTrigger = useRef<HTMLButtonElement>(null);
  const active = runs.activeChats.has(chat.id);
  const compacting = runs.current?.compacting;
  const [dialog, setDialog] = useState<'compact' | 'summary'>();
  const [expanded, setExpanded] = useState(false);
  const [summaryModel, setSummaryModel] = useState<string>();
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState('');
  const running = active && !compacting ? runs.current?.contextUsage?.director : undefined;
  const measuring = Boolean(running);
  const candidates = useMemo(() => passedCandidates(chat), [chat]);
  const next = useMemo(() => measuring ? undefined : estimateNextContext(context, chat, draft, model, settings, candidates), [measuring, context, chat, draft, model, settings, candidates]);
  const plan = useMemo(() => active && !compacting ? undefined : compactionPlan(chat), [active, compacting, chat]);
  const summary = activeSummary(chat);
  const usage = { ...chat.contextUsage, ...runs.current?.contextUsage };
  const directorCounts = running ? displayedContext(running) : next?.counts ?? {};
  const capacity = running ? memberCapacity(running) : model;
  const directorWindow = capacity?.contextWindow;
  const upstreamChanged = running?.resolvedModel && running.resolvedModel !== running.model;
  const selected = models.find(profile => profile.id === summaryModel && profile.configured) ?? models.find(profile => profile.id === model?.id && profile.configured) ?? models.find(profile => profile.configured);
  const countTooLarge = next?.tooLarge;
  const compactSuggested = countTooLarge || Boolean(directorWindow && sumContext(directorCounts) >= directorWindow * 0.8);
  const canCompact = Boolean(plan && selected) && !active;
  const compactHint = compacting ? '正在整理较早的消息' : active ? '本轮结束后可压缩' : !plan ? '暂无可压缩的历史消息'
    : !selected ? '请先连接模型' : `可整理 ${plan.entries.length} 条消息`;
  const directorUsage = Object.values(usage).filter(Boolean);

  function configureCapacity(profileId?: string) {
    setExpanded(false);
    onConfigureCapacity(profileId);
  }

  function memberCapacity(item: ContextUsage) {
    const current = models.find(profile => profile.id === item.profileId && profile.model === item.model);
    // A gateway can return a different upstream model than the configured one.
    // Its measured request should keep its own capacity, if known.
    if (item.resolvedModel && item.resolvedModel !== item.model) return item;
    return current ?? item;
  }

  function detail(): ReactNode {
    return <div className="studio-context-detail">
      {running && <UsageDetails usage={running} active={active} />}
      {next && next.imageCount > 0 && !model?.tulai?.chat.vision && <p className="studio-context-help">
        {model?.tulai ? visionUnavailable : `本轮 ${next.imageCount} 张图片将由美术成员读取。`}
      </p>}
      {summary && <div className="studio-context-summary-row">
        <span>已压缩 {summary.coveredMessages} 条消息</span>
        <Button size="xs" variant="ghost" onClick={() => { setExpanded(false); setError(''); setDialog('summary'); }}>查看摘要 <ChevronRight size={13} /></Button>
      </div>}
      {countTooLarge && <p className="studio-context-help" role="status">待发送的聊天内容已达到长度限制，请先压缩。</p>}
      {compacting && <p className="studio-context-help" role="status">正在压缩 · {compacting.completed} / {compacting.total} 批</p>}
      {directorWindow && capacity?.contextWindowSource && <div className="studio-context-capacity">
        <span>容量来自 {capacity.contextWindowSource}</span>
        {!upstreamChanged && <Button variant="ghost" size="xs" onClick={() => configureCapacity(running?.profileId ?? model?.id)}>调整容量</Button>}
      </div>}
      {!tulaiWorkspace && !directorWindow && (upstreamChanged
        ? <p className="studio-context-help">供应商返回的模型与配置不同，当前请求的容量未知。</p>
        : <Button variant="outline" size="xs" onClick={() => configureCapacity(running ? running.profileId : model?.id)}>配置模型容量</Button>)}
      <div className="studio-context-member-usage">
        {directorUsage.length > 0 && <p className="studio-context-help">各成员最近一次模型请求</p>}
        {directorUsage.map(item => {
          const total = sumContext(displayedContext(item));
          const { contextWindow: limit, contextWindowSource } = memberCapacity(item);
          return <details className="studio-context-member" key={item.member}>
            <summary><MemberIcon member={item.member} /><span>{STUDIO_ROLES[item.member].name}</span><small>{total.toLocaleString()} Token{limit ? ` · ${contextPercent(total / limit)}` : ''}</small><ChevronRight size={12} /></summary>
            <UsageDetails usage={item} active={Boolean(runs.current?.contextUsage?.[item.member] && active)} />
            {limit && <p className="studio-context-help">剩余约 {Math.max(0, limit - total).toLocaleString()} / {limit.toLocaleString()} Token{contextWindowSource && ` · ${contextWindowSource}`}</p>}
            {!tulaiWorkspace && !limit && (!item.resolvedModel || item.resolvedModel === item.model) && models.some(profile => profile.id === item.profileId && profile.model === item.model) &&
              <Button variant="ghost" size="xs" onClick={() => configureCapacity(item.profileId)}>配置模型容量</Button>}
            <dl className="studio-context-breakdown">
              {meterSegments(displayedContext(item)).filter(segment => segment.tokens > 0).map(segment => <div key={segment.id}><dt>{segment.label}</dt><dd>{segment.tokens.toLocaleString()}</dd></div>)}
            </dl>
          </details>;
        })}
      </div>
    </div>;
  }

  async function restore() {
    setRestoring(true); setError('');
    try { await onRestore(); setDialog(undefined); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法恢复完整上下文'); }
    finally { setRestoring(false); }
  }

  return <>
    <AIContextMeter triggerRef={meterTrigger} className="studio-context-meter" usageLabel={running ? '本轮用量' : '下轮预估'} compactHint={compactHint}
      segments={meterSegments(directorCounts)} limit={directorWindow}
      capacityUnknown={!directorWindow} model="" detail={detail()} compactDisabled={!canCompact} expanded={expanded} onExpandedChange={setExpanded}
      compactLabel={compacting ? '压缩中…' : compactSuggested ? '立即压缩' : '压缩上下文'}
      onCompact={() => { setExpanded(false); setError(''); setDialog('compact'); }} />
    {dialog === 'compact' && <Dialog open onOpenChange={open => { if (!open) setDialog(undefined); }}>
      <StudioModal className="studio-context-dialog" fallbackFocus={meterTrigger}>
        <DialogHeader>
          <DialogTitle>压缩当前群聊</DialogTitle>
          <DialogDescription>用模型摘要较早的聊天记录，原始消息与剧本完整保留。</DialogDescription>
        </DialogHeader>
        <div className="studio-modal-body studio-context-confirm-info">
          <div><span>本次整理</span><strong>{plan ? plan.entries.length : 0} 条消息</strong></div>
          <div><span>较新消息照常发送</span><strong>{plan?.remaining ?? 0} 条</strong></div>
          <div><span>压缩模型</span>
            {selected ? <Select value={selected.id} onValueChange={setSummaryModel}>
              <SelectTrigger aria-label="选择压缩模型"><SelectValue /></SelectTrigger>
              <SelectContent className="studio-model-options studio-settings-options" position="popper" sideOffset={6}>
                {models.filter(profile => profile.configured).map(profile => <SelectItem value={profile.id} key={profile.id}>{profile.label}</SelectItem>)}
              </SelectContent>
            </Select> : <span>请连接模型</span>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setDialog(undefined)}>取消</Button>
          <Button disabled={!canCompact || !selected} onClick={() => { if (selected) onCompact(selected); setDialog(undefined); }}><Layers2 size={15} />确认压缩</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
    {dialog === 'summary' && summary && <Dialog open onOpenChange={open => { if (!open && !restoring) setDialog(undefined); }}>
      <StudioModal className="studio-context-dialog" fallbackFocus={meterTrigger}>
        <DialogHeader>
          <DialogTitle>当前上下文摘要</DialogTitle>
          <DialogDescription>{summary.modelLabel} · 已整理 {summary.coveredMessages} 条消息 · {new Date(summary.createdAt).toLocaleString('zh-CN')}</DialogDescription>
        </DialogHeader>
        <div className="studio-modal-body studio-context-summary-body"><MessageMarkdown text={summary.text} /></div>
        {error && <p className="studio-dialog-error" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={active || restoring} onClick={() => void restore()}>{restoring ? '正在恢复' : '恢复完整上下文'}</Button>
          <Button onClick={() => setDialog(undefined)}>完成</Button>
        </DialogFooter>
      </StudioModal>
    </Dialog>}
  </>;
}
