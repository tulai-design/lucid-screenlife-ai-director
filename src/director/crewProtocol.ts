import { z } from 'zod';

export const CREW_ROLES = ['director', 'writer', 'art_director', 'cinematographer', 'sound_designer', 'script_engineer', 'qc_reviewer'] as const;
export const SPECIALIST_CREW_ROLES = ['writer', 'art_director', 'cinematographer', 'sound_designer', 'script_engineer', 'qc_reviewer'] as const;
export const crewRoleSchema = z.enum(CREW_ROLES);
export const specialistCrewRoleSchema = z.enum(SPECIALIST_CREW_ROLES);
export type AgentRoleId = z.infer<typeof crewRoleSchema>;
export type SpecialistCrewRole = z.infer<typeof specialistCrewRoleSchema>;
export const CREW_SKILLS = ['crew-orchestration', 'skill-creator', 'screenlife-beats', 'chat-dialogue', 'asset-direction',
  'visual-continuity', 'screen-cinematography', 'sound-design-beats', 'jsonl-review', 'qc-pacing-audit'] as const;
export const crewSkillSchema = z.enum(CREW_SKILLS);
export type CrewSkillId = typeof CREW_SKILLS[number];
export const CREW_SKILL_SPECS = {
  'crew-orchestration': { name: '制片派工流水线', requiredTopics: ['题材编制', '阶段依赖', '两轮返工', '人工门禁'] },
  'skill-creator': { name: '创建技能', requiredTopics: ['查重', '保存', '分配', '技能不授予工具权限'] },
  'screenlife-beats': { name: '屏幕叙事（双轨版）', requiredTopics: ['Scene/Beat', '画面行为', '对白', '潜台词', '触发与节奏'] },
  'chat-dialogue': { name: '人物对白', requiredTopics: ['人物口吻', '称呼', '信息差', '时间线'] },
  'asset-direction': { name: '美术与资产规范', requiredTopics: ['画幅', '视觉基调', '用途与位置', '真实引用', '封面安全区'] },
  'visual-continuity': { name: '视觉连续性', requiredTopics: ['画面元素', '画幅', '焦点', '镜头复位', '素材一致性'] },
  'screen-cinematography': { name: '分镜与镜头调度', requiredTopics: ['舞台能力', '首帧布局', 'Beat 锚点', '画面调度', '字幕安全区'] },
  'sound-design-beats': { name: '听觉叙事与声画节拍', requiredTopics: ['真实音源', '触发事件', '毫秒偏移', '音量与淡变', '静默'] },
  'jsonl-review': { name: 'JSONL 编译与回放检查', requiredTopics: ['对白保真', '合法锚点', '行号', '状态闭环', '完整试跑凭证'] },
  'qc-pacing-audit': { name: '观众视角节奏审片', requiredTopics: ['阅读', '防眩晕', '防遮挡', '音画同步', '证据行号', 'PASS/REVISE', '亮点保留'] },
} as const satisfies Record<CrewSkillId, { name: string; requiredTopics: readonly string[] }>;

// Column order is CREW_ROLES. enabled / optional / denied are distinct policies.
type Permission = 'enabled' | 'optional' | 'denied';
type PermissionRow = readonly [Permission, Permission, Permission, Permission, Permission, Permission, Permission];
const E = 'enabled', O = 'optional', D = 'denied';
export const CREW_TOOL_MATRIX = {
  read_script:             [E, E, E, E, E, E, E],
  list_assets:             [E, E, E, E, E, E, E],
  inspect_stage:           [E, O, E, E, E, E, E],
  read_skill:              [E, E, E, E, E, E, E],
  test_scene:              [E, D, D, O, D, E, E],
  save_manuscript:         [E, E, D, D, D, D, D],
  save_asset:              [E, D, E, D, E, D, D],
  propose_manuscript:      [E, D, D, D, D, D, D],
  propose_script_edits:    [E, D, D, D, D, D, D],
  export_wav:              [E, D, D, D, D, D, D],
  export_mp4:              [E, D, D, D, D, D, D],
  prepare_episode_publication: [E, D, D, D, D, D, D],
  set_publication_artwork: [E, D, O, D, D, D, D],
  request_visual_approval: [E, D, D, D, D, D, D],
  estimate_media_cost:    [E, D, E, D, E, D, D],
  inspect_media_generation: [E, D, E, D, E, D, D],
  inspect_workspace:      [E, D, D, D, D, D, D],
  create_episode:         [E, D, D, D, D, D, D],
  read_episode:           [E, E, E, E, E, E, E],
  propose_project_bible:  [E, D, D, D, D, D, D],
  save_project_resource:  [E, D, D, D, D, D, D],
  search_project_resources:[E, E, E, E, E, E, E],
  update_workspace_info:  [E, D, D, D, D, D, D],
  delete_workspace_item:  [E, D, D, D, D, D, D],
  invite_member:          [E, D, D, D, D, D, D],
  delegate_to_member:     [E, D, D, D, D, D, D],
  configure_member:       [E, D, D, D, D, D, D],
  create_skill:           [E, D, D, D, D, D, D],
  web_search:             [O, O, O, D, O, D, D],
  generate_image:         [O, D, O, D, D, D, D],
  generate_speech:        [O, D, D, D, O, D, D],
  generate_media:         [O, D, O, D, O, D, D],
  manage_custom_voice:    [O, D, D, D, O, D, D],
  read_artifact:          [E, E, E, E, E, E, E],
  save_storyboard:        [D, D, D, E, D, D, D],
  save_audio_cue:         [D, D, D, D, E, D, D],
  submit_qc_report:       [D, D, D, D, D, D, E],
} as const satisfies Record<string, PermissionRow>;
export type CrewToolId = keyof typeof CREW_TOOL_MATRIX;
export const CREW_TOOL_IDS = Object.keys(CREW_TOOL_MATRIX) as CrewToolId[];
export const crewToolSchema = z.enum(CREW_TOOL_IDS as [CrewToolId, ...CrewToolId[]]);

export interface RolePreset {
  id: AgentRoleId;
  displayName: string;
  shortName: string;
  alwaysInGroup: boolean;
  recommendedModelTier: 'reasoning' | 'creative' | 'coding_fast' | 'multimodal';
  defaultResponsibilities: readonly string[];
  defaultConstraints: readonly string[];
  defaultTools: readonly CrewToolId[];
  allowedTools: readonly CrewToolId[];
  defaultSkills: readonly CrewSkillId[];
  portrait: { seed: string; color: string; colors: string[]; icon: 'clapperboard' | 'pen' | 'palette' | 'camera' | 'audio' | 'code' | 'check' };
}
const definitions: Omit<RolePreset, 'alwaysInGroup' | 'defaultTools' | 'allowedTools'>[] = [
  { id: 'director', shortName: '导演', displayName: '总导演', recommendedModelTier: 'reasoning',
    defaultResponsibilities: ['陪作者打磨故事和人物，按当前任务邀请必要成员', '维护跨集事实，整合工件并提交群主提案'],
    defaultConstraints: ['原稿定稿与最终应用必须由群主确认', '同一候选全稿试跑通过即可提案，审片提供建议'],
    defaultSkills: ['crew-orchestration', 'skill-creator'], portrait: { seed: 'Scene Director', color: '#3b7bff', colors: ['#7ba8ff', '#2558d8', '#9e8cff', '#3b7bff', '#d6e5ff'], icon: 'clapperboard' } },
  { id: 'writer', shortName: '编剧', displayName: '主笔编剧', recommendedModelTier: 'creative',
    defaultResponsibilities: ['设计场次、人物、信息差和戏剧目标', '按作者选择交付小说正文或 Scene/Beat 双轨原稿'],
    defaultConstraints: ['以画面微动作和对白共同表达情绪', '禁止写像素坐标和 JSONL 语法'],
    defaultSkills: ['screenlife-beats', 'chat-dialogue'], portrait: { seed: 'Dialogue Writer', color: '#9b5cff', colors: ['#c68bff', '#6d32e8', '#f07ad6', '#9b5cff', '#efe0ff'], icon: 'pen' } },
  { id: 'art_director', shortName: '美术', displayName: '美术与资产指导', recommendedModelTier: 'multimodal',
    defaultResponsibilities: ['统一视觉基调并准备真实图片素材', '标明画幅、素材用途与封面安全区'],
    defaultConstraints: ['不修改剧情', '素材必须来自已保存且可验证的引用'],
    defaultSkills: ['asset-direction', 'visual-continuity'], portrait: { seed: 'Art Director', color: '#ec4899', colors: ['#ff7eb6', '#c82474', '#ffa77c', '#ec4899', '#ffe0ef'], icon: 'palette' } },
  { id: 'cinematographer', shortName: '摄影', displayName: '摄影与动效指导', recommendedModelTier: 'reasoning',
    defaultResponsibilities: ['定义每场首帧构图和可见元素', '按 Beat 编排镜头、画面动作和字幕安全区'],
    defaultConstraints: ['先核对舞台能力和真实锚点', '不设计舞台不支持的特效'],
    defaultSkills: ['screen-cinematography', 'visual-continuity'], portrait: { seed: 'Cinematographer', color: '#18b8f2', colors: ['#6be3ff', '#0b86c9', '#8eb4ff', '#18b8f2', '#d8f6ff'], icon: 'camera' } },
  { id: 'sound_designer', shortName: '音效', displayName: '音效与音乐指导', recommendedModelTier: 'creative',
    defaultResponsibilities: ['按 Beat 编排声音触发、音量与静默', '优先使用内置声音与项目音频'],
    defaultConstraints: ['不得虚构音频 ID 或未实现的动态处理', '事件偏移以毫秒为单位，缺能力时返回阻塞'],
    defaultSkills: ['sound-design-beats'], portrait: { seed: 'Sound Designer', color: '#f97352', colors: ['#ffa470', '#d84a2a', '#ffd05a', '#f97352', '#ffe6dc'], icon: 'audio' } },
  { id: 'script_engineer', shortName: '脚本', displayName: '技术脚本师', recommendedModelTier: 'coding_fast',
    defaultResponsibilities: ['把锁定原稿、分镜和声音表编译为 JSONL', '修复运行错误并交付完整试跑凭证'],
    defaultConstraints: ['不改核心对白、不添加冗余字幕', '禁止把未试跑的候选声明为完成'],
    defaultSkills: ['jsonl-review'], portrait: { seed: 'Script Engineer', color: '#f5a623', colors: ['#ffd25a', '#cc7a08', '#ff9a76', '#f5a623', '#fff0cf'], icon: 'code' } },
  { id: 'qc_reviewer', shortName: '审片', displayName: '审片与节奏监制', recommendedModelTier: 'reasoning',
    defaultResponsibilities: ['盲审候选的阅读、镜头、遮挡和音画同步', '输出有证据的 PASS/REVISE 与保留项'],
    defaultConstraints: ['只为指定候选提交审片结论，不提交修改提案', '不接收编译者辩解，未测得不等于通过'],
    defaultSkills: ['qc-pacing-audit'], portrait: { seed: 'QC Reviewer', color: '#12d3a8', colors: ['#5af2d0', '#069a7b', '#79c8ff', '#12d3a8', '#d5fbf2'], icon: 'check' } },
];
export const ROLE_PRESETS = definitions.reduce((roles, role) => {
  const column = CREW_ROLES.indexOf(role.id);
  roles[role.id] = { ...role, alwaysInGroup: role.id === 'director',
    defaultTools: CREW_TOOL_IDS.filter(tool => CREW_TOOL_MATRIX[tool][column] === E),
    allowedTools: CREW_TOOL_IDS.filter(tool => CREW_TOOL_MATRIX[tool][column] !== D),
  };
  return roles;
}, {} as Record<AgentRoleId, RolePreset>);

export const CREW_TEMPLATES = {
  dialogue: { name: '纯对话短片', members: ['writer', 'script_engineer', 'qc_reviewer'], preparation: [], needsStoryboard: false },
  suspense: { name: '情感与悬疑', members: ['writer', 'cinematographer', 'sound_designer', 'script_engineer', 'qc_reviewer'], preparation: ['sound_designer'], needsStoryboard: true },
  multimedia: { name: '多媒体短片', members: SPECIALIST_CREW_ROLES, preparation: ['art_director', 'sound_designer'], needsStoryboard: true },
} as const;

export function crewRoleConfigSchema(role: AgentRoleId) {
  return z.strictObject({
    profileId: z.string().min(1).max(120).optional(),
    responsibilities: z.string().max(1500).optional(), constraints: z.string().max(1500).optional(),
    toolIds: z.array(crewToolSchema).max(CREW_TOOL_IDS.length).refine(ids => new Set(ids).size === ids.length && ids.every(id => ROLE_PRESETS[role].allowedTools.includes(id)), '含重复或越权工具'),
    skillIds: z.array(z.string().min(1).max(100)).max(30).refine(ids => new Set(ids).size === ids.length, '技能重复'),
  });
}

export const MODEL_TIER_LABELS = { reasoning: '强推理', creative: '创意与写作', coding_fast: '代码与低延迟', multimodal: '多模态' } as const;
