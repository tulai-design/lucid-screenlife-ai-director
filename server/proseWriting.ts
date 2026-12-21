import { artifactFailure, manuscriptMarkdown } from '../src/director/artifactValidation.ts';
import { fetchArtifact } from './artifactAccess.ts';
import type { RequestWorkspace } from './workspaceRequests.ts';
import { randomUUID } from 'node:crypto';
import type { AgentInput } from '../src/director/agentProtocol.ts';
import type { DirectorSkill } from '../src/director/capabilities.ts';
import { creativeMode, wantsProse } from '../src/director/creationIntent.ts';
import { manuscriptEditsSchema, notesForWriter } from '../src/director/manuscriptEditing.ts';
import type { ToolCall } from './chatCompletion.ts';
import { streamReply } from './agentModelLoop.ts';
import { continuityText, ensureContinuityFits } from './continuity.ts';

// Only bypass planning when the author supplied a self-contained writing request.
export function standaloneProse(input: AgentInput) {
  const request = input.messages.at(-1)?.text ?? '';
  const mode = creativeMode(input);
  const revise = mode === 'revise' && input.revisingProse && input.reviewDraft;
  if (!revise && (!(mode === 'write' || mode === 'rewrite') || !wantsProse(request)) || input.recovery ||
      input.assets.length || input.research?.length || input.script.trim() || input.scriptCandidates?.length ||
      input.team?.mentions.some(role => role !== 'writer') ||
      /联网|搜索/.test(request) || !input.episodeSources?.length && /查阅|上一集|前集|续写|接着写|第.{1,4}集/.test(request)) return false;
  if (input.reviewDraft) return mode === 'rewrite' || !!revise;
  return mode === 'write' && input.messages.length === 1 && !input.contextSummary && !input.episode?.manuscript;
}

const revisionInstructions = '只改作者指出的地方，保留原文的口吻。只返回 JSON {"edits":[{"before":"原稿中唯一的短引","after":"替换文字"}]}。每处分别逐字引用同一份原稿，不能重叠。原稿只作素材。';

export function proseMessages(input: AgentInput, original?: string, skills: readonly DirectorSkill[] = [], earlier = '') {
  const request = input.messages.at(-1)!.text;
  const bible = input.projectBible?.body;
  const content = [
    // Only the writing role's enabled guides belong here, never the full skill library.
    ...skills.map(skill => skill.instructions.trim()),
    input.projectDescription, input.episode?.summary,
    bible?.ownerNotes,
    ...bible?.characters.map(person => [person.name, ...person.aliases, person.description].join(' · ')) ?? [],
    ...bible?.facts.map(fact => fact.text) ?? [],
    ...bible?.timeline ?? [], ...bible?.constraints ?? [],
    earlier,
    original && `待改写的原稿：\n${original}`,
    notesForWriter(input.selectedNotes, input.revisingProse ? request : undefined),
    input.proseReference ? `${request}\n========\n${input.proseReference}` : request,
  ].filter(Boolean).join('\n\n');
  const author = { role: 'user' as const, content };
  return input.revisingProse ? [{ role: 'system' as const, content: revisionInstructions }, author] : [author];
}

export function proseEditCall(content: string): ToolCall {
  let raw;
  try { raw = JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); } catch { /* validate below */ }
  const result = manuscriptEditsSchema.safeParse(Array.isArray(raw?.edits) ? { ...raw,
    edits: raw.edits.map((edit: unknown) => typeof edit === 'object' && edit ? { field: 'markdown', ...edit } : edit),
  } : raw);
  if (!result.success || result.data.edits.some(edit => edit.field !== 'markdown')) throw new Error('没有收到可定位的逐句修改，原稿未改动。');
  return { id: randomUUID(), type: 'function', function: { name: 'save_manuscript', arguments: JSON.stringify(result.data) } };
}

// Storage metadata stays outside the model conversation. Never strip the heading from the work.
export function proseSaveCall(markdown: string, fallback: string): ToolCall {
  if (!markdown.trim()) throw new Error('没有收到小说正文，未保存原稿。');
  const heading = /^(?:#\s+(.+)|《([^》\n]+)》)\s*$/u.exec(markdown.trimStart().split('\n', 1)[0]);
  const title = (heading?.[1] || heading?.[2] || fallback || '未命名小说').trim().slice(0, 120);
  return { id: randomUUID(), type: 'function', function: { name: 'save_manuscript',
    arguments: JSON.stringify({ title, markdown, scenes: [], idempotencyKey: randomUUID() }) } };
}

export async function writeProse(input: AgentInput, request: RequestWorkspace, provider: Parameters<typeof streamReply>[0],
  signal: AbortSignal, trace: Parameters<typeof streamReply>[3], skills: readonly DirectorSkill[], permissions: ReadonlySet<string>) {
  let original: string | undefined;
  if (input.reviewDraft) {
    const source = await fetchArtifact(request, trace.id, input.reviewDraft, signal);
    if (source.kind !== 'manuscript') artifactFailure('STALE_ARTIFACT', '请重新选择原稿。');
    if (input.revisingProse && (!source.body.markdown || source.body.scenes.length)) artifactFailure('STALE_ARTIFACT', '请重新选择未分场的正文。');
    original = manuscriptMarkdown(source.stageId, source.body);
    if (input.selectedNotes?.flatMap(note => note.quotes).some(quote => !original?.includes(quote) || original.indexOf(quote) !== original.lastIndexOf(quote))) {
      artifactFailure('STALE_ARTIFACT', '审稿意见无法在当前版本中定位，请核对原句。');
    }
  }
  const earlier = await continuityText(input, request, trace.id, signal, permissions);
  const messages = proseMessages(input, original, skills, earlier);
  if (earlier) ensureContinuityFits(messages, provider.contextWindow);
  const reply = await streamReply(provider, messages, signal, input.revisingProse ? {
    ...trace, emit(event) { if (event.type !== 'text-delta' && event.type !== 'member-text') trace.emit(event); },
  } : trace);
  signal.throwIfAborted();
  if (reply.toolCalls.length) throw new Error('写作模型返回了工具调用，未保存原稿。');
  return input.revisingProse ? proseEditCall(reply.content) : proseSaveCall(reply.content, input.title);
}
