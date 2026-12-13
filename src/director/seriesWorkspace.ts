import { z } from 'zod';
import { EPISODE_SUMMARY_LIMIT, EPISODE_TITLE_LIMIT, RESEARCH_TEXT_LIMIT, RESOURCE_URL_LIMIT } from './agentProtocol.ts';
import { normalizeSourceUrl } from './citations.ts';
import { estimateTokens } from './contextProtocol.ts';
import { textSchema, uuidSchema, workspaceIdSchema } from './productionContract.ts';

const episodeNumber = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const page = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const bibleText = z.string().trim().max(2400).refine(text => estimateTokens(text) <= 700, '确认设定最多 700 Token');

export const seriesCommands = {
  prepare_episode_publication: z.strictObject({ episodeNumber: episodeNumber.optional().describe('目标集号，省略时使用当前群聊所属剧集。') }),
  create_episode: z.strictObject({
    title: textSchema(EPISODE_TITLE_LIMIT), summary: z.string().trim().max(EPISODE_SUMMARY_LIMIT).optional(),
    expectedNumber: episodeNumber.optional().describe('只有群主指定了目标集号时才填写。系统会校验它是否为下一集。'),
    templateEpisodeNumber: episodeNumber.optional().describe('从本项目该集最近的创作群聊复制成员与配置。剧本、聊天、审批和封面均为空。'),
  }),
  read_episode: z.strictObject({
    episodeNumber, view: z.enum(['progress', 'manuscript', 'script', 'publication']).describe('progress 查看进度，manuscript 读取已确认原稿，script 读取正式剧本，publication 检查发布准备。'),
    scene: textSchema(120).optional().describe('manuscript 使用 Scene ID，script 使用剧本中的场次标题。省略时读全文。'),
    offset: page.optional().describe('从上一页的 nextOffset 继续。第一页省略。'),
  }).refine(value => ['manuscript', 'script'].includes(value.view) || value.scene === undefined && value.offset === undefined,
    'scene 和 offset 仅用于读取正文'),
  propose_project_bible: z.strictObject({
    baseRevision: page.describe('使用 inspect_workspace 返回的 projectBible.revision'),
    text: bibleText.describe('提交合并后的完整设定。用简短段落记录人物关系、时间线、伏笔和固定道具。保留群主没有要求更改的内容。清空时传空字符串。'),
  }),
  save_project_resource: z.strictObject({
    title: textSchema(255),
    text: textSchema(2400).optional(),
    url: z.string().trim().max(RESOURCE_URL_LIMIT).refine(value => Boolean(normalizeSourceUrl(value)), '需使用有效的 HTTP 或 HTTPS 链接').optional(),
  }).refine(value => Boolean(value.url || value.text), '请提供链接或笔记正文')
    .refine(value => !value.url || (value.text?.length ?? 0) <= RESEARCH_TEXT_LIMIT, { path: ['text'], message: `链接摘要最多 ${RESEARCH_TEXT_LIMIT} 字符` }),
  search_project_resources: z.strictObject({ query: textSchema(120).optional(), offset: page.optional(), episodeNumber: episodeNumber.optional(), history: z.boolean().optional().describe('包含旧版本和已被后续修改取代的工件。') }),
};

export type SeriesTool = keyof typeof seriesCommands;
export type SeriesCommand = { [K in SeriesTool]: { name: K; data: z.infer<(typeof seriesCommands)[K]> } }[SeriesTool];

export function isSeriesTool(name: string): name is SeriesTool {
  return Object.prototype.hasOwnProperty.call(seriesCommands, name);
}

export const episodeLinkSchema = z.strictObject({ episodeId: uuidSchema, chatId: uuidSchema, number: episodeNumber, title: textSchema(EPISODE_TITLE_LIMIT) });
export type EpisodeLink = z.infer<typeof episodeLinkSchema>;
export const publicationLinkSchema = z.strictObject({ episodeId: workspaceIdSchema, number: episodeNumber, title: textSchema(EPISODE_TITLE_LIMIT) });
export type PublicationLink = z.infer<typeof publicationLinkSchema>;
export const bibleProposalSchema = seriesCommands.propose_project_bible.extend({ id: uuidSchema });
export type BibleProposal = z.infer<typeof bibleProposalSchema> & { status: 'pending' | 'applied' | 'rejected' };
