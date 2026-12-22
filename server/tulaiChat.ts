import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { CreditPause, maximumCharge, maxTurnUnits, selectedTiers, tierTerms, visionUnavailable, type TulaiEvent, type TulaiTier } from '../src/director/tulai.ts';
import type { AgentTool } from '../src/director/agentPrompts.ts';
import type { ModelProfile, RoleSettings } from '../src/director/agentProtocol.ts';
import type { ChatDelivery, ChatProgress, ChatQuote, ChatRequest, Message, UserPart } from './tulaiClient.ts';
import type { StudioSession } from './tulaiStudio.ts';
import type { ProviderMessage } from './modelRequest.ts';
import type { Provider } from './directorModels.ts';
import { BodyError } from './localHttp.ts';

export type TulaiInvocation = (messages: ProviderMessage[], tools: AgentTool[] | undefined, signal: AbortSignal,
  onText: (delta: string) => void, onReasoning?: (delta: string) => void, reasoningEffort?: ChatRequest['reasoningEffort'],
  onProgress?: (progress: ChatProgress) => void) => Promise<ChatDelivery>;
type Send = (event: TulaiEvent) => void;
const disconnected = '创作授权已失效，请重新连接图来账号。';
const changed = '档位或价格已变化，请刷新档位后重新选择。';
const missing = '此档位已停用或暂不支持工具调用，请重新选择。';
const invalidImage = '图片无法读取，请重新选择 JPEG、PNG 或 WebP 静态图片。';

// This list is shared by the HTTP entry and the agent. New standalone
// capabilities stay unavailable to hosted workspaces until explicitly scoped.
export function tulaiRoute(method: string | undefined, path: string) {
  if (method === 'GET' && (path === '/config' || path === '/tools')) return 'catalog';
  if (method === 'GET' && path === '/receipts') return 'verified';
  if (method === 'POST' && (path === '/run' || path === '/context/compact' ||
      /^\/(?:stage-check|workspace-receipt|manuscript-save)\/[a-f0-9-]{36}$/.test(path))) return 'verified';
}

function needsCredits(error: unknown) {
  const code = (error as { message?: string } | null)?.message;
  return code === 'CREDITS_LOW' || code === 'TURN_LIMIT_EXCEEDED';
}

function explain(error: unknown, tierId?: string) {
  if (error instanceof BodyError || error instanceof CreditPause) return error;
  const failure = error as { message?: string; status?: number; name?: string };
  if (tierId && needsCredits(error)) return new CreditPause(tierId);
  const message = ({
    TASK_DENIED: disconnected, LOGIN_REQUIRED: disconnected,
    TURN_LIMIT_CHANGED: changed, TASK_CHANGED: changed,
    GENERATION_UNAVAILABLE: missing, TOOLS_UNAVAILABLE: missing,
    VISION_UNAVAILABLE: visionUnavailable, INVALID_CHAT_IMAGE: invalidImage,
    EFFORT_UNAVAILABLE: '此档位已不支持所选思考强度，请刷新后重新选择。',
    QUOTE_EXPIRED: '报价已过期，请重新发起。', RATE_LIMITED: '请求较多，请稍后再试。',
  } as Record<string, string>)[failure?.message ?? ''];
  return new BodyError(typeof message === 'string' ? message : failure?.name === 'ZodError'
    ? '本次内容超出对话限制，请减少附件或压缩上下文。'
    : '图来 AI 暂时无法连接，请在账号中心核对本轮订单。', 409);
}

// Strip provider-only reasoning, prompt annotations and native call metadata.
// Leading system blocks carry different parts of Lucid's instructions.
export function chatMessages(input: ProviderMessage[], vision = false) {
  const messages: Message[] = [];
  let imageCount = 0, imageChars = 0;
  for (const row of input) {
    if (row.role === 'system') {
      if (!messages.length) messages.push({ role: 'system', content: row.content });
      else if (messages.length === 1 && messages[0].role === 'system') messages[0].content += '\n\n' + row.content;
      else throw new BodyError('对话中的系统指令位置无效。');
    } else if (row.role === 'user') {
      if (typeof row.content === 'string') {
        messages.push({ role: 'user', content: row.content });
        continue;
      }
      const parts = row.content.map((part): UserPart => {
        if (part.type === 'text') return { type: 'text', text: part.text };
        if (!vision) throw new BodyError(visionUnavailable);
        const url = part.image_url.url;
        const prefix = /^data:(image\/[a-z]+);base64,/.exec(url);
        const mimeType = prefix?.[1];
        if (!prefix || (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp')) {
          throw new BodyError(invalidImage);
        }
        const data = url.slice(prefix[0].length);
        if (!data || data.length % 4 !== 0 || data.length > 2 * 1024 * 1024 ||
            !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BodyError(invalidImage);
        imageChars += data.length;
        if (++imageCount > 6 || imageChars > 8 * 1024 * 1024) throw new BodyError('图片过多或过大，请减少图片后重试。');
        return { type: 'image', mimeType, data };
      });
      const content = parts.every(part => part.type === 'text') ? parts.map(part => part.text).join('\n') : parts;
      messages.push({ role: 'user', content });
    } else if (row.role === 'tool') {
      messages.push({ role: 'tool', callId: row.tool_call_id, content: row.content });
    } else {
      const toolCalls = row.tool_calls?.map(call => {
        let args;
        try { args = JSON.parse(call.function.arguments); }
        catch { throw new BodyError('工具参数无效，本轮已停止。'); }
        if (!args || typeof args !== 'object' || Array.isArray(args)) throw new BodyError('工具参数无效，本轮已停止。');
        return { id: call.id, name: call.function.name, arguments: args };
      });
      messages.push({ role: 'assistant', content: row.content || null, ...(toolCalls?.length && { toolCalls }) });
    }
  }
  return messages;
}

function validReceipt(row: ChatQuote | ChatDelivery, tier: TulaiTier, request: ChatRequest) {
  return row.kind === 'chat' && row.productId === 'lucid' && row.serviceId === tier.id && row.tier === tier.tier &&
    row.deliveryVersion === tier.deliveryVersion && isDeepStrictEqual(row.rate, tier.rate) && row.units === maximumCharge(tier.rate) &&
    row.turnId === request.turnId && row.turnLimit === request.turnLimit &&
    row.turn?.id === request.turnId && row.turn.limit === request.turnLimit;
}

export function invocation(session: StudioSession, tier: TulaiTier, turnId: string, turnLimit: number, send: Send): TulaiInvocation {
  const { client, lifetime, identity } = session;
  return async (messages, tools, parent, onText, onReasoning, reasoningEffort, onProgress) => {
    if (reasoningEffort && !tier.chat.efforts?.includes(reasoningEffort)) throw new BodyError('此档位不支持所选思考强度，请重新选择。');
    const signal = AbortSignal.any([parent, lifetime.signal]);
    const request: ChatRequest = {
      messages: chatMessages(messages, tier.chat.vision), requestKey: randomUUID(), serviceId: tier.id, turnId, turnLimit,
      ...(reasoningEffort && { reasoningEffort }),
      // Lucid's generated schemas can contain optional keys with undefined
      // values. Send the same JSON representation as the standalone client.
      ...(tools?.length && { tools: tools.map(tool => ({ name: tool.function.name,
        description: tool.function.description, parameters: JSON.parse(JSON.stringify(tool.function.parameters)) })) }),
    };
    let quote: ChatQuote | undefined;
    let submitted = false;
    const receipt = (status: 'pending' | 'delivered' | 'closed', row?: ChatDelivery) => {
      send({ type: 'tulai-receipt', order: quote!.id, createdAt: row?.createdAt, tier: tier.tier, turn: turnId, status,
        charged: row?.charged ?? 0, total: row?.turn.charged ?? quote!.turn.charged });
    };
    try {
      signal.throwIfAborted();
      if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
      quote = await client.quoteChat(request);
      if (!validReceipt(quote, tier, request) || quote.requestKey !== request.requestKey || quote.uid !== identity.uid ||
        !(Date.parse(quote.expiresAt) > Date.now())) throw new BodyError(changed);
      if (quote.units > quote.turn.remaining || quote.units > quote.available) throw new CreditPause(tier.id);
      signal.throwIfAborted();
      if (identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
      receipt('pending');
      submitted = true;
      let row: ChatDelivery;
      try { row = await client.confirmChat({ ...request, quoteId: quote.id }); }
      catch (error) {
        if (needsCredits(error)) throw error;
        if (error instanceof Error && ['INVALID_CHAT_IMAGE', 'VISION_UNAVAILABLE'].includes(error.message)) {
          receipt('closed');
          throw error;
        }
        // The server might have accepted the charge before the response was lost.
        // Never resubmit a confirmation or synthesize a new order to find out.
        signal.throwIfAborted();
        const original = await client.tasks({ action: 'details', id: quote.id }).catch(() => { throw error; });
        if (original.kind !== 'chat') throw new BodyError(changed);
        row = original;
      }
      if (row.id !== quote.id || !validReceipt(row, tier, request)) throw new BodyError(changed);
      let received = '', receivedReasoning = '';
      const stream = () => client.streamChat({
        id: quote!.id, received, receivedReasoning, signal,
        onProgress: onProgress && (progress => {
          signal.throwIfAborted();
          onProgress(progress);
        }),
        onReasoning: onReasoning && (delta => {
          signal.throwIfAborted();
          receivedReasoning += delta;
          onReasoning(delta);
        }),
        onText(delta) {
          signal.throwIfAborted();
          received += delta;
          onText(delta);
        },
      });
      signal.throwIfAborted();
      try { row = await stream(); }
      catch (error) {
        signal.throwIfAborted();
        const failure = error as { status?: number; message?: string; name?: string };
        if (!(error instanceof TypeError) && failure?.message !== 'STREAM_INTERRUPTED' && failure?.name !== 'TimeoutError') throw error;
        row = await stream();
      }
      signal.throwIfAborted();
      if (row.id !== quote.id || !validReceipt(row, tier, request)) throw new BodyError(changed);
      if (row.status !== 'delivered' || !row.available) {
        if (['failed', 'cancelled', 'stopped', 'delivered'].includes(row.status)) receipt('closed', row);
        throw new BodyError('本次未能取得完整回复，请到图来账号中心查看订单。');
      }
      receipt('delivered', row);
      if ((row.text ?? '') !== received || row.toolCalls?.some(call => !tools?.some(tool => tool.function.name === call.name))) {
        throw new BodyError('回复或工具不符合本次请求，已停止执行。');
      }
      return row;
    } catch (error) {
      if (submitted && signal.aborted && !lifetime.signal.aborted && quote) {
        const id = quote.id;
        void client.tasks({ action: 'details', id }).then(row => {
          if (row.kind === 'chat' && row.id === id && validReceipt(row, tier, request) && row.canCancel) return client.tasks({ action: 'cancel', id });
        }).catch(() => {});
      }
      signal.throwIfAborted();
      const failure = explain(error, tier.id);
      if (failure instanceof CreditPause) send({ type: 'tulai-paused', reason: 'credits', tierId: tier.id });
      throw failure;
    }
  };
}

export function hostedProfile(tulai: TulaiTier): ModelProfile {
  return { id: tulai.id, label: tulai.tier, model: tulai.tier, baseUrl: '', configured: true, hasKey: false,
    contextWindow: tulai.chat.context, tulai };
}

export function createTulaiChat(session: StudioSession) {
  const { identity, lifetime } = session;
  async function list(): Promise<TulaiTier[]> {
    if (!identity.tasks) return [];
    try {
      const services = await session.client.tasks({ action: 'services' });
      if (services.productId !== 'lucid') throw new BodyError(disconnected);
      lifetime.signal.throwIfAborted();
      return services.items.filter(t => t.kind === 'chat').filter(t => t.available && t.chat?.tools &&
        (t.rate.mode === 'fixed' || t.rate.mode === 'tokens' || t.rate.mode === 'meter' && t.rate.unit === '千 Token'))
        .map(({ id, tier, deliveryVersion, rate, chat }) => ({ id, tier, deliveryVersion, rate, chat }));
    } catch (error) { throw explain(error); }
  }
  async function prepare(id: string, roles: RoleSettings | undefined, terms: unknown, send: Send, parent: AbortSignal) {
    const signal = AbortSignal.any([parent, lifetime.signal]);
    signal.throwIfAborted();
    if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
    const ids = selectedTiers(id, roles);
    const available = await list();
    const tiers = ids.map(service => {
      const tier = available.find(t => t.id === service);
      if (!tier) throw new BodyError(missing);
      return tier;
    });
    signal.throwIfAborted();
    // A send uses the terms shown in that tab, never a silently updated
    // tariff. No client-supplied balance or ceiling authorizes a charge.
    if (!isDeepStrictEqual(terms, tiers.map(tierTerms))) throw new BodyError(changed);
    const limit = Math.min(identity.available, maxTurnUnits);
    if (!Number.isSafeInteger(limit) || limit < maximumCharge(tiers[0].rate)) {
      send({ type: 'tulai-paused', reason: 'credits', tierId: id });
      throw new CreditPause(id);
    }
    // The SDK groups all tool steps and crew members under one immutable
    // wallet snapshot. Each quote/confirmation still checks live funds.
    const turn = randomUUID();
    return new Map<string, Provider>(tiers.map(tier => [tier.id, {
      ...hostedProfile(tier), apiKey: '', createdAt: Date.now(),
      invokeTulai: invocation(session, tier, turn, limit, send),
    }]));
  }
  async function receipts() {
    if (!identity.tasks) throw new BodyError(disconnected, 403);
    try {
      const { tasks } = await session.client.tasks({ action: 'list' });
      lifetime.signal.throwIfAborted();
      const items = tasks.flatMap(row => row.kind === 'chat' && row.productId === 'lucid' && row.turn ? [{
        type: 'tulai-receipt', order: row.id, createdAt: row.createdAt, tier: row.tier, turn: row.turn.id,
        status: row.refundedAt ? 'refunded' : row.status === 'delivered' ? 'delivered' :
          ['stopped', 'failed', 'cancelled'].includes(row.status) ? 'closed' : 'pending',
        charged: row.charged, total: row.turn.charged,
      }] : []);
      return { items, available: identity.available, sharedUnits: identity.sharedUnits, exclusiveUnits: identity.exclusiveUnits };
    } catch (error) { throw explain(error); }
  }
  return { list, prepare, receipts };
}
