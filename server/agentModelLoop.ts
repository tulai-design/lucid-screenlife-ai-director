import { setTimeout as delay } from 'node:timers/promises';
import type { AgentEvent, StudioRole } from '../src/director/agentProtocol.ts';
import type { AgentTool } from '../src/director/agentPrompts.ts';
import { measureContext, type ContextUsage } from '../src/director/contextProtocol.ts';
import { MODEL_PROTOCOL_LABELS } from '../src/director/modelReasoning.ts';
import { AgentTimeoutError, startAgentDeadline } from './agentDeadline.ts';
import { ChatCompletionError, readChatCompletion } from './chatCompletion.ts';
import { readNativeCompletion } from './nativeModelStream.ts';
import { buildModelRequest, type ProviderMessage } from './modelRequest.ts';
import type { Provider } from './directorModels.ts';
type Emit = (event: AgentEvent) => void;
const RETRYABLE_MODEL_STATUS = new Set([408, 500, 502, 503, 504, 529]);
const usageUnsupported = new WeakSet<Provider>();
export async function streamReply(
  provider: Provider, messages: ProviderMessage[], parentSignal: AbortSignal,
  trace: { emit: Emit; id: string; member: StudioRole; step: number; idleSeconds: number; prefixKey?: string; l1Tokens?: number }, text = '', tools?: AgentTool[],
) {
  const { emit, id, member, step, idleSeconds } = trace;
  const counts = measureContext(messages, tools);
  const initialRequest = buildModelRequest(provider, messages, tools, !usageUnsupported.has(provider));
  let usage: ContextUsage = { member, profileId: provider.id, model: provider.model, modelLabel: provider.label,
    reasoningEffort: initialRequest.effort, contextWindow: provider.contextWindow, step, counts, prefixKey: trace.prefixKey, l1Tokens: trace.l1Tokens, cacheStatus: 'not_reported', status: 'streaming', updatedAt: Date.now() };
  function reportUsage(change: Partial<ContextUsage> = {}) {
    usage = { ...usage, ...change, updatedAt: Date.now() };
    emit({ type: 'context-usage', id, usage });
  }
  reportUsage();
  let lastUsageUpdate = Date.now();
  let thoughtStart: number | undefined;
  let writing = false;
  const finishThought = () => {
    if (thoughtStart === undefined) return;
    emit({ type: 'reasoning-end', id, step, durationMs: Math.round(performance.now() - thoughtStart) });
    thoughtStart = undefined;
  };
  const onDelta = (kind: 'text' | 'reasoning', chunk: string) => {
    if (kind === 'reasoning') {
      thoughtStart ??= performance.now();
      emit({ type: 'reasoning-delta', id, step, delta: chunk });
      return;
    }
    finishThought();
    const delta = !writing && text ? `\n\n${chunk}` : chunk;
    writing = true;
    text += delta;
    emit({ type: member === 'director' ? 'text-delta' : 'member-text', id, delta });
  };
  const idle = startAgentDeadline(parentSignal, idleSeconds * 1000, `模型连续 ${idleSeconds} 秒未返回进展，已停止等待`);
  const { signal } = idle;
  let requestId: string | undefined;
  let request = initialRequest;
  try {
    let retryAllowed = true;
    for (;;) {
      requestId = undefined;
      try {
        const response = await fetch(request.url, {
          method: 'POST', redirect: 'error', signal,
          headers: request.headers,
          body: JSON.stringify(request.body),
        }).catch(() => {
          signal.throwIfAborted();
          throw new ChatCompletionError('stream', '无法连接模型服务，请检查 API 地址', true);
        });
        requestId = ['x-request-id', 'request-id', 'x-aihubmix-request-id']
          .map(header => response.headers.get(header))
          .find((value): value is string => Boolean(value && /^[A-Za-z0-9_.:-]{1,128}$/.test(value)));
        if (!response.ok) {
          // Older compatible gateways may reject this optional argument. A
          // rejected HTTP request has not streamed any output to replay.
          const badRequest = response.status === 400 || response.status === 422;
          if (badRequest) {
            const detail = await readProviderError(response);
            if (request.protocol === 'chat-completions' && !usageUnsupported.has(provider) && /stream[_ ]options|include[_ ]usage/i.test(detail)) {
              usageUnsupported.add(provider);
              request = buildModelRequest(provider, messages, tools, false);
              continue;
            }
            if (/reasoning[_ .-]effort|think(?:ing)?[_ .-]?(?:level|budget|config)|output_config|budget_tokens/i.test(detail)) {
              throw new ChatCompletionError('upstream', `供应商拒绝了当前思考设置（${MODEL_PROTOCOL_LABELS[request.protocol]}）。请检查模型档位和接口协议`);
            }
          }
          await response.body?.cancel().catch(() => {});
          const advice = response.status === 429 ? '，服务商限流，请稍后再试'
            : response.status === 401 || response.status === 403 ? '，请检查 API Key 和模型权限'
            : response.status === 404 || response.status === 405 ? `，请核对模型 ID 及 ${MODEL_PROTOCOL_LABELS[request.protocol]} 接口` : '';
          throw new ChatCompletionError('upstream', `模型请求失败（HTTP ${response.status}）${advice}`, RETRYABLE_MODEL_STATUS.has(response.status));
        }
        const onProgress = (output: number) => {
          idle.refresh();
          counts.output = output;
          if (Date.now() - lastUsageUpdate >= 200) {
            lastUsageUpdate = Date.now();
            reportUsage({ counts: { ...counts } });
          }
        };
        const reply = request.protocol === 'chat-completions'
          ? await readChatCompletion(response, onDelta, onProgress)
          : await readNativeCompletion(response, request.protocol, onDelta, onProgress);
        signal.throwIfAborted();
        reportUsage({ counts: { ...counts, output: reply.estimatedOutputTokens }, resolvedModel: reply.model,
          contextWindow: reply.model && reply.model !== provider.model ? undefined : provider.contextWindow,
          cachedInputTokens: reply.usage?.cachedInputTokens, cacheWriteTokens: reply.usage?.cacheWriteTokens, cacheStatus: reply.usage?.cachedInputTokens !== undefined || reply.usage?.cacheWriteTokens !== undefined ? 'reported' : 'not_reported', reportedInputTokens: reply.usage?.inputTokens, reportedOutputTokens: reply.usage?.outputTokens, status: 'complete' });
        if (reply.finishReason === 'length') throw new ChatCompletionError('upstream', '模型输出达到长度上限，请缩小本次修改范围');
        if (reply.finishReason === 'content_filter' && !reply.content) throw new ChatCompletionError('upstream', '模型服务停止了本次生成，没有返回可显示的正文');
        return { ...reply, text };
      } catch (failure) {
        signal.throwIfAborted();
        if (retryAllowed && failure instanceof ChatCompletionError && failure.retryable) {
          retryAllowed = false;
          await delay(350, undefined, { signal });
          continue;
        }
        const reason = failure instanceof ChatCompletionError || (failure instanceof Error && failure.message === '模型回复超过大小上限')
          ? failure.message : '模型响应格式解析失败';
        throw new Error(`${reason}${requestId ? ` · 请求 ID ${requestId}` : ''}`);
      } finally { finishThought(); }
    }
  } catch (failure) {
    if (usage.status === 'streaming') reportUsage({ counts: { ...usage.counts, output: counts.output ?? usage.counts.output }, status: 'interrupted' });
    parentSignal.throwIfAborted();
    const reason = signal.reason;
    if (requestId && reason instanceof AgentTimeoutError) {
      throw new AgentTimeoutError(`${reason.message} · 请求 ID ${requestId}`);
    }
    signal.throwIfAborted();
    throw failure;
  } finally { idle.clear(); }
}

async function readProviderError(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  let message = '';
  const decoder = new TextDecoder();
  try {
    while (message.length < 4000) {
      const item = await reader.read();
      if (item.done) break;
      message += decoder.decode(item.value, { stream: true });
    }
    return message.slice(0, 4000);
  } catch { return ''; }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

