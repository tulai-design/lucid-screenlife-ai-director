import { CREW_SKILLS } from './crewProtocol.ts';
import { textSchema, uuidSchema, type ContractIssue } from './productionContract.ts';
import type { ArtifactRef } from './artifactProtocol.ts';
import { z } from 'zod';
import { visualRequestSchema, type VisualRequest } from './visualApproval.ts';
import { mediaQuoteToolSchema, type MediaQuoteRequest } from './mediaQuoteTool.ts';
import type { GeneratedImage } from './agentProtocol.ts';
import { isArtifactTool, parseArtifactCommand, type ArtifactCommand } from './artifactTools.ts';
import { artifactFailure } from './artifactValidation.ts';
import { isSeriesTool, seriesCommands, type SeriesCommand } from './seriesWorkspace.ts';
import { DEFAULT_COVER_CROP, isArtworkRef, isCoverCrop, isPublicationTitleFont, MAX_COVER_ZOOM, PUBLICATION_TITLE_FONTS, type PublicationArtwork } from '../portfolio/publicationArtwork.ts';
import { EPISODE_SUMMARY_LIMIT, EPISODE_TITLE_LIMIT, ROLE_INSTRUCTION_LIMIT, SPECIALIST_ROLES, STUDIO_ROLES, isSpecialistRole, type RoleConfig, type SpecialistRole } from './agentProtocol.ts';
import { DIRECTOR_TOOLS, LOCAL_SKILL_ID, MAX_LOCAL_SKILLS, MAX_SKILL_TEXT, TOOL_IDS, isDirectorTool, toolsForRole, type DirectorSkill, type DirectorToolId } from './capabilities.ts';

export type WorkspaceTarget = { scope: 'project' } | { scope: 'episode'; episodeNumber?: number };
const saveAssetSchema = z.strictObject({ source: textSchema(300), purpose: textSchema(1000), idempotencyKey: uuidSchema });
// This timer ends when the author decides. Provider polling has its own deadline.
export const MEDIA_APPROVAL_MS = 2 * 60_000;
export type MediaCharge = {
  name: 'confirm_media_charge'; kind: 'image' | 'sound' | 'music' | 'video'; model: string;
  provider: string; params: string; quote: string; hash: string;
};
export type WorkspaceCommand = ArtifactCommand | SeriesCommand | MediaCharge
  | { name: 'read_media_reference'; data: import('./mediaReferences').MediaReferenceRead; purpose: 'generate_media' | 'manage_custom_voice' }
  | { name: 'media_operation'; operation: import('./mediaGeneration').MediaOperation }
  | { name: 'persist_generated_media'; media: import('./mediaGeneration').GeneratedMedia; toolId?: string }
  | { name: 'estimate_media_cost'; data: MediaQuoteRequest }
  | { name: 'save_asset'; data: z.infer<typeof saveAssetSchema>; sourceArtifact?: ArtifactRef }
  | { name: 'request_visual_approval'; data: VisualRequest }
  | { name:'provider_operation'; operation:import('./recoveryProtocol').ProviderOperation }
  | { name: 'begin_handoff'; record: import('./handoffProtocol').HandoffRecord }
  | { name: 'checkpoint_handoff'; toolRounds: number; outcome?: import('./handoffProtocol').HandoffOutcome; archive?: { text: string; tools: unknown[]; thoughts: unknown[] } }
  | { name: 'persist_generated_image'; image: GeneratedImage; taskId: string; toolId?: string }
  | { name: 'inspect_workspace' }
  | { name: 'set_publication_artwork'; target: Extract<WorkspaceTarget, { scope: 'episode' }>; artwork: PublicationArtwork }
  | { name: 'update_workspace_info'; target: WorkspaceTarget; title?: string; summary?: string }
  | { name: 'delete_workspace_item'; target: WorkspaceTarget }
  | { name: 'configure_member'; member: SpecialistRole; addTools?: DirectorToolId[]; removeTools?: DirectorToolId[];
      addSkills?: string[]; removeSkills?: string[]; duties?: string; constraints?: string }
  | { name: 'create_skill'; skill: Omit<DirectorSkill, 'id'> };

export type WorkspaceResult = { detail: string; output: Record<string, unknown>; configured?: {
  role: Omit<RoleConfig, 'profileId'>; skills: DirectorSkill[];
} } | { error: string; issues?: ContractIssue[] };

export type WorkspaceDeletion = {
  id: string;
  projectId: string;
  episodeId?: string;
  label: string;
  status: 'pending' | 'declined';
};

export function isLocalProject(id: string) {
  return id === 'draft' || id.startsWith('local-');
}

const targetFields = {
  scope: { type: 'string', enum: ['project', 'episode'] },
  episodeNumber: { type: 'integer', minimum: 1, description: '指定集号。scope 为 episode 时，省略表示聊天所属剧集。' },
};
const stringField = (maxLength: number) => ({ type: 'string', maxLength });
const specialistToolIds = [...new Set(SPECIALIST_ROLES.flatMap(toolsForRole))];
const toolList = { type: 'array', uniqueItems: true, items: { type: 'string', enum: specialistToolIds } };
const specialistToolLimits = SPECIALIST_ROLES.map(role => `${role}: ${toolsForRole(role).join(', ')}`).join('\n');
const skillList = { type: 'array', uniqueItems: true, items: { type: 'string' } };

const BASE_WORKSPACE_TOOLS = [
  { name: 'inspect_workspace', description: '读取当前项目、剧集、群聊角色配置及技能目录。用返回的集号、角色和技能 ID 配置或修改。', properties: {} },
  { name: 'update_workspace_info', description: '修改标题或简介。至少提供一项。省略的字段沿用当前值，空简介可清除简介。', required: ['scope'],
    properties: { ...targetFields, title: stringField(EPISODE_TITLE_LIMIT), summary: stringField(EPISODE_SUMMARY_LIMIT) } },
  { name: 'set_publication_artwork', description: '设置指定剧集的发布封面、图片标题和文字标题字体。用 list_assets 或生成图片返回的真实图片引用。群主可在发布窗口预览并确认。省略字段代表沿用，图片字段传 null 可清除。',
    properties: {
      episodeNumber: targetFields.episodeNumber,
      cover: { type: ['string', 'null'], description: '项目图片引用。支持 asset:UUID 和清单里的内置图片路径。' },
      titleImage: { type: ['string', 'null'], description: '作为剧集标题显示的图片引用。建议使用透明背景。' },
      titleFont: { type: 'string', enum: Object.keys(PUBLICATION_TITLE_FONTS), description: '文字标题字体。sans 黑体，serif 宋体，mono 等宽。' },
      crop: { type: 'object', additionalProperties: false, required: ['x', 'y', 'zoom'],
        description: '提供封面时可选。x/y 为 0 到 1 的裁剪位置，0.5 居中。zoom 为 1 到 3。',
        properties: { x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 },
          zoom: { type: 'number', minimum: 1, maximum: MAX_COVER_ZOOM } } },
    } },
  { name: 'delete_workspace_item', description: '仅在群主要求删除时提交确认卡。可删除当前本地项目或本项目的指定剧集。提交卡片后请等待群主确认。', required: ['scope'], properties: targetFields },
  { name: 'configure_member', description: '按增量修改本群中指定角色的工具、技能、职责或约束。先用 inspect_workspace 查询目标成员的权限。空职责或约束可清除本群自定义文本。',
    required: ['member'], properties: { member: { type: 'string', enum: SPECIALIST_ROLES },
      addTools: { ...toolList, description: `仅填写目标成员自己的 availableToolIds。各角色权限上限如下：\n${specialistToolLimits}` },
      removeTools: { ...toolList, description: '仅填写目标成员当前 toolIds 中要移除的工具。' },
      addSkills: skillList, removeSkills: skillList,
      duties: stringField(ROLE_INSTRUCTION_LIMIT), constraints: stringField(ROLE_INSTRUCTION_LIMIT) } },
  { name: 'create_skill', description: '创建一条浏览器技能库记录，返回技能 ID。正文使用 Markdown。', required: ['name', 'description', 'instructions'],
    properties: { name: stringField(64), description: stringField(240), instructions: stringField(MAX_SKILL_TEXT) } },
].map(({ name, description, required, properties }) => ({
  type: 'function', function: { name, description, parameters: { type: 'object', additionalProperties: false, properties, required } },
}));

export const WORKSPACE_TOOLS = [...BASE_WORKSPACE_TOOLS, ...Object.entries(seriesCommands).map(([name, schema]) => ({
  type: 'function', function: { name, description: DIRECTOR_TOOLS[name as keyof typeof seriesCommands].description,
    parameters: z.toJSONSchema(schema, { target: 'draft-07' }) },
})), { type: 'function', function: {
  name: 'request_visual_approval', description: '送审关键图片。target 使用真实素材工件引用，提供用途、构图和 Scene/Beat。封面 beats 可为空。非关键图无需送审。成功后等待群主决定；重做后 replaces 指向被拒绝的审批 ID。',
  parameters: z.toJSONSchema(visualRequestSchema, { target: 'draft-07' }),
} }, { type: 'function', function: {
  name: 'save_asset', description: '将已有文件登记为本次派工的 asset 工件。本次生成的媒体已自动登记，直接使用其引用。source 用 list_assets 给出的 asset:UUID 或 ./assets/...，或 inspect_stage 音效目录的真实文件路径。仅可登记当前项目的真实素材。purpose 写明用途，idempotencyKey 用 UUID，重试复用同一个。返回可交接的 artifact 和可播放的 ref。禁止虚构源文件。',
  parameters: z.toJSONSchema(saveAssetSchema, { target: 'draft-07' }),
} }, { type: 'function', function: {
  name: 'estimate_media_cost', description: '估算 APIMart 音乐、声音设计或视频素材费用，不发起生成。使用群主提供的黄金价截图；视频须包含全部参考视频时长和参考图片数量。未知时长必须留空，不可填 0 冒充已知。Seed Audio 时长是计划值而非输出限制。返回 credits、美元参考值、分项和未知原因。',
  parameters: z.toJSONSchema(mediaQuoteToolSchema, { target: 'draft-07' }),
} }];

export function isWorkspaceTool(name: string): name is WorkspaceCommand['name'] {
  return isArtifactTool(name) || WORKSPACE_TOOLS.some(tool => tool.function.name === name);
}

export function parseWorkspaceCommand(name: WorkspaceCommand['name'], value: unknown, disabledTools: readonly DirectorToolId[] = []): WorkspaceCommand {
  if (name === 'save_asset') return { name, data: saveAssetSchema.parse(value) };
  if (name === 'estimate_media_cost') return { name, data: mediaQuoteToolSchema.parse(value).request };
  if (name === 'request_visual_approval') return { name, data: visualRequestSchema.parse(value) };
  if (isArtifactTool(name)) return parseArtifactCommand(name, value);
  if (isSeriesTool(name)) return { name, data: seriesCommands[name].parse(value) } as SeriesCommand;
  if (name === 'confirm_media_charge' || name === 'read_media_reference' || name === 'provider_operation' || name === 'persist_generated_image' || name === 'media_operation' || name === 'persist_generated_media' || name === 'begin_handoff' || name === 'checkpoint_handoff') throw new Error('内部持久化操作不能由模型直接调用');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('工作区工具参数无效');
  const args = value as Record<string, unknown>;
  const schema = WORKSPACE_TOOLS.find(tool => tool.function.name === name)!.function.parameters;
  if (Object.keys(args).some(key => !Object.prototype.hasOwnProperty.call(schema.properties, key))) throw new Error('工作区工具包含未知参数');
  function text(key: string, limit: number, required = false) {
    const input = args[key];
    if (input === undefined && !required) return undefined;
    if (typeof input !== 'string' || input.trim().length > limit || required && !input.trim()) throw new Error(`字段 ${key} 无效`);
    return input.trim();
  }
  function list<T extends string>(key: string, check: (item: unknown, index: number) => item is T, limit: number) {
    const input = args[key];
    if (input === undefined) return undefined;
    if (!Array.isArray(input) || input.length > limit) artifactFailure('INVALID_CONTRACT', `需要提供 ID 数组，最多 ${limit} 项`, [key]);
    const values = new Set<T>();
    for (const [index, item] of input.entries()) {
      if (!check(item, index)) artifactFailure('INVALID_CONTRACT', '未知 ID，请使用工作区返回的 ID', [key, index]);
      values.add(item);
    }
    return [...values];
  }

  if (name === 'inspect_workspace') return { name };
  if (name === 'create_skill') return { name, skill: {
    name: text('name', 64, true)!, description: text('description', 240, true)!, instructions: text('instructions', MAX_SKILL_TEXT, true)!,
  } };
  if (name === 'configure_member') {
    const member = args.member;
    if (!isSpecialistRole(member)) throw new Error('请选择有效的专业制作角色');
    const allowedTools = toolsForRole(member);
    const roleLabel = STUDIO_ROLES[member].name;
    function roleTools(key: 'addTools' | 'removeTools') {
      return list(key, (id, index): id is DirectorToolId => {
        if (!isDirectorTool(id)) return false;
        if (!allowedTools.includes(id)) {
          const next = id === 'propose_manuscript'
            ? '编剧保存原稿，由导演提交定稿建议，再由群主确认。'
            : '请查询 inspect_workspace，使用目标成员的工具列表。';
          artifactFailure('PERMISSION_DENIED', `${roleLabel}无权使用 ${id}。${next}`, [key, index]);
        }
        if (key === 'addTools' && disabledTools.includes(id)) {
          artifactFailure('PERMISSION_DENIED', `${id} 已全局停用，请由群主在工具设置中启用。`, [key, index]);
        }
        return true;
      }, TOOL_IDS.length);
    }
    const skillId = (id: unknown): id is string => typeof id === 'string' && (LOCAL_SKILL_ID.test(id) || CREW_SKILLS.some(skill => skill === id));
    const addTools = roleTools('addTools');
    const removeTools = roleTools('removeTools');
    const addSkills = list('addSkills', skillId, MAX_LOCAL_SKILLS + CREW_SKILLS.length);
    const removeSkills = list('removeSkills', skillId, MAX_LOCAL_SKILLS + CREW_SKILLS.length);
    const duties = text('duties', ROLE_INSTRUCTION_LIMIT);
    const constraints = text('constraints', ROLE_INSTRUCTION_LIMIT);
    if (duties === undefined && constraints === undefined && ![addTools, removeTools, addSkills, removeSkills].some(items => items?.length)) {
      throw new Error('请提供至少一项成员配置改动');
    }
    if (addTools?.some(id => removeTools?.includes(id)) || addSkills?.some(id => removeSkills?.includes(id))) throw new Error('同一个 ID 不能同时新增和移除');
    return { name, member, addTools, removeTools, addSkills, removeSkills, duties, constraints };
  }

  if (name === 'set_publication_artwork') {
    const { episodeNumber, cover, titleImage, titleFont, crop } = args;
    if (episodeNumber !== undefined && (typeof episodeNumber !== 'number' || !Number.isSafeInteger(episodeNumber) || episodeNumber < 1)) {
      throw new Error('请选择有效剧集');
    }
    if (cover === undefined && titleImage === undefined && titleFont === undefined || (cover != null && !isArtworkRef(cover)) ||
      (titleImage != null && !isArtworkRef(titleImage)) || (titleFont !== undefined && !isPublicationTitleFont(titleFont)) ||
      (crop !== undefined && (!isArtworkRef(cover) || !isCoverCrop(crop)))) {
      throw new Error('请选择有效的封面、标题字体、图片标题或裁剪参数');
    }
    const artwork: PublicationArtwork = {};
    if (cover !== undefined) artwork.cover = cover === null ? null : { ref: cover, crop: isCoverCrop(crop) ? crop : DEFAULT_COVER_CROP };
    if (titleImage !== undefined) artwork.titleImage = titleImage;
    if (isPublicationTitleFont(titleFont)) artwork.titleFont = titleFont;
    return { name, target: { scope: 'episode', episodeNumber }, artwork };
  }

  const { scope, episodeNumber } = args;
  if (scope !== 'project' && scope !== 'episode' ||
    episodeNumber !== undefined && (scope !== 'episode' || typeof episodeNumber !== 'number' || !Number.isSafeInteger(episodeNumber) || episodeNumber < 1)) {
    throw new Error('请选择当前项目或有效剧集');
  }
  const target: WorkspaceTarget = scope === 'project' ? { scope } : { scope, episodeNumber };
  if (name === 'delete_workspace_item') return { name, target };
  const title = text('title', EPISODE_TITLE_LIMIT);
  const summary = text('summary', EPISODE_SUMMARY_LIMIT);
  if (title === '' || title === undefined && summary === undefined) throw new Error('请填写非空标题或提供简介');
  return { name, target, title, summary };
}

export function workspaceToolLabel(name: WorkspaceCommand['name']) {
  if (name === 'confirm_media_charge') return '确认媒体生成费用';
  if (name === 'read_media_reference') return '读取生成参考素材';
  return name === 'media_operation' ? '记录媒体任务' : name === 'persist_generated_media' ? '保存生成媒体' : name === 'provider_operation' ? '保存供应商任务' : name === 'persist_generated_image' ? '保存生成图片' : name === 'begin_handoff' || name === 'checkpoint_handoff' ? '保存派工状态' : DIRECTOR_TOOLS[name].name;
}
