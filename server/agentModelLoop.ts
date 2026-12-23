import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { AgentEvent, StudioRole } from '../src/director/agentProtocol.ts';
import type { AgentTool } from '../src/director/agentPrompts.ts';
import { measureContext, type ContextUsage, type StreamTiming } from '../src/director/contextProtocol.ts';
import type { RequestDiagnostic } from '../src/director/modelDiagnostics.ts';
import { MODEL_PROTOCOL_LABELS } from '../src/director/modelReasoning.ts';
import { AgentTimeoutError, startAgentDeadline } from './agentDeadline.ts';
import { ChatCompletionError, readChatCompletion, type ModelMetadata } from './chatCompletion.ts';
import { diagnosticError, diagnosticSnapshot, observeResponse, responseMetadata, sanitizeDiagnostic } from './diagnostics.ts';
import { estimateModelCost } from './modelPricing.ts';
import { cachedContextWindow } from './modelContextWindows.ts';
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
  const baseCounts = measureContext(messages, tools);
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
  if (provider.invokeTulai) {
    const startedAt = Date.now();
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    const stream: StreamTiming = { textChunks: 0 };
    let previousTextMs: number | undefined;
    let usage: ContextUsage = {
      requestKey: randomUUID(),
      member, profileId: provider.id, model: provider.label, modelLabel: provider.label, reasoningEffort: provider.reasoningEffort,
      contextWindow: provider.contextWindow, step, counts: baseCounts, startedAt,
      cacheStatus: 'not_reported', status: 'streaming', updatedAt: startedAt,
    };
    emit({ type: 'context-usage', id, usage });
    try {
      const result = await provider.invokeTulai(messages, tools, signal,
        delta => {
          idle.refresh();
          const ms = elapsed();
          if (previousTextMs !== undefined) stream.maxGapMs = Math.max(stream.maxGapMs ?? 0, ms - previousTextMs);
          stream.firstTextMs ??= ms;
          stream.textChunks++;
          previousTextMs = ms;
          onDelta('text', delta);
        },
        delta => {
          idle.refresh();
          stream.firstReasoningMs ??= elapsed();
          onDelta('reasoning', delta);
        }, provider.reasoningEffort, progress => {
          if (progress.phase === 'wallet') { idle.refresh(); return; }
          if (progress.phase === 'text') {
            const { firstMs, lastMs, chunks } = progress;
            stream.upstream = { firstMs, lastMs, chunks };
            return;
          }
          if (progress.phase === 'snapshot' || progress.phase === 'receipt') {
            stream.fallback ??= progress.phase;
            return;
          }
          const key = progress.phase === 'tool' ? 'toolMs' : 'responseMs';
          if (stream[key] !== undefined || !('elapsedMs' in progress)) return;
          stream[key] = progress.elapsedMs;
          idle.refresh();
          emit({ type: 'context-usage', id, usage: { ...usage, stream: { ...stream }, updatedAt: Date.now() } });
        }, member === 'director' ? 'director' : id);
      signal.throwIfAborted();
      const toolCalls = (result.toolCalls ?? []).map(call => ({
        id: call.id, type: 'function' as const, function: { name: call.name, arguments: JSON.stringify(call.arguments) },
      }));
      usage = { ...usage, status: 'complete',
        reportedInputTokens: result.usage?.input, reportedOutputTokens: result.usage?.output };
      return { content: result.text ?? '', text, toolCalls, continuation: {}, finishReason: result.finishReason ?? null };
    } finally {
      finishThought();
      idle.clear();
      if (usage.status === 'streaming') usage = { ...usage, status: 'interrupted' };
      emit({ type: 'context-usage', id, usage: { ...usage, stream, updatedAt: Date.now(), endedAt: Date.now() } });
    }
  }
  let requestId: string | undefined;
  let attempt = 0;
  try {
    let request = buildModelRequest(provider, messages, tools, !usageUnsupported.has(provider));
    let retryAllowed = true;
    for (;;) {
      requestId = undefined;
      attempt++;
      const counts = { ...baseCounts, output: 0 };
      let capture: ReturnType<typeof observeResponse> | undefined;
      let metadata: Parameters<ModelMetadata>[0] = {};
      const onMetadata: ModelMetadata = value => { metadata = value; };
      const requestKey = randomUUID();
      const startedAt = Date.now();
      let usage: ContextUsage = {
        member, profileId: provider.id, model: provider.model, modelLabel: provider.label, reasoningEffort: request.effort,
        contextWindow: provider.contextWindow, contextWindowSource: provider.contextWindowSource,
        step, counts: { ...counts }, requestKey, requestAttempt: attempt, startedAt,
        prefixKey: trace.prefixKey, l1Tokens: trace.l1Tokens, cacheStatus: 'not_reported', status: 'streaming', updatedAt: startedAt,
      };
      function reportUsage(change: Partial<ContextUsage> = {}) {
        usage = { ...usage, ...change, updatedAt: Date.now() };
        usage.cost ??= estimateModelCost(provider.model, provider.baseUrl, usage);
        emit({ type: 'context-usage', id, usage });
      }
      const diagnostic: RequestDiagnostic = { id: requestKey, step, attempt, startedAt, model: provider.model,
        protocol: request.protocol, endpoint: diagnosticSnapshot(request.url, [provider.apiKey]).text, status: 'running',
        request: diagnosticSnapshot({ method: 'POST', url: request.url, headers: request.headers, body: request.body }, [provider.apiKey]) };
      reportUsage();
      emit({ type: 'model-request', id, diagnostic: { ...diagnostic } });
      try {
        let response = await fetch(request.url, {
          method: 'POST', redirect: 'error', signal,
          headers: request.headers,
          body: JSON.stringify(request.body),
        }).catch(cause => {
          signal.throwIfAborted();
          throw new ChatCompletionError('stream', '无法连接模型服务，请检查 API 地址', true, { cause });
        });
        Object.assign(diagnostic, responseMetadata(response, [provider.apiKey]));
        requestId = diagnostic.requestId?.match(/^[A-Za-z0-9_.:-]{1,128}$/)?.[0];
        capture = observeResponse(response, [provider.apiKey]);
        response = capture.response;
        if (!response.ok) {
          // Older compatible gateways may reject this optional argument. A
          // rejected HTTP request has not streamed any output to replay.
          const detail = await readProviderError(response);
          const badRequest = response.status === 400 || response.status === 422;
          if (badRequest) {
            if (request.protocol === 'chat-completions' && !usageUnsupported.has(provider) && /stream[_ ]options|include[_ ]usage/i.test(detail)) {
              usageUnsupported.add(provider);
              diagnostic.status = 'failed';
              diagnostic.error = diagnosticError(new ChatCompletionError('upstream', '上游不支持 stream_options，下一次请求将移除该可选参数'));
              request = buildModelRequest(provider, messages, tools, false);
              continue;
            }
            if (/reasoning[_ .-]effort|think(?:ing)?[_ .-]?(?:level|budget|config)|output_config|budget_tokens/i.test(detail)) {
              throw new ChatCompletionError('upstream', `供应商拒绝了当前思考设置（${MODEL_PROTOCOL_LABELS[request.protocol]}）。请检查模型档位和接口协议`);
            }
          }
          const advice = response.status === 429 ? '，服务商限流，请稍后再试'
            : response.status === 401 || response.status === 403 ? '，请检查 API Key 和模型权限'
            : response.status === 404 || response.status === 405 ? `，请核对模型 ID 及 ${MODEL_PROTOCOL_LABELS[request.protocol]} 接口` : '';
          throw new ChatCompletionError('upstream', `模型请求失败（HTTP ${response.status}）${advice}`, RETRYABLE_MODEL_STATUS.has(response.status));
        }
        let lastUsageUpdate = startedAt;
        const onProgress = (output: number) => {
          idle.refresh();
          counts.output = output;
          if (Date.now() - lastUsageUpdate >= 200) {
            lastUsageUpdate = Date.now();
            reportUsage({ counts: { ...counts }, cost: undefined });
          }
        };
        const reply = request.protocol === 'chat-completions'
          ? await readChatCompletion(response, onDelta, onProgress, onMetadata)
          : await readNativeCompletion(response, request.protocol, onDelta, onProgress, onMetadata);
        signal.throwIfAborted();
        counts.output = reply.estimatedOutputTokens;
        metadata = reply;
        if (reply.finishReason === 'length') throw new ChatCompletionError('upstream', '模型输出达到长度上限，请缩小本次修改范围');
        if (reply.finishReason === 'content_filter' && !reply.content) throw new ChatCompletionError('upstream', '模型服务停止了本次生成，没有返回可显示的正文');
        diagnostic.status = 'completed';
        return { ...reply, text };
      } catch (failure) {
        diagnostic.status = parentSignal.aborted ? 'cancelled' : 'failed';
        diagnostic.error = diagnosticError(failure, signal);
        signal.throwIfAborted();
        if (retryAllowed && failure instanceof ChatCompletionError && failure.retryable) {
          retryAllowed = false;
          await delay(350, undefined, { signal });
          continue;
        }
        const reason = failure instanceof ChatCompletionError || (failure instanceof Error && failure.message === '模型回复超过大小上限')
          ? failure.message : '模型响应格式解析失败';
        // Preserve the failure category for handoff routing after retries are exhausted.
        throw new ChatCompletionError(failure instanceof ChatCompletionError ? failure.kind : 'format',
          `${reason}${requestId ? ` · 请求 ID ${requestId}` : ''}`, false, { cause: failure });
      } finally {
        finishThought();
        diagnostic.endedAt = Date.now();
        diagnostic.finishReason = metadata.finishReason;
        diagnostic.response = capture?.snapshot();
        const reported = metadata.usage;
        const upstream = metadata.model && metadata.model !== provider.model ? metadata.model : undefined;
        const contextWindow = upstream ? cachedContextWindow(provider.baseUrl, upstream) : provider.contextWindow;
        reportUsage({ counts: { ...counts }, resolvedModel: metadata.model,
          contextWindow, contextWindowSource: upstream ? (contextWindow ? 'models.dev' : undefined) : provider.contextWindowSource,
          cachedInputTokens: reported?.cachedInputTokens, cacheWriteTokens: reported?.cacheWriteTokens,
          cacheStatus: reported?.cachedInputTokens !== undefined || reported?.cacheWriteTokens !== undefined ? 'reported' : 'not_reported',
          reportedInputTokens: reported?.inputTokens, reportedOutputTokens: reported?.outputTokens,
          status: diagnostic.status === 'completed' ? 'complete' : 'interrupted', endedAt: diagnostic.endedAt,
          cost: diagnostic.status !== 'completed' && (diagnostic.httpStatus === undefined || diagnostic.httpStatus >= 400) && !reported
            ? { status: 'unknown', source: 'models.dev', tokensEstimated: true, reason: '上游没有返回用量，无法确认本次尝试是否计费', notes: [] }
            : undefined });
        diagnostic.usage = usage;
        if (diagnostic.error) diagnostic.error = sanitizeDiagnostic(diagnostic.error, [provider.apiKey]) as RequestDiagnostic['error'];
        emit({ type: 'model-request', id, diagnostic });
      }
    }
  } catch (failure) {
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
    while (message.length < 192000) {
      const item = await reader.read();
      if (item.done) break;
      message += decoder.decode(item.value, { stream: true });
    }
    return (message + decoder.decode()).slice(0, 192000);
  } catch { return ''; }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

