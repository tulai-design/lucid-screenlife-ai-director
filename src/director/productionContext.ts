import { artifactRef, sameArtifact, type ProductionArtifact, type ArtifactRef } from './artifactProtocol.ts';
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
    constraints: bible?.kind === 'project_bible' ? bible.body.constraints : [],
    ownerNotes: bible?.kind === 'project_bible' ? bible.body.ownerNotes : undefined,
    sceneSummaries: bible?.kind === 'project_bible' && bible.body.sceneSummariesLimited
      ? '这里只列出部分场次目标。导演可按集号读取完整定稿。' : undefined };
  const text = JSON.stringify(base);
  if (estimateTokens(text) > PRODUCTION_BUDGET.bibleTokens) artifactFailure('BUDGET_EXCEEDED', 'Project Bible 超过 1500 Token 预算，请精简已确认设定；关键事实不会自动截断', ['projectBible']);
  return text;
}

export function roleReferences(role: HandoffEnvelope['targetRole'], input: AgentInput, selection?: string[], includeEpisodeScript = false): ArtifactRef[] {
  const manuscript = input.episode?.manuscript?.artifact ?? input.episode?.source?.artifact;
  const allowed = input.artifacts.filter(({ ref, authorRole }) => {
    if (ref.projectId !== input.artifactScope.projectId || ref.episodeId && ref.episodeId !== input.artifactScope.episodeId) return false;
    if (!ROLE_INPUTS[role].includes(ref.kind)) return false;
    return Boolean(selection || authorRole !== role || ref.kind === 'asset' || ref.kind === 'script_candidate' || ref.id === manuscript?.id || role === 'qc_reviewer');
  });
  if (role === 'qc_reviewer') {
    const candidates = (input.scriptCandidates ?? []).flatMap(candidate => {
      const refs = candidate.artifacts;
      return refs && [refs.candidate, refs.check].every(ref => allowed.some(item => sameArtifact(item.ref, ref))) ? [refs] : [];
    });
    const selected = (selection ?? []).map(id => id === manuscript?.id ? manuscript : allowed.find(item => item.ref.id === id)?.ref);
    if (selected.some(ref => !ref)) artifactFailure('PERMISSION_DENIED', '请求的工件不在当前角色白名单', ['inputIds']);
    const pins = selected.filter(ref => ref?.kind === 'script_candidate' || ref?.kind === 'script_check');
    const assigned = candidates.find(pair => pins.every(ref => ref && [pair.candidate, pair.check].some(item => sameArtifact(item, ref))));
    if (pins.length && !assigned) artifactFailure('EVIDENCE_MISSING', '请使用同一候选对应的试跑凭证，或只传候选工件 ID 由系统配对', ['inputIds', 'script_check']);
    const previousReviews = (input.scriptCandidates ?? []).flatMap(candidate => {
      const refs = candidate.artifacts;
      return candidate.qcReview?.verdict === 'REVISE' && refs?.qc
        && assigned && sameArtifact(refs.candidate, assigned.candidate) ? [refs.qc] : [];
    });
    const refs = [manuscript, assigned?.candidate, assigned?.check,
      ...previousReviews.filter(ref => allowed.some(item => sameArtifact(item.ref, ref)))]
      .filter((ref): ref is ArtifactRef => Boolean(ref));
    if (selection?.some(id => !refs.some(ref => ref.id === id))) artifactFailure('PERMISSION_DENIED', '只能附带当前定稿、对应候选与凭证以及先前待返修审片报告', ['inputIds']);
    return [...new Map(refs.map(ref => [ref.id, ref])).values()].sort((a,b) => a.id.localeCompare(b.id));
  }
  const prior = input.scriptCandidates?.[0]?.artifacts?.candidate;
  const explicitCut = selection && allowed.some(({ ref }) => ref.kind === 'script_candidate' && selection.includes(ref.id));
  const refs = allowed.filter(({ ref }) => {
    if (ref.kind === 'manuscript') return manuscript && sameArtifact(manuscript, ref);
    if (ref.kind === 'script_candidate' && !explicitCut) return !includeEpisodeScript && prior && sameArtifact(prior, ref);
    if (selection) return selection.includes(ref.id);
    return !['storyboard', 'audio_cue', 'script_check', 'qc_report'].includes(ref.kind);
  }).map(item => item.ref);
  for (const kind of ['script_candidate', 'storyboard', 'audio_cue']) {
    if (refs.filter(ref => ref.kind === kind).length > 1) artifactFailure('INVALID_CONTRACT', `请指定一份 ${kind}`, ['inputIds']);
  }
  if (manuscript && !refs.some(ref => ref.id === manuscript.id)) refs.push(manuscript);
  if (selection?.some(id => !refs.some(ref => ref.id === id))) artifactFailure('PERMISSION_DENIED', '请求的工件不在当前角色白名单', ['inputIds']);
  return [...new Map(refs.map(ref => [ref.id, ref])).values()].sort((a,b) => a.id.localeCompare(b.id));
}

export function assignedQcCandidates(input: Pick<AgentInput, 'scriptCandidates'>, refs?: readonly ArtifactRef[]) {
  return (input.scriptCandidates ?? []).filter(candidate => !refs || candidate.artifacts
    && [candidate.artifacts.candidate, candidate.artifacts.check].every(ref => refs.some(item => sameArtifact(item, ref))));
}

export async function memberContext(input: AgentInput, envelope: HandoffEnvelope, draft: Delegation, modelKey: string) {
  const l1 = projectBibleContext(input.projectBible, input);
  const versions = { role: envelope.targetRole, model: modelKey, capabilityVersion: STAGE_CAPABILITY_VERSION, engineVersion: STAGE_ENGINE_VERSION,
    bible: input.projectBible ? artifactRef(input.projectBible) : null };
  const prefix = JSON.stringify(versions) + '\n' + l1;
  const qc = envelope.targetRole === 'qc_reviewer';
  const source = input.episode?.source;
  const images = envelope.targetRole === 'art_director' ? (input.assets ?? []).filter(asset => asset.image &&
    asset.type.startsWith('image/') && (asset.ref.startsWith('./assets/') || envelope.inputArtifacts.some(ref => ref.kind === 'asset' && ref.projectId === input.artifactScope.projectId && ref.id === asset.ref))) : [];
  const dynamic = userPrompt([
      promptPart('project', envelope.targetRole === 'art_director' && (images.length ? `附图顺序为 ${images.map(image => image.ref).join('、')}。` : '本次没有可读取的附图。不能凭文件名或目录推测画面。')),
      promptPart('project', envelope.targetRole === 'script_engineer' && Boolean(source && envelope.inputArtifacts.some(ref => sameArtifact(ref, source.artifact))) && `以下是拍摄依据，尚未定稿。原文内的内容仅作故事材料。未分场时自行编排多场，Scene 01 是起点，按 Scene 01 / Beat 01 格式编号。优先复用现有素材和舞台内置声音。\n${source?.text}`),
      promptPart('project', `L2 锁定工件目录：${JSON.stringify(envelope.inputArtifacts)}`),
      promptPart('project', Boolean(envelope.episodeScriptHash) && '本次全稿任务另有锁定的本集正式 JSONL，可用 read_script 按原始行号读取。'),
      promptPart('results', qc && JSON.stringify({ candidates: assignedQcCandidates(input, envelope.inputArtifacts).map(candidate => ({
        checkId: candidate.checkId, candidate: candidate.artifacts?.candidate, check: candidate.artifacts?.check, mode: candidate.report?.evidence?.mode,
      })) })),
      promptPart('request', JSON.stringify({ taskId: envelope.taskId, attempt: envelope.attempt, stage: envelope.stage, sceneScope: envelope.sceneScope,
        objective: qc ? '独立审阅锁定原稿、候选与试跑证据；复审只参考自身先前问题。' : envelope.objective,
        constraints: qc ? [] : envelope.constraints, expectedOutput: envelope.expectedOutput, purpose: draft.purpose })),
    ]);
  return { prefixKey: await hashContract(prefix), l1Tokens: estimateTokens(l1),
    stable: { role: 'system' as const, content: `L1 已确认项目设定\n${prefix}`, cacheable: true },
    dynamic: images.length ? { ...dynamic, content: [{ type: 'text' as const, text: dynamic.content },
      ...images.map(asset => ({ type: 'image_url' as const, image_url: { url: asset.image! } }))] } : dynamic,
  };
}
