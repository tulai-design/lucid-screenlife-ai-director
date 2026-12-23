import { ROLE_PRESETS } from './crewProtocol.ts';
import type { StudioRole } from './agentProtocol';

export interface DirectorSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
}

export const MAX_LOCAL_SKILLS = 20;
export const MAX_SKILL_TEXT = 12000;
export const LOCAL_SKILL_ID = /^local:[a-f0-9-]{36}$/;

export const DIRECTOR_TOOLS = {
  estimate_media_cost: { name: '估算媒体费用', description: '按模型、时长、参考素材估算 APIMart 费用。', group: 'project' },
  inspect_media_generation: { name: '查询媒体生成能力', description: '查看此角色的实际生成权限、连接状态、模型和调用参数。', group: 'project' },
  request_visual_approval: { name: '送审关键图片', description: '将关键道具或封面交给群主确认。', group: 'project' },
  read_artifact: { name: '读取制作工件', description: '按 ID 和版本读取本项目任意剧集的制作工件和历史版本。', group: 'project' },
  save_storyboard: { name: '保存分镜表', description: '保存首帧布局与逐 Beat 分镜。', group: 'project' },
  save_audio_cue: { name: '保存声音表', description: '保存合法音源和事件节拍。', group: 'project' },
  submit_qc_report: { name: '提交审片报告', description: '保存针对同一候选与凭证的审片结论。', group: 'project' },
  read_script: { name: '读取剧本', description: '按原始行号读取当前 JSONL。', group: 'project' },
  list_assets: { name: '查看素材引用', description: '列出本轮引用，或按名称查询项目素材库。', group: 'project' },
  inspect_stage: { name: '查询舞台能力', description: '查询舞台的能力分组、动作、锚点和指令。', group: 'project' },
  test_scene: { name: '试跑场次', description: '在独立浏览器舞台试跑当前剧本或修改草案，返回错误行号。', group: 'project' },
  export_wav: { name: '导出本集 WAV', description: '按已保存的时间轴交付原声混音，保留原有配音和停顿。', group: 'project' },
  export_mp4: { name: '导出本集 MP4', description: '用已保存的本集剧本提交导出，在群聊查看进度和下载成片。', group: 'project' },
  prepare_episode_publication: { name: '准备发布剧集', description: '用已保存 JSONL 生成发布入口，群主可设置标题和封面并确认公开回放。无需原稿、审片或 MP4。', group: 'project' },
  propose_script_edits: { name: '提交剧本提案', description: '将完整候选稿或局部 JSONL 修改交给群主审阅。', group: 'project' },
  save_manuscript: { name: '保存项目原稿', description: '把完整原稿保存到当前项目，供群主在剧集页选稿。', group: 'project' },
  save_asset: { name: '保存素材工件', description: '将已存在的项目素材登记为本次制作的媒体工件，返回可交接的素材引用。', group: 'project' },
  propose_manuscript: { name: '建议本集定稿', description: '推荐一份已保存的原稿，由群主在群聊确认。', group: 'project' },
  inspect_workspace: { name: '查看项目与成员配置', description: '查询当前项目的剧集、成员职责、工具权限和可用技能。', group: 'project' },
  create_episode: { name: '新建剧集', description: '在当前项目下一集创建空白剧本和创作群聊。群主明确要求时使用，成功后返回实际集号。', group: 'project' },
  read_episode: { name: '查询剧集', description: '按集号查看当前项目内的制作进度、已确认原稿、正式剧本或发布准备情况。可按场次或分页读取正文。', group: 'project' },
  propose_project_bible: { name: '提议更新全剧设定', description: '提交人物关系、时间线、伏笔和固定道具等全剧设定的完整更新提案，由群主确认。', group: 'project' },
  save_project_resource: { name: '保存项目资料', description: '按群主要求保存项目参考链接或创作笔记。链接只保存来源和摘要，不请求网页。', group: 'project' },
  search_project_resources: { name: '查找项目资料', description: '按关键词查全项目原稿、分镜、声音、素材、剧本、审片和笔记。省略关键词列出目录，返回集号和 read_artifact 可用的 ID 与版本。', group: 'project' },
  update_workspace_info: { name: '修改项目或剧集信息', description: '修改当前项目或指定剧集的标题、简介。', group: 'project' },
  set_publication_artwork: { name: '设置发布封面和图片标题', description: '为指定剧集选择素材库图片及封面裁剪，保存到发布草稿。', group: 'project' },
  delete_workspace_item: { name: '提议删除项目或剧集', description: '在群聊提交本地项目或剧集删除提案，由群主确认。', group: 'project' },
  invite_member: { name: '邀请成员', description: '按需邀请专业制作成员进入群聊。', group: 'team' },
  delegate_to_member: { name: '成员派工', description: '让指定成员用自己的模型交付草案。', group: 'team' },
  configure_member: { name: '配置群聊成员职责与权限', description: '为本群专业成员增减工具与技能，或调整职责与约束。', group: 'team' },
  create_skill: { name: '保存自定义技能', description: '将技能名称、描述和 Markdown 正文保存到浏览器技能库。', group: 'team' },
  web_search: { name: '网页搜索', description: '查找公开网页，返回标题、摘要和来源。', group: 'service' },
  generate_image: { name: '生成图片', description: '生成一张图片并保存到当前项目的素材库。', group: 'service' },
  generate_speech: { name: 'Fish Audio 语音合成', description: '按角色音色配音，或单独制作旁白、广播和短语音。', group: 'service' },
  generate_media: { name: '生成音频与视频', description: 'APIMart · Suno、Seed Audio、HappyWan、MiniMax-H3、Seedance 2.5。', group: 'service' },
  manage_custom_voice: { name: '管理自定义声音', description: '注册和查询 Seed Audio 声音，复用 APIMart 配置。', group: 'project' },
} as const satisfies Record<string, { name: string; description: string; group: string }>;

export type DirectorToolId = keyof typeof DIRECTOR_TOOLS;
export const TOOL_IDS = Object.keys(DIRECTOR_TOOLS) as DirectorToolId[];
export const SEARCH_SERVICES = ['tavily', 'firecrawl', 'searxng', 'brave'] as const;
export type SearchService = (typeof SEARCH_SERVICES)[number];
export const SEARCH_NAMES: Record<SearchService, string> = { tavily: 'Tavily', firecrawl: 'Firecrawl', searxng: 'SearXNG', brave: 'Brave Search' };
export const IMAGE_MODELS = {
  'gpt-image-2.6-ext': 'GPT-Image-2.6 Ext',
  'gpt-image-2.5-ext': 'GPT-Image-2.5 Ext',
} as const;
export const IMAGE_SIZES = ['auto', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9'] as const;
export const IMAGE_VERSIONS = ['flare', 'sunburst'] as const;
export const IMAGE_RESOLUTIONS = ['1K', '2K', '4K'] as const;
export interface ImageOptions {
  model: keyof typeof IMAGE_MODELS;
  version: (typeof IMAGE_VERSIONS)[number];
  resolution: (typeof IMAGE_RESOLUTIONS)[number];
}

export const DEFAULT_IMAGE_OPTIONS: ImageOptions = { model: 'gpt-image-2.6-ext', version: 'flare', resolution: '1K' };

export interface AgentTiming {
  modelIdleSeconds: number;
  memberMaxMinutes: number;
  roundMaxMinutes: number;
}

export const DEFAULT_AGENT_TIMING: Readonly<AgentTiming> = {
  modelIdleSeconds: 180,
  memberMaxMinutes: 20,
  roundMaxMinutes: 45,
};

export const AGENT_TIMING_RANGES = {
  modelIdleSeconds: { min: 15, max: 300 },
  memberMaxMinutes: { min: 1, max: 240 },
  roundMaxMinutes: { min: 1, max: 240 },
} satisfies Record<keyof AgentTiming, { min: number; max: number }>;

export function isAgentTiming(value: unknown): value is AgentTiming {
  if (!value || typeof value !== 'object') return false;
  return (Object.keys(AGENT_TIMING_RANGES) as (keyof AgentTiming)[]).every(key => {
    const candidate = (value as Partial<AgentTiming>)[key];
    const { min, max } = AGENT_TIMING_RANGES[key];
    return typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= min && candidate <= max;
  });
}

export interface ToolSettings {
  tulaiMedia?: readonly import('./tulaiMedia.ts').Generation[];
  fish?: { configured: boolean; hasKey: boolean; environment: boolean };
  disabled: DirectorToolId[];
  searchService: SearchService;
  search: Record<SearchService, { configured: boolean; hasKey: boolean; baseUrl: string }>;
  image: ImageOptions & { configured: boolean; hasKey: boolean; baseUrl: string };
  agentTiming?: AgentTiming;
}

export type ToolSettingChange =
  | { type: 'fish-config'; apiKey: string; clearKey?: boolean }
  | { type: 'toggle'; tool: DirectorToolId; enabled: boolean }
  | { type: 'search-service'; service: SearchService }
  | { type: 'search-config'; service: SearchService; apiKey: string; clearKey?: boolean; baseUrl?: string }
  | { type: 'image-config'; apiKey: string; clearKey?: boolean; baseUrl: string; options: ImageOptions }
  | { type: 'agent-timing'; timing: AgentTiming };

export function isDirectorTool(value: unknown): value is DirectorToolId {
  return TOOL_IDS.some(id => id === value);
}

export function isSearchService(value: unknown): value is SearchService {
  return SEARCH_SERVICES.some(service => service === value);
}

export function isImageOptions(value: unknown): value is ImageOptions {
  if (!value || typeof value !== 'object') return false;
  const { model, version, resolution } = value as ImageOptions;
  return Object.prototype.hasOwnProperty.call(IMAGE_MODELS, model) && IMAGE_VERSIONS.includes(version) && IMAGE_RESOLUTIONS.includes(resolution);
}

export function toolsForRole(role: StudioRole) {
  return TOOL_IDS.filter(id => ROLE_PRESETS[role]?.allowedTools.includes(id));
}

export const PROJECT_READ_TOOLS: readonly DirectorToolId[] = ['read_artifact', 'read_episode', 'read_script', 'search_project_resources', 'list_assets'];

export function selectedRoleTools(role: StudioRole, selected?: readonly DirectorToolId[]) {
  return toolsForRole(role).filter(id => selected ? PROJECT_READ_TOOLS.includes(id) || selected.includes(id) : ROLE_PRESETS[role].defaultTools.includes(id));
}

export function selectedRoleSkills(role: StudioRole, selected?: string[]) {
  return selected ?? [...ROLE_PRESETS[role].defaultSkills];
}

export function connectionReady(settings: ToolSettings | undefined, tool: DirectorToolId) {
  if (tool === 'web_search') return Boolean(settings?.search[settings.searchService].configured);
  if (tool === 'generate_speech') return Boolean(settings?.fish?.configured);
  if (tool === 'generate_image' || tool === 'generate_media' || tool === 'manage_custom_voice') return Boolean(settings?.image.configured);
  return true;
}
