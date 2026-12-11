import { providerOperationSchema } from '../director/recoveryProtocol';
import { mediaOperationSchema } from '../director/mediaGeneration';
import { readMediaReference } from './mediaReferenceRead';
import { requestVisualApproval } from './visualApprovalStore';
import { estimateMediaQuote } from '../director/mediaQuoteTool';
import { assertRunFence } from './runFence';
import { write,result } from './workspaceDatabase';
import { checkRunFence } from './runFence';
import type { RunFence } from '../director/recoveryProtocol';
import { repairStatus } from './repairStore';
import { beginHandoff, checkpointHandoff } from './handoffStore';
import { artifactRef } from '../director/artifactProtocol';
import { readArtifact, saveArtifact } from './artifactStore';
import { validateCandidateReview } from '../director/candidateReview';
import { artifactFailure, manuscriptMarkdown } from '../director/artifactValidation';
import { SPECIALIST_ROLES, STUDIO_ROLES, type RoleSettings, type StudioRole } from '../director/agentProtocol';
import { DIRECTOR_TOOLS, selectedRoleSkills, selectedRoleTools, toolsForRole } from '../director/capabilities';
import { isLocalProject, type WorkspaceCommand, type WorkspaceDeletion, type WorkspaceResult } from '../director/workspaceTools';
import { episodeLabel } from './EpisodeLibrary';
import { publicationImages } from './publicationImages';
import type { ChatScope } from './messageQueue';
import { saveGeneratedImage, getChat, getProject, listAssets, listEpisodes, type StudioChat } from './projectStore';
import type { useCapabilities } from './useCapabilities';
import type { useStudioProjects } from './useStudioProjects';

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

export function createWorkspaceAction(projects: ReturnType<typeof useStudioProjects>, capabilities: ReturnType<typeof useCapabilities>,
  readRoles: () => RoleSettings): WorkspaceAction {
  return async ({ projectId, episodeId, id: chatId, runId, taskId, fence }, command, signal, proposeDeletion, actor) => {
    const [project, episodes, chat] = await Promise.all([getProject(projectId), listEpisodes(projectId), getChat(projectId, chatId)]);
    signal.throwIfAborted();
    if(fence)await checkRunFence(fence);
    if (!project || chat.episodeId !== episodeId || !episodes.some(item => item.id === episodeId)) throw new Error('当前群聊所属的项目或剧集已不存在');
    const { skills, disabled } = capabilities.getSkillLibrary();
    const roles = readRoles();
    const permission: import('../director/capabilities').DirectorToolId = (command.name === 'read_media_reference' ? command.purpose : command.name === 'media_operation' || command.name === 'persist_generated_media' ? 'generate_media' : command.name === 'persist_generated_image' || command.name === 'provider_operation' ? 'generate_image' : ['begin_handoff', 'checkpoint_handoff'].includes(command.name) ? 'read_artifact' : command.name) as import('../director/capabilities').DirectorToolId;
    const internal = command.name === 'begin_handoff' || command.name === 'checkpoint_handoff';
    if (!internal && (!selectedRoleTools(actor, chatRoles(roles, chat)[actor]?.toolIds).includes(permission) || capabilities.settings?.disabled.includes(permission))) {
      artifactFailure('PERMISSION_DENIED', '该成员未获授权执行此工作区操作');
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
      const artifact = (await import('./artifactStore').then(module => module.listArtifacts(projectId))).find(item => item.ref.id === 'asset:' + asset.id)?.ref;
      if (!artifact) throw new Error('媒体尚未保存为工件');
      return { detail: asset.name, output: { artifact } };
    }
    if (command.name === 'estimate_media_cost') {
      const quote = estimateMediaQuote(command.data);
      return { detail: quote.status === 'estimated' ? `约 ${quote.credits} Credits（约 $${quote.approximateUsd}）` : '费用未知，请补齐计价信息', output: { quote } };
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
      const existing=(await import('./artifactStore').then(module=>module.listArtifacts(projectId))).find(item=>item.status==='current'&&item.ref.id===`asset:${command.image.id}`);
      if(existing){const stored=await readArtifact(artifactScope,existing.ref);if(stored.kind==='asset'&&stored.body.origin.kind==='generated'&&stored.body.origin.taskId===command.taskId)return {detail:stored.summary,output:{artifact:existing.ref}};throw Error('供应商素材 ID 与既有来源不一致');}
      const asset = await saveGeneratedImage(projectId, command.image, { scope: artifactScope, taskId: command.taskId });
      const entries = await import('./artifactStore').then(module => module.listArtifacts(projectId));
      const ref = entries.find(item => item.ref.id === `asset:${asset.id}` && item.status === 'current')?.ref;
      if (!ref) throw new Error('生成图片未完成持久化');
      return { detail: asset.name, output: { artifact: ref } };
    }
    if (command.name === 'read_artifact') {
      const artifact = await readArtifact(artifactScope, command.data.ref);
      return { detail: artifact.summary, output: { artifact } };
    }
    if (command.name === 'save_storyboard' || command.name === 'save_audio_cue' || command.name === 'submit_qc_report') {
      const kind = command.name === 'save_storyboard' ? 'storyboard' : command.name === 'save_audio_cue' ? 'audio_cue' : 'qc_report';
      if (command.name === 'submit_qc_report') {
        const candidate = await readArtifact(artifactScope, command.data.body.candidate);
        const check = await readArtifact(artifactScope, command.data.body.check);
        if (candidate.kind !== 'script_candidate' || check.kind !== 'script_check' || check.body.candidate.id !== candidate.id || check.body.candidate.revision !== candidate.revision || check.body.candidate.contentHash !== candidate.contentHash) throw new Error('审片候选与凭证不一致');
        const manuscript = await readArtifact(artifactScope, candidate.body.manuscript);
        if (manuscript.kind !== 'manuscript' || episodes.find(ep => ep.id === episodeId)?.selectedManuscriptId !== manuscript.id) throw new Error('原稿尚未确认或已更改');
        await validateCandidateReview(command.data.body.review, { script: candidate.body.script, checkId: check.body.checkId, evidence: check.body.runtimeReport.evidence, manuscript: { title: manuscript.body.title, text: manuscriptMarkdown(manuscript.body) } });
      }
      signal.throwIfAborted();
      const saved = await saveArtifact(artifactScope, { kind, ...command.data }, signal);
      const status = saved.kind === 'qc_report' ? await readArtifact(artifactScope, saved.body.candidate).then(candidate => candidate.kind === 'script_candidate' ? repairStatus(candidate.body.manuscript) : undefined) : undefined;
      return { detail: saved.summary, output: { artifact: artifactRef(saved), summary: saved.summary, ...(status && { repairStatus: status }) } };
    }


    if (command.name === 'inspect_workspace') {
      const effective = chatRoles(roles, chat);
      return { detail: '已读取项目与群聊配置', output: {
        project: { title: project.title, summary: project.description, canDelete: isLocalProject(projectId) },
        currentEpisode: episodes.find(item => item.id === episodeId)?.number,
        visualApprovals: chat.visualApprovals ?? [],
        episodes: episodes.map(({ number, title, summary, publicationArtwork }) => ({ number, title, summary, publicationArtwork })),
        members: SPECIALIST_ROLES.map(member => ({
          member, name: STUDIO_ROLES[member].name, joined: chat.members.includes(member),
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
