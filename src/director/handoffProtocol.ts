import { repairAssignmentSchema } from './repairProtocol.ts';
import { z } from 'zod';
import { artifactRefSchema, type ArtifactRef } from './artifactProtocol.ts';
import { artifactFailure } from './artifactValidation.ts';
import { CREW_TEMPLATES, specialistCrewRoleSchema, type SpecialistCrewRole } from './crewProtocol.ts';
import { handoffEnvelopeSchema, handoffOutcomeSchema } from './productionProtocol.ts';
import { contentHashSchema, sceneIdSchema, textSchema } from './productionContract.ts';

export const delegationSchema = z.strictObject({
  member: specialistCrewRoleSchema, objective: textSchema(2000),
  sceneScope: z.array(sceneIdSchema).min(1).max(200).optional().describe('全稿任务省略，系统自动使用本集全部场次。局部任务只列所需场次。'),
  inputIds: z.array(z.string().min(1).max(100)).max(200).optional(),
  includeEpisodeScript: z.boolean().optional().describe('仅编剧或脚本的全稿任务使用。设为 true 时省略 sceneScope，授权只读本集本轮正式剧本。'),
  constraints: z.array(textSchema(1000)).max(30).default([]),
  template: z.enum(['dialogue', 'suspense', 'multimedia']).optional(),
  purpose: z.enum(['produce', 'consult']).default('produce'),
}).superRefine((draft, ctx) => {
  if (draft.includeEpisodeScript && !['writer', 'script_engineer'].includes(draft.member)) {
    ctx.addIssue({ code: 'custom', path: ['includeEpisodeScript'], message: '只有编剧或脚本可以附带正式剧本，其他角色请移除 includeEpisodeScript' });
  }
});
export type Delegation = z.infer<typeof delegationSchema>;

export function delegationSceneScope(draft: Delegation, episodeScenes?: string[]) {
  const requested = draft.sceneScope;
  if (draft.includeEpisodeScript && requested) {
    const scenes = new Set(requested);
    if (!episodeScenes?.length || scenes.size !== requested.length || new Set(episodeScenes).size !== episodeScenes.length || scenes.size !== episodeScenes.length ||
        !episodeScenes.every(scene => scenes.has(scene))) {
      artifactFailure('INVALID_CONTRACT', '未覆盖本集全部场次。全稿任务请省略 sceneScope，局部任务请移除 includeEpisodeScript 并使用已锁定候选。', ['sceneScope']);
    }
    return episodeScenes;
  }
  return requested ?? episodeScenes ?? (draft.member === 'writer' ? [] : ['Scene 01']);
}
export const memberOutcomeSchema = z.object({
  status: handoffOutcomeSchema.shape.status,
  summary: z.string().trim().min(1),
  issues: z.unknown().optional(),
});
export type HandoffOutcome = z.infer<typeof handoffOutcomeSchema>;
export const handoffRecordSchema = z.strictObject({
  id: z.uuid(), projectId: z.string(), key: contentHashSchema, permissionHash: contentHashSchema,
  repair: repairAssignmentSchema.optional(), template: z.enum(['dialogue', 'suspense', 'multimedia']), bible: artifactRefSchema.optional(), envelope: handoffEnvelopeSchema, purpose: z.enum(['produce', 'consult']),
  state: z.enum(['running', 'completed', 'blocked', 'cancelled']),
  toolRounds: z.number().int().nonnegative(), softReminderIssued: z.boolean(),
  outputArtifacts: z.array(artifactRefSchema).max(30), outcome: handoffOutcomeSchema.optional(), updatedAt: z.number(),
}).superRefine((record, ctx) => {
  if (record.bible && record.bible.projectId !== record.projectId) ctx.addIssue({ code: 'custom', path: ['bible'], message: 'L1 不属于当前项目' });
  if (record.id !== record.envelope.taskId || record.projectId !== record.envelope.projectId) ctx.addIssue({ code: 'custom', path: ['envelope'], message: '任务记录与派工不一致' });
  if (record.state === 'completed' && record.outcome?.status !== 'DONE') ctx.addIssue({ code: 'custom', path: ['outcome'], message: '完成必须有 DONE 回执' });
});
export type HandoffRecord = z.infer<typeof handoffRecordSchema>;
export type ProductionTemplate = keyof typeof CREW_TEMPLATES;
export function templateFor(members: readonly string[]): ProductionTemplate {
  return members.includes('art_director') ? 'multimedia' : members.some(role => ['cinematographer', 'sound_designer'].includes(role)) ? 'suspense' : 'dialogue';
}
export const ROLE_INPUTS: Record<SpecialistCrewRole, readonly ArtifactRef['kind'][]> = {
  writer: ['project_bible', 'manuscript'], art_director: ['project_bible', 'manuscript', 'asset'],
  sound_designer: ['project_bible', 'manuscript', 'asset', 'audio_cue'],
  cinematographer: ['project_bible', 'manuscript', 'asset', 'audio_cue', 'storyboard', 'script_check'],
  script_engineer: ['project_bible', 'manuscript', 'asset', 'storyboard', 'audio_cue', 'script_candidate', 'script_check', 'qc_report'],
  qc_reviewer: ['manuscript', 'script_candidate', 'script_check', 'qc_report'],
};
export const ROLE_STAGE = { writer: 'INIT', art_director: 'MANUSCRIPT_SAVED', sound_designer: 'MANUSCRIPT_SAVED', cinematographer: 'ASSETS_READY', script_engineer: 'STORYBOARD_READY', qc_reviewer: 'SCRIPT_CHECKED' } as const;
export function missingPrerequisite(role: SpecialistCrewRole, refs: readonly ArtifactRef[], template: ProductionTemplate) {
  const required: ArtifactRef['kind'][] = role === 'writer' ? [] : ['manuscript'];
  if (['cinematographer', 'script_engineer'].includes(role)) {
    if (CREW_TEMPLATES[template].preparation.includes('sound_designer' as never)) required.push('audio_cue');
    if (template === 'multimedia') required.push('asset');
  }
  if (role === 'script_engineer' && CREW_TEMPLATES[template].needsStoryboard) required.push('storyboard');
  if (role === 'qc_reviewer') required.push('script_candidate', 'script_check');
  return required.filter(kind => !refs.some(ref => ref.kind === kind));
}
export function routeHandoff(outcome: HandoffOutcome) {
  if (outcome.status === 'DONE') return undefined;
  if (outcome.issues.some(issue => issue.path[0] === 'model')) return { role: 'director', action: 'check_model_response', issues: outcome.issues };
  if (outcome.issues.some(issue => issue.code === 'BUDGET_EXCEEDED')) return { role: 'director', action: 'owner_decision', issues: outcome.issues };
  if (outcome.status === 'BLOCKED_MISSING_CAPABILITY') return { role: 'director', action: 'resolve_capability', issues: outcome.issues };
  if (outcome.issues.some(issue => issue.code === 'EVIDENCE_MISSING' && issue.path[0] === 'playback')) {
    return { role: 'qc_reviewer', action: 'retest_playback', issues: outcome.issues };
  }
  const paths = outcome.issues.map(issue => issue.path.join('.')).join(' ');
  const role = /audio|sound|cue/i.test(paths) ? 'sound_designer' : /asset|image/i.test(paths) ? 'art_director'
    : /manuscript|dialogue/i.test(paths) ? 'writer' : /storyboard|camera|layout|anchor/i.test(paths) ? 'cinematographer'
    : outcome.targetRole === 'qc_reviewer' ? 'script_engineer' : 'director';
  return { role, action: 'repair_upstream', issues: outcome.issues };
}
