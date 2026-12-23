import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { CreditPause, maximumCharge, minimumCharge, maxTurnUnits, selectedTiers, tierTerms, visionUnavailable, type TulaiEvent, type TulaiTier } from '../src/director/tulai.ts';
import { toolReturnSchema, type ToolReturn } from '../src/director/recoveryProtocol.ts';
import type { AgentTool } from '../src/director/agentPrompts.ts';
import type { ModelProfile, RoleSettings } from '../src/director/agentProtocol.ts';
import type { ChatDelivery, ChatProgress, ChatQuote, ChatRequest, Message, UserPart } from './tulaiClient.ts';
import type { StudioSession } from './tulaiStudio.ts';
import type { ProviderMessage } from './modelRequest.ts';
import type { Provider } from './directorModels.ts';
import type { Generation } from '../src/director/tulaiMedia.ts';
import { portraitTiers } from './tulaiPortraits.ts';
import { mediaTiers } from './tulaiMedia.ts';
import { BodyError } from './localHttp.ts';

export type TulaiInvocation = (messages: ProviderMessage[], tools: AgentTool[] | undefined, signal: AbortSignal,
  onText: (delta: string) => void, onReasoning?: (delta: string) => void, reasoningEffort?: ChatRequest['reasoningEffort'],
  onProgress?: (progress: ChatProgress) => void, target?: string) => Promise<ChatDelivery>;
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
    TURN_LIMIT_CHANGED: changed, TASK_CHANGED: changed, RESERVATION_CHANGED: '积分余额有变化，请稍后继续。',
    CREDITS_PENDING: '上一笔对话仍在结算，请稍后继续。',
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

// Never poll with a prompt, attachment or a paid confirmation. A temporary
// hold is not a request to recharge. Stop waiting when the run or login ends.
async function waitForWallet(session: StudioSession, tier: TulaiTier, signal: AbortSignal,
  onProgress?: (progress: ChatProgress) => void) {
  const until = Date.now() + 90_000;
  let backoff = 400;
  while (true) {
    signal.throwIfAborted();
    if (!session.identity.tasks || session.identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
    const wallet = await session.client.tasks({ action: 'balance' });
    signal.throwIfAborted();
    if (wallet.productId !== 'lucid' || !Number.isSafeInteger(wallet.available) ||
        wallet.available !== wallet.exclusiveUnits + wallet.sharedUnits) throw new BodyError(disconnected);
    if (!wallet.pendingChat || wallet.available >= maximumCharge(tier.rate)) return wallet.available;
    if (Date.now() >= until) throw new BodyError('上一笔对话仍在结算，请稍后继续。', 409);
    onProgress?.({ phase: 'wallet' });
    await delay(backoff, undefined, { signal });
    backoff = Math.min(2500, backoff * 2);
  }
}

function validReceipt(row: ChatQuote | ChatDelivery, tier: TulaiTier, request: ChatRequest, reserved?: number) {
  const cap = maximumCharge(tier.rate);
  const amount = reserved ?? (request.reservation && typeof row.available === 'number' ? Math.min(cap, row.available) : cap);
  return Number.isSafeInteger(amount) && amount >= minimumCharge(tier.rate) && amount <= cap && row.units === amount &&
    (!('requestKey' in row) || row.reservation === request.reservation) &&
    row.kind === 'chat' && row.productId === 'lucid' && row.serviceId === tier.id && row.tier === tier.tier &&
    row.deliveryVersion === tier.deliveryVersion && isDeepStrictEqual(row.rate, tier.rate) &&
    row.turnId === request.turnId && row.turnLimit === request.turnLimit &&
    row.turn?.id === request.turnId && row.turn.limit === request.turnLimit;
}

// Only the model's latest fully executed batch is waiting for a reply.
// These are model history, not executable commands or workspace receipts.
function toolReturn(last: ChatDelivery | undefined, messages: Message[], target: string): ToolReturn | undefined {
  if (!last?.toolCalls?.length) return;
  const batch = messages.at(-1 - last.toolCalls.length);
  if (batch?.role !== 'assistant' || !isDeepStrictEqual(batch.toolCalls, last.toolCalls)) return;
  const results = messages.slice(-last.toolCalls.length);
  const calls = last.toolCalls.map(call => {
    const result = results.find(row => row.role === 'tool' && row.callId === call.id);
    return { id: call.id, name: call.name, args: JSON.stringify(call.arguments), result: result?.content };
  });
  return toolReturnSchema.safeParse({ target, tierId: last.serviceId, order: last.id, text: last.text, calls }).data;
}

export function resumeToolHistory(checkpoint: ToolReturn | undefined, target: string, provider: Provider,
  messages: ProviderMessage[], allowed: ReadonlySet<string>) {
  if (!checkpoint || !provider.invokeTulai || checkpoint.target !== target) return;
  if (provider.id !== checkpoint.tierId || checkpoint.calls.some(call => !allowed.has(call.name))) {
    throw new BodyError('上次使用的档位或工具已变化，请重新发起任务。');
  }
  // Keep tool results in tool roles. A new user-initiated turn starts after
  // them, so the old provider's private reasoning never crosses authorizations.
  messages.push({ role: 'assistant', content: checkpoint.text, tool_calls: checkpoint.calls.map(call => ({
    id: call.id, type: 'function', function: { name: call.name, arguments: call.args },
  })) });
  for (const call of checkpoint.calls) messages.push({ role: 'tool', tool_call_id: call.id, content: call.result });
  messages.push({ role: 'user', content: '请沿用上述工具结果继续完成原来的请求，不要重复执行已完成的操作。' });
}

export function invocation(session: StudioSession, tier: TulaiTier, turnId: string, turnLimit: number, send: Send): TulaiInvocation {
  const { client, lifetime, identity } = session;
  const completed = new Map<string, ChatDelivery>();
  return async (messages, tools, parent, onText, onReasoning, reasoningEffort, onProgress, target = 'director') => {
    if (reasoningEffort && !tier.chat.efforts?.includes(reasoningEffort)) throw new BodyError('此档位不支持所选思考强度，请重新选择。');
    const signal = AbortSignal.any([parent, lifetime.signal]);
    const request: ChatRequest = {
      messages: chatMessages(messages, tier.chat.vision), requestKey: randomUUID(), serviceId: tier.id, turnId, turnLimit,
      ...(tier.rate.mode !== 'fixed' && { reservation: 'balance-v1' as const }),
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
      let row: ChatDelivery;
      for (let attempt = 0; ; attempt++) {
        signal.throwIfAborted();
        if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
        quote = undefined;
        try {
          quote = await client.quoteChat({ ...request });
          if (quote.units > quote.turn.remaining || quote.units > quote.available) throw new CreditPause(tier.id);
          if (!validReceipt(quote, tier, request) || quote.requestKey !== request.requestKey || quote.uid !== identity.uid ||
              !(Date.parse(quote.expiresAt) > Date.now())) throw new BodyError(changed);
          signal.throwIfAborted();
          if (identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
          submitted = true;
          row = await client.confirmChat({ ...request, quoteId: quote.id });
        } catch (error) {
          const failure = error as { status?: number; message?: string };
          // Only these explicit refusals prove no order was accepted. All
          // uncertain submissions keep the original ID, even after a timeout.
          if (request.reservation && failure?.status === 409 &&
              (failure.message === 'CREDITS_PENDING' || failure.message === 'RESERVATION_CHANGED')) {
            submitted = false;
            if (attempt >= 3) throw error;
            const funds = await waitForWallet(session, tier, signal, onProgress);
            if (funds < minimumCharge(tier.rate)) throw new CreditPause(tier.id);
            request.requestKey = randomUUID();
            continue;
          }
          if (!submitted || !quote) throw error;
          if (needsCredits(error) || ['INVALID_CHAT_IMAGE', 'VISION_UNAVAILABLE'].includes(failure?.message ?? '')) {
            submitted = false;
            throw error;
          }
          signal.throwIfAborted();
          const original = await client.tasks({ action: 'details', id: quote.id }).catch(() => {
            receipt('pending');
            throw error;
          });
          if (original.kind !== 'chat') throw new BodyError(changed);
          row = original;
        }
        if (row.id !== quote.id || !validReceipt(row, tier, request, quote.units)) throw new BodyError(changed);
        receipt('pending', row);
        break;
      }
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
      if (row.id !== quote.id || !validReceipt(row, tier, request, quote.units) ||
          !Number.isSafeInteger(row.charged) || row.charged < 0 || row.charged > quote.units) throw new BodyError(changed);
      if (row.status !== 'delivered' || !row.available) {
        if (['failed', 'cancelled', 'stopped', 'delivered'].includes(row.status)) receipt('closed', row);
        throw new BodyError('本次未能取得完整回复，请到图来账号中心查看订单。');
      }
      receipt('delivered', row);
      if ((row.text ?? '') !== received || row.toolCalls?.some(call => !tools?.some(tool => tool.function.name === call.name))) {
        throw new BodyError('回复或工具不符合本次请求，已停止执行。');
      }
      if (row.toolCalls?.length) completed.set(target, row);
      else completed.delete(target);
      return row;
    } catch (error) {
      if (submitted && signal.aborted && !lifetime.signal.aborted && quote) {
        const { id, units } = quote;
        void client.tasks({ action: 'details', id }).then(row => {
          if (row.kind === 'chat' && row.id === id && validReceipt(row, tier, request, units) && row.canCancel) return client.tasks({ action: 'cancel', id });
        }).catch(() => {});
      }
      signal.throwIfAborted();
      const failure = explain(error, tier.id);
      if (failure instanceof CreditPause) {
        const saved = toolReturn(completed.get(target), request.messages, target);
        send({ type: 'tulai-paused', reason: 'credits', tierId: tier.id, ...(saved && { toolReturn: saved }) });
      }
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
  async function catalog() {
    if (!identity.tasks) return [];
    try {
      const services = await session.client.tasks({ action: 'services' });
      if (services.productId !== 'lucid') throw new BodyError(disconnected);
      lifetime.signal.throwIfAborted();
      return services.items;
    } catch (error) { throw explain(error); }
  }
  function chatTiers(items: Awaited<ReturnType<typeof catalog>>): TulaiTier[] {
    return items.filter(t => t.kind === 'chat').filter(t => t.available && t.chat?.tools &&
        (t.rate.mode === 'fixed' || t.rate.mode === 'tokens' || t.rate.mode === 'meter' && t.rate.unit === '千 Token'))
        .map(({ id, tier, deliveryVersion, rate, chat }) => ({ id, tier, deliveryVersion, rate, chat }));
  }
  async function list() { return chatTiers(await catalog()); }
  async function prepare(id: string, roles: RoleSettings | undefined, terms: unknown, send: Send, parent: AbortSignal) {
    const signal = AbortSignal.any([parent, lifetime.signal]);
    signal.throwIfAborted();
    if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
    const ids = selectedTiers(id, roles);
    const items = await catalog();
    const available = chatTiers(items);
    const media = new Set<Generation>(mediaTiers(items).map(t => t.kind));
    if (portraitTiers(items).length) media.add('portrait');
    const tulaiMedia = [...media];
    const tiers = ids.map(service => {
      const tier = available.find(t => t.id === service);
      if (!tier) throw new BodyError(missing);
      return tier;
    });
    signal.throwIfAborted();
    // A send uses the terms shown in that tab, never a silently updated
    // tariff. No client-supplied balance or ceiling authorizes a charge.
    if (!isDeepStrictEqual(terms, tiers.map(tierTerms))) throw new BodyError(changed);
    let funds = identity.available;
    // A snapshot taken while another window has most of the wallet on
    // hold would leave this whole turn with an artificially low ceiling.
    if (tiers[0].rate.mode !== 'fixed' && funds < maximumCharge(tiers[0].rate)) {
      try { funds = await waitForWallet(session, tiers[0], signal); }
      catch (error) { signal.throwIfAborted(); throw explain(error); }
    }
    const limit = Math.min(funds, maxTurnUnits);
    if (!Number.isSafeInteger(limit) || limit < minimumCharge(tiers[0].rate)) {
      send({ type: 'tulai-paused', reason: 'credits', tierId: id });
      throw new CreditPause(id);
    }
    // The SDK groups all tool steps and crew members under one immutable
    // wallet snapshot. Each quote/confirmation still checks live funds.
    const turn = randomUUID();
    return new Map<string, Provider>(tiers.map(tier => [tier.id, {
      ...hostedProfile(tier), apiKey: '', createdAt: Date.now(),
      tulaiMedia, invokeTulai: invocation(session, tier, turn, limit, send),
    }]));
  }
  async function receipts() {
    if (!identity.tasks) throw new BodyError(disconnected, 403);
    try {
      const { tasks, balance } = await session.client.tasks({ action: 'list', includeBalance: true });
      lifetime.signal.throwIfAborted();
      const items = tasks.flatMap(row => row.kind === 'chat' && row.productId === 'lucid' && row.turn ? [{
        type: 'tulai-receipt', order: row.id, createdAt: row.createdAt, tier: row.tier, turn: row.turn.id,
        status: row.refundedAt ? 'refunded' : row.status === 'delivered' ? 'delivered' :
          ['stopped', 'failed', 'cancelled'].includes(row.status) ? 'closed' : 'pending',
        charged: row.charged, total: row.turn.charged,
      }] : []);
      return { items, ...(balance ?? { available: identity.available, sharedUnits: identity.sharedUnits, exclusiveUnits: identity.exclusiveUnits }) };
    } catch (error) { throw explain(error); }
  }
  return { list, prepare, receipts };
}
