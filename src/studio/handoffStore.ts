import { matchesStage, stageBinding } from '../stages/registry.ts';
import { selectedMaterials } from '../director/productionContext.ts';
import { creativeBrief, sameBrief } from '../director/creativeBrief.ts';
import { assertRunFence } from './runFence.ts';
import { reserveRepair, cancelRepairs } from './repairStore.ts';
import { artifactRef, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { artifactFailure } from '../director/artifactValidation.ts';
import { handoffEnvelopeSchema, handoffOutcomeSchema } from '../director/productionProtocol.ts';
import { missingPrerequisite, handoffRecordSchema, type HandoffRecord } from '../director/handoffProtocol.ts';
import { ARTIFACT_STORES, currentArtifact, requireManuscriptApproval, type ArtifactScope } from './artifactStore.ts';
import { result, write } from './workspaceDatabase.ts';

export async function beginHandoff(scope: ArtifactScope, raw: HandoffRecord) {
  const record = handoffRecordSchema.parse(raw), envelope = handoffEnvelopeSchema.parse(record.envelope);
  if (envelope.chatId !== scope.chatId || envelope.targetRole !== scope.actor || envelope.taskId !== scope.taskId || envelope.runId !== scope.runId || envelope.projectId !== scope.projectId || envelope.episodeId !== scope.episodeId || record.projectId !== scope.projectId || record.id !== envelope.taskId) artifactFailure('SCOPE_MISMATCH', '派工来源或作用域不一致');
  return write(ARTIFACT_STORES, async tx => {
    if(scope.fence)await assertRunFence(tx,scope.fence);
    const episode = await result(tx.objectStore('episodes').get(scope.episodeId));
    const chat = await result(tx.objectStore('chats').get(scope.chatId));
    if (!episode || episode.projectId !== scope.projectId || chat?.episodeId !== scope.episodeId) artifactFailure('SCOPE_MISMATCH', '派工会话不存在');
    if (record.bible) await currentArtifact(tx, record.bible);
    const sources: ProductionArtifact[] = [];
    for (const ref of envelope.inputArtifacts) sources.push(await currentArtifact(tx, ref));
    const sheets = sources.filter(source => source.kind === 'design_sheet');
    const run = await result(tx.objectStore('productionRuns').get(scope.runId));
    const snapshot = run?.snapshot as import('../director/agentProtocol').AgentInput | undefined;
    if (!matchesStage(envelope.execution, stageBinding(episode.stageId)) || snapshot && !matchesStage(snapshot.stageBinding, envelope.execution)) {
      artifactFailure('VERSION_MISMATCH', '派工与剧集舞台或版本不一致');
    }
    if (snapshot && scope.actor !== 'qc_reviewer') {
      const expected = creativeBrief(snapshot.creativeBrief, envelope);
      if (!sameBrief(expected, envelope)) artifactFailure('INVALID_CONTRACT', '派工遗漏了作者的创作要求');
    }
    if (sources.some(item => item.kind === 'script_candidate' && item.body.originChatId && item.body.originChatId !== scope.chatId)) {
      artifactFailure('SCOPE_MISMATCH', '候选不属于本次派工会话');
    }
    if (scope.actor === 'script_engineer' && snapshot && selectedMaterials(snapshot).some(ref => !sources.some(item => sameArtifact(item, ref)))) {
      artifactFailure('SCOPE_MISMATCH', '脚本派工遗漏了作者选定的拍摄材料');
    }
    if (sheets.length || scope.actor === 'script_engineer' && snapshot?.designDecision) {
      const selected = run?.snapshot?.designDecision?.sheets;
      if (scope.actor !== 'script_engineer' || run?.chatId !== scope.chatId || selected?.length !== sheets.length ||
          sheets.some(sheet => sheet.body.originChatId !== scope.chatId || !selected.some((item: { ref: ArtifactRef }) => sameArtifact(item.ref, sheet)))) {
        artifactFailure('SCOPE_MISMATCH', '本次派工未选择这些设计单');
      }
    }
    if (record.purpose === 'produce' && scope.actor !== 'writer') {
      const manuscript = sources.find(source => source.kind === 'manuscript');
      if (manuscript?.kind !== 'manuscript' || manuscript.body.scenes.length && envelope.sceneScope.some(scene => !manuscript.body.scenes.some(item => item.id === scene))) artifactFailure('INVALID_CONTRACT', '派工场次不属于锁定原稿', ['sceneScope']);
      const missing = missingPrerequisite(envelope.targetRole, [], record.template);
      for (const kind of missing.filter(kind => ['manuscript', 'storyboard', 'audio_cue', 'script_check', 'script_candidate'].includes(kind))) {
        if (kind === 'manuscript' && manuscript.body.markdown) continue;
        if (envelope.sceneScope.some(scene => !sources.some(source => source.kind === kind && source.sceneIds.includes(scene)))) artifactFailure('EVIDENCE_MISSING', `${kind} 没有覆盖本次派工场次`, ['upstream', kind]);
      }
    }
    const manuscript = envelope.inputArtifacts.find(ref => ref.kind === 'manuscript');
    if (record.purpose === 'produce' && scope.actor !== 'writer') {
      if (!manuscript) artifactFailure('EVIDENCE_MISSING', '缺少本次拍摄依据');
      if (episode.selectedManuscriptId) await requireManuscriptApproval(tx, episode, manuscript);
    }
    for (const source of sources) {
      if (manuscript && 'manuscript' in source.body && !sameArtifact(source.body.manuscript, manuscript)) artifactFailure('STALE_ARTIFACT', '候选或设计与本次拍摄依据不同');
    }
    // Compare the persisted inputs too. A stale or colliding key alone cannot authorize reuse.
    const matches = (row: HandoffRecord) => row.key === record.key && row.permissionHash === record.permissionHash &&
      row.envelope.chatId === scope.chatId && row.envelope.targetRole === scope.actor && row.envelope.episodeId === scope.episodeId &&
      sameBrief(row.envelope, envelope) &&
      row.envelope.inputArtifacts.length === envelope.inputArtifacts.length &&
      row.envelope.inputArtifacts.every(ref => envelope.inputArtifacts.some(item => sameArtifact(item, ref)));
    const resumed = await result<HandoffRecord|undefined>(tx.objectStore('taskAttempts').get(scope.taskId));
    if (resumed && (!matches(resumed) || resumed.envelope.runId !== scope.runId)) artifactFailure('INVALID_CONTRACT', '恢复派工的来源、取舍或授权已变化');
    if (resumed && resumed.state !== 'running') {
      for(const ref of resumed.outputArtifacts)await currentArtifact(tx,ref);
      if(resumed.state==='completed'&&resumed.outcome)return {record:resumed,reused:true};
      const next=handoffRecordSchema.parse({...resumed,state:'running',outcome:undefined,envelope:{...resumed.envelope,attempt:resumed.envelope.attempt+1},updatedAt:Date.now()});
      await result(tx.objectStore('taskAttempts').put(next));return {record:next,reused:false,resumed:true};
    }
    const rows = await result(tx.objectStore('taskAttempts').index('projectId').getAll(scope.projectId));
    const previous = rows.filter(row => row.envelope && matches(row)).sort((a,b) => b.updatedAt-a.updatedAt)[0] as HandoffRecord | undefined;
    if (previous?.state === 'completed' && previous.outcome) {
      for (const ref of previous.outcome.outputArtifacts) await currentArtifact(tx, ref);
      return { record: previous, reused: true };
    }
    if (previous?.state === 'running') artifactFailure('INVALID_CONTRACT', '同一派工已在运行，请停止原任务后再继续');
    const review = sources.find(source => source.kind === 'qc_report');
    const repair = envelope.targetRole === 'script_engineer' && manuscript && review?.kind === 'qc_report' && review.body.review.verdict === 'REVISE' &&
      sources.some(candidate => candidate.kind === 'script_candidate' && sameArtifact(artifactRef(candidate), review.body.candidate))
      ? await reserveRepair(tx, manuscript, scope.taskId, envelope.sceneScope, review.body.candidate, artifactRef(review)) : undefined;
    const next = handoffRecordSchema.parse({ ...record, ...(repair && { repair }), toolRounds: previous?.toolRounds ?? 0, softReminderIssued: previous?.softReminderIssued ?? false,
      envelope: { ...envelope, inputArtifacts: repair ? [...envelope.inputArtifacts.filter(ref => ![repair.candidate.id, repair.review.id].includes(ref.id)), { ...repair.candidate, summary: '返工基准候选' }, { ...repair.review, summary: '需修复审片报告' }] : envelope.inputArtifacts, attempt: (previous?.envelope.attempt ?? 0) + 1 } });
    await result(tx.objectStore('taskAttempts').add(next));
    return { record: next, reused: false };
  });
}
export async function checkpointHandoff(scope: ArtifactScope, progress: { toolRounds: number; outcome?: unknown; archive?: { text: string; tools: unknown[]; thoughts: unknown[] } }) {
  return write(ARTIFACT_STORES, async tx => {
    if(scope.fence)await assertRunFence(tx,scope.fence);
    const stored = handoffRecordSchema.parse(await result(tx.objectStore('taskAttempts').get(scope.taskId)));
    if (stored.envelope.targetRole !== scope.actor || stored.envelope.runId !== scope.runId || stored.envelope.episodeId !== scope.episodeId || stored.projectId !== scope.projectId) artifactFailure('SCOPE_MISMATCH', '派工检查点作用域不一致');
    if (stored.state !== 'running') artifactFailure('INVALID_CONTRACT', '派工已经结束');
    if (progress.toolRounds !== stored.toolRounds + (progress.outcome ? 0 : 1)) artifactFailure('INVALID_CONTRACT', '派工轮次不能回退或跳步');
    const outcome = progress.outcome ? handoffOutcomeSchema.parse(progress.outcome) : undefined;
    if (outcome) {
      async function verifyInput(ref: import('../director/artifactProtocol').ArtifactRef): Promise<void> {
        const replacement = outcome!.outputArtifacts.find(output => output.id === ref.id && output.kind === ref.kind && output.revision > ref.revision);
        if (replacement) {
          const owned = await currentArtifact(tx, replacement);
          if (owned.authorRole !== scope.actor || owned.taskId !== scope.taskId) artifactFailure('PERMISSION_DENIED', '修订不是当前任务产生');
          return;
        }
        if (ref.kind === 'project_bible' && scope.actor === 'writer' && outcome!.outputArtifacts.some(output => output.kind === 'manuscript')) {
          const head = await result(tx.objectStore('artifactHeads').get(ref.id));
          if (!head || !sameArtifact(head, ref)) artifactFailure('STALE_ARTIFACT', '项目设定已被其他任务修订');
          const bible = await result<ProductionArtifact>(tx.objectStore('artifacts').get([ref.id, ref.revision]));
          for (const source of bible.upstreamRefs) await verifyInput(source);
          return;
        }
        await currentArtifact(tx, ref);
      }
      if (outcome.status === 'DONE') {
        if (stored.bible) await verifyInput(stored.bible);
        for (const ref of stored.envelope.inputArtifacts) await verifyInput(ref);
      }
      for (const key of ['projectId', 'episodeId', 'runId', 'taskId', 'attempt', 'targetRole'] as const) if (outcome[key] !== stored.envelope[key]) artifactFailure('SCOPE_MISMATCH', '交接回执与任务不一致');
      for (const ref of outcome.outputArtifacts) {
        const artifact = outcome.status === 'DONE' ? await currentArtifact(tx, ref) : await result<ProductionArtifact>(tx.objectStore('artifacts').get([ref.id, ref.revision]));
        if (!artifact || !sameArtifact(artifactRef(artifact), ref)) artifactFailure('STALE_ARTIFACT', '回执工件不存在');
        if (!stored.outputArtifacts.some(item => sameArtifact(item, ref)) || artifact.taskId !== stored.envelope.taskId && artifact.kind !== 'script_check' || artifact.projectId !== scope.projectId || artifact.episodeId && artifact.episodeId !== scope.episodeId) artifactFailure('PERMISSION_DENIED', '只能交付本次任务实际保存的工件');
      }
    }
    const next = handoffRecordSchema.parse({ ...stored, toolRounds: progress.toolRounds, outcome, state: outcome ? outcome.status === 'DONE' ? 'completed' : 'blocked' : 'running', updatedAt: Date.now() });
    await result(tx.objectStore('taskAttempts').put(next));
    if (outcome && outcome.status !== 'DONE') await cancelRepairs(tx, scope.projectId, [scope.taskId]);
    if (outcome && progress.archive) await result(tx.objectStore('traceEvents').put({ id: scope.taskId, projectId: scope.projectId, episodeId: scope.episodeId, runId: scope.runId, taskId: scope.taskId, type: 'task-trace', at: Date.now(), archive: progress.archive }));
    return next;
  });
}
export async function cancelHandoffs(projectId: string, runId: string) {
  return write(['taskAttempts', 'repairCycles'], async tx => {
    const rows = await result(tx.objectStore('taskAttempts').index('projectId').getAll(projectId));
    for (const row of rows) if (row.envelope?.runId === runId && row.state === 'running') await result(tx.objectStore('taskAttempts').put({ ...row, state: 'cancelled', updatedAt: Date.now() }));
  });
}
