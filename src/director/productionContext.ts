import { artifactRef, type ProductionArtifact, type ArtifactRef } from './artifactProtocol.ts';
import { artifactFailure } from './artifactValidation.ts';
import { estimateTokens, promptPart, userPrompt } from './contextProtocol.ts';
import { PRODUCTION_BUDGET, hashContract } from './productionContract.ts';
import { STAGE_CAPABILITY_VERSION } from './stageCapabilities.ts';
import { STAGE_ENGINE_VERSION } from './stageEvidence.ts';
import { ROLE_INPUTS, type Delegation } from './handoffProtocol.ts';
import type { HandoffEnvelope } from './productionProtocol.ts';
import type { AgentInput } from './agentProtocol.ts';

export function projectBibleContext(bible: ProductionArtifact | undefined, input: Pick<AgentInput, 'title' | 'artifactScope' | 'stageFraming'>) {
  if (bible && (bible.kind !== 'project_bible' || bible.projectId !== input.artifactScope.projectId)) artifactFailure('SCOPE_MISMATCH', 'Project Bible 不属于当前项目');
  const base = { title: input.title, framing: input.stageFraming ?? { preset: '16:9', stageScale: 'normal' },
    bible: bible ? artifactRef(bible) : null, characters: bible?.kind === 'project_bible' ? bible.body.characters : [],
    facts: bible?.kind === 'project_bible' ? bible.body.facts : [], timeline: bible?.kind === 'project_bible' ? bible.body.timeline : [],
    constraints: bible?.kind === 'project_bible' ? bible.body.constraints : [] };
  const text = JSON.stringify(base);
  if (estimateTokens(text) > PRODUCTION_BUDGET.bibleTokens) artifactFailure('BUDGET_EXCEEDED', 'Project Bible 超过 1500 Token 预算，请精简已确认设定；关键事实不会自动截断', ['projectBible']);
  return text;
}

export function roleReferences(role: HandoffEnvelope['targetRole'], input: AgentInput, selection?: string[]): ArtifactRef[] {
  const allowed = input.artifacts.filter(item => (selection || item.authorRole !== role || item.ref.id === input.episode?.manuscript?.artifact.id || role === 'qc_reviewer') && ROLE_INPUTS[role].includes(item.ref.kind) && (!item.ref.episodeId || item.ref.episodeId === input.artifactScope.episodeId));
  let refs = allowed.filter(item => selection ? selection.includes(item.ref.id) : role !== 'writer' || item.ref.kind !== 'manuscript' || item.ref.id === input.episode?.manuscript?.artifact.id).map(item => item.ref);
  const manuscript = input.episode?.manuscript?.artifact;
  if (manuscript && !refs.some(ref => ref.id === manuscript.id)) refs.push(manuscript);
  if (role === 'qc_reviewer') {
    const candidates = input.scriptCandidates ?? [];
    const assigned = selection ? candidates.filter(candidate => candidate.artifacts && selection.some(id => [candidate.artifacts!.candidate.id, candidate.artifacts!.check.id].includes(id))) : candidates.slice(0,1);
    const ids = new Set([manuscript?.id, ...assigned.flatMap(candidate => candidate.artifacts ? [candidate.artifacts.candidate.id, candidate.artifacts.check.id] : [])]);
    for (const candidate of candidates) if (!assigned.includes(candidate) && candidate.qcReview?.verdict === 'REVISE' && candidate.artifacts?.qc) ids.add(candidate.artifacts.qc.id);
    refs = refs.filter(ref => ids.has(ref.id));
  }
  if (selection?.some(id => !refs.some(ref => ref.id === id))) artifactFailure('PERMISSION_DENIED', '请求的工件不在当前角色白名单', ['inputIds']);
  return [...new Map(refs.map(ref => [ref.id, ref])).values()].sort((a,b) => a.id.localeCompare(b.id));
}

export async function memberContext(input: AgentInput, envelope: HandoffEnvelope, draft: Delegation, modelKey: string) {
  const l1 = projectBibleContext(input.projectBible, input);
  const versions = { role: envelope.targetRole, model: modelKey, capabilityVersion: STAGE_CAPABILITY_VERSION, engineVersion: STAGE_ENGINE_VERSION,
    bible: input.projectBible ? artifactRef(input.projectBible) : null };
  const prefix = JSON.stringify(versions) + '\n' + l1;
  const manuscriptHash = input.episode?.manuscript ? await hashContract({ title: input.episode.manuscript.title, text: input.episode.manuscript.text }) : null;
  const qc = envelope.targetRole === 'qc_reviewer';
  return { prefixKey: await hashContract(prefix), l1Tokens: estimateTokens(l1),
    stable: { role: 'system' as const, content: `L1 已确认项目设定\n${prefix}`, cacheable: true },
    dynamic: userPrompt([
      promptPart('project', `L2 锁定工件目录：${JSON.stringify(envelope.inputArtifacts)}`),
      promptPart('project', Boolean(envelope.episodeScriptHash) && '本次全稿任务另有锁定的本集正式 JSONL，可用 read_script 按原始行号读取。'),
      promptPart('results', qc && JSON.stringify({ manuscriptHash, candidates: input.scriptCandidates?.filter(candidate => candidate.artifacts && envelope.inputArtifacts.some(ref => ref.id === candidate.artifacts!.candidate.id)).map(candidate => ({ checkId: candidate.checkId, artifacts: candidate.artifacts })) })),
      promptPart('request', JSON.stringify({ taskId: envelope.taskId, attempt: envelope.attempt, stage: envelope.stage, sceneScope: envelope.sceneScope,
        objective: qc ? '独立审阅锁定原稿、候选与试跑证据；复审只参考自身先前问题。' : envelope.objective,
        constraints: qc ? [] : envelope.constraints, expectedOutput: envelope.expectedOutput, purpose: draft.purpose })),
    ]),
  };
}
