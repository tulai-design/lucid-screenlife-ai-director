import type { AgentTool } from '../src/director/agentPrompts.ts';
import type { PromptPart } from '../src/director/contextProtocol.ts';
import { modelProviderForUrl } from '../src/director/modelProviders.ts';
import { reasoningParameters, type ModelProtocol, type ReasoningEffort } from '../src/director/modelReasoning.ts';
import type { ProviderReasoning, ToolCall } from './chatCompletion.ts';

type MessagePart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type TextMessage = { role: 'user'; content: string | MessagePart[] } | { role: 'system'; content: string };
export type ProviderMessage = (TextMessage
  | ({ role: 'assistant'; content: string | null; tool_calls?: ToolCall[]; nativeItems?: Record<string, unknown>[] } & ProviderReasoning)
  | { role: 'tool'; tool_call_id: string; content: string }) & { contextParts?: PromptPart[]; cacheable?: boolean };

type ModelConnection = { model: string; baseUrl: string; apiKey: string; protocol?: ModelProtocol; reasoningEffort?: ReasoningEffort };

function endpointBase(raw: string) {
  return raw.replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|messages|models)$/, '');
}

function nativeImage(url: string) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([\w+/=]+)$/.exec(url);
  if (!match) throw new Error('此模型接口只接受本轮上传的 PNG、JPEG 或 WebP 图片');
  return { mime: match[1], data: match[2] };
}

function responsesInput(messages: ProviderMessage[]) {
  const input: object[] = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      input.push({ type: 'function_call_output', call_id: message.tool_call_id, output: message.content });
    } else if (message.role === 'assistant' && message.nativeItems?.length) input.push(...message.nativeItems);
    else if (message.role === 'user' && Array.isArray(message.content)) {
      input.push({ role: 'user', content: message.content.map(part => part.type === 'text'
        ? { type: 'input_text', text: part.text } : { type: 'input_image', image_url: part.image_url.url, detail: 'auto' }) });
    } else if (message.content) input.push({ role: message.role === 'system' ? 'developer' : message.role, content: message.content });
  }
  return input;
}

function claudeInput(messages: ProviderMessage[], caching = false) {
  const system: { type: string; text: string; cache_control?: { type: string } }[] = [];
  const conversation: { role: 'user' | 'assistant'; content: object[] }[] = [];
  function add(role: 'user' | 'assistant', blocks: object[]) {
    if (!blocks.length) return;
    const previous = conversation.at(-1);
    if (role === 'user' && previous?.role === 'user') previous.content.push(...blocks);
    else conversation.push({ role, content: blocks });
  }
  for (const message of messages) {
    if (message.role === 'system') system.push({ type: 'text', text: message.content, ...(caching && message.cacheable && { cache_control: { type: 'ephemeral' } }) });
    else if (message.role === 'tool') add('user', [{ type: 'tool_result', tool_use_id: message.tool_call_id, content: message.content }]);
    else if (message.role === 'assistant' && message.nativeItems?.length) add('assistant', message.nativeItems);
    else if (message.role === 'user' && Array.isArray(message.content)) add('user', message.content.map(part => {
      if (part.type === 'text') return { type: 'text', text: part.text };
      const { mime, data } = nativeImage(part.image_url.url);
      return { type: 'image', source: { type: 'base64', media_type: mime, data } };
    }));
    else if (typeof message.content === 'string' && message.content) add(message.role, [{ type: 'text', text: message.content }]);
  }
  return { ...(system.length && { system: caching ? system : system.map(block => block.text).join('\n\n') }), messages: conversation };
}

function geminiInput(messages: ProviderMessage[]) {
  const system: { text: string }[] = [];
  const contents: { role: 'user' | 'model'; parts: object[] }[] = [];
  const callNames = new Map<string, string>();
  const callIds = new Set<string>();
  function add(role: 'user' | 'model', parts: object[]) {
    if (!parts.length) return;
    const previous = contents.at(-1);
    if (role === 'user' && previous?.role === 'user') previous.parts.push(...parts);
    else contents.push({ role, parts });
  }
  for (const message of messages) {
    if (message.role === 'system') system.push({ text: message.content });
    else if (message.role === 'tool') {
      const id = message.tool_call_id;
      const name = callNames.get(id);
      if (!name) throw new Error('Gemini 工具回执缺少对应的调用');
      const value: unknown = JSON.parse(message.content);
      add('user', [{ functionResponse: { name, ...(callIds.has(id) && { id }), response: value && typeof value === 'object' && !Array.isArray(value) ? value : { result: value } } }]);
    } else if (message.role === 'assistant' && message.nativeItems?.length) {
      let index = 0;
      for (const item of message.nativeItems) {
        const call = item.functionCall as { name?: string; id?: string } | undefined;
        if (!call?.name) continue;
        const id = message.tool_calls?.[index++]?.id;
        if (id) callNames.set(id, call.name);
        if (call?.id) callIds.add(call.id);
      }
      add('model', message.nativeItems);
    } else if (message.role === 'user' && Array.isArray(message.content)) add('user', message.content.map(part => {
      if (part.type === 'text') return { text: part.text };
      const { mime, data } = nativeImage(part.image_url.url);
      return { inlineData: { mimeType: mime, data } };
    }));
    else if (typeof message.content === 'string' && message.content) add(message.role === 'assistant' ? 'model' : 'user', [{ text: message.content }]);
  }
  return { contents, ...(system.length && { systemInstruction: { parts: system } }) };
}

export function geminiBaseUrl(baseUrl: string) {
  const gateway = modelProviderForUrl(baseUrl);
  const base = endpointBase(baseUrl).replace(/\/(?:v1beta|v1)(?:\/openai)?$/, '');
  if (gateway === 'aihubmix') return `${base}/gemini/v1beta`;
  return `${base}/v1beta`;
}

export function buildModelRequest(provider: ModelConnection, messages: ProviderMessage[], tools?: AgentTool[], includeUsage = true) {
  const { protocol, effort, parameters } = reasoningParameters(provider, provider.reasoningEffort, Boolean(tools?.length));
  const root = endpointBase(provider.baseUrl);
  const url = new URL(root);
  const gateway = modelProviderForUrl(root);
  const base = protocol === 'chat-completions' && url.hostname === 'generativelanguage.googleapis.com' && !url.pathname.endsWith('/openai')
    ? `${geminiBaseUrl(root)}/openai` : root;
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  if (protocol === 'openai-responses') return { protocol, effort, headers, url: `${base}/responses`, body: {
    model: provider.model, input: responsesInput(messages), stream: true, store: false, ...parameters,
    ...(effort !== 'none' && { include: ['reasoning.encrypted_content'] }),
    ...(tools?.length && { tools: tools.map(tool => ({ type: 'function', ...tool.function, strict: false })), tool_choice: 'auto' }),
  } };
  if (protocol === 'anthropic-messages') {
    if (provider.apiKey) {
      delete headers.Authorization;
      headers['x-api-key'] = provider.apiKey;
    }
    headers['anthropic-version'] = gateway === 'apimart' ? '2025-10-01' : '2023-06-01';
    const apiBase = url.hostname === 'api.anthropic.com' && url.pathname === '/' ? `${url.origin}/v1` : base;
    return { protocol, effort, headers, url: `${apiBase}/messages`, body: {
      model: provider.model, stream: true, ...claudeInput(messages, url.hostname === 'api.anthropic.com'), ...parameters,
      ...(tools?.length && { tool_choice: { type: 'auto' }, tools: tools.map(({ function: { name, description, parameters: input_schema } }) => ({ name, description, input_schema })) }),
    } };
  }
  if (protocol === 'gemini-native') {
    if (provider.apiKey && gateway !== 'apimart') {
      delete headers.Authorization;
      headers['x-goog-api-key'] = provider.apiKey;
    }
    const model = provider.model.replace(/^models\//, '');
    return { protocol, effort, headers, url: `${geminiBaseUrl(base)}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, body: {
      ...geminiInput(messages), ...parameters,
      ...(tools?.length && { tools: [{ functionDeclarations: tools.map(({ function: { name, description, parameters: parametersJsonSchema } }) => ({ name, description, parametersJsonSchema })) }] }),
    } };
  }
  return { protocol, effort, headers, url: `${base}/chat/completions`, body: {
    model: provider.model, stream: true, ...parameters,
    messages: messages.map(({ contextParts: _context, cacheable: _cache, ...message }) => message),
    ...(tools?.length && { tools, tool_choice: 'auto' }),
    ...(includeUsage && { stream_options: { include_usage: true } }),
  } };
}
