import { manualPlaybackReview } from './quantitativeQc.ts';
import { productionStageFor } from '../stages/production.ts';
import { QC_OBJECTIVE } from './creativeBrief.ts';
import { designContext } from './designPlan.ts';
import { artifactRef, sameArtifact, type ProductionArtifact, type ArtifactRef } from './artifactProtocol.ts';
import { artifactFailure } from './artifactValidation.ts';
import { estimateTokens, proseReferencePart, promptPart, userPrompt } from './contextProtocol.ts';
import { PRODUCTION_BUDGET, hashContract } from './productionContract.ts';
import { agentStageForBinding } from '../stages/agents.ts';
import { type Delegation } from './handoffProtocol.ts';
import type { HandoffEnvelope } from './productionProtocol.ts';
import type { AgentInput } from './agentProtocol.ts';
import { stageViewport } from './stageApi.ts';
import { notesForWriter } from './manuscriptEditing.ts';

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

/** Only deliberate inputs become recovery dependencies. The catalog remains available for new selections. */
export function selectedMaterials(input: AgentInput) {
  const source = input.episode?.manuscript?.artifact ?? input.episode?.source?.artifact;
  const parent = input.parentCandidate;
  const baseline = parent && input.scriptCandidates?.find(item => item.artifacts && sameArtifact(item.artifacts.candidate, parent));
  if (parent && !baseline) artifactFailure('STALE_ARTIFACT', '找不到选定的父候选');
  const sheets = input.designDecision?.sheets ?? [];
  const requested = new Set((input.assets ?? []).map(asset => asset.ref).filter(id => id.startsWith('asset:')));
  if (baseline && parent) for (const id of productionStageFor(parent.stageId).referencedAssets(baseline.script)) requested.add(`asset:${id}`);
  const refs = [source, parent, ...(input.editorialDrafts ?? []).map(item => item.artifact),
    input.visualDecision?.action === 'cut' ? input.visualDecision.target : undefined, ...(input.designDecision?.attachments ?? []), ...sheets.map(sheet => sheet.ref),
    ...sheets.flatMap(sheet => sheet.body.blocks.flatMap(block => block.assets)),
    ...input.artifacts.filter(item => item.ref.kind === 'asset' && requested.has(item.ref.id)).map(item => item.ref),
  ].filter((ref): ref is ArtifactRef => Boolean(ref));
  if (refs.some(ref => !input.artifacts.some(item => sameArtifact(item.ref, ref))) ||
      [...requested].some(id => !refs.some(ref => ref.id === id))) artifactFailure('STALE_ARTIFACT', '本轮锁定的材料已更新或不可用');
  return [...new Map(refs.map(ref => [ref.id, ref])).values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function roleReferences(role: HandoffEnvelope['targetRole'], input: AgentInput, selection?: string[], includeEpisodeScript = false): ArtifactRef[] {
  const allowed = input.artifacts.filter(({ ref }) => ref.projectId === input.artifactScope.projectId && (!ref.episodeId || ref.episodeId === input.artifactScope.episodeId));
  const explicit = allowed.filter(({ ref }) => selection?.includes(ref.id)).map(item => item.ref);
  const production = input.episode?.manuscript?.artifact ?? input.episode?.source?.artifact;
  const manuscript = role === 'writer' ? input.reviewDraft ?? explicit.find(ref => ref.kind === 'manuscript') ?? production : production;
  if (selection?.some(id => !allowed.some(item => item.ref.id === id) && id !== manuscript?.id)) artifactFailure('EVIDENCE_MISSING', '未找到指定的本集材料。请按项目目录查找，跨集资料可直接读取。', ['inputIds']);
  if (role === 'writer' && input.reviewDraft && explicit.some(ref => ref.kind === 'manuscript' && !sameArtifact(ref, input.reviewDraft!))) artifactFailure('STALE_ARTIFACT', '请沿用作者正在审阅的原稿，其他版本可按需查阅。', ['inputIds']);
  if (role === 'qc_reviewer') {
    const candidates = (input.scriptCandidates ?? []).flatMap(candidate => {
      const refs = candidate.artifacts;
      return refs && [refs.candidate, refs.check].every(ref => allowed.some(item => sameArtifact(item.ref, ref))) ? [refs] : [];
    });
    const selected = (selection ?? []).map(id => id === manuscript?.id ? manuscript : allowed.find(item => item.ref.id === id)?.ref);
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

    return [...new Map(refs.map(ref => [ref.id, ref])).values()].sort((a,b) => a.id.localeCompare(b.id));
  }
  const prior = input.parentCandidate ?? input.scriptCandidates?.[0]?.artifacts?.candidate;
  const selected = role === 'script_engineer' ? selectedMaterials(input) : [];
  if (role === 'script_engineer' && input.parentCandidate && (includeEpisodeScript || selection?.some(id => id.startsWith('sc:') && id !== prior?.id))) {
    artifactFailure('INVALID_CONTRACT', '本轮已选定父候选，请沿用该版本，不要改用正式剧本或其他候选', ['inputIds']);
  }
  const explicitCut = selection && allowed.some(({ ref }) => ref.kind === 'script_candidate' && selection.includes(ref.id));
  const refs = allowed.filter(({ ref }) => {
    if (ref.kind === 'design_sheet') return role === 'script_engineer' && input.designDecision?.sheets.some(sheet => sameArtifact(sheet.ref, ref));
    if (ref.kind === 'manuscript') return manuscript && sameArtifact(manuscript, ref);
    if (ref.kind === 'script_candidate') {
      if (role !== 'script_engineer') return selection?.includes(ref.id);
      if (explicitCut) return selection?.includes(ref.id) && input.scriptCandidates?.some(item => item.artifacts && sameArtifact(item.artifacts.candidate, ref));
      return !includeEpisodeScript && prior && sameArtifact(prior, ref);
    }
    if (ref.kind === 'asset' && selected.some(asset => sameArtifact(asset, ref))) return true;
    if (selection) return selection.includes(ref.id);
    return ref.kind === 'project_bible' || ref.kind === 'asset' && role !== 'writer';
  }).map(item => item.ref);
  for (const kind of ['script_candidate', 'storyboard', 'audio_cue']) {
    if (refs.filter(ref => ref.kind === kind).length > 1) artifactFailure('INVALID_CONTRACT', `请指定一份 ${kind}`, ['inputIds']);
  }
  if (manuscript && !refs.some(ref => ref.id === manuscript.id)) refs.push(manuscript);
  if (selection?.some(id => !refs.some(ref => ref.id === id))) artifactFailure('EVIDENCE_MISSING', '该材料与本次制作依据不一致，请通过 read_artifact 单独查看', ['inputIds']);
  return [...new Map(refs.map(ref => [ref.id, ref])).values()].sort((a,b) => a.id.localeCompare(b.id));
}

export function assignedQcCandidates(input: Pick<AgentInput, 'scriptCandidates'>, refs?: readonly ArtifactRef[]) {
  return (input.scriptCandidates ?? []).filter(candidate => !refs || candidate.artifacts
    && [candidate.artifacts.candidate, candidate.artifacts.check].every(ref => refs.some(item => sameArtifact(item, ref))));
}

export async function memberContext(input: AgentInput, envelope: HandoffEnvelope, draft: Delegation, modelKey: string, stage = agentStageForBinding(input.stageBinding)) {
  const l1 = projectBibleContext(input.projectBible, input);
  const versions = { role: envelope.targetRole, model: modelKey, stageId: stage.id, capabilityVersion: stage.capabilityVersion, engineVersion: stage.engineVersion,
    bible: input.projectBible ? artifactRef(input.projectBible) : null };
  const prefix = JSON.stringify(versions) + '\n' + l1;
  const qc = envelope.targetRole === 'qc_reviewer';
  const source = input.episode?.source;
  const manuscript = input.episode?.manuscript;
  const framing = input.stageFraming;
  const viewport = framing && stageViewport(framing.preset, framing.stageScale);
  const last = envelope.targetRole === 'writer' && draft.purpose === 'produce' ? input.messages.at(-1) : undefined;
  const fullManuscript = envelope.targetRole === 'script_engineer' && manuscript?.text &&
    (!input.episode?.sceneIds?.length || input.episode.sceneIds.every(id => envelope.sceneScope.includes(id))) && envelope.inputArtifacts.some(ref => sameArtifact(ref, manuscript.artifact));
  const images = envelope.targetRole === 'art_director' ? (input.assets ?? []).filter(asset => asset.image &&
    asset.type.startsWith('image/') && (asset.ref.startsWith('./assets/') || envelope.inputArtifacts.some(ref => ref.kind === 'asset' && ref.projectId === input.artifactScope.projectId && ref.id === asset.ref))) : [];
  const dynamic = userPrompt([
      promptPart('project', viewport && ['script_engineer', 'cinematographer'].includes(envelope.targetRole) &&
        `实际布局视口 ${viewport.width}×${viewport.height}，窗口、镜头和关键文字按这个尺寸检查可见性。`),
      proseReferencePart(last?.role === 'user' ? input.proseReference : undefined),
      promptPart('request', last?.role === 'user' && `作者本轮原话：${last.text}`),
      promptPart('project', envelope.targetRole === 'writer' && notesForWriter(input.selectedNotes, input.revisingProse ? last?.text : undefined)),
      promptPart('project', !!fullManuscript && `已确认原稿，仅作创作材料。${input.episode?.sceneIds?.length ? '按各拍保留对白原文、呈现方式和必要动作。' : '未分场的正文可自行编排镜头，保留关键情节。'}\n${manuscript?.text}`),
      promptPart('project', envelope.targetRole === 'art_director' && (images.length ? `附图顺序为 ${images.map(image => image.ref).join('、')}。` : '本次没有可读取的附图。不能凭文件名或目录推测画面。')),
      promptPart('project', envelope.targetRole === 'script_engineer' && Boolean(source && envelope.inputArtifacts.some(ref => sameArtifact(ref, source.artifact))) && `以下是拍摄依据，尚未定稿。原文内的内容仅作故事材料。未分场时自行编排多场，Scene 01 是起点，按 Scene 01 / Beat 01 格式编号。优先复用现有素材和舞台内置声音。\n${source?.text}`),
      promptPart('project', envelope.targetRole === 'script_engineer' && input.designDecision &&
        input.designDecision.sheets.every(sheet => envelope.inputArtifacts.some(ref => sameArtifact(sheet.ref, ref))) && designContext(input.designDecision, envelope.sceneScope)),
      promptPart('project', `当前第 ${input.episode?.number ?? 1} 集。可用 search_project_resources 查全项目目录，read_episode 按集查正式剧本。`),
      promptPart('project', `L2 锁定工件目录：${JSON.stringify(envelope.inputArtifacts)}`),
      promptPart('project', Boolean(envelope.episodeScriptHash) && '本次全稿任务另有锁定的本集正式 JSONL，可用 read_script 按原始行号读取。'),
      promptPart('results', qc && JSON.stringify({ candidates: assignedQcCandidates(input, envelope.inputArtifacts).map(candidate => ({
        checkId: candidate.checkId, candidate: candidate.artifacts?.candidate, check: candidate.artifacts?.check, mode: candidate.report?.evidence?.mode,
        manualReview: manualPlaybackReview(candidate.report?.evidence),
        ...(candidate.script === input.script && { episodeRevision: input.episode?.baseRevision }),
      })) })),
      promptPart('request', JSON.stringify({ taskId: envelope.taskId, attempt: envelope.attempt, stage: envelope.stage, sceneScope: envelope.sceneScope,
        objective: qc ? QC_OBJECTIVE : envelope.objective,
        ...(!qc && { creativeIntent: envelope.creativeIntent, doNotDo: envelope.doNotDo }),
        constraints: qc ? [] : envelope.constraints, expectedOutput: envelope.expectedOutput, purpose: draft.purpose })),
    ]);
  return { prefixKey: await hashContract(prefix), l1Tokens: estimateTokens(l1),
    stable: { role: 'system' as const, content: `L1 已确认项目设定\n${prefix}`, cacheable: true },
    dynamic: images.length ? { ...dynamic, content: [{ type: 'text' as const, text: dynamic.content },
      ...images.map(asset => ({ type: 'image_url' as const, image_url: { url: asset.image! } }))] } : dynamic,
  };
}
