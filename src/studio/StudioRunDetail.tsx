import { useState } from 'react';
import { Activity, Brain, Copy, Square, Wrench } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { STUDIO_ROLES } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, isDirectorTool } from '../director/capabilities';
import type { ProjectMessage } from './projectStore';

type RunStep = {
  id: string; label: string; kind: 'reply' | 'tool' | 'thought'; state: 'active' | 'done' | 'failed' | 'stopped';
  start?: number; end?: number; input?: string; output?: string; tokens?: string;
};

const KIND = { reply: '成员回复', tool: '工具调用', thought: '模型思考' };
const STATUS = { active: '进行中', done: '已完成', failed: '失败', stopped: '已停止' };
const number = new Intl.NumberFormat('zh-CN');
const duration = (ms?: number) => ms === undefined ? '—' : `${(Math.max(0, ms) / 1000).toFixed(1)} 秒`;
const timestamp = (ms?: number) => ms === undefined ? '—' : new Date(ms).toLocaleString('zh-CN', { hour12: false });

function stepsFor(message: ProjectMessage, running: boolean): RunStep[] {
  const member = STUDIO_ROLES[message.member ?? 'director'].name;
  const state = message.failure || message.handoff?.state === 'blocked' || message.replyStatus === 'interrupted' ? 'failed'
    : message.replyStatus === 'stopped' ? 'stopped' : message.replyStatus === 'streaming' ? running ? 'active' : 'failed' : 'done';
  const usage = message.modelUsage ?? [];
  const knownUsage = usage.length > 0 && usage.every(item => item.reportedInputTokens !== undefined && item.reportedOutputTokens !== undefined);
  const tokens = knownUsage ? `${number.format(usage.reduce((total, item) => total + item.reportedInputTokens!, 0))} 入 · ${number.format(usage.reduce((total, item) => total + item.reportedOutputTokens!, 0))} 出` : undefined;
  const children: RunStep[] = [
    ...(message.thoughts ?? []).map((item): RunStep => ({
      id: `${message.id}:thought:${item.step}`, label: '模型思考', kind: 'thought',
      start: item.startedAt, end: item.startedAt !== undefined && item.durationMs !== undefined ? item.startedAt + item.durationMs : undefined,
      state: item.durationMs !== undefined ? 'done' : state, output: item.text,
    })),
    ...(message.tools ?? []).map((item): RunStep => ({
      id: `${message.id}:tool:${item.id}`, label: isDirectorTool(item.name) ? DIRECTOR_TOOLS[item.name].name : item.name,
      kind: 'tool', state: item.state === 'running' ? state : item.state === 'error' ? 'failed' : 'done',
      start: item.startedAt, end: item.endedAt, input: item.trace?.input, output: item.trace?.output ?? item.detail,
    })),
  ];
  return [{
    id: message.id, label: member, kind: 'reply', state, start: message.startedAt, end: message.endedAt,
    input: message.handoff ? JSON.stringify({ objective: message.handoff.envelope.objective, sceneScope: message.handoff.envelope.sceneScope, stage: message.handoff.envelope.stage, attempt: message.handoff.envelope.attempt, toolRounds: `${message.handoff.toolRounds} / 12`, outcome: message.handoff.outcome?.status, inputArtifacts: message.handoff.envelope.inputArtifacts }, null, 2) : message.task, output: message.failure || message.internalText || message.text, tokens,
  }, ...children.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))];
}

function TraceText({ title, value }: { title: string; value?: string }) {
  const [feedback, setFeedback] = useState('');
  return <section className="ui-ard-panel__section" aria-label={title}>
    <h3 className="ui-ard-panel__label ui-ard-panel__label--split">{title}{value && <button type="button" className="ui-ard-link" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setFeedback('已复制'); }
      catch { setFeedback('复制失败'); }
    }}><Copy size={12} />复制</button>}</h3>
    <pre className="ui-ard-code">{value || '—'}</pre>
    {feedback && <small role="status">{feedback}</small>}
  </section>;
}

export default function StudioRunDetail({ messages, activeRoundId, active, now, onStop }: {
  messages: ProjectMessage[]; activeRoundId?: string; active: boolean; now: number; onStop(): void;
}) {
  const [roundId, setRoundId] = useState<string>();
  const [stepId, setStepId] = useState<string>();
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
  const selected = steps.find(item => item.id === stepId) ?? steps.find(item => item.kind !== 'reply' && item.state === 'active') ?? steps[0];
  const StepIcon = selected?.kind === 'tool' ? Wrench : selected?.kind === 'thought' ? Brain : Activity;
  const failures = steps.filter(item => item.state === 'failed').length;
  const state = running ? 'active' : failures ? 'failed' : steps.some(item => item.state === 'stopped') ? 'stopped' : 'done';
  const usage = replies.flatMap(item => item.modelUsage ?? []);
  const hasUsage = replies.length > 0 && replies.every(item => item.modelUsage?.length) &&
    usage.every(item => item.reportedInputTokens !== undefined && item.reportedOutputTokens !== undefined);
  const tokens = hasUsage ? number.format(usage.reduce((total, item) => total + item.reportedInputTokens! + item.reportedOutputTokens!, 0)) : '—';

  const ticks = [0, 25, 50, 75, 100];
  const styleKind = (step: RunStep) => step.state === 'failed' ? 'error' : step.kind === 'thought' ? 'llm' : step.kind === 'reply' ? 'agent' : 'tool';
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
                <Select value={round.roundId} onValueChange={id => { setRoundId(id); setStepId(undefined); }}>
                  <SelectTrigger className="ui-ard-head__title" aria-label="选择运行"><SelectValue /></SelectTrigger>
                  <SelectContent>{rounds.map(item => <SelectItem key={item.id} value={item.roundId!}>{item.text.trim().slice(0, 45) || timestamp(item.startedAt)}</SelectItem>)}</SelectContent>
                </Select>
              </span>
              <span className="ui-ard-head__sub">{[director && '导演', director?.modelLabel, timestamp(origin)].filter(Boolean).join(' · ')}</span>
            </span>
          </span>
          <span className="ui-ard-head__acts">
            <span className="ui-ard-status" data-status={styleStatus(state)}>{STATUS[state]}</span>
            {running && <button type="button" className="ui-ard-btn" onClick={onStop}><Square size={12} />停止</button>}
          </span>
        </header>
        <dl className="ui-ard-stats">
          <div className="ui-ard-stat"><dt>用时</dt><dd className="ui-ard-num">{duration(elapsed)}</dd></div>
          <div className="ui-ard-stat"><dt>费用</dt><dd className="ui-ard-num">—</dd></div>
          <div className="ui-ard-stat"><dt>Token</dt><dd className="ui-ard-num">{tokens}</dd></div>
          <div className="ui-ard-stat" data-failed={failures > 0 || undefined}><dt>步骤</dt><dd className="ui-ard-num">{steps.length}{failures > 0 && ` · ${failures} 失败`}</dd></div>
        </dl>
        <section className="ui-ard-trace" aria-label="步骤时间轴">
          <div className="ui-ard-trace__top"><span className="ui-ard-legend" aria-hidden="true"><span data-kind="llm">思考</span><span data-kind="tool">工具</span><span data-kind="agent">成员</span><span data-kind="error">失败</span></span></div>
          <div className="ui-ard-grid">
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
                const Icon = item.kind === 'tool' ? Wrench : item.kind === 'thought' ? Brain : Activity;
                const kind = styleKind(item);
                const offset = origin !== undefined && item.start !== undefined ? Math.max(0, item.start - origin) : undefined;
                const end = item.end ?? (item.state === 'active' ? now : undefined);
                const span = end !== undefined && item.start !== undefined ? Math.max(0, end - item.start) : undefined;
                const finish = Math.min(100, ((offset ?? 0) + (span ?? 0)) / axis * 100);
                return <li key={item.id} className="ui-ard-row ui-ard-row--step" data-open={selected?.id === item.id || undefined} data-depth={item.kind !== 'reply' || undefined}>
                  <button type="button" className="ui-ard-row__main" data-kind={item.kind} data-state={item.state}
                    aria-pressed={selected?.id === item.id} aria-label={`${item.label} · ${KIND[item.kind]} · ${STATUS[item.state]} · ${duration(span)}`}
                    onClick={() => setStepId(item.id)}>
                    <span className="ui-ard-row__label"><span className="ui-ard-tile" data-kind={kind}><Icon size={12} /></span><span className="ui-ard-row__name" title={item.label}>{item.label}</span></span>
                    <span className="ui-ard-row__track" aria-hidden="true">
                      {offset !== undefined && span !== undefined && <span className="ui-ard-bar" data-kind={kind}
                        data-running={item.state === 'active' || undefined} style={{ left: `${offset / axis * 100}%`, width: `max(3px, ${span / axis * 100}%)` }} />}
                      <span className="ui-ard-tag ui-ard-num" data-kind={kind} data-side={finish > 70 ? 'before' : 'after'}
                        style={{ left: `calc(${finish}% ${finish > 70 ? '-' : '+'} 4px)` }}>{duration(span)}</span>
                    </span>
                  </button>
                </li>;
              })}
            </ul>
          </div>
          {!selected && <p className="ui-ard-waiting">{running ? '等待第一个步骤。' : '本轮暂无步骤记录。'}</p>}
        </section>
      </div>
    </div>
    {selected && <aside className="ui-ard-panel" aria-label="步骤详情">
      <header className="ui-ard-panel__head">
        <span className="ui-ard-tile" data-kind={styleKind(selected)}><StepIcon size={14} /></span>
        <span className="ui-ard-panel__titles"><h2 className="ui-ard-panel__name">{selected.label}</h2><span className="ui-ard-panel__sub">{KIND[selected.kind]}</span></span>
        <span className="ui-ard-status" data-status={styleStatus(selected.state)}>{STATUS[selected.state]}</span>
      </header>
      <dl className="ui-ard-props"><dt>开始</dt><dd className="ui-ard-num">{selected.start !== undefined && origin !== undefined ? `+${duration(selected.start - origin)}` : '—'}</dd>
        <dt>用时</dt><dd className="ui-ard-num">{duration(selected.start !== undefined && (selected.end !== undefined || selected.state === 'active') ? (selected.end ?? now) - selected.start : undefined)}</dd>
        <dt>Token</dt><dd className="ui-ard-num">{selected.tokens ?? '—'}</dd><dt>费用</dt><dd className="ui-ard-num">—</dd></dl>
      <TraceText key={`${selected.id}:input`} title="输入" value={selected.input ?? (selected.kind === 'reply' ? round.text : undefined)} />
      <TraceText key={`${selected.id}:output`} title="输出" value={selected.output} />
    </aside>}
  </section>;
}
