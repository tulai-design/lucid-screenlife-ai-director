import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TULAI_CALLBACK, type TulaiTier, type TulaiRate, type PortraitRequest, type PortraitQuote, type PortraitStatus } from '../src/director/tulai.ts';

import type { MediaFile, MediaKind, MediaRate, MediaRequest } from '../src/director/tulaiMedia.ts';

// Structural boundary to the optional, server-only product SDK. Self-hosted
// builds never resolve the private package or contact the account service.

export type TulaiUser = {
  uid: string; nickname: string; avatar: string; picture?: string; product_id: string; application_id: string;
  product_user_id: string; tasks: boolean; benefits: { totalUnits: number; sharedUnits: number; exclusiveUnits: number };
};
export type Call = { id: string; name: string; arguments: Record<string, unknown> };
export type UserPart = { type: 'text'; text: string }
  | { type: 'image'; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };
export type Message = { role: 'system'; content: string }
  | { role: 'user'; content: string | UserPart[] }
  | { role: 'assistant'; content: string | null; toolCalls?: Call[] }
  | { role: 'tool'; content: string; callId: string };
export type TaskBalance = { available: number; sharedUnits: number; exclusiveUnits: number; held: number; pendingChat: boolean };
export type ChatProgress =
  | { phase: 'wallet' }
  | { phase: 'response' | 'tool'; elapsedMs: number }
  | { phase: 'snapshot' | 'receipt' }
  | { phase: 'text'; firstMs: number; lastMs: number; chunks: number };
export interface ChatRequest {
  reservation?: 'balance-v1';
  reasoningEffort?: import('../src/director/modelReasoning.ts').ReasoningEffort;
  serviceId: string;
  requestKey: string;
  turnId: string;
  turnLimit: number;
  messages: Message[];
  tools?: { name: string; description?: string; parameters: object }[];
  maxOutput?: number;
}
interface Receipt {
  id: string; serviceId: string; productId: string; kind: 'chat'; tier: string;
  turnId: string; turnLimit: number; deliveryVersion: number; rate: TulaiRate; units: number;
  turn: { id: string; limit: number; charged: number; remaining: number; held: number };
}
export interface ChatQuote extends Receipt {
  reservation?: 'balance-v1';
  uid: string; requestKey: string; expiresAt: string; available: number;
}
export interface ChatDelivery extends Receipt {
  createdAt: string; status: string; available: boolean; canCancel: boolean; charged: number;
  text: string | null; finishReason?: 'stop' | 'tool_calls'; toolCalls?: Call[];
  usage?: { input: number; output: number };
}
interface PortraitFields {
  kind: 'portrait'; productId: string; editing?: true; panels?: unknown; batch?: unknown;
}
export type Service = (TulaiTier & { kind: 'chat'; available: boolean })
  | (Omit<PortraitFields, 'productId'> & { id: string; tier: string; spec: string; available: boolean;
      rate: { mode: 'fixed' | 'piece'; units: number }; deliveryVersion: number })
  | { id: string; kind: MediaKind; tier: string; spec: string; rate: MediaRate; available: boolean; deliveryVersion: number }
  | { kind: 'rewrite'; available: boolean };
export type PortraitDelivery = Omit<PortraitStatus, 'saved'> & PortraitFields & { savedAt: string | null };
export type MediaDelivery = Omit<PortraitStatus, 'saved'> & { kind: MediaKind; productId: string;
  savedAt: string | null; files?: MediaFile[] };
type QuoteFields = PortraitQuote & { uid: string; productId: string; deliveryVersion: number };
export type Delivery = ChatDelivery | PortraitDelivery | MediaDelivery | { id: string; kind: 'rewrite' };

export interface ProductSession {
  info(): Promise<TulaiUser>;
  close(): Promise<void>;
  enterWorkspace(): Promise<boolean>;
  expiresAt: number;
  tasks(command: { action: 'services' }): Promise<{ productId: string; items: Service[] }>;
  tasks(command: { action: 'balance' }): Promise<TaskBalance & { productId: string }>;
  tasks(command: { action: 'list'; includeBalance?: true }): Promise<{ balance?: TaskBalance; tasks: {
    kind: string; id: string; productId: string; tier: string; turn?: Receipt['turn'];
    createdAt: string; status: string; charged: number; refundedAt: string | null;
  }[] }>;
  tasks(command: { action: 'details' | 'cancel' | 'save'; id: string }): Promise<Delivery>;
  tasks(command: { action: 'confirm'; quoteId: string; requestKey: string; serviceId: string;
    input: { kind: 'portrait' | MediaKind; prompt: string } }): Promise<Delivery>;
  quoteMedia(input: MediaRequest): Promise<QuoteFields & { kind: MediaKind }>;
  downloadMedia(item: MediaDelivery, component: number): Promise<{ data: Uint8Array; mime: MediaFile['mime'] }>;
  quoteEdit(input: PortraitRequest & { reference: string }): Promise<QuoteFields & PortraitFields>;
  confirmEdit(input: PortraitRequest & { quoteId: string; reference: string }): Promise<PortraitDelivery>;
  quoteImage(input: PortraitRequest): Promise<PortraitQuote & PortraitFields & { uid: string }>;
  downloadFile(input: { action: 'download'; id: string }): Promise<{ data: Uint8Array; mime: string }>;
  quoteChat(input: ChatRequest): Promise<ChatQuote>;
  confirmChat(input: ChatRequest & { quoteId: string }): Promise<ChatDelivery>;
  streamChat(input: { id: string; onText: (delta: string) => void; received?: string;
    onReasoning?: (delta: string) => void; receivedReasoning?: string;
    onProgress?: (progress: ChatProgress) => void; signal: AbortSignal }): Promise<ChatDelivery>;
}
export interface Login {
  url: URL; state: string; expiresAt: number;
  complete(callback: URL): Promise<ProductSession>;
}
export interface ProductOptions {
  origin: string; clientId: string; productId: 'lucid'; redirectUri: string; development: boolean; tasks: boolean; renewable?: boolean;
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
