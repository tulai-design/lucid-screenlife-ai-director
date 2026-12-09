import { EventSourceParserStream } from 'eventsource-parser/stream';

export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }

interface ReasoningDetail {
  type?: string;
  id?: string | null;
  index?: number;
  text?: string;
  summary?: string;
  data?: string;
  signature?: string | null;
}

export interface ProviderReasoning {
  reasoning_content?: string;
  reasoning?: string;
  reasoning_details?: ReasoningDetail[];
}

type ToolDelta = Partial<Omit<ToolCall, 'function'>> & { index?: number; function?: Partial<ToolCall['function']> };
type MessageDelta = ProviderReasoning & { content?: string | null; tool_calls?: ToolDelta[]; refusal?: string | null };

type Chunk = {
  error?: unknown;
  choices?: { index?: number; delta?: MessageDelta; message?: MessageDelta; finish_reason?: string | null }[];
};

export async function readChatCompletion(response: Response, onDelta: (kind: 'text' | 'reasoning', text: string) => void) {
  const calls = new Map<number, ToolCall>();
  const details = new Map<number | string, ReasoningDetail>();
  let content = '';
  let finishReason: string | null = null;
  let reasoningContent = '';
  let reasoning = '';
  let received = false;
  let size = 0;

  function readChunk(chunk: Chunk) {
    if (!chunk || chunk.error) throw new Error('模型在回复中返回了错误');
    const choice = chunk.choices?.find(item => (item.index ?? 0) === 0);
    if (!choice) return;
    received = true;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta ?? choice.message;
    if (!delta) return;

    // Preserve provider reasoning for follow-up calls within this tool loop.
    // Only the displayable text goes to the browser.
    const native = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
    const plain = typeof delta.reasoning === 'string' ? delta.reasoning : '';
    reasoningContent += native;
    reasoning += plain;
    let described = '';
    for (const [index, detail] of (delta.reasoning_details ?? []).entries()) {
      if (!detail || typeof detail !== 'object') continue;
      const key = detail.index ?? detail.id ?? index;
      const previous = details.get(key);
      const next = { ...previous, ...detail, id: detail.id ?? previous?.id, type: detail.type ?? previous?.type };
      for (const field of ['text', 'summary', 'data', 'signature'] as const) {
        if (typeof detail[field] === 'string') next[field] = (previous?.[field] ?? '') + detail[field];
        else if (previous?.[field]) next[field] = previous[field];
      }
      details.set(key, next);
      if (next.type === 'reasoning.text') described += detail.text ?? '';
      if (next.type === 'reasoning.summary') described += detail.summary ?? '';
    }
    const thought = native || plain || described;
    if (thought) onDelta('reasoning', thought);

    const text = delta.content ?? delta.refusal;
    if (typeof text === 'string' && text) {
      content += text;
      onDelta('text', text);
    }
    for (const [position, part] of (delta.tool_calls ?? []).entries()) {
      const index = part.index ?? position;
      if (!Number.isInteger(index) || index < 0 || index >= 8 || (part.type && part.type !== 'function')) throw new Error('模型返回了无效的工具请求');
      const call = calls.get(index) ?? { id: '', type: 'function', function: { name: '', arguments: '' } };
      call.id = part.id ?? call.id;
      call.function.name += part.function?.name ?? '';
      call.function.arguments += part.function?.arguments ?? '';
      calls.set(index, call);
    }
  }

  if (response.headers.get('content-type')?.includes('text/event-stream') && response.body) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream({ maxBufferSize: 1024 * 1024 })).getReader();
    let reachedEnd = false;
    try {
      while (true) {
        const event = await reader.read();
        if (event.done) break;
        if (event.value.data.trim() === '[DONE]') { reachedEnd = true; break; }
        size += event.value.data.length;
        if (size > 2 * 1024 * 1024) throw new Error('模型回复超过大小上限');
        readChunk(JSON.parse(event.value.data) as Chunk);
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (!reachedEnd && !finishReason) throw new Error('模型连接中断，已保留收到的内容');
  } else {
    // Compatible gateways may send one JSON response even with stream enabled.
    readChunk(await response.json() as Chunk);
  }

  if (!received) throw new Error('模型返回格式与 Chat Completions 不兼容');
  const toolCalls = [...calls.entries()].sort(([a], [b]) => a - b).map(([, call]) => call);
  if (toolCalls.some(call => !call.id || !call.function.name)) throw new Error('模型返回了不完整的工具请求');
  const continuation: ProviderReasoning = {};
  if (reasoningContent) continuation.reasoning_content = reasoningContent;
  if (details.size) continuation.reasoning_details = [...details.values()];
  else if (reasoning && !reasoningContent) continuation.reasoning = reasoning;
  return { content, finishReason: finishReason as string | null, toolCalls, continuation };
}
