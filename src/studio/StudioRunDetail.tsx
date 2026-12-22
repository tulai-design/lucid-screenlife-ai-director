import { tulaiWorkspace } from './demoConfig';
import { Button } from '@/components/ui/button';
import { messageUsages,summarizeRunUsage,tokenLabel,costLabel } from './runUsage';
import { estimateTokens } from '../director/contextProtocol';
import type { ContextUsage } from '../director/contextProtocol';
import type { RequestDiagnostic, UpstreamDiagnostic } from '../director/modelDiagnostics';
import { useState } from 'react';
import { Activity, Brain, Copy, Square, Wrench } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { STUDIO_ROLES } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, isDirectorTool } from '../director/capabilities';
import type { ProjectMessage } from './projectStore';

type RunStep = {
  id: string; label: string; kind: 'reply' | 'model' | 'tool' | 'thought'; state: 'active' | 'done' | 'failed' | 'stopped';
  start?: number; end?: number; input?: string; output?: string; tokens?: string; cost?: string;
  usage?: ContextUsage; diagnostic?: RequestDiagnostic; upstream?: UpstreamDiagnostic;
  error?: string; stack?: string; tokenNote?: string;
};

const KIND = { model:'模型请求', reply: '成员回复', tool: '工具调用', thought: '模型思考' };
const STATUS = { active: '进行中', done: '已完成', failed: '失败', stopped: '已停止' };
const number = new Intl.NumberFormat('zh-CN');
const duration = (ms?: number) => ms === undefined ? '—' : `${(Math.max(0, ms) / 1000).toFixed(1)} 秒`;
const precise = (ms: number) => ms < 1000 ? `${ms} 毫秒` : `${(ms / 1000).toFixed(2)} 秒`;
const timestamp = (ms?: number) => ms === undefined ? '—' : new Date(ms).toLocaleString('zh-CN', { hour12: false });

function stepsFor(message: ProjectMessage, running: boolean): RunStep[] {
  const member = STUDIO_ROLES[message.member ?? 'director'].name;
  const state = message.failure || message.handoff?.state === 'blocked' || message.replyStatus === 'interrupted' ? 'failed'
    : message.replyStatus === 'stopped' || message.replyStatus === 'paused' ? 'stopped' : message.replyStatus === 'streaming' ? running ? 'active' : 'failed' : 'done';
  const usages = messageUsages(message);
  const summary = summarizeRunUsage([message]);
  const tokens = usages.length ? `${summary.estimated?'≈ ':''}${summary.input.toLocaleString()} 入 · ${summary.output.toLocaleString()} 出` : '未知';
  const models:RunStep[] = usages.map(usage=>{
    const diagnostic=message.modelRequests?.find(request=>request.id===usage.requestKey);
    return {id:usage.requestKey??`${message.id}:model:${usage.step}`,label:`${usage.resolvedModel??usage.model} · 第 ${usage.step+1} 步${usage.requestAttempt&&usage.requestAttempt>1?` · 尝试 ${usage.requestAttempt}`:''}`,kind:'model',
      state:diagnostic?.status==='failed'?'failed':diagnostic?.status==='cancelled'?'stopped':usage.status==='streaming'?running?'active':'failed':usage.status==='interrupted'?message.replyStatus==='paused'?'stopped':'failed':'done',
      start:diagnostic?.startedAt??usage.startedAt??message.startedAt,end:diagnostic?.endedAt??usage.endedAt,
      input:diagnostic?.request.text,output:diagnostic?.response?.text,tokens:tokenLabel(usage),cost:usage.cost?.status==='estimated'?`≈ ${costLabel(usage.cost.usd??0)}`:'未知',usage,diagnostic,
      error:diagnostic?.error?[diagnostic.error.message, diagnostic.error.cause, diagnostic.error.hint].filter(Boolean).join('\n\n'):undefined,
      stack: diagnostic?.error?.stack, upstream: diagnostic };
  });
  const children: RunStep[] = [
    ...models,
    ...(message.thoughts ?? []).map((item): RunStep => ({
      id: `${message.id}:thought:${item.step}`, label: '模型思考', kind: 'thought',
      start: item.startedAt, end: item.startedAt !== undefined && item.durationMs !== undefined ? item.startedAt + item.durationMs : undefined,
      state: item.durationMs !== undefined ? 'done' : state, output: item.text, tokens:`≈ ${estimateTokens(item.text).toLocaleString()} 出`,tokenNote:'思考文本估算，已包含在所属模型请求中，不重复计费',cost:'计入模型请求',
    })),
    ...(message.tools ?? []).map((item): RunStep => ({
      id: `${message.id}:tool:${item.id}`, label: isDirectorTool(item.name) ? DIRECTOR_TOOLS[item.name].name : item.name,
      kind: 'tool', state: item.state === 'running' ? state : item.state === 'error' ? 'failed' : 'done',
      start: item.startedAt, end: item.endedAt, input: item.trace?.input, output: item.trace?.output ?? item.detail,
      tokens:`≈ ${(item.trace?.inputTokens??estimateTokens(item.trace?.input??'')).toLocaleString()} 入 · ${(item.trace?.outputTokens??estimateTokens(item.trace?.output??item.detail??'')).toLocaleString()} 出`,
      tokenNote:'工具参数与回执载荷估算；模型读取它们时的用量计入相应请求，不重复加入合计。',cost:'未知（工具费用不在模型计价表）',
      error: item.state === 'error' ? [item.detail, item.trace?.error?.message, item.trace?.error?.cause, item.trace?.error?.hint]
        .filter((part, index, parts) => part && parts.indexOf(part) === index).join('\n\n') : undefined,
      stack: item.trace?.error?.stack, upstream: item.trace?.upstream,
    })),
  ];
  const handoff = message.handoff;
  const envelope = handoff?.envelope;
  return [{
    id: message.id, label: member, kind: 'reply', state, start: message.startedAt, end: message.endedAt,
    input: handoff && envelope ? JSON.stringify({
      objective: envelope.objective, creativeIntent: envelope.creativeIntent, doNotDo: envelope.doNotDo,
      constraints: envelope.constraints, sceneScope: envelope.sceneScope, stage: envelope.stage, attempt: envelope.attempt,
      toolRounds: handoff.toolRounds, outcome: handoff.outcome?.status, inputArtifacts: envelope.inputArtifacts,
    }, null, 2) : message.task,
    output: message.failure || message.internalText || message.text, tokens,
    cost: summary.priced ? `≈ ${costLabel(summary.usd)}${summary.unknownCosts ? ` + ${summary.unknownCosts} 项未知` : ''}` : '未知', error: message.failure,
  }, ...children.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))];
}

function TraceText({ title, value }: { title: string; value?: string }) {
  const [feedback, setFeedback] = useState('');
  return <section className="ui-ard-panel__section" aria-label={title}>
    <h3 className="ui-ard-panel__label ui-ard-panel__label--split">{title}{value && <Button variant="ghost" size="xs" type="button" className="ui-ard-link" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setFeedback('已复制'); }
      catch { setFeedback('复制失败'); }
    }}><Copy size={12} />复制</Button>}</h3>
    <pre className="ui-ard-code">{value || '—'}</pre>
    {feedback && <small role="status">{feedback}</small>}
  </section>;
}

export default function StudioRunDetail({ messages, activeRoundId, active, now, onStop }: {
  messages: ProjectMessage[]; activeRoundId?: string; active: boolean; now: number; onStop(): void;
}) {
  const [roundId, setRoundId] = useState<string>();
  const [stepId, setStepId] = useState<string>();
  const [copyFeedback,setCopyFeedback]=useState('');
  const rounds = messages.filter(message => message.role === 'user' && message.roundId).reverse();
  const round = rounds.find(item => item.roundId === roundId) ?? rounds.find(item => item.roundId === activeRoundId) ?? rounds[0];
  if (!round) return <div className="studio-run-empty" aria-label="暂无运行记录">
    <div className="studio-run-empty-mark" aria-hidden="true"><Activity size={22} strokeWidth={1.6} /></div>
    <h3>暂无运行记录</h3>
    <p>发送一条群聊消息后，可在这里查看成员和工具的运行时间轴。</p>
  </div>;
  const running = active && round.roundId === activeRoundId;
  const replies = messages.filter(item => item.role === 'assistant' && item.roundId === round.roundId);
  const director = replies.find(item => !item.member || item.member === 'director');
  const steps = replies.flatMap(item => stepsFor(item, running));
  const origin = round.startedAt ?? replies.find(item => item.startedAt !== undefined)?.startedAt;
  const times = steps.flatMap(item => item.end ?? item.start ?? []);
  const last = running ? now : times.length ? Math.max(...times) : undefined;
  const elapsed = origin !== undefined && last !== undefined ? Math.max(0, last - origin) : undefined;
  const axis = Math.max(1000, Math.ceil((elapsed ?? 0) / 1000) * 1000);
  const selected = steps.find(item => item.id === stepId) ?? steps.find(item => item.kind !== 'reply' && item.state === 'active')
    ?? steps.slice().reverse().find(item => item.state === 'failed' && item.upstream)
    ?? steps.find(item => item.state === 'failed' && item.kind !== 'reply') ?? steps[0];
  const stream = selected?.usage?.stream;
  const StepIcon = selected?.kind === 'tool' ? Wrench : selected?.kind === 'thought' || selected?.kind === 'model' ? Brain : Activity;
  const failures = steps.filter(item => item.state === 'failed').length;
  const toolFailures = steps.filter(item => item.kind === 'tool' && item.state === 'failed').length;
  const state = running ? 'active' : failures ? 'failed' : steps.some(item => item.state === 'stopped') ? 'stopped' : 'done';
  const totals = summarizeRunUsage(replies);
  const tokens = totals.requests ? `${totals.estimated?'≈ ':''}${number.format(totals.input+totals.output)}` : '未知';
  const cost = totals.priced ? `≈ ${costLabel(totals.usd)}` : '未知';
  async function copyDiagnostic() {
    if(!selected)return;
    const diagnostic=selected.diagnostic;
    const content = JSON.stringify(diagnostic ?? { step: selected.label, state: selected.state, error: selected.error,
      stack: selected.stack, input: selected.input, output: selected.output, tokens: selected.tokens, stream, cost: tulaiWorkspace ? undefined : selected.cost, upstream: selected.upstream }, null, 2);
    try{await navigator.clipboard.writeText(content);setCopyFeedback('已复制诊断信息');}catch{setCopyFeedback('复制失败');}
  }

  const ticks = [0, 25, 50, 75, 100];
  const styleKind = (step: RunStep) => step.state === 'failed' ? 'error' : step.kind === 'thought' || step.kind === 'model' ? 'llm' : step.kind === 'reply' ? 'agent' : 'tool';
  const styleStatus = (status: RunStep['state']) => status === 'active' ? 'running' : status;

  return <section className="studio-run-layout" aria-label="运行详情">
    <div className="ui-ard">
      <div className="ui-ard__in">
        <header className="ui-ard-head">
          <span className="ui-ard-head__who">
            <span className="ui-ard-tile ui-ard-tile--agent">
              <span className="ui-ard-mark" data-busy={running || undefined} aria-hidden="true">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(index => <i key={index} data-on={[0, 1, 2, 4, 8].includes(index) || undefined}
                  style={{ animationDelay: `${(Math.floor(index / 3) + index % 3) * 120}ms` }} />)}
              </span>
            </span>
            <span className="ui-ard-head__titles">
              <span className="ui-ard-head__title-row">
                <Select value={round.roundId} onValueChange={id => { setRoundId(id); setStepId(undefined); setCopyFeedback(''); }}>
                  <SelectTrigger className="ui-ard-head__title" aria-label="选择运行"><SelectValue /></SelectTrigger>
                  <SelectContent>{rounds.map(item => <SelectItem key={item.id} value={item.roundId!}>{item.text.trim().slice(0, 45) || timestamp(item.startedAt)}</SelectItem>)}</SelectContent>
                </Select>
              </span>
              <span className="ui-ard-head__sub">{[director && '导演', director?.modelLabel, timestamp(origin)].filter(Boolean).join(' · ')}</span>
            </span>
          </span>
          <span className="ui-ard-head__acts">
            <span className="ui-ard-status" data-status={styleStatus(state)}>{STATUS[state]}</span>
            {running && <Button variant="ghost" type="button" className="ui-ard-btn" onClick={onStop}><Square size={12} />停止</Button>}
          </span>
        </header>
        <dl className="ui-ard-stats" data-hosted={tulaiWorkspace || undefined}>
          <div className="ui-ard-stat"><dt>用时</dt><dd className="ui-ard-num">{duration(elapsed)}</dd></div>
          {!tulaiWorkspace && <div className="ui-ard-stat"><dt>估算费用</dt><dd className="ui-ard-num">{cost}</dd><small>{totals.unknownCosts?`${totals.unknownCosts} 项未知`:'models.dev · USD'}</small></div>}
          <div className="ui-ard-stat"><dt>Token</dt><dd className="ui-ard-num">{tokens}</dd><small>{[totals.requests ? `${number.format(totals.input)} 入 / ${number.format(totals.output)} 出` : '', totals.estimated ? '含估算' : '', totals.missing ? `${totals.missing} 项缺失` : ''].filter(Boolean).join(' · ')}</small></div>
          <div className="ui-ard-stat" data-failed={failures > 0 || undefined}><dt>步骤</dt><dd className="ui-ard-num">{steps.length}{failures > 0 && ` · ${failures} 失败`}</dd>{failures > 0 && <small>{toolFailures} 次工具失败</small>}</div>
        </dl>
        <section className="ui-ard-trace" aria-label="步骤时间轴">
          <div className="ui-ard-trace__top"><span className="ui-ard-legend" aria-hidden="true"><span data-kind="llm">模型</span><span data-kind="tool">工具</span><span data-kind="agent">成员</span><span data-kind="error">失败</span></span></div>
          <div key={round.roundId} className="ui-ard-grid" role="region" aria-label="运行步骤" tabIndex={0}>
            <div className="ui-ard-axis" aria-hidden="true"><span /><span className="ui-ard-axis__track">
              {ticks.map((tick, index) => <span key={tick} className="ui-ard-axis__tick ui-ard-num"
                data-first={tick === 0 || undefined} data-last={tick === 100 || undefined} data-odd={index % 2 === 1 || undefined}
                style={{ left: `${tick}%` }}>{duration(axis * tick / 100)}</span>)}
            </span></div>
            <ul className="ui-ard-rows">
              <li className="ui-ard-lines" aria-hidden="true"><span /><span className="ui-ard-lines__track">
                {ticks.map(tick => <i key={tick} style={{ left: `${tick}%` }} />)}
                {running && elapsed !== undefined && <b className="ui-ard-now" style={{ left: `${Math.min(100, elapsed / axis * 100)}%` }} />}
              </span></li>
              {steps.map(item => {
                const Icon = item.kind === 'tool' ? Wrench : item.kind === 'thought' || item.kind === 'model' ? Brain : Activity;
                const kind = styleKind(item);
                const offset = origin !== undefined && item.start !== undefined ? Math.max(0, item.start - origin) : undefined;
                const end = item.end ?? (item.state === 'active' ? now : undefined);
                const span = end !== undefined && item.start !== undefined ? Math.max(0, end - item.start) : undefined;
                const finish = Math.min(100, ((offset ?? 0) + (span ?? 0)) / axis * 100);
                return <li key={item.id} className="ui-ard-row ui-ard-row--step" data-open={selected?.id === item.id || undefined} data-depth={item.kind !== 'reply' || undefined}>
                  <Button variant="ghost" type="button" className="ui-ard-row__main" data-kind={item.kind} data-state={item.state}
                    aria-pressed={selected?.id === item.id} aria-label={`${item.label} · ${KIND[item.kind]} · ${STATUS[item.state]} · ${duration(span)}`}
                    onClick={() => { setStepId(item.id); setCopyFeedback(''); }}>
                    <span className="ui-ard-row__label"><span className="ui-ard-tile" data-kind={kind}><Icon size={12} /></span><span className="ui-ard-row__name" title={item.label}>{item.label}</span></span>
                    <span className="ui-ard-row__track" aria-hidden="true">
                      {offset !== undefined && span !== undefined && <span className="ui-ard-bar" data-kind={kind}
                        data-running={item.state === 'active' || undefined} style={{ left: `${offset / axis * 100}%`, width: `max(3px, ${span / axis * 100}%)` }} />}
                      <span className="ui-ard-tag ui-ard-num" data-kind={kind} data-side={finish > 70 ? 'before' : 'after'}
                        style={{ left: `calc(${finish}% ${finish > 70 ? '-' : '+'} 4px)` }}>{duration(span)}</span>
                    </span>
                  </Button>
                </li>;
              })}
            </ul>
            {!selected && <p className="ui-ard-waiting">{running ? '等待第一个步骤。' : '本轮暂无步骤记录。'}</p>}
          </div>
        </section>
      </div>
    </div>
    {selected && <aside className="ui-ard-panel" aria-label="步骤详情">
      <header className="ui-ard-panel__head">
        <span className="ui-ard-tile" data-kind={styleKind(selected)}><StepIcon size={14} /></span>
        <span className="ui-ard-panel__titles"><h2 className="ui-ard-panel__name" title={selected.label}>{selected.label}</h2><span className="ui-ard-panel__sub">{KIND[selected.kind]}</span></span>
        <span className="ui-ard-status" data-status={styleStatus(selected.state)}>{STATUS[selected.state]}</span>
      </header>
      <div className="studio-diagnostic-actions">
        <Button variant="outline" size="sm" className="studio-copy-diagnostic" onClick={() => void copyDiagnostic()}><Copy size={13} />复制完整诊断</Button>
        {copyFeedback && <small role="status">{copyFeedback}</small>}
      </div>
      <dl className="ui-ard-props"><dt>开始</dt><dd className="ui-ard-num">{selected.start !== undefined && origin !== undefined ? `+${duration(selected.start - origin)}` : '—'}</dd>
        <dt>用时</dt><dd className="ui-ard-num">{duration(selected.start !== undefined && (selected.end !== undefined || selected.state === 'active') ? (selected.end ?? now) - selected.start : undefined)}</dd>
        {stream?.responseMs !== undefined && <><dt>模型首帧</dt><dd className="ui-ard-num">{precise(stream.responseMs)}</dd></>}
        {stream?.firstReasoningMs !== undefined && <><dt>首段思考</dt><dd className="ui-ard-num">{precise(stream.firstReasoningMs)}</dd></>}
        {stream?.toolMs !== undefined && <><dt>工具请求</dt><dd className="ui-ard-num">{precise(stream.toolMs)}</dd></>}
        {stream?.upstream && <><dt>模型正文</dt><dd className="ui-ard-num">{stream.upstream.chunks} 段 · {precise(stream.upstream.firstMs)}
          {stream.upstream.chunks > 1 && ` – ${precise(stream.upstream.lastMs)}`}</dd></>}
        {stream?.firstTextMs !== undefined && <><dt>入戏首段</dt><dd className="ui-ard-num">{precise(stream.firstTextMs)} · 共 {stream.textChunks} 段</dd></>}
        {stream?.maxGapMs !== undefined && <><dt>最长间隔</dt><dd className="ui-ard-num">{precise(stream.maxGapMs)}</dd></>}
        {stream?.fallback && <><dt>补齐方式</dt><dd>{stream.fallback === 'receipt' ? '交付回执' : '进度快照'}</dd></>}
        <dt>Token</dt><dd className="ui-ard-num">{selected.tokens ?? '—'}</dd>
        {!tulaiWorkspace && <><dt>估算费用</dt><dd className="ui-ard-num">{selected.cost??'未知'}</dd></>}
      </dl>
      {selected.tokenNote&&<p className="ui-ard-panel__sub">{selected.tokenNote}</p>}
      {!tulaiWorkspace && selected.usage?.cost&&<p className="ui-ard-panel__sub">{selected.usage.cost.status==='unknown'?selected.usage.cost.reason:`models.dev · ${selected.usage.cost.provider}/${selected.usage.cost.model} · ${selected.usage.cost.fetchedAt}`}<br/>{selected.usage.cost.notes.join('；')}</p>}
      {selected.upstream && <dl className="ui-ard-props">
        {selected.diagnostic && <><dt>协议</dt><dd>{selected.diagnostic.protocol}</dd></>}
        <dt>HTTP</dt><dd>{selected.upstream.httpStatus ?? '未收到响应'}</dd>
        <dt>请求 ID</dt><dd className="studio-diagnostic-id">{selected.upstream.requestId ?? '上游未返回'}</dd>
        {selected.diagnostic && <><dt>停止原因</dt><dd>{selected.diagnostic.finishReason ?? '未返回'}</dd></>}
      </dl>}
      {selected.error && <TraceText key={`${selected.id}:error`} title="错误与排查建议" value={selected.error} />}
      {selected.upstream && <>
        <TraceText key={`${selected.id}:request`} title="上游请求（已脱敏）" value={selected.upstream.request?.text} />
        <TraceText key={`${selected.id}:response`} title="上游响应（已脱敏）" value={selected.upstream.response?.text} />
      </>}
      {selected.kind !== 'model' && <>
        <TraceText key={`${selected.id}:input`} title="输入" value={selected.input ?? (selected.kind === 'reply' ? round.text : undefined)} />
        <TraceText key={`${selected.id}:output`} title="输出" value={selected.output} />
      </>}
      {selected.stack && <TraceText key={`${selected.id}:stack`} title="错误堆栈" value={selected.stack} />}
    </aside>}
  </section>;
}
