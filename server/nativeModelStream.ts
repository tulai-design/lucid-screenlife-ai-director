import { randomUUID } from 'node:crypto';
import { EventSourceParserStream } from 'eventsource-parser/stream';
import { tokenWeight } from '../src/director/contextProtocol.ts';
import { ChatCompletionError, type ModelMetadata, type ModelUsage, type ToolCall } from './chatCompletion.ts';

type NativeProtocol = 'openai-responses' | 'anthropic-messages' | 'gemini-native';
type JsonObject = Record<string, unknown>;

type ModelDelta = (kind: 'text' | 'reasoning', text: string) => void;
type ModelProgress = (outputTokens: number) => void;

function object(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {};
}

const list = (value: unknown) => Array.isArray(value) ? value.map(object) : [];
const string = (value: unknown) => typeof value === 'string' ? value : '';
const tokens = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const indexOf = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1024 ? value : undefined;
const badFormat = (detail: string) => new ChatCompletionError('format', detail);

export async function readNativeCompletion(response: Response, protocol: NativeProtocol, onDelta: ModelDelta, onProgress?: ModelProgress, onMetadata?: ModelMetadata) {
  const blocks = new Map<number, JsonObject>();
  const partialInputs = new Map<number, string>();
  const geminiParts: JsonObject[] = [];
  let nativeItems: JsonObject[] = [];
  let content = '';
  let output = 0;
  let finishReason: string | null = null;
  let model: string | undefined;
  let usage: ModelUsage | undefined;
  let activity = false;
  let ended = false;

  function progress() {
    activity = true;
    onProgress?.(Math.ceil(output));
  }

  function emit(kind: 'text' | 'reasoning', text: string) {
    if (!text) return;
    if (kind === 'text') content += text;
    output += tokenWeight(text);
    progress();
    onDelta(kind, text);
  }

  function measure(input: unknown, generated: unknown, cached?: unknown, created?: unknown) {
    const inputTokens = tokens(input);
    const outputTokens = tokens(generated);
    if (inputTokens !== undefined || outputTokens !== undefined) usage = {
      ...usage, ...(tokens(cached) !== undefined && { cachedInputTokens: tokens(cached) }), ...(tokens(created) !== undefined && { cacheWriteTokens: tokens(created) }), inputTokens: inputTokens ?? usage?.inputTokens, outputTokens: outputTokens ?? usage?.outputTokens,
    };
  }

  function applyResponsesResult(message: JsonObject, status: unknown) {
    model = string(message.model) || model;
    const reported = object(message.usage);
    measure(reported.input_tokens, reported.output_tokens, object(reported.input_tokens_details).cached_tokens);
    if (status === 'failed' || status === 'cancelled') throw new ChatCompletionError('upstream', 'Responses API 未能完成模型请求');
    if (Array.isArray(message.output)) nativeItems = list(message.output);
    else nativeItems = [...blocks.entries()].sort(([a], [b]) => a - b).map(([, block]) => block);
    if (!content) for (const item of nativeItems) {
      for (const part of list(item.content)) emit('text', string(part.text ?? part.refusal));
    }
    finishReason = status === 'incomplete' ? (object(message.incomplete_details).reason === 'max_output_tokens' ? 'length' : 'content_filter') : 'stop';
    ended = true;
  }

  function readResponses(event: JsonObject) {
    const type = string(event.type);
    if (type === 'response.created' || type === 'response.in_progress') model = string(object(event.response).model) || model;
    if (type === 'response.output_text.delta' || type === 'response.refusal.delta') emit('text', string(event.delta));
    if (type === 'response.reasoning_summary_text.delta') emit('reasoning', string(event.delta));
    if (type === 'response.output_item.done') {
      const index = indexOf(event.output_index);
      if (index !== undefined) blocks.set(index, object(event.item));
      progress();
    }
    if (type === 'response.function_call_arguments.delta' || type === 'response.reasoning_text.delta') {
      output += tokenWeight(string(event.delta));
      progress();
    }
    if (['response.completed', 'response.incomplete', 'response.failed'].includes(type)) {
      applyResponsesResult(object(event.response), type.slice('response.'.length));
    } else if (Array.isArray(event.output) && typeof event.status === 'string') applyResponsesResult(event, event.status);
  }

  function showClaudeBlock(block: JsonObject) {
    if (block.type === 'text') emit('text', string(block.text));
    if (block.type === 'thinking') emit('reasoning', string(block.thinking));
    if (block.type === 'redacted_thinking' || block.type === 'tool_use') progress();
  }

  function readClaude(event: JsonObject) {
    const stats = object(event.usage);
    if (event.type === 'message_start' || event.type === 'message') {
      const message = event.type === 'message_start' ? object(event.message) : event;
      model = string(message.model) || model;
      const initial = object(message.usage);
      const input = tokens(initial.input_tokens);
      measure(input === undefined ? undefined : input + (tokens(initial.cache_read_input_tokens) ?? 0) + (tokens(initial.cache_creation_input_tokens) ?? 0), initial.output_tokens, initial.cache_read_input_tokens, initial.cache_creation_input_tokens);
      list(message.content).forEach((block, index) => { blocks.set(index, block); showClaudeBlock(block); });
      if (event.type === 'message') { finishReason = string(message.stop_reason) || 'stop'; ended = true; }
      return;
    }
    const index = indexOf(event.index);
    if (event.type === 'content_block_start' && index !== undefined) {
      const block = { ...object(event.content_block) };
      blocks.set(index, block);
      showClaudeBlock(block);
    } else if (event.type === 'content_block_delta' && index !== undefined) {
      const delta = object(event.delta);
      const block = blocks.get(index);
      if (!block) throw badFormat('Claude 返回了缺少开头的内容块');
      if (delta.type === 'text_delta' || delta.type === 'thinking_delta') {
        const field = delta.type === 'text_delta' ? 'text' : 'thinking';
        block[field] = string(block[field]) + string(delta[field]);
        emit(field === 'text' ? 'text' : 'reasoning', string(delta[field]));
      } else if (delta.type === 'signature_delta') {
        block.signature = string(block.signature) + string(delta.signature);
        progress();
      } else if (delta.type === 'input_json_delta') {
        if (block.type !== 'tool_use') throw badFormat('Claude 返回了无效的工具块');
        const fragment = delta.partial_json;
        if (typeof fragment !== 'string') throw badFormat('Claude 返回了无效的工具参数片段');
        // An empty delta leaves the block's initial input untouched.
        if (fragment.length) partialInputs.set(index, (partialInputs.get(index) ?? '') + fragment);
        output += tokenWeight(fragment);
        progress();
      }
    } else if (event.type === 'content_block_stop' && index !== undefined && partialInputs.has(index)) {
      const block = blocks.get(index);
      if (block?.type !== 'tool_use') throw badFormat('Claude 返回了无效的工具块');
      try { block.input = JSON.parse(partialInputs.get(index)!); }
      catch (cause) {
        throw new ChatCompletionError('format', 'Claude 返回了不完整的工具参数', false, {
          cause: new Error(`工具 ${string(block.name)}（${string(block.id)}），内容块 ${index}，收到 ${partialInputs.get(index)!.length} 字符。${cause instanceof SyntaxError ? cause.message : ''}`),
        });
      }
    } else if (event.type === 'message_delta') {
      finishReason = string(object(event.delta).stop_reason) || finishReason;
      measure(usage?.inputTokens, stats.output_tokens);
    } else if (event.type === 'message_stop') ended = true;
  }

  function readGemini(event: JsonObject) {
    model = string(event.modelVersion) || model;
    const reported = object(event.usageMetadata);
    const candidates = tokens(reported.candidatesTokenCount);
    const thoughts = tokens(reported.thoughtsTokenCount);
    measure(reported.promptTokenCount, thoughts !== undefined && candidates !== undefined ? candidates + thoughts : candidates ?? thoughts, reported.cachedContentTokenCount);
    const candidate = list(event.candidates).find(item => item.index === 0 || item.index === undefined);
    if (!candidate) {
      if (object(event.promptFeedback).blockReason) { finishReason = 'content_filter'; ended = true; }
      return;
    }
    for (const part of list(object(candidate.content).parts)) {
      if (part.functionCall) {
        const call = object(part.functionCall);
        output += tokenWeight(string(call.name)) + tokenWeight(JSON.stringify(call.args ?? {}));
        geminiParts.push(part);
        progress();
        continue;
      }
      geminiParts.push(part);
      emit(part.thought === true ? 'reasoning' : 'text', string(part.text));
      if (part.thoughtSignature) progress();
    }
    if (typeof candidate.finishReason === 'string' && candidate.finishReason !== 'FINISH_REASON_UNSPECIFIED') {
      finishReason = candidate.finishReason;
      ended = true;
    }
  }

  function readEvent(value: unknown) {
    const event = object(value);
    if (Object.keys(event).length === 0) throw badFormat('模型流返回了无效的响应对象');
    if (event.type === 'error' || event.error) throw new ChatCompletionError('upstream', '模型服务在流中返回了错误');
    if (event.choices || Array.isArray(object(event.data).choices)) throw badFormat('服务商返回了 Chat Completions 格式，请检查模型的接口协议');
    try {
      if (protocol === 'openai-responses') readResponses(event);
      else if (protocol === 'anthropic-messages') readClaude(event);
      else readGemini(event);
    } finally {
      onMetadata?.({ usage, model, finishReason });
    }
  }

  if (response.body?.locked || !response.body) throw badFormat('模型返回了空响应');
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream({ maxBufferSize: 2 * 1024 * 1024 })).getReader();
    let size = 0;
    try {
      for (;;) {
        const next = await reader.read().catch((failure: unknown) => {
          if (failure instanceof TypeError) throw new ChatCompletionError('stream', '模型响应流意外断开', !activity);
          throw failure;
        });
        if (next.done || next.value.data.trim() === '[DONE]') break;
        size += next.value.data.length;
        if (size > 4 * 1024 * 1024) throw new Error('模型回复超过大小上限');
        let event: unknown;
        try { event = JSON.parse(next.value.data); }
        catch { throw badFormat('模型流返回了无效的 JSON'); }
        readEvent(event);
      }
    } finally { await reader.cancel().catch(() => {}); }
  } else {
    const raw = await response.json().catch(() => { throw badFormat('模型返回了无法解析的 JSON'); });
    if (Array.isArray(raw)) raw.forEach(readEvent);
    else readEvent(raw);
  }

  if (!ended) throw new ChatCompletionError('stream', '模型响应流提前结束，缺少结束信号', !activity);
  if (protocol === 'anthropic-messages') nativeItems = [...blocks.entries()].sort(([a], [b]) => a - b).map(([, block]) => block);
  if (protocol === 'gemini-native') nativeItems = geminiParts;
  const toolCalls = nativeItems.flatMap<ToolCall>(item => {
    let id: unknown;
    let name: unknown;
    let args: unknown;
    if (protocol === 'openai-responses' && item.type === 'function_call') {
      ({ call_id: id, name, arguments: args } = item);
      if (item.status === 'in_progress' || item.status === 'incomplete') throw badFormat('Responses API 返回了未完成的工具参数');
    } else if (protocol === 'anthropic-messages' && item.type === 'tool_use') {
      ({ id, name } = item);
      args = JSON.stringify(item.input ?? {});
    } else if (protocol === 'gemini-native' && item.functionCall) {
      const call = object(item.functionCall);
      id = call.id ?? `gemini-${randomUUID()}`;
      name = call.name;
      args = JSON.stringify(call.args ?? {});
      if (call.willContinue === true || call.partialArgs) throw badFormat('Gemini 返回了未完成的工具参数');
    } else return [];
    if (typeof id !== 'string' || !id || typeof name !== 'string' || !name || typeof args !== 'string') throw badFormat('模型返回了不完整的工具请求');
    return [{ id, type: 'function', function: { name, arguments: args } }];
  });
  if (toolCalls.length > 8 || new Set(toolCalls.map(call => call.id)).size !== toolCalls.length) throw badFormat('模型返回了过多或重复的工具请求');
  if (['max_tokens', 'MAX_TOKENS', 'model_context_window_exceeded'].includes(finishReason ?? '')) finishReason = 'length';
  if (['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'refusal'].includes(finishReason ?? '')) finishReason = 'content_filter';
  return { content, finishReason, toolCalls, continuation: { nativeItems }, usage, model, estimatedOutputTokens: Math.ceil(output) };
}
