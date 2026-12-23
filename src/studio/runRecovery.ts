import { matchesStage, stageBinding } from '../stages/registry.ts';
import { selectedMaterials } from '../director/productionContext.ts';
import { sameBrief } from '../director/creativeBrief.ts';
import { recoveryRunSchema, type RecoveryRun, type RunFence } from '../director/recoveryProtocol.ts';
import { PRODUCTION_PROTOCOL, hashContract } from '../director/productionContract.ts';
import { templateFor } from '../director/handoffProtocol.ts';
import { sameArtifact } from '../director/artifactProtocol.ts';
import type { AgentInput } from '../director/agentProtocol.ts';
import type { StudioChat, StudioEpisode } from './projectStore.ts';
import { ARTIFACT_STORES, currentArtifact, requireEpisodeSources, requireManuscriptApproval } from './artifactStore.ts';
import { database, result, write } from './workspaceDatabase.ts';
import { assertRunFence, backgroundLeaseId, announceRun, LEASE_MS, runLeaseId } from './runFence.ts';
import { hasQueueApproval, isCurrentAppliedCut } from './messageQueue.ts';
import { requireDraftAction } from './messageQueue.ts';
import { requireVisualDecision } from './visualApprovalStore.ts';
import { requireDesignPick } from './designPlanStore.ts';

export async function listRecoveryRuns(projectId: string, chatId?: string) {
  const db=await database(),tx=db.transaction(['productionRuns','chats','episodes','runLeases']);
  const rows=await result<RecoveryRun[]>(tx.objectStore('productionRuns').index('projectId').getAll(projectId));
  const selected=rows.filter(row=>row.snapshot&&(!chatId||row.chatId===chatId)).sort((a,b)=>b.updatedAt-a.updatedAt);
  return Promise.all(selected.map(async row=>{
    if (row.status === 'background') {
      const lease = await result(tx.objectStore('runLeases').get(backgroundLeaseId(row.id)));
      if (!lease || lease.expiresAt <= Date.now()) return { ...row, status: 'completed' as const, reason: '粗剪已交付，后台任务已中断' };
    }
    if(row.status!=='waiting_approval')return row;
    const chat=await result<StudioChat|undefined>(tx.objectStore('chats').get(row.chatId)),episode=await result<StudioEpisode|undefined>(tx.objectStore('episodes').get(row.episodeId));
    if(!chat||!episode||!hasQueueApproval(chat,episode)&&!chat.messages.some(message=>message.workspaceDeletions?.some(item=>item.status==='pending')))return {...row,status:'completed' as const};
    return row;
  }));
}
export async function claimRun(input: AgentInput, chatId: string, ownedWebLock: boolean, resumeId?: string) {
  const {projectId,episodeId,runId}=input.artifactScope;
  const scriptHash=await hashContract(input.script);
  if (input.chatId !== chatId || resumeId && resumeId !== runId) throw Error('本轮创作要求不属于当前对话或运行');
  const materials = selectedMaterials(input);
  const lockedInputs = [...materials, ...(input.reviewDraft && !materials.some(ref => sameArtifact(ref, input.reviewDraft!)) ? [input.reviewDraft] : []),
    ...input.episodeSources?.map(item => item.artifact) ?? [], ...input.artifacts.filter(({ ref }) => ref.kind === 'project_bible').map(item => item.ref)];
  const saved=await write(ARTIFACT_STORES,async tx=>{
    const episode=await result<StudioEpisode>(tx.objectStore('episodes').get(episodeId));
    const chat=await result<StudioChat>(tx.objectStore('chats').get(chatId));
    if(!episode||episode.projectId!==projectId||chat?.episodeId!==episodeId)throw Error('恢复目标项目或剧集已不存在');
    const project = await result<{ stageId: string } | undefined>(tx.objectStore('projects').get(projectId));
    if (project?.stageId !== episode.stageId || !matchesStage(input.stageBinding, stageBinding(episode.stageId))) throw Error('运行与项目舞台或版本不一致');
    if(resumeId&&(hasQueueApproval(chat,episode)||chat.messages.some(message=>message.workspaceDeletions?.some(item=>item.status==='pending')||message.proposal?.status==='applied'&&message.roundId===resumeId||message.videoExport&&['submitting','submitted'].includes(message.videoExport.status)&&message.roundId===resumeId)))throw Error('当前仍有待确认操作，请先处理原确认卡；恢复不会重放审批');
    if(episode.script!==input.script || input.episode?.baseRevision !== undefined && input.episode.baseRevision !== episode.revision)throw Error('正式剧本在启动期间已变化');
    if (input.reviewDraft) await currentArtifact(tx, input.reviewDraft);
    await requireEpisodeSources(tx, episode, input.episodeSources);
    for (const ref of materials) {
      const artifact = await currentArtifact(tx, ref);
      const appliedParent = artifact.kind === 'script_candidate' && input.parentCandidate && sameArtifact(input.parentCandidate, ref) &&
        artifact.body.script === episode.script && chat.messages.some(({ proposal }) => proposal?.artifacts &&
          sameArtifact(proposal.artifacts.candidate, ref) && proposal.baseRevision === artifact.body.baseRevision &&
          isCurrentAppliedCut(episode, proposal, input.stageFraming));
      if (ref.projectId !== projectId || ref.episodeId && ref.episodeId !== episodeId ||
          artifact.kind === 'script_candidate' && (artifact.body.originChatId !== chatId || artifact.body.baseRevision !== episode.revision && !appliedParent)) {
        throw Error('所选材料与当前会话、剧集或正式剧本不一致');
      }
    }
    if (input.visualDecision) await requireVisualDecision(tx, chat, input.visualDecision, runId);
    if (input.designDecision) {
      if (input.designDecision.chatId !== chatId || !sameBrief(input.designDecision.creativeBrief, input.creativeBrief)) throw Error('方案与当前对话或已选取舍不符');
      await requireDesignPick(tx, chat, episode, input.designDecision, runId);
    }
    if (input.manuscriptDecision) {
      const { approvalId, artifact } = input.manuscriptDecision;
      requireDraftAction(chat, runId, input.manuscriptDecision);
      if (episode.manuscriptApprovalId !== approvalId || !input.episode?.manuscript || !sameArtifact(input.episode.manuscript.artifact, artifact)) {
        throw Error('定稿已变化，无法使用原确认结果继续制作');
      }
      await requireManuscriptApproval(tx, episode, artifact);
      await currentArtifact(tx, artifact);
    }
    const leaseStore=tx.objectStore('runLeases'),leaseId=runLeaseId(projectId,episodeId);
    const lease=await result(leaseStore.get(leaseId));
    if(lease&&lease.expiresAt>Date.now()&&!ownedWebLock)throw Error('本集执行锁尚未释放；当前环境不支持 Web Locks，请稍后重试');
    const store=tx.objectStore('productionRuns');
    const previous=resumeId?await result<RecoveryRun|undefined>(store.get(resumeId)):undefined;
    if(resumeId&&(!previous||previous.projectId!==projectId||previous.episodeId!==episodeId||previous.chatId!==chatId))throw Error('找不到本会话可恢复的运行');
    if(previous&&['background','completed','superseded'].includes(previous.status))throw Error('本轮已经结束，无需恢复');
    if(previous) {
      if (!previous.snapshot || !matchesStage(previous.snapshot.stageBinding, input.stageBinding) || !sameBrief(previous.snapshot.creativeBrief, input.creativeBrief) ||
          previous.lockedInputs.length !== lockedInputs.length || previous.lockedInputs.some(ref => !lockedInputs.some(current => sameArtifact(ref, current)))) {
        throw Error('创作要求或已选材料有变化，请单独发起新任务');
      }
      if(previous.snapshot?.profileId!==input.profileId)throw Error('恢复必须使用原任务模型配置');
      if(JSON.stringify(previous.snapshot?.team?.roles)!==JSON.stringify(input.team?.roles)||JSON.stringify(previous.snapshot?.skills??[])!==JSON.stringify(input.skills??[]))throw Error('角色授权、技能或模型分配已变化，请明确发起新任务');
      if(previous.scriptHash!==scriptHash||previous.episodeRevision!==episode.revision||previous.manuscriptApprovalId!==(episode.manuscriptApprovalId??null)||previous.manuscript?.id!==(input.episode?.manuscript?.artifact.id??undefined))throw Error('原稿审批或正式剧本已变化，请明确发起新制作任务');
      if(JSON.stringify(previous.framing)!==JSON.stringify(input.stageFraming??previous.framing))throw Error('画幅已变化，请重新发起任务');
      // Artifacts written by this run can legitimately revise their own prior input.
      const refs=[...previous.lockedInputs,...previous.outputs.filter(ref=>ref.kind!=='qc_report'||ref.id===previous.outputs.filter(item=>item.kind==='qc_report').at(-1)?.id)];
      for(const ref of refs) {
        const replacement=previous.outputs.find(output=>output.id===ref.id&&output.revision>ref.revision);
        await currentArtifact(tx,replacement??ref);
      }
      if(previous.manuscript)await requireManuscriptApproval(tx,episode,previous.manuscript);
      const tasks=await result(tx.objectStore('taskAttempts').index('projectId').getAll(projectId));
      for(const task of tasks)if(task.envelope?.runId===previous.id&&task.state==='running')await result(tx.objectStore('taskAttempts').put({...task,state:'cancelled',updatedAt:Date.now()}));
    }
    if(!previous){const rows=await result<RecoveryRun[]>(store.index('projectId').getAll(projectId));for(const row of rows)if(row.episodeId===episodeId&&['paused','failed','running'].includes(row.status))await result(store.put({...row,status:'superseded',token:null,updatedAt:Date.now()}));}
    const token=crypto.randomUUID(),attempt=(previous?.attempt??0)+1,id=previous?.id??runId;
    const initialStage = input.scriptCandidates?.[0]?.qcReview?.verdict === 'PASS' ? 'QC_PASSED'
      : input.scriptCandidates?.length ? 'SCRIPT_CHECKED' : input.episode?.manuscript || input.episode?.source ? 'MANUSCRIPT_SAVED' : 'INIT';
    const next=recoveryRunSchema.parse({protocolVersion:PRODUCTION_PROTOCOL,id,projectId,episodeId,chatId,attempt,revision:(previous?.revision??0)+1,token,updatedAt:Date.now(),
      status:'running',reason:'',stage:previous?.stage??initialStage,lastCompletedStage:previous?.lastCompletedStage??initialStage,template:previous?.template??templateFor(input.team?.members??[]),
      toolReturn:previous?.toolReturn,outputs:previous?.outputs??[],lockedInputs:previous?.lockedInputs??lockedInputs,manuscript:input.episode?.manuscript?.artifact??null,manuscriptApprovalId:episode.manuscriptApprovalId??null,
      episodeRevision:episode.revision,scriptHash,framing:{preset:input.stageFraming?.preset??'16:9',stageScale:input.stageFraming?.stageScale??'normal'},snapshot:previous?.snapshot??input});
    await result(store.put(next));
    await result(leaseStore.put({id:leaseId,projectId,episodeId,runId:id,attempt,token,expiresAt:Date.now()+LEASE_MS}));
    await result(tx.objectStore('chats').put({...chat,runControl:{runId:id,attempt,token},messageQueue:previous&&chat.messageQueue?{...chat.messageQueue,paused:'interrupted',activeId:undefined}:chat.messageQueue}));
    return next;
  });announceRun();return saved;
}
export const fenceFor = (run: RecoveryRun): RunFence => ({projectId:run.projectId,episodeId:run.episodeId,runId:run.id,attempt:run.attempt,token:run.token!});
/** Release only the foreground. Outstanding specialists keep a run-scoped lease, never the next turn's. */
export async function releaseRoughCut(fence: RunFence) {
  await write(ARTIFACT_STORES, async tx => {
    const lease = await assertRunFence(tx, fence);
    const runs = tx.objectStore('productionRuns'), leases = tx.objectStore('runLeases'), chats = tx.objectStore('chats');
    const run = await result<RecoveryRun>(runs.get(fence.runId));
    const chat = await result<StudioChat>(chats.get(run.chatId));
    if (run.status !== 'running' || run.token !== fence.token || chat.runControl?.token !== fence.token ||
        !chat.messages.some(message => message.roundId === run.id && message.proposal?.roughCut && message.proposal.artifacts)) throw Error('粗剪尚未保存或执行权已变更');
    await result(leases.put({ ...lease, id: backgroundLeaseId(run.id) }));
    await result(leases.delete(lease.id));
    await result(runs.put({ ...run, status: 'background', stage: 'PROPOSED', lastCompletedStage: 'PROPOSED', revision: run.revision + 1, updatedAt: Date.now() }));
    const messageQueue = chat.messageQueue?.activeId === run.id ? { ...chat.messageQueue, activeId: undefined } : chat.messageQueue;
    await result(chats.put({ ...chat, runControl: undefined, messageQueue }));
  });
  announceRun();
}
export async function settleRun(fence: RunFence, status:'completed'|'paused'|'failed',reason='',pausedTier?:string,toolReturn?:RecoveryRun['toolReturn']) {
  await write(ARTIFACT_STORES,async tx=>{
    await assertRunFence(tx,fence);
    const store=tx.objectStore('productionRuns'),run=await result<RecoveryRun>(store.get(fence.runId));
    if (run.status === 'background') {
      await result(store.put({ ...run, status: 'completed', token: null, reason: reason.slice(0, 500), revision: run.revision + 1, updatedAt: Date.now() }));
      await result(tx.objectStore('runLeases').delete(backgroundLeaseId(run.id)));
      return;
    }
    const chat=await result<StudioChat>(tx.objectStore('chats').get(run.chatId)),episode=await result<StudioEpisode>(tx.objectStore('episodes').get(fence.episodeId));
    const pending=hasQueueApproval(chat,episode)||chat.messages.some(message=>message.workspaceDeletions?.some(item=>item.status==='pending'));
    await result(store.put({...run,status:pending?'waiting_approval':status,pausedTier,
      toolReturn:status==='completed'?undefined:toolReturn??run.toolReturn,reason:reason.slice(0,500),token:null,revision:run.revision+1,updatedAt:Date.now()}));
    if(status==='completed'&&!pending&&chat.messageQueue)await result(tx.objectStore('chats').put({...chat,messageQueue:{...chat.messageQueue,paused:undefined,activeId:undefined}}));
    await result(tx.objectStore('runLeases').delete(runLeaseId(fence.projectId,fence.episodeId)));
  });announceRun();
}
export async function resumeHandoffs(projectId:string,runId:string) {
  const db=await database(); const tasks=await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(projectId));
  return tasks.filter(task=>task.envelope?.runId===runId && (task.state==='completed'||task.state==='running'||task.state==='cancelled'||task.state==='blocked'&&task.outcome?.issues?.some((issue:{code:string})=>['INVALID_CONTRACT','EVIDENCE_MISSING'].includes(issue.code))));
}
