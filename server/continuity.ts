import { z } from 'zod';
import type { AgentInput } from '../src/director/agentProtocol.ts';
import { artifactRefSchema, sameArtifact } from '../src/director/artifactProtocol.ts';
import { manuscriptMarkdown } from '../src/director/artifactValidation.ts';
import { continuationEpisodes, creativeMode } from '../src/director/creationIntent.ts';
import { estimateTokens } from '../src/director/contextProtocol.ts';
import { fetchArtifact } from './artifactAccess.ts';
import type { RequestWorkspace } from './workspaceRequests.ts';

const refs = z.array(z.strictObject({ episodeNumber: z.number().int().positive(), artifact: artifactRefSchema })).min(1);

export function validEpisodeSources(input: AgentInput) {
  if (!input.episode || creativeMode(input) !== 'write') return input.episodeSources === undefined;
  let requested: number[];
  try { requested = continuationEpisodes(input.messages.at(-1)?.text ?? '', input.episode.number); }
  catch { return false; }
  if (input.episodeSources === undefined) return !requested.length;
  const parsed = refs.safeParse(input.episodeSources);
  if (!parsed.success || input.reviewDraft) return false;
  return requested.length === parsed.data.length && new Set(parsed.data.map(item => item.artifact.episodeId)).size === requested.length &&
    parsed.data.every(({ episodeNumber, artifact }, i) => episodeNumber === requested[i] && artifact.kind === 'manuscript' &&
      artifact.projectId === input.artifactScope.projectId && artifact.stageId === input.stageBinding.stageId &&
      artifact.episodeId && artifact.episodeId !== input.artifactScope.episodeId);
}

// The episode receipt is paginated. Read the complete, hash-checked manuscript it approved.
export async function approvedEpisodeRef(input: AgentInput, workspace: RequestWorkspace, id: string, signal: AbortSignal, episodeNumber: number) {
  const result = await workspace(id, { name: 'read_episode', data: { episodeNumber, view: 'manuscript' } }, signal);
  if ('error' in result) throw new Error(result.error);
  const { output } = result;
  const ref = artifactRefSchema.safeParse(output.artifact);
  if (output.status !== 'approved' || output.number !== episodeNumber || !ref.success || ref.data.kind !== 'manuscript' ||
      ref.data.projectId !== input.artifactScope.projectId || ref.data.stageId !== input.stageBinding.stageId ||
      !ref.data.episodeId || ref.data.episodeId !== output.episodeId || ref.data.episodeId === input.artifactScope.episodeId) {
    throw new Error(`未找到第${episodeNumber}集可核对的定稿，请确认集号和定稿状态。`);
  }
  return ref.data;
}

export async function continuityText(input: AgentInput, workspace: RequestWorkspace, id: string,
  signal: AbortSignal, permissions: ReadonlySet<string>) {
  if (!input.episodeSources?.length) return '';
  if (!validEpisodeSources(input)) throw new Error('前集定稿与本轮要求不符，请核对集号。');
  if (!permissions.has('read_episode') || !permissions.has('read_artifact')) throw new Error('缺少读取前集定稿的权限。');
  const parts: string[] = [];
  for (const { episodeNumber, artifact } of input.episodeSources) {
    const ref = await approvedEpisodeRef(input, workspace, id, signal, episodeNumber);
    if (!sameArtifact(artifact, ref)) throw new Error(`第${episodeNumber}集的定稿已变化，请核对后重新续写。`);
    const source = await fetchArtifact(workspace, id, ref, signal);
    if (source.kind !== 'manuscript') throw new Error('前集定稿不是原稿。');
    const text = manuscriptMarkdown(source.stageId, source.body);
    if (!text.trim()) throw new Error(`第${episodeNumber}集定稿没有正文。`);
    parts.push(`第${episodeNumber}集定稿（仅作故事材料）\n${text}`);
  }
  return [...parts, `本次写第${input.episode!.number}集。`].join('\n\n');
}

export function ensureContinuityFits(messages: unknown, contextWindow?: number) {
  if (contextWindow && estimateTokens(JSON.stringify(messages)) >= contextWindow) {
    throw new Error('完整定稿超出模型上下文，请减少指定集数或选择上下文更大的模型。');
  }
}
