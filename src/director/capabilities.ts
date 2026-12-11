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

export const BUILTIN_SKILLS: readonly DirectorSkill[] = [
  {
    id: 'screenlife-beats', name: '屏幕叙事', description: '用窗口、光标和通知安排观众看到信息的顺序。',
    instructions: '为每场确立一个观众问题。用窗口焦点、消息预览、正在输入和光标停顿逐步揭示信息。给关键界面变化留出可读时间。只有屏幕上的动作无法表达时才使用字幕。标出每场的可见转折和将注意力交给下一场的动作。',
  },
  {
    id: 'chat-dialogue', name: '聊天对白', description: '为不同人物写出符合关系和场景的聊天消息。',
    instructions: '先确定每个人对话前的目标、已知信息和不愿直说的事。用消息长短、标点和反应时间区分角色。把需要读完才发生反应的文本拆成独立消息。标注发送方和消息顺序，检查前后称呼与时间线一致。',
  },
  {
    id: 'visual-continuity', name: '视觉连续性', description: '让镜头、画幅和素材在同一条时间线上保持一致。',
    instructions: '先确认画幅、关键文字的可读范围和可用素材。按场次列出焦点窗口、需要保持的位置和素材用途。建议局部推近前标出目标，指出镜头复位时机。使用当前项目返回的原始素材引用。外部网页与已保存素材分别标明。',
  },
  {
    id: 'jsonl-review', name: 'JSONL 回放检查', description: '按照可见状态和原始行号检查导演剧本。',
    instructions: '检查窗口打开或登录是否先于点击、输入和镜头聚焦，检查鼠标锚点是否存在于该状态。按时间顺序验证字幕停留、打字速度和转场。对原始行号给出最小改动建议，保留用户未要求修改的场次。',
  },
  {
    id: 'skill-creator', name: '创建技能', description: '把可复用的创作流程写成应用内的自定义技能。',
    instructions: '先用 inspect_workspace 查找同类技能。为一个明确的复用场景起名，描述何时使用、需要哪些输入、交付什么，以及必须检查的结果。只保留会影响执行的步骤与约束。把正文写成简洁的 Markdown，用 create_skill 保存。需要装配给成员时，用保存回执中的技能 ID 调用 configure_member。技能正文不授予任何工具权限。',
  },
];

export const DIRECTOR_TOOLS = {
  read_script: { name: '读取剧本', description: '按原始行号读取当前 JSONL。', group: 'project' },
  list_assets: { name: '查看素材引用', description: '列出本轮引用，或按名称查询项目素材库。', group: 'project' },
  inspect_stage: { name: '查询舞台能力', description: '查询已接入的软件、动作和 JSONL 锚点。', group: 'project' },
  test_scene: { name: '试跑场次', description: '在独立浏览器舞台试跑当前剧本或修改草案，返回错误行号。', group: 'project' },
  export_mp4: { name: '导出本集 MP4', description: '用已保存的本集剧本提交导出，在群聊查看进度和下载成片。', group: 'project', directorOnly: true },
  propose_script_edits: { name: '提交剧本提案', description: '将完整候选稿或局部 JSONL 修改交给群主审阅。', group: 'project', directorOnly: true },
  save_manuscript: { name: '保存项目原稿', description: '把完整原稿保存到当前项目，供群主在剧集页选稿。', group: 'project', roles: ['director', 'writer'] },
  propose_manuscript: { name: '建议本集定稿', description: '推荐一份已保存的原稿，由群主在群聊确认。', group: 'project', directorOnly: true },
  inspect_workspace: { name: '查看项目与成员配置', description: '查询当前项目的剧集、成员职责、工具权限和可用技能。', group: 'project', directorOnly: true },
  update_workspace_info: { name: '修改项目或剧集信息', description: '修改当前项目或指定剧集的标题、简介。', group: 'project', directorOnly: true },
  set_publication_artwork: { name: '设置发布封面和图片标题', description: '为指定剧集选择素材库图片及封面裁剪，保存到发布草稿。', group: 'project', directorOnly: true },
  delete_workspace_item: { name: '提议删除项目或剧集', description: '在群聊提交本地项目或剧集删除提案，由群主确认。', group: 'project', directorOnly: true },
  invite_member: { name: '邀请成员', description: '邀请编剧、视觉或脚本进入群聊。', group: 'team', directorOnly: true },
  delegate_to_member: { name: '成员派工', description: '让指定成员用自己的模型交付草案。', group: 'team', directorOnly: true },
  configure_member: { name: '配置群聊成员职责与权限', description: '为当前群聊的编剧、视觉或脚本增减工具和技能，或调整职责与约束。', group: 'team', directorOnly: true },
  create_skill: { name: '保存自定义技能', description: '将技能名称、描述和 Markdown 正文保存到浏览器技能库。', group: 'team', directorOnly: true },
  web_search: { name: '网页搜索', description: '查找公开网页，返回标题、摘要和来源。', group: 'service' },
  generate_image: { name: '生成图片', description: '生成一张图片并保存到当前项目的素材库。', group: 'service' },
} as const satisfies Record<string, { name: string; description: string; group: string; directorOnly?: boolean; roles?: readonly StudioRole[] }>;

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
  disabled: DirectorToolId[];
  searchService: SearchService;
  search: Record<SearchService, { configured: boolean; hasKey: boolean; baseUrl: string }>;
  image: ImageOptions & { configured: boolean; hasKey: boolean; baseUrl: string };
  agentTiming?: AgentTiming;
}

export type ToolSettingChange =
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
  return TOOL_IDS.filter(id => {
    const tool = DIRECTOR_TOOLS[id];
    if ('roles' in tool) return tool.roles.some(member => member === role);
    return role === 'director' || !('directorOnly' in tool);
  });
}

const ROLE_DEFAULT_TOOLS: Record<StudioRole, readonly DirectorToolId[]> = {
  director: ['read_script', 'list_assets', 'inspect_stage', 'test_scene', 'export_mp4', 'propose_script_edits', 'save_manuscript', 'propose_manuscript', 'invite_member', 'delegate_to_member',
    'inspect_workspace', 'update_workspace_info', 'set_publication_artwork', 'delete_workspace_item', 'configure_member', 'create_skill'],
  writer: ['read_script', 'list_assets', 'inspect_stage', 'save_manuscript'],
  visual: ['read_script', 'list_assets', 'inspect_stage'],
  script: ['read_script', 'list_assets', 'inspect_stage', 'test_scene'],
};

export function selectedRoleTools(role: StudioRole, selected?: readonly DirectorToolId[]) {
  return toolsForRole(role).filter(id => (selected ?? ROLE_DEFAULT_TOOLS[role]).includes(id));
}

export function selectedRoleSkills(role: StudioRole, selected?: string[]) {
  return selected ?? (role === 'director' ? ['skill-creator'] : []);
}

export function connectionReady(settings: ToolSettings | undefined, tool: DirectorToolId) {
  if (tool === 'web_search') return Boolean(settings?.search[settings.searchService].configured);
  if (tool === 'generate_image') return Boolean(settings?.image.configured);
  return true;
}
