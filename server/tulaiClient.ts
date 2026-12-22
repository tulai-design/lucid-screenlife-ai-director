import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TULAI_CALLBACK, type TulaiTier, type TulaiRate } from '../src/director/tulai.ts';

// Structural boundary to the optional, server-only product SDK. Self-hosted
// builds never resolve the private package or contact the account service.
export type TulaiUser = {
  uid: string; nickname: string; product_id: string; application_id: string;
  product_user_id: string; tasks: boolean; benefits: { totalUnits: number };
};
export type Call = { id: string; name: string; arguments: Record<string, unknown> };
export type Message = { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls?: Call[] }
  | { role: 'tool'; content: string; callId: string };
export interface ChatRequest {
  serviceId: string;
  requestKey: string;
  turnId: string;
  turnLimit: number;
  messages: Message[];
  tools?: { name: string; description?: string; parameters: object }[];
  maxOutput?: number;
}
interface Receipt {
  id: string; serviceId: string; productId: string; kind: string; tier: string;
  turnId: string; turnLimit: number; deliveryVersion: number; rate: TulaiRate; units: number;
  turn: { id: string; limit: number; charged: number; remaining: number; held: number };
}
export interface ChatQuote extends Receipt {
  uid: string; requestKey: string; expiresAt: string; available: number;
}
export interface ChatDelivery extends Receipt {
  status: string; available: boolean; canCancel: boolean; charged: number;
  text: string | null; finishReason?: 'stop' | 'tool_calls'; toolCalls?: Call[];
  usage?: { input: number; output: number };
}
export interface ProductSession {
  info(): Promise<TulaiUser>;
  close(): Promise<void>;
  enterWorkspace(): Promise<boolean>;
  expiresAt: number;
  tasks(command: { action: 'services' }): Promise<{ productId: string; items: (TulaiTier & { kind: string; available: boolean })[] }>;
  tasks(command: { action: 'list' }): Promise<{ tasks: {
    kind: string; id: string; productId: string; tier: string; turn?: Receipt['turn'];
    status: string; charged: number; refundedAt: string | null;
  }[] }>;
  tasks(command: { action: 'details' | 'cancel'; id: string }): Promise<ChatDelivery>;
  quoteChat(input: ChatRequest): Promise<ChatQuote>;
  confirmChat(input: ChatRequest & { quoteId: string }): Promise<ChatDelivery>;
  streamChat(input: { id: string; onText: (delta: string) => void; received?: string; signal: AbortSignal }): Promise<ChatDelivery>;
}
export interface Login {
  url: URL; state: string; expiresAt: number;
  complete(callback: URL): Promise<ProductSession>;
}
export interface ProductOptions {
  origin: string; clientId: string; productId: 'lucid'; redirectUri: string; development: boolean; tasks: boolean;
}
export type Connect = (options: ProductOptions) => Promise<{ begin(choose?: boolean): Promise<Login> }>;

export async function tulaiConfig(env: NodeJS.ProcessEnv, publicOrigin?: URL) {
  const mode = env.DIRECTOR_STUDIO_MODE ?? 'standalone';
  const clientId = env.DIRECTOR_TULAI_CLIENT_ID;
  const sdk = env.DIRECTOR_TULAI_SDK;
  const origin = env.DIRECTOR_TULAI_ORIGIN;
  if (mode === 'standalone' && !clientId && !sdk && !origin) return;
  if (mode !== 'tulai' || env.DIRECTOR_STUDIO_PASSWORD || !publicOrigin || !origin || !sdk || !clientId ||
      !isAbsolute(sdk) || !sdk.endsWith('.mjs')) throw Error('请核对图来模式、站点地址、应用和服务端接入包。');
  const account = new URL(origin);
  const development = publicOrigin.protocol === 'http:' && publicOrigin.hostname === 'localhost' && !!publicOrigin.port;
  if (origin !== account.origin || origin === publicOrigin.origin || (development
    ? account.protocol !== 'http:' || account.hostname !== '127.0.0.1' || !account.port
    : account.protocol !== 'https:' || publicOrigin.protocol !== 'https:') ||
    !clientId.startsWith(development ? 'dev_' : 'prod_')) throw Error('图来应用环境或回调地址不匹配。');
  const { connectProduct } = await import(/* @vite-ignore */ pathToFileURL(sdk).href);
  if (typeof connectProduct !== 'function') throw Error('图来接入包不可用。');
  return {
    connect: connectProduct as Connect,
    options: { origin, clientId, productId: 'lucid' as const, redirectUri: publicOrigin.origin + TULAI_CALLBACK, development },
  };
}
