import { EventSourceParserStream } from 'eventsource-parser/stream';
import { tokenWeight } from '../src/director/contextProtocol.ts';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
  extra_content?: { google: { thought_signature: string } };
}

interface ReasoningDetail {
  type?: string;
  id?: string | null;
  index?: number;
  text?: string;
  summary?: string;
  data?: string;
  signature?: string | null;
}

type ReasoningDetails = ReasoningDetail[] | Record<string, unknown>;

export interface ProviderReasoning {
  reasoning_content?: string;
  reasoning?: string;
  reasoning_details?: ReasoningDetails;
  extra_content?: { google: { thought_signature: string } };
}

export class ChatCompletionError extends Error {
  readonly kind: 'stream' | 'format' | 'upstream';
  readonly retryable: boolean;

  constructor(kind: 'stream' | 'format' | 'upstream', message: string, retryable = false, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ChatCompletionError';
    this.kind = kind;
    this.retryable = retryable;
  }
}

// A tool result is paired by call ID, even when a model queries the same tool many times.
export function validateToolCallIds(calls: readonly ToolCall[]) {
  const ids = new Set<string>();
  for (const call of calls) {
    if (typeof call.id !== 'string' || !call.id.trim()) throw new ChatCompletionError('format', '模型返回的工具请求缺少有效 ID');
    if (ids.has(call.id)) throw new ChatCompletionError('format', '模型在同一批工具请求中返回了重复的调用 ID');
    ids.add(call.id);
  }
}

export interface ModelUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
  cacheWriteTokens?: number;
}

export type ModelMetadata = (metadata: { usage?: ModelUsage; model?: string; finishReason?: string | null }) => void;

type ToolDelta = Partial<Omit<ToolCall, 'function'>> & { index?: number; function?: Partial<ToolCall['function']> };
type MessageDelta = ProviderReasoning & { content?: string | null; tool_calls?: ToolDelta[]; refusal?: string | null };

type Chunk = {
  error?: unknown;
  model?: unknown;
  usage?: unknown;
  choices?: { index?: number; delta?: MessageDelta; message?: MessageDelta; finish_reason?: string | null }[];
};

export async function readChatCompletion(
  response: Response,
  onDelta: (kind: 'text' | 'reasoning', text: string) => void,
  onProgress?: (outputTokens: number) => void,
  onMetadata?: ModelMetadata,
) {
  const calls = new Map<number, ToolCall>();
  const details = new Map<number | string, ReasoningDetail>();
  let objectDetails: Record<string, unknown> | undefined;
  let content = '';
  let finishReason: string | null = null;
  let model: string | undefined;
  let usage: ModelUsage | undefined;
  let reasoningContent = '';
  let reasoning = '';
  let signature: ProviderReasoning['extra_content'];
  let received = false;
  let size = 0;
  let generated = 0;
  const noOutput = () => !content && !reasoningContent && !reasoning && !details.size && !objectDetails && !calls.size;

  function readChunk(chunk: Chunk) {
    if (!chunk || typeof chunk !== 'object') throw new ChatCompletionError('format', '模型返回了无效的响应对象');
    if (chunk.error) throw new ChatCompletionError('upstream', '模型服务在流中返回了错误');
    if (typeof chunk.model === 'string' && chunk.model.length <= 200) model = chunk.model;
    if (chunk.usage && typeof chunk.usage === 'object') {
      const { prompt_tokens, completion_tokens, prompt_tokens_details } = chunk.usage as Record<string, unknown>;
      const tokenCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
      const inputTokens = tokenCount(prompt_tokens);
      const outputTokens = tokenCount(completion_tokens);
      if (inputTokens !== undefined || outputTokens !== undefined) {
        const cached = prompt_tokens_details && typeof prompt_tokens_details === 'object' ? (prompt_tokens_details as Record<string, unknown>).cached_tokens : undefined;
        usage = { ...usage, ...(typeof cached === 'number' && Number.isSafeInteger(cached) && cached >= 0 && { cachedInputTokens: cached }), inputTokens: inputTokens ?? usage?.inputTokens, outputTokens: outputTokens ?? usage?.outputTokens };
      }
    }
    if (chunk.choices !== undefined && !Array.isArray(chunk.choices)) throw new ChatCompletionError('format', '模型返回了无效的 choices');
    const choice = chunk.choices?.find(item => item && (item.index ?? 0) === 0);
    if (choice?.finish_reason) finishReason = choice.finish_reason;
    onMetadata?.({ usage, model, finishReason });
    if (!choice) return;
    received = true;
    const delta = choice.delta ?? choice.message;
    if (!delta) return;

    // Preserve provider reasoning for follow-up calls within this tool loop.
    // Only the displayable text goes to the browser.
    const native = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
    const plain = typeof delta.reasoning === 'string' ? delta.reasoning : '';
    reasoningContent += native;
    reasoning += plain;
    let described = '';
    let progressed = Boolean(native || plain);
    const messageSignature = delta.extra_content?.google?.thought_signature;
    if (typeof messageSignature === 'string' && messageSignature) {
      signature = { google: { thought_signature: messageSignature } };
      progressed = true;
    }
    const reasoningDetails = delta.reasoning_details;
    if (Array.isArray(reasoningDetails)) {
      for (const [index, detail] of reasoningDetails.entries()) {
        if (!detail || typeof detail !== 'object') continue;
        const key = detail.index ?? detail.id ?? index;
        const previous = details.get(key);
        const next = { ...previous, ...detail, id: detail.id ?? previous?.id, type: detail.type ?? previous?.type };
        for (const field of ['text', 'summary', 'data', 'signature'] as const) {
          const fragment = detail[field];
          if (typeof fragment === 'string') {
            next[field] = (previous?.[field] ?? '') + fragment;
            if (fragment) progressed = true;
          } else if (previous?.[field]) next[field] = previous[field];
        }
        details.set(key, next);
        if (next.type === 'reasoning.text') described += detail.text ?? '';
        if (next.type === 'reasoning.summary') described += detail.summary ?? '';
      }
    } else if (reasoningDetails && typeof reasoningDetails === 'object') {
      // AIHubMix exposes Claude's thinking and signature as fragments of one object.
      objectDetails ??= Object.create(null) as Record<string, unknown>;
      for (const [field, fragment] of Object.entries(reasoningDetails)) {
        if (fragment == null) continue;
        const previous = objectDetails[field];
        objectDetails[field] = field !== 'type' && typeof fragment === 'string' && typeof previous === 'string' ? previous + fragment : fragment;
        if (field !== 'type' && typeof fragment === 'string' && fragment.length) progressed = true;
      }
      if (typeof reasoningDetails.thinking === 'string') described = reasoningDetails.thinking;
    }
    const thought = native || plain || described;
    if (thought) {
      generated += tokenWeight(thought);
      onDelta('reasoning', thought);
    }

    const text = delta.content ?? delta.refusal;
    if (typeof text === 'string' && text) {
      progressed = true;
      content += text;
      generated += tokenWeight(text);
      onDelta('text', text);
    }
    const parts = delta.tool_calls;
    if (parts != null && !Array.isArray(parts)) throw new ChatCompletionError('format', '模型返回了无效的工具请求');
    for (const [position, part] of (parts ?? []).entries()) {
      if (!part || typeof part !== 'object') throw new ChatCompletionError('format', '模型返回了无效的工具请求');
      const index = part.index ?? position;
      if (!Number.isSafeInteger(index) || index < 0 || (part.type && part.type !== 'function')) throw new ChatCompletionError('format', '模型返回了无效的工具请求');
      const call = calls.get(index) ?? { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (part.id && call.id && part.id !== call.id) throw new ChatCompletionError('format', '同一工具请求索引对应了不同的调用 ID');
      if ((part.id && part.id !== call.id) || part.function?.name || part.function?.arguments) progressed = true;
      call.id = part.id ?? call.id;
      call.function.name += part.function?.name ?? '';
      call.function.arguments += part.function?.arguments ?? '';
      const thoughtSignature = part.extra_content?.google?.thought_signature;
      if (typeof thoughtSignature === 'string' && thoughtSignature) {
        call.extra_content = { google: { thought_signature: thoughtSignature } };
        progressed = true;
      }
      generated += tokenWeight(part.function?.name ?? '') + tokenWeight(part.function?.arguments ?? '');
      calls.set(index, call);
    }
    if (progressed) onProgress?.(Math.ceil(generated));
  }

  if (response.headers.get('content-type')?.includes('text/event-stream') && response.body) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream({ maxBufferSize: 1024 * 1024 })).getReader();
    let reachedEnd = false;
    try {
      while (true) {
        const event = await reader.read().catch((failure: unknown) => {
          if (failure instanceof TypeError) throw new ChatCompletionError('stream', '模型响应流意外断开', noOutput());
          throw failure;
        });
        if (event.done) break;
        if (event.value.data.trim() === '[DONE]') { reachedEnd = true; break; }
        size += event.value.data.length;
        if (size > 2 * 1024 * 1024) throw new Error('模型回复超过大小上限');
        let chunk: Chunk;
        try { chunk = JSON.parse(event.value.data) as Chunk; }
        catch { throw new ChatCompletionError('format', '模型流返回了无效的 JSON'); }
        readChunk(chunk);
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (!reachedEnd && !finishReason) {
      throw new ChatCompletionError('stream', '模型响应流提前结束，缺少结束信号', noOutput());
    }
  } else {
    // Compatible gateways may send one JSON response even with stream enabled.
    const chunk = await response.json().catch((failure: unknown) => {
      if (failure instanceof TypeError) throw new ChatCompletionError('stream', '模型响应流意外断开');
      throw new ChatCompletionError('format', '模型返回了无法解析的 JSON');
    }) as Chunk;
    readChunk(chunk);
  }

  if (!received) throw new ChatCompletionError('format', '模型返回格式与 Chat Completions 不兼容');
  const toolCalls = [...calls.entries()].sort(([a], [b]) => a - b).map(([, call]) => call);
  if (toolCalls.some(call => !call.id || !call.function.name)) throw new ChatCompletionError('format', '模型返回了不完整的工具请求');
  validateToolCallIds(toolCalls);
  const continuation: ProviderReasoning = {};
  if (reasoningContent) continuation.reasoning_content = reasoningContent;
  if (objectDetails) continuation.reasoning_details = objectDetails;
  else if (details.size) continuation.reasoning_details = [...details.values()];
  else if (reasoning && !reasoningContent) continuation.reasoning = reasoning;
  if (signature) continuation.extra_content = signature;
  return { content, finishReason: finishReason as string | null, toolCalls, continuation, usage, model, estimatedOutputTokens: Math.ceil(generated) };
}
