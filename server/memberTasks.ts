import { randomUUID } from 'node:crypto';
import { capabilitiesFor, memberSystemPrompt } from '../src/director/agentPrompts.ts';
import type { AgentEvent, AgentInput, SpecialistRole } from '../src/director/agentProtocol.ts';
import { artifactFailure, artifactIssues, ArtifactValidationError } from '../src/director/artifactValidation.ts';
import { artifactRef, sameArtifact, type ArtifactRef } from '../src/director/artifactProtocol.ts';
import { ARTIFACT_SCHEMA_VERSION, contractIssueSchema, hashContract, PRODUCTION_PROTOCOL, type ContractIssue } from '../src/director/productionContract.ts';
import { handoffEnvelopeSchema, handoffOutcomeSchema } from '../src/director/productionProtocol.ts';
import { handoffRecordSchema, memberOutcomeSchema, missingPrerequisite, ROLE_STAGE, templateFor, type Delegation, type HandoffOutcome, type HandoffRecord } from '../src/director/handoffProtocol.ts';
import { memberContext, roleReferences } from '../src/director/productionContext.ts';
import { STAGE_CAPABILITY_VERSION } from '../src/director/stageCapabilities.ts';
import { STAGE_ENGINE_VERSION } from '../src/director/stageEvidence.ts';
import type { StageEvidence } from '../src/director/stageEvidence.ts';
import { needsPlaybackEvidence, type CandidateReview } from '../src/director/candidateReview.ts';
import { streamReply } from './agentModelLoop.ts';
import { TaskBudget, TaskScheduler } from './taskScheduler.ts';
import { executeToolBatch } from './toolExecution.ts';
import { startAgentDeadline } from './agentDeadline.ts';
import { providerReady, type Provider } from './directorModels.ts';
import { publicTools, type ToolConfig } from './directorToolSettings.ts';
import type { RequestWorkspace } from './workspaceRequests.ts';
import type { ProviderMessage } from './modelRequest.ts';
import type { ToolCall } from './chatCompletion.ts';

type Access = ReturnType<typeof capabilitiesFor>;
interface Environment {
  input(): AgentInput; provider: Provider; providers: Map<string, Provider>; config: ToolConfig; signal: AbortSignal;
  emit(event: AgentEvent): void; invite(role: SpecialistRole, by: 'director' | 'owner'): void;
  request: RequestWorkspace;
  recoverTools?(role:SpecialistRole,id:string,access:Access,signal:AbortSignal):Promise<void>;
  execute(call: ToolCall, id: string, step: number, access: Access, signal: AbortSignal): Promise<{ message: Extract<ProviderMessage, { role: 'tool' }>; error?: string; issues?: ContractIssue[] }>;
}

function memberReply(content: string): { status?: HandoffOutcome['status']; summary: string; issues: ContractIssue[] } {
  const text = content.trim();
  const fenced = text.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*)$/i);
  const body = fenced ? fenced[1].replace(/\r?\n```$/, '').trim() : text;
  if (!body.startsWith('{')) {
    const line = text.match(/^status[ \t]*[:：][ \t]*([A-Z_]+)[ \t]*(?:\r?\n|$)/i);
    if (line) {
      const status = memberOutcomeSchema.shape.status.safeParse(line[1].toUpperCase());
      if (status.success) return { status: status.data, summary: text.slice(line[0].length).trim(), issues: [] };
    }
    return { summary: text, issues: [] };
  }

  let data: unknown;
  try { data = JSON.parse(body); } catch { /* Invalid receipts are handled below. */ }
  const parsed = memberOutcomeSchema.safeParse(data);
  if (!parsed.success) {
    const summary = '成员交接回执格式有误，需要重新汇报。';
    return { status: 'NEED_UPSTREAM_FIX', summary, issues: [{ code: 'INVALID_CONTRACT', path: ['memberOutcome'], message: summary }] };
  }
  const { status, summary, issues: reported } = parsed.data;
  const issues = Array.isArray(reported) ? reported.slice(0, 30).flatMap((issue): ContractIssue[] => {
    const message = typeof issue === 'string' ? issue.trim().slice(0, 500) : '';
    if (message) return [{ code: 'EVIDENCE_MISSING', path: [], message }];
    const valid = contractIssueSchema.safeParse(issue);
    return valid.success ? [valid.data] : [];
  }) : [];
  return { status, summary, issues };
}

export class MemberTasks {
  private scheduler = new TaskScheduler<HandoffOutcome>();
  readonly records = new Map<string, HandoffRecord>();
  private outputs = new Map<string, ArtifactRef[]>();
  private reviewSummaries = new Map<string, string>();
  private reviewIssues = new Map<string, ContractIssue[]>();
  private savedReviews = new Map<string, 'PASS' | 'REVISE'>();
  constructor(private env: Environment) {}
  register(id: string, ref: ArtifactRef) {
    if (this.records.get(id)?.envelope.inputArtifacts.some(item => sameArtifact(item, ref))) return;
    const outputs = (this.outputs.get(id) ?? []).filter(item => item.id !== ref.id);
    this.outputs.set(id, [...outputs, ref]);
  }
  review(id: string, review: CandidateReview, exhausted = false, evidence?: StageEvidence) {
    const { verdict, explanation, findings } = review;
    this.savedReviews.set(id, verdict);
    this.reviewSummaries.set(id, `${verdict} · ${explanation}`);
    this.reviewIssues.delete(id);
    if (verdict === 'PASS') return;
    if (needsPlaybackEvidence(review, evidence)) {
      this.reviewIssues.set(id, [{ code: 'EVIDENCE_MISSING', path: ['playback', 'sampling'], message: '请审片在前台复验同一候选，补齐真实播放证据。' }]);
    } else if (exhausted) {
      this.reviewSummaries.set(id, `两轮返工后仍未通过，请导演列出分歧并等待群主决定。${explanation}`);
      this.reviewIssues.set(id, [{ code: 'BUDGET_EXCEEDED', path: ['repairRounds'], message: '两轮定点返工已耗尽，需群主决定' }]);
    } else {
      this.reviewIssues.set(id, findings.slice(0, 30).map(finding => ({
        code: 'INVALID_CONTRACT', path: ['qc_report', 'findings'], message: finding.message, lines: finding.lines, scene: finding.beat,
      })));
    }
  }
  allowed(id: string, ref: ArtifactRef) {
    const record = this.records.get(id);
    return !record || [...record.envelope.inputArtifacts, ...this.outputs.get(id) ?? []].some(item => sameArtifact(item, ref));
  }
  async run(draft: Delegation, by: 'director' | 'owner') {
    const input = this.env.input();
    const access = capabilitiesFor(draft.member, input, publicTools(this.env.config));
    const permissionHash = await hashContract({ tools: [...access.names].sort(), skills: access.skills.map(({ id, instructions }) => ({ id, instructions })), role: input.team?.roles[draft.member] ? JSON.parse(JSON.stringify(input.team.roles[draft.member])) : {} });
    const refs = roleReferences(draft.member, input, draft.inputIds);
    if (draft.includeEpisodeScript && !input.script.trim()) artifactFailure('EVIDENCE_MISSING', '本集没有可附带的正式剧本', ['includeEpisodeScript']);
    const episodeScriptHash = draft.includeEpisodeScript ? await hashContract(input.script) : undefined;
    const sceneScope = draft.sceneScope ?? input.episode?.sceneIds ?? (draft.member === 'writer' ? [] : ['Scene 01']);
    const key = await hashContract({ bible: input.projectBible ? artifactRef(input.projectBible) : null, projectId: input.artifactScope.projectId, episodeId: input.artifactScope.episodeId, role: draft.member,
      sceneScope, refs, permissionHash, ...(episodeScriptHash && { episodeScriptHash }), framing: { preset: input.stageFraming?.preset ?? '16:9', stageScale: input.stageFraming?.stageScale ?? 'normal' },
      objective: draft.objective.replace(/\s+/g, ' ').trim(), constraints: draft.constraints, purpose: draft.purpose, template: draft.template ?? templateFor(input.team?.members ?? []) });
    return this.scheduler.schedule(draft.member, key, this.env.signal, () => this.execute(draft, by, key, permissionHash, episodeScriptHash));
  }
  async resume(record:HandoffRecord) {
    const input=this.env.input(),access=capabilitiesFor(record.envelope.targetRole,input,publicTools(this.env.config));
    const current=await hashContract({tools:[...access.names].sort(),skills:access.skills.map(({id,instructions})=>({id,instructions})),role:input.team?.roles[record.envelope.targetRole]?JSON.parse(JSON.stringify(input.team.roles[record.envelope.targetRole])):{}});
    if(current!==record.permissionHash)throw Error('恢复任务的角色授权或技能已变化，请明确重新派工');
    const draft:Delegation={member:record.envelope.targetRole,objective:record.envelope.objective,sceneScope:record.envelope.sceneScope.length?record.envelope.sceneScope:undefined,inputIds:record.envelope.inputArtifacts.map(ref=>ref.id),constraints:record.envelope.constraints,template:record.template,purpose:record.purpose};
    return this.scheduler.schedule(draft.member,record.key,this.env.signal,()=>this.execute(draft,'director',record.key,record.permissionHash,record.envelope.episodeScriptHash,record));
  }
  private async execute(draft: Delegation, by: 'director' | 'owner', key: string, permissionHash: string, episodeScriptHash?: string, resumed?:HandoffRecord) {
    const { signal, emit, config, request } = this.env;
    const input = this.env.input(), member = draft.member, id = resumed?.id ?? randomUUID();
    const model = input.team?.roles[member]?.profileId ? this.env.providers.get(input.team.roles[member]!.profileId!) : this.env.provider;
    const refs = roleReferences(member, input, draft.inputIds);
    const template = draft.template ?? templateFor(input.team?.members ?? []);
    const envelope = handoffEnvelopeSchema.parse({ protocolVersion: PRODUCTION_PROTOCOL, ...input.artifactScope, taskId: id, attempt: 1, targetRole: member,
      stage: ROLE_STAGE[member], sceneScope: draft.sceneScope ?? input.episode?.sceneIds ?? (draft.member === 'writer' ? [] : ['Scene 01']), objective: draft.objective,
      inputArtifacts: refs.map(ref => ({ ...ref, summary: input.artifacts.find(item => item.ref.id === ref.id)?.summary.slice(0,150) || ref.kind })), episodeScriptHash, constraints: draft.constraints,
      expectedOutput: member === 'qc_reviewer' ? 'qc_report' : draft.purpose === 'consult' ? 'plan_summary' : 'artifact_ref', outputSchemaVersion: ARTIFACT_SCHEMA_VERSION,
      idempotencyKey: id, permissionRevision: 1, execution: { framing: { preset: input.stageFraming?.preset ?? '16:9', stageScale: input.stageFraming?.stageScale ?? 'normal' }, engineVersion: STAGE_ENGINE_VERSION, capabilityVersion: STAGE_CAPABILITY_VERSION, seed: 0 } });
    let record = handoffRecordSchema.parse({ id, projectId: input.artifactScope.projectId, key, permissionHash, envelope, template, purpose: draft.purpose,
      ...(input.projectBible && { bible: artifactRef(input.projectBible) }), state: 'running', toolRounds: 0, softReminderIssued: false, outputArtifacts: [], updatedAt: Date.now() });
    this.env.invite(member, by);
    emit({ type: 'message-start', id, member, task: draft.objective, assignedBy: by, modelLabel: model?.label ?? '未连接模型', receives: [] });
    const deadline = startAgentDeadline(signal, config.agentTiming.memberMaxMinutes * 60000, '成员任务达到总时限');
    const taskSignal = deadline.signal;
    let started = false, text = '', lastIssues: ContractIssue[] = [];
    const budget = new TaskBudget();
    const makeOutcome = (status: HandoffOutcome['status'], summary: string, issues: ContractIssue[] = []): HandoffOutcome => {
      const text = summary.trim();
      return handoffOutcomeSchema.parse({
        protocolVersion: PRODUCTION_PROTOCOL, projectId: envelope.projectId, episodeId: envelope.episodeId, runId: envelope.runId, taskId: id,
        attempt: record.envelope.attempt, targetRole: member, status, summary: text.length > 500 ? `${text.slice(0, 499).trimEnd()}…` : text || '任务已结束',
        outputArtifacts: this.outputs.get(id) ?? [], issues,
      });
    };
    const checkpoint = async (outcome?: HandoffOutcome, persistSignal = taskSignal) => {
      const receipt = await request(id, { name: 'checkpoint_handoff', toolRounds: budget.rounds, softReminderIssued: budget.reminded, ...(outcome && { outcome }) }, persistSignal);
      if ('error' in receipt) throw new ArtifactValidationError(receipt.issues ?? artifactIssues(new Error(receipt.error)));
      record = handoffRecordSchema.parse(receipt.output.record); this.records.set(id, record); emit({ type: 'handoff', id, record });
    };
    const finish = async (outcome: HandoffOutcome) => {
      if (started) await checkpoint(outcome);
      emit({ type: 'message-end', id, text: outcome.summary });
      return outcome;
    };
    const delivery = () => {
      const output = this.outputs.get(id) ?? [];
      if (member === 'qc_reviewer') return this.savedReviews.has(id);
      const expected = { writer: 'manuscript', art_director: 'asset', sound_designer: 'audio_cue', cinematographer: 'storyboard', script_engineer: 'script_check' } as const;
      return draft.purpose === 'consult' || output.some(ref => ref.kind === expected[member]);
    };
    try {
      if (!model || !providerReady(model)) throw new Error('成员模型未连接');
      if (episodeScriptHash && await hashContract(input.script) !== episodeScriptHash) artifactFailure('STALE_ARTIFACT', '正式剧本已经更新，请重新派工锁定本轮版本', ['episodeScriptHash']);
      const missing = draft.purpose === 'produce' ? missingPrerequisite(member, refs, template) : [];
      if (missing.length) return await finish(makeOutcome('NEED_UPSTREAM_FIX', '前置交付尚未完成', missing.map(kind => ({ code: 'EVIDENCE_MISSING', path: ['upstream', kind], message: `缺少 ${kind}` }))));
      const receipt = await request(id, { name: 'begin_handoff', record }, taskSignal);
      if ('error' in receipt) throw new ArtifactValidationError(receipt.issues ?? artifactIssues(new Error(receipt.error)));
      record = handoffRecordSchema.parse(receipt.output.record);
      if (receipt.output.reused && record.outcome) { emit({ type: 'handoff', id, record }); emit({ type: 'message-end', id, text: `沿用已完成交付：${record.outcome.summary}` }); return record.outcome; }
      started = true; this.records.set(id, record);
      this.outputs.set(id,record.outputArtifacts);
      if(member==='script_engineer') {
        const valid=[];for(const ref of record.outputArtifacts){if(ref.kind==='script_check'){const artifact=await import('./artifactAccess.ts').then(module=>module.fetchArtifact(request,id,ref,taskSignal));if(artifact.kind==='script_check'&&(artifact.body.status!=='passed'||artifact.body.coverage!=='full'))continue;}valid.push(ref);}
        this.outputs.set(id,valid);
      }
      for (const ref of record.outputArtifacts) if (ref.kind === 'qc_report') {
        const { fetchArtifact } = await import('./artifactAccess.ts');
        const report = await fetchArtifact(request, id, ref, taskSignal);
        if (report.kind === 'qc_report') {
          const check = await fetchArtifact(request, id, report.body.check, taskSignal);
          this.review(id, report.body.review, false, check.kind === 'script_check' ? check.body.runtimeReport.evidence : undefined);
        }
      }
      emit({ type: 'handoff', id, record });
      budget.rounds = record.toolRounds; budget.reminded = record.softReminderIssued;
      if(resumed && member==='art_director' && !delivery())await this.env.recoverTools?.(member,id,capabilitiesFor(member,input,publicTools(config)),taskSignal);
      if(resumed&&delivery()&&record.outputArtifacts.length)return await finish(makeOutcome(this.savedReviews.get(id)==='REVISE'?'REVISE':'DONE','已恢复已保存的交付',this.reviewIssues.get(id)));
      const access = capabilitiesFor(member, input, publicTools(config), record.envelope);
      const context = await memberContext(input, record.envelope, draft, `${model.id}/${model.model}/${model.protocol ?? 'chat-completions'}/${permissionHash}`);
      const conversation: ProviderMessage[] = [memberSystemPrompt(member, input, access), context.stable, context.dynamic];
      if(resumed)conversation.push({role:'user',content:`本次从中断检查点继续，已保存输出：${JSON.stringify(record.outputArtifacts)}。先读取和复用这些交付，不重复保存或提交收费任务。`});
      if (record.repair) conversation.push({ role: 'user', content: `定点返工约束（只能改指定 Beat；保持未涉及场次与已确认对白；重新生成行号并全稿试跑）：${JSON.stringify(record.repair)}` });
      if (budget.rounds > 0) conversation.push({ role: 'user', content: `此任务此前已消耗 ${budget.rounds} / 12 轮工具交互，剩余 ${12 - budget.rounds} 轮；新 attempt 不会重置预算。` });
      for (let step = 0; ; step++) {
        taskSignal.throwIfAborted();
        if (budget.rounds >= 12) {
          if (delivery() && (this.outputs.get(id)?.length ?? 0) > 0) return await finish(makeOutcome(this.savedReviews.get(id) === 'REVISE' ? 'REVISE' : 'DONE', '已保存本次交付', this.savedReviews.get(id) === 'REVISE' ? this.reviewIssues.get(id) ?? [{ code: 'EVIDENCE_MISSING', path: ['qc_report'], message: '审片要求修复' }] : []));
          return await finish(makeOutcome('NEED_UPSTREAM_FIX', '本次派工已达到 12 轮预算', [{ code: 'BUDGET_EXCEEDED', path: ['toolRounds'], message: '已保留完成的工件，请调整任务或上游输入' }]));
        }
        const reply = await streamReply(model, conversation, taskSignal, { id, member, emit, step, idleSeconds: config.agentTiming.modelIdleSeconds, prefixKey: context.prefixKey, l1Tokens: context.l1Tokens }, text, access.tools);
        text = reply.text;
        if (!reply.toolCalls.length) {
          const declared = memberReply(reply.content);
          const verdict = this.savedReviews.get(id);
          if (!verdict && declared.status && declared.status !== 'DONE') {
            const issues = declared.issues.length ? declared.issues : lastIssues;
            return await finish(makeOutcome(declared.status, declared.summary || '成员报告阻塞', issues.length ? issues : [{ code: 'EVIDENCE_MISSING', path: [], message: '成员报告阻塞' }]));
          }
          if (!delivery()) return await finish(makeOutcome(lastIssues.some(issue => issue.code === 'CAPABILITY_MISSING') ? 'BLOCKED_MISSING_CAPABILITY' : 'NEED_UPSTREAM_FIX', lastIssues[0]?.message ?? '本次任务未形成要求的持久化交付', lastIssues.length ? lastIssues : [{ code: 'EVIDENCE_MISSING', path: ['outputArtifacts'], message: '缺少已保存的交付工件' }]));
          const revise = verdict === 'REVISE';
          const summary = this.reviewSummaries.get(id) ?? (declared.summary || '已保存交付');
          return await finish(makeOutcome(revise ? 'REVISE' : 'DONE', summary, revise ? this.reviewIssues.get(id) ?? [{ code: 'EVIDENCE_MISSING', path: ['qc_report'], message: '审片要求修复' }] : []));
        }
        budget.reserve();
        const remind = budget.reminder();
        await checkpoint(); // Persist reservation before model-requested side effects.
        conversation.push({ role: 'assistant', content: reply.content || null, tool_calls: reply.toolCalls, ...reply.continuation });
        const outputs = await executeToolBatch(reply.toolCalls, call => this.env.execute(call, id, step, access, taskSignal));
        for (const output of outputs) {
          conversation.push(output.message);
          if (output.error) lastIssues = output.issues?.length ? output.issues : artifactIssues(new Error(output.error));
        }
        if (remind) conversation.push({ role: 'user', content: '本次派工已使用 8 轮工具交互，最多 12 轮。请收束交付；缺能力返回 BLOCKED_MISSING_CAPABILITY，上游问题返回 NEED_UPSTREAM_FIX，不要猜测未支持的操作。' });
      }
    } catch (error) {
      signal.throwIfAborted();
      const issues = artifactIssues(error);
      const outcome = makeOutcome(issues.some(issue => issue.code === 'CAPABILITY_MISSING') ? 'BLOCKED_MISSING_CAPABILITY' : 'NEED_UPSTREAM_FIX', issues[0]?.message ?? '派工失败', issues);
      if (started) { try { await checkpoint(outcome, AbortSignal.any([signal, AbortSignal.timeout(5000)])); } catch { /* A failed receipt cannot be promoted to success. */ } }
      emit({ type: 'message-end', id, failure: outcome.summary });
      return outcome;
    } finally { deadline.clear(); }
  }
}
