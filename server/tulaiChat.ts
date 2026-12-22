import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { maximumCharge, maxTurnUnits, type TulaiEvent, type TulaiTier, type TurnReview } from '../src/director/tulai.ts';
import type { AgentTool } from '../src/director/agentPrompts.ts';
import type { ModelProfile, RoleSettings } from '../src/director/agentProtocol.ts';
import type { ChatDelivery, ChatQuote, ChatRequest, Message } from './tulaiClient.ts';
import type { StudioSession } from './tulaiStudio.ts';
import type { ProviderMessage } from './modelRequest.ts';
import type { Provider } from './directorModels.ts';
import { BodyError } from './localHttp.ts';

export type TulaiInvocation = (messages: ProviderMessage[], tools: AgentTool[] | undefined, signal: AbortSignal,
  onText: (delta: string) => void) => Promise<ChatDelivery>;
type Send = (event: TulaiEvent) => void;
const disconnected = '创作授权已失效，请重新连接图来账号。';
const changed = '档位或价格已变化，请刷新后重新确认。';
const exhausted = '本轮剩余额度不足以发起下一次调用，已停止。';
const insufficient = '可用积分不足，请到图来账号中心查看余额。';
const missing = '此档位已停用或暂不支持工具调用，请重新选择。';

// This list is shared by the HTTP entry and the agent. New standalone
// capabilities stay unavailable to hosted workspaces until explicitly scoped.
export function tulaiRoute(method: string | undefined, path: string) {
  if (method === 'GET' && (path === '/config' || path === '/tools')) return 'catalog';
  if (method === 'GET' && path === '/receipts') return 'verified';
  if (method === 'POST' && (path === '/run' || path === '/context/compact' ||
      /^\/(?:review|stage-check|workspace-receipt|manuscript-save)\/[a-f0-9-]{36}$/.test(path))) return 'verified';
}

function explain(error: unknown) {
  if (error instanceof BodyError) return error;
  const failure = error as { message?: string; status?: number; name?: string };
  const message = ({
    TASK_DENIED: disconnected, LOGIN_REQUIRED: disconnected, CREDITS_LOW: insufficient,
    TURN_LIMIT_EXCEEDED: exhausted, TURN_LIMIT_CHANGED: exhausted, TASK_CHANGED: changed,
    GENERATION_UNAVAILABLE: missing, TOOLS_UNAVAILABLE: missing,
    QUOTE_EXPIRED: '报价已过期，请重新发起。', RATE_LIMITED: '请求较多，请稍后再试。',
  } as Record<string, string>)[failure?.message ?? ''];
  return new BodyError(typeof message === 'string' ? message : failure?.name === 'ZodError'
    ? '本次内容超出对话限制，请减少附件或压缩上下文。'
    : '图来 AI 暂时无法连接，请在账号中心核对本轮订单。', 409);
}

// Strip provider-only reasoning, prompt annotations and native call metadata.
// Leading system blocks carry different parts of Lucid's instructions.
export function chatMessages(input: ProviderMessage[]) {
  const messages: Message[] = [];
  for (const row of input) {
    if (row.role === 'system') {
      if (!messages.length) messages.push({ role: 'system', content: row.content });
      else if (messages.length === 1 && messages[0].role === 'system') messages[0].content += '\n\n' + row.content;
      else throw new BodyError('对话中的系统指令位置无效。');
    } else if (row.role === 'user') {
      const content = typeof row.content === 'string' ? row.content : row.content.map(part => {
        if (part.type !== 'text') throw new BodyError('当前图来对话只支持文字，请移除图片附件后重试。');
        return part.text;
      }).join('\n');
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
  return async (messages, tools, parent, onText) => {
    const signal = AbortSignal.any([parent, lifetime.signal]);
    const request: ChatRequest = {
      messages: chatMessages(messages), requestKey: randomUUID(), serviceId: tier.id, turnId, turnLimit,
      // Lucid's generated schemas can contain optional keys with undefined
      // values. Send the same JSON representation as the standalone client.
      ...(tools?.length && { tools: tools.map(tool => ({ name: tool.function.name,
        description: tool.function.description, parameters: JSON.parse(JSON.stringify(tool.function.parameters)) })) }),
    };
    let quote: ChatQuote | undefined;
    let submitted = false;
    const receipt = (status: 'pending' | 'delivered' | 'closed', row?: ChatDelivery) => {
      send({ type: 'tulai-receipt', order: quote!.id, tier: tier.tier, turn: turnId, status,
        charged: row?.charged ?? 0, total: row?.turn.charged ?? quote!.turn.charged });
    };
    try {
      signal.throwIfAborted();
      if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
      quote = await client.quoteChat(request);
      if (!validReceipt(quote, tier, request) || quote.requestKey !== request.requestKey || quote.uid !== identity.uid ||
        !(Date.parse(quote.expiresAt) > Date.now())) throw new BodyError(changed);
      if (quote.units > quote.turn.remaining) throw new BodyError(exhausted);
      if (quote.units > quote.available) throw new BodyError(insufficient);
      signal.throwIfAborted();
      if (identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
      receipt('pending');
      submitted = true;
      let row: ChatDelivery;
      try { row = await client.confirmChat({ ...request, quoteId: quote.id }); }
      catch (error) {
        // The server might have accepted the charge before the response was lost.
        // Never resubmit a confirmation or synthesize a new order to find out.
        signal.throwIfAborted();
        const original = await client.tasks({ action: 'details', id: quote.id }).catch(() => { throw error; });
        if (original.kind !== 'chat') throw new BodyError(changed);
        row = original;
      }
      if (row.id !== quote.id || !validReceipt(row, tier, request)) throw new BodyError(changed);
      let received = '';
      const stream = () => client.streamChat({ id: quote!.id, received, signal, onText(delta) {
        signal.throwIfAborted();
        received += delta;
        onText(delta);
      } });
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
      throw explain(error);
    }
  };
}

export function hostedProfile(tulai: TulaiTier): ModelProfile {
  return { id: tulai.id, label: tulai.tier, model: tulai.tier, baseUrl: '', configured: true, hasKey: false,
    contextWindow: tulai.chat.context, tulai };
}

// Each handler owns a single session's pending reviews. The stream that asked
// for approval is the only holder of the associated request and role choices.
export function createTulaiChat(session: StudioSession) {
  const pending = new Map<string, { review: TurnReview; finish: (limit: number) => void }>();
  const { identity, lifetime } = session;
  async function list(): Promise<TulaiTier[]> {
    if (!identity.tasks) return [];
    try {
      const services = await session.client.tasks({ action: 'services' });
      if (services.productId !== 'lucid') throw new BodyError(disconnected);
      lifetime.signal.throwIfAborted();
      return services.items.filter(t => t.kind === 'chat').filter(t => t.available && t.chat?.tools &&
        (t.rate.mode === 'fixed' || t.rate.mode === 'meter' && t.rate.unit === '千 Token'))
        .map(({ id, tier, deliveryVersion, rate, chat }) => ({ id, tier, deliveryVersion, rate, chat }));
    } catch (error) { throw explain(error); }
  }
  function decide(id: string, value: unknown) {
    const entry = pending.get(id);
    if (!entry || lifetime.signal.aborted || entry.review.expiresAt <= Date.now()) throw new BodyError('本轮确认已失效。', 410);
    const limit = (value as { limit?: number } | null)?.limit;
    const first = maximumCharge(entry.review.tiers[0].rate);
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 0 || limit > maxTurnUnits ||
        limit > entry.review.available || (limit && (limit < first || entry.review.kind === 'summary' && limit !== first))) {
      throw new BodyError('请核对本轮积分上限。');
    }
    entry.finish(limit);
  }
  async function prepare(id: string, roles: RoleSettings | undefined, kind: TurnReview['kind'], send: Send, parent: AbortSignal) {
    const signal = AbortSignal.any([parent, lifetime.signal]);
    signal.throwIfAborted();
    if (!identity.tasks || identity.expiresAt <= Date.now()) throw new BodyError(disconnected);
    const ids = new Set([id]);
    for (const [member, config] of Object.entries(roles ?? {})) if (member !== 'director' && config?.profileId) ids.add(config.profileId);
    const available = await list();
    const tiers = [...ids].map(service => {
      const tier = available.find(t => t.id === service);
      if (!tier) throw new BodyError(missing);
      return tier;
    });
    signal.throwIfAborted();
    if (pending.size >= 8) throw new BodyError('请先处理正在等待确认的对话。');
    const review: TurnReview = { type: 'tulai-review', kind, id: randomUUID(), tiers, available: identity.available,
      expiresAt: Math.min(Date.now() + 120_000, identity.expiresAt) };
    const limit = await new Promise<number>(resolve => {
      const finish = (limit: number) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        pending.delete(review.id);
        resolve(limit);
      };
      const cancel = () => finish(0);
      const timer = setTimeout(cancel, review.expiresAt - Date.now());
      signal.addEventListener('abort', cancel, { once: true });
      pending.set(review.id, { review, finish });
      send(review);
    });
    signal.throwIfAborted();
    if (!limit) throw new BodyError('未确认本轮用分，已取消。');
    const turn = randomUUID();
    return new Map<string, Provider>(tiers.map(tier => [tier.id, {
      ...hostedProfile(tier), apiKey: '', createdAt: Date.now(),
      tulai: invocation(session, tier, turn, limit, send),
    }]));
  }
  async function receipts() {
    if (!identity.tasks) throw new BodyError(disconnected, 403);
    try {
      const { tasks } = await session.client.tasks({ action: 'list' });
      lifetime.signal.throwIfAborted();
      const items = tasks.flatMap(row => row.kind === 'chat' && row.productId === 'lucid' && row.turn ? [{
        type: 'tulai-receipt', order: row.id, tier: row.tier, turn: row.turn.id,
        status: row.refundedAt ? 'refunded' : row.status === 'delivered' ? 'delivered' :
          ['stopped', 'failed', 'cancelled'].includes(row.status) ? 'closed' : 'pending',
        charged: row.charged, total: row.turn.charged,
      }] : []);
      return { items, available: identity.available };
    } catch (error) { throw explain(error); }
  }
  return { list, decide, prepare, receipts };
}
