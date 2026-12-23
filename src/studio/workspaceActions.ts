import { FISH_MODEL } from '../director/speech.ts';
import { providerOperationSchema, type ProviderOperation } from '../director/recoveryProtocol';
import { mediaOperationSchema, type MediaOperation } from '../director/mediaGeneration';
import { readMediaReference } from './mediaReferenceRead';
import { requestVisualApproval } from './visualApprovalStore';
import { estimateMediaQuote } from '../director/mediaQuoteTool';
import { hashContract } from '../director/productionContract';
import type { StageFraming } from '../director/stageApi';
import { assertRunFence } from './runFence';
import { database, write, result } from './workspaceDatabase';
import { checkRunFence } from './runFence';
import type { RunFence } from '../director/recoveryProtocol';
import { repairStatus } from './repairStore';
import { beginHandoff, checkpointHandoff } from './handoffStore';
import { artifactRef } from '../director/artifactProtocol';
import { inspectArtifact, listArtifacts, readArtifact, saveArtifact } from './artifactStore';
import { validateCandidateReview } from '../director/candidateReview';
import { artifactFailure, manuscriptMarkdown } from '../director/artifactValidation';
import { SPECIALIST_ROLES, STUDIO_ROLES, isSpecialistRole, type RoleSettings, type StudioRole } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, PROJECT_READ_TOOLS, type DirectorToolId, selectedRoleSkills, selectedRoleTools, toolsForRole } from '../director/capabilities';
import { isLocalProject, type MediaCharge, type WorkspaceCommand, type WorkspaceDeletion, type WorkspaceResult } from '../director/workspaceTools';
import { episodeLabel } from './EpisodeLibrary';
import { publicationImages } from './publicationImages';
import type { ChatScope } from './messageQueue';
import { saveGeneratedImage, getChat, getProject, listAssets, listEpisodes, type StudioChat } from './projectStore';
import type { useCapabilities } from './useCapabilities';
import type { useStudioProjects } from './useStudioProjects';
import { readEpisode, searchProjectResources } from './seriesActions';
import { publicationReplay } from './publicationReplay';

export type ChargeTarget = { projectId: string; chatId: string; taskId: string; previousUnconfirmed: boolean };

// A rephrased prompt can still be a retry. Report the last submission of this kind
// without assuming that two prompts are identical or that either was billed.
async function previousSubmissionUnknown(projectId: string, episodeId: string, charge: MediaCharge) {
  const db = await database();
  const store = db.transaction('providerOperations').objectStore('providerOperations');
  const operations: (ProviderOperation | MediaOperation | import('./tulaiGenerationJobs').GenerationJob)[] = await result(store.index('projectId').getAll(projectId));
  let last: ProviderOperation | MediaOperation | undefined;
  for (const item of operations) {
    if (!('baseUrl' in item)) continue;
    if (item.episodeId !== episodeId || (last && last.updatedAt >= item.updatedAt)) continue;
    if (('input' in item ? item.input.kind : 'image') !== charge.kind || new URL(item.baseUrl).origin !== charge.provider) continue;
    last = item;
  }
  return last?.state === 'unknown' && !last.providerTaskId;
}
export type WorkspaceAction = (scope: ChatScope & { runId: string; taskId: string; fence?: RunFence }, command: WorkspaceCommand, signal: AbortSignal,
  proposeDeletion: (proposal: Omit<WorkspaceDeletion, 'status'>) => Promise<void>, actor: StudioRole) => Promise<WorkspaceResult>;

export function chatRoles(roles: RoleSettings, chat: StudioChat): RoleSettings {
  return {
    ...roles, ...Object.fromEntries(SPECIALIST_ROLES.map(member => [member, { ...roles[member], ...chat.memberSettings?.[member] }])),
  };
}

function changeIds<T>(current: readonly T[], added: readonly T[] = [], removed: readonly T[] = []): T[] {
  return [...new Set([...current, ...added])].filter(id => !removed.includes(id));
}

function requiredTool(command: WorkspaceCommand): DirectorToolId {
  switch (command.name) {
    case 'confirm_media_charge': return command.model === FISH_MODEL ? 'generate_speech' : command.kind === 'image' ? 'generate_image' : 'generate_media';
    case 'persist_generated_media': return command.media.model === FISH_MODEL ? 'generate_speech' : 'generate_media';
    case 'media_operation': return 'generate_media';
    case 'persist_generated_image': case 'provider_operation': return 'generate_image';
    case 'read_media_reference': return command.purpose;
    case 'begin_handoff': case 'checkpoint_handoff': return 'read_artifact';
    default: return command.name;
  }
}

export function createWorkspaceAction(projects: ReturnType<typeof useStudioProjects>, capabilities: ReturnType<typeof useCapabilities>,
  readRoles: () => RoleSettings, framing: StageFraming,
  authorize?: (charge: MediaCharge, signal: AbortSignal, target: ChargeTarget) => Promise<boolean>): WorkspaceAction {
  return async ({ projectId, episodeId, id: chatId, runId, taskId, fence }, command, signal, proposeDeletion, actor) => {
    const [project, episodes, chat] = await Promise.all([getProject(projectId), listEpisodes(projectId), getChat(projectId, chatId)]);
    signal.throwIfAborted();
    if(fence)await checkRunFence(fence);
    if (!project || chat.episodeId !== episodeId || !episodes.some(item => item.id === episodeId)) throw new Error('当前群聊所属的项目或剧集已不存在');
    if (isSpecialistRole(actor) && chat.removedMembers?.includes(actor)) artifactFailure('PERMISSION_DENIED', '该成员已被移出群聊');
    const { skills, disabled } = capabilities.getSkillLibrary();
    const roles = readRoles();
    const permission = requiredTool(command);
    const internal = command.name === 'begin_handoff' || command.name === 'checkpoint_handoff';
    if (!internal && (!selectedRoleTools(actor, chatRoles(roles, chat)[actor]?.toolIds).includes(permission) || capabilities.settings?.disabled.includes(permission))) {
      artifactFailure('PERMISSION_DENIED', '该成员未获授权执行此工作区操作');
    }
    if (command.name === 'confirm_media_charge') {
      const previousUnconfirmed = await previousSubmissionUnknown(projectId, episodeId, command);
      const approved = Boolean(await authorize?.(command, signal, { projectId, chatId, taskId, previousUnconfirmed }));
      signal.throwIfAborted();
      if (fence) await checkRunFence(fence);
      return { detail: approved ? '已允许本次生成' : '未授权生成，请复用现有素材', output: { approved, hash: command.hash } };
    }
    const enabledSkills = skills.filter(skill => !disabled.includes(skill.id));
    const artifactScope = { projectId, episodeId, chatId, runId, taskId, actor, fence };
    if (command.name === 'read_media_reference') return { detail: '参考素材已读取', output: await readMediaReference(artifactScope, command.data, signal) };
    if (command.name === 'media_operation') {
      const operation = mediaOperationSchema.parse(command.operation);
      if (operation.projectId !== projectId || operation.episodeId !== episodeId || operation.runId !== runId || operation.actor !== actor) throw new Error('媒体任务作用域不一致');
      await write(['providerOperations', 'runLeases'], async tx => { if (fence) await assertRunFence(tx, fence); await result(tx.objectStore('providerOperations').put(operation)); });
      return { detail: '媒体任务已登记', output: { taskId: operation.providerTaskId, state: operation.state } };
    }
    if (command.name === 'persist_generated_media') {
      if (actor === 'sound_designer' && !command.media.type.startsWith('audio/') && !(command.media.type === 'video/mp4' && command.media.model === 'seed-audio-1.5' && ['generate', 'dubbing'].includes(command.media.taskType ?? '')) || actor === 'art_director' && !command.media.type.startsWith('video/')) throw new Error('角色与媒体类型不符');
      const asset = await projects.addGeneratedMedia(projectId, command.media, artifactScope);
      const artifact = (await listArtifacts(projectId)).find(item => item.ref.id === 'asset:' + asset.id)?.ref;
      if (!artifact) throw new Error('媒体尚未保存为工件');
      return { detail: asset.name, output: { artifact } };
    }
    if (command.name === 'estimate_media_cost') {
      const quote = estimateMediaQuote(command.data);
      return { detail: quote.status === 'estimated' ? `约 ${quote.credits} Credits（约 $${quote.approximateUsd}）` : '费用未知，请补齐计价信息', output: { quote } };
    }
    if (command.name === 'save_asset') {
      const { asset, artifact } = await projects.saveAsset(project, command, artifactScope, signal);
      return { detail: asset.name, output: { artifact: artifactRef(artifact), ref: artifact.id, name: asset.name, type: asset.type } };
    }
    if (command.name === 'request_visual_approval') {
      const approval = await requestVisualApproval(artifactScope, command.data);
      await projects.commitChat(projectId, chatId, stored => stored);
      return { detail: '等待群主确认关键图片', output: { approval, status: 'approval-required' } };
    }
    if(command.name==='provider_operation') {
      const operation=providerOperationSchema.parse(command.operation);
      if(operation.projectId!==projectId||operation.episodeId!==episodeId||operation.runId!==runId)throw Error('供应商任务作用域不一致');
      await write(['providerOperations','runLeases'],async tx=>{if(fence)await assertRunFence(tx,fence);await result(tx.objectStore('providerOperations').put(operation));});
      return {detail:'供应商任务已记录',output:{operationId:operation.id}};
    }
    if (command.name === 'begin_handoff') {
      signal.throwIfAborted();
      return { detail: '派工已登记', output: await beginHandoff(artifactScope, command.record) };
    }
    if (command.name === 'checkpoint_handoff') {
      signal.throwIfAborted();
      return { detail: '派工状态已保存', output: { record: await checkpointHandoff(artifactScope, command) } };
    }
    if (command.name === 'persist_generated_image') {
      const existing=(await listArtifacts(projectId)).find(item=>item.status==='current'&&item.ref.id===`asset:${command.image.id}`);
      if(existing){const stored=await readArtifact(artifactScope,existing.ref);if(stored.kind==='asset'&&stored.body.origin.kind==='generated'&&stored.body.origin.taskId===command.taskId)return {detail:stored.summary,output:{artifact:existing.ref}};throw Error('供应商素材 ID 与既有来源不一致');}
      const asset = await saveGeneratedImage(projectId, command.image, { scope: artifactScope, taskId: command.taskId });
      const entries = await listArtifacts(projectId);
      const ref = entries.find(item => item.ref.id === `asset:${asset.id}` && item.status === 'current')?.ref;
      if (!ref) throw new Error('生成图片未完成持久化');
      return { detail: asset.name, output: { artifact: ref } };
    }
    if (command.name === 'read_artifact') {
      const artifact = await inspectArtifact(projectId, command.data.ref);
      return { detail: artifact.summary, output: { artifact } };
    }
    if (command.name === 'save_storyboard' || command.name === 'save_audio_cue' || command.name === 'submit_qc_report') {
      const kind = command.name === 'save_storyboard' ? 'storyboard' : command.name === 'save_audio_cue' ? 'audio_cue' : 'qc_report';
      if (command.name === 'submit_qc_report') {
        const candidate = await readArtifact(artifactScope, command.data.body.candidate);
        const check = await readArtifact(artifactScope, command.data.body.check);
        if (candidate.kind !== 'script_candidate' || check.kind !== 'script_check' || check.body.candidate.id !== candidate.id || check.body.candidate.revision !== candidate.revision || check.body.candidate.contentHash !== candidate.contentHash) throw new Error('审片候选与凭证不一致');
        const manuscript = await readArtifact(artifactScope, candidate.body.manuscript);
        const selected = episodes.find(ep => ep.id === episodeId)?.selectedManuscriptId;
        if (manuscript.kind !== 'manuscript' || selected && selected !== manuscript.id) throw new Error('原稿尚未确认或已更改');
        await validateCandidateReview(command.data.body.review, { script: candidate.body.script, checkId: check.body.checkId, evidence: check.body.runtimeReport.evidence, manuscript: { title: manuscript.body.title, text: manuscriptMarkdown(manuscript.stageId, manuscript.body) } });
      }
      signal.throwIfAborted();
      const saved = await saveArtifact(artifactScope, { kind, ...command.data }, signal);
      const status = saved.kind === 'qc_report' ? await readArtifact(artifactScope, saved.body.candidate).then(candidate => candidate.kind === 'script_candidate' ? repairStatus(artifactRef(candidate)) : undefined) : undefined;
      return { detail: saved.summary, output: { artifact: artifactRef(saved), summary: saved.summary, ...(status && { repairStatus: status }) } };
    }


    if (command.name === 'create_episode') {
      const data = command.data;
      const operationId = `episode-create:${projectId}:${runId}:${await hashContract(data)}`;
      const saved = await projects.newEpisode(projectId, data.title, data.summary ?? '', {
        expectedNumber: data.expectedNumber, templateEpisodeNumber: data.templateEpisodeNumber, operationId, fence, signal, framing,
      });
      return { detail: `已创建第 ${saved.episode.number} 集`, output: {
        episodeId: saved.episode.id, chatId: saved.chat.id, number: saved.episode.number, title: saved.episode.title,
      } };
    }
    if (command.name === 'read_episode') {
      const target = episodes.find(item => item.number === command.data.episodeNumber);
      if (!target) artifactFailure('SCOPE_MISMATCH', '当前项目中找不到该集', ['episodeNumber']);
      return { detail: `已读取第 ${target.number} 集`, output: await readEpisode(project, target, command.data, framing, runId) };
    }
    if (command.name === 'prepare_episode_publication') {
      const target = episodes.find(item => command.data.episodeNumber === undefined ? item.id === episodeId : item.number === command.data.episodeNumber);
      if (!target) artifactFailure('SCOPE_MISMATCH', '当前项目中找不到指定集号', ['episodeNumber']);
      const replay = publicationReplay(target.stageId, target.script, project.baseUrl, await listAssets(projectId));
      if (replay.error) artifactFailure('EVIDENCE_MISSING', replay.error, ['script']);
      return { detail: `已准备发布第 ${target.number} 集`, output: { episodeId: target.id, number: target.number, title: target.title } };
    }
    if (command.name === 'propose_project_bible') {
      const prior = project.continuity ?? { revision: 0, text: '' };
      if (command.data.baseRevision !== prior.revision) artifactFailure('STALE_ARTIFACT', '全剧设定已更新，请重新读取 inspect_workspace', ['baseRevision']);
      if (command.data.text === prior.text) return { detail: '全剧设定没有变化', output: { status: 'unchanged', revision: prior.revision } };
      return { detail: '等待群主确认全剧设定', output: { status: 'approval-required', proposal: { ...command.data, id: crypto.randomUUID() } } };
    }
    if (command.name === 'save_project_resource') {
      const { title, url, text } = command.data;
      const saved = url
        ? await projects.saveResearch(projectId, { title, url, snippet: text }, fence, signal)
        : await projects.saveNote(projectId, title, text!, fence, signal);
      return { detail: `已保存资料 · ${saved.title}`, output: { id: saved.id, title: saved.title, kind: saved.kind } };
    }
    if (command.name === 'search_project_resources') {
      return { detail: '已查找项目资料', output: await searchProjectResources(projectId, command.data, episodes) };
    }
    if (command.name === 'inspect_workspace') {
      const effective = chatRoles(roles, chat);
      return { detail: '已读取项目与群聊配置', output: {
        project: { title: project.title, summary: project.description, canDelete: isLocalProject(projectId) },
        currentEpisode: episodes.find(item => item.id === episodeId)?.number,
        nextEpisodeNumber: Math.max(project.lastEpisodeNumber ?? 0, ...episodes.map(item => item.number)) + 1,
        projectBible: project.continuity ?? { revision: 0, text: '' },
        visualApprovals: chat.visualApprovals ?? [],
        episodes: episodes.map(({ number, title, summary, publicationArtwork, script, selectedManuscriptId }) => ({
          number, title, summary, publicationArtwork, hasSavedScript: Boolean(script.trim()), hasSelectedManuscript: Boolean(selectedManuscriptId),
        })),
        members: SPECIALIST_ROLES.map(member => ({
          member, name: STUDIO_ROLES[member].name, joined: chat.members.includes(member), removed: Boolean(chat.removedMembers?.includes(member)),
          defaultDuties: STUDIO_ROLES[member].description, duties: effective[member]?.responsibilities, constraints: effective[member]?.constraints,
          toolIds: selectedRoleTools(member, effective[member]?.toolIds),
          availableToolIds: toolsForRole(member).filter(id => !capabilities.settings?.disabled.includes(id)),
          skillIds: selectedRoleSkills(member, effective[member]?.skillIds),
        })),
        skills: skills.map(({ id, name, description }) => ({ id, name, description, enabled: !disabled.includes(id) })),
        tools: Object.entries(DIRECTOR_TOOLS).map(([id, tool]) => ({ id, name: tool.name })),
      } };
    }

    if (command.name === 'create_skill') {
      const draft = command.skill;
      const existing = skills.find(skill => skill.name.toLowerCase() === draft.name.toLowerCase());
      if (existing && (existing.description !== draft.description || existing.instructions !== draft.instructions)) throw new Error('同名技能已存在，请换一个名称');
      const skill = existing ?? { id: `local:${crypto.randomUUID()}`, ...draft };
      if (!existing) capabilities.saveSkill(skill);
      return { detail: `${existing ? '已找到' : '已创建'}技能 · ${skill.name}`, output: { skillId: skill.id, name: skill.name } };
    }

    if (command.name === 'configure_member') {
      const { member, addSkills, removeSkills, addTools, removeTools, duties, constraints } = command;
      if (removeTools?.some(id => PROJECT_READ_TOOLS.includes(id))) throw new Error('项目资料为全员共享，不能单独移除成员的读取能力');
      if (addSkills?.some(id => !enabledSkills.some(skill => skill.id === id))) throw new Error('只能分配技能库中已启用的技能');
      if (addTools?.some(id => capabilities.settings?.disabled.includes(id))) throw new Error('全局停用的工具需由群主在工具设置中启用');
      const saved = await projects.commitChat(projectId, chatId, stored => {
        signal.throwIfAborted();
        const previous = chatRoles(readRoles(), stored)[member];
        const patch = { ...stored.memberSettings?.[member] };
        if (addTools?.length || removeTools?.length) patch.toolIds = changeIds(selectedRoleTools(member, previous?.toolIds), addTools, removeTools);
        if (addSkills?.length || removeSkills?.length) patch.skillIds = changeIds(selectedRoleSkills(member, previous?.skillIds), addSkills, removeSkills);
        if (duties !== undefined) patch.responsibilities = duties;
        if (constraints !== undefined) patch.constraints = constraints;
        return { ...stored, memberSettings: { ...stored.memberSettings, [member]: patch } };
      });
      const effective = chatRoles(readRoles(), saved)[member];
      const skillIds = selectedRoleSkills(member, effective?.skillIds).filter(id => enabledSkills.some(skill => skill.id === id));
      const role = { responsibilities: effective?.responsibilities, constraints: effective?.constraints, skillIds, toolIds: selectedRoleTools(member, effective?.toolIds) };
      return { detail: `已配置本群${STUDIO_ROLES[member].name}`, output: { member, ...role },
        configured: { role, skills: enabledSkills.filter(skill => skill.id.startsWith('local:') && skillIds.includes(skill.id)) } };
    }

    const scope = command.target;
    const target = scope.scope === 'episode'
      ? episodes.find(item => scope.episodeNumber === undefined ? item.id === episodeId : item.number === scope.episodeNumber)
      : undefined;
    if (scope.scope === 'episode' && !target) throw new Error('当前项目中找不到指定集号');

    if (command.name === 'delete_workspace_item') {
      if (!target && !isLocalProject(projectId)) throw new Error('示例项目中的剧集可单独删除，示例项目本身保留在目录中');
      const label = target ? `${project.title} · ${episodeLabel(target)}` : project.title;
      await proposeDeletion({ id: crypto.randomUUID(), projectId, episodeId: target?.id, label });
      return { detail: `等待群主确认 · ${label}`, output: { status: 'approval-required', target: label } };
    }

    if (command.name === 'set_publication_artwork') {
      if (!target) throw new Error('当前项目中找不到指定集号');
      const images = publicationImages(project, await listAssets(projectId));
      const { cover, titleImage } = command.artwork;
      for (const ref of [cover?.ref, titleImage]) {
        if (ref && !images.some(image => image.ref === ref)) throw new Error(`当前项目没有对应的图片素材 ${ref}`);
      }
      signal.throwIfAborted();
      const saved = await projects.updatePublicationArtwork(projectId, target.id, command.artwork);
      return { detail: `已保存发布图片 · ${episodeLabel(saved)}`,
        output: { episodeNumber: saved.number, artwork: saved.publicationArtwork, status: 'draft' } };
    }

    if (target) {
      const saved = await projects.updateEpisodeDetails(projectId, target.id, command.title, command.summary);
      return { detail: `已保存 · ${episodeLabel(saved)}`, output: { episodeNumber: saved.number, title: saved.title, summary: saved.summary } };
    }
    const saved = await projects.updateProjectDetails(projectId, command.title, command.summary);
    return { detail: `已保存项目 · ${saved.title}`, output: { title: saved.title, summary: saved.description } };
  };
}
