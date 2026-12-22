import { directorFetch, demoWorkspace, tulaiWorkspace } from './demoConfig.ts';
import { recordReceipt, requestReview, ReviewCancelled } from './tulaiOrderStore.ts';
import type { TulaiEvent } from '../director/tulai.ts';
import { DEFAULT_IMAGE_OPTIONS, SEARCH_SERVICES } from '../director/capabilities.ts';
import type { ReceiptBinding } from '../director/recoveryProtocol.ts';
import { PRODUCTION_PROTOCOL } from '../director/productionContract.ts';
import type { WorkspaceResult } from '../director/workspaceTools';
import {
  AGENT_PATH, type AgentAsset, type AgentEvent, type AgentInput, type GeneratedImage, type ManuscriptSaveResult, type ModelProfile, type ModelSettings,
  type VideoExportReceipt,
} from '../director/agentProtocol.ts';
import { MAX_PROJECT_ASSET_BYTES } from '../director/projectAssets.ts';
import type { ToolSettingChange, ToolSettings } from '../director/capabilities';
import type { ListedModel, ModelCatalogRequest } from '../director/modelProviders';
import { STUDIO_SESSION_EXPIRED, STUDIO_SESSION_REQUIRED } from '../director/studioAuth.ts';
import type { StageCheckReport } from '../director/stageCheckProtocol';
import type { CompactionInput, CompactionResult } from '../director/contextProtocol';

export const DEFAULT_MODEL_URL = 'https://api.openai.com/v1';
export async function generateSpeech(request: import('../director/speech').Speech, signal: AbortSignal): Promise<Blob> {
  const response = await directorFetch(`${AGENT_PATH}/speech`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal });
  if (!response.ok || !response.headers.get('content-type')?.includes('audio/mpeg')) return readResponse<never>(response);
  return response.blob();
}

export async function manageCustomVoice(request: { action: 'list'; page: number; page_size: number } | { action: 'get' | 'delete'; id: string }, signal?: AbortSignal) {
  return readResponse<unknown>(await directorFetch(`${AGENT_PATH}/voices`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal }));
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    if (response.status === 401 || response.status === 403) throw new Error('导演服务拒绝访问，请检查反向代理权限。');
    if (response.status >= 500) throw new Error(`导演服务暂时无法连接（HTTP ${response.status}）。请检查服务器和反向代理。`);
    throw new Error('当前站点未运行导演 API。请部署带 Node.js 后端的镜像，或检查 /api/director 的转发。');
  }
  const data = await response.json().catch(() => { throw new Error('导演服务返回了无效的 JSON。'); });
  if (response.status === 401 && data?.code === STUDIO_SESSION_REQUIRED) window.dispatchEvent(new Event(STUDIO_SESSION_EXPIRED));
  if (!response.ok) throw new Error(data.message ?? '导演服务没有响应');
  return data as T;
}

export async function getModelSettings(signal?: AbortSignal): Promise<ModelSettings> {
  if (demoWorkspace) return (await import('./demoServices')).models;
  const settings = await readResponse<ModelSettings>(await directorFetch(`${AGENT_PATH}/config`, { signal, cache: 'no-store' }));
  if (settings.protocolVersion !== PRODUCTION_PROTOCOL || !Array.isArray(settings.profiles)) throw new Error('导演服务版本与当前页面不一致。请更新服务后刷新页面。');
  return settings;
}

export async function setModelSettings(config: Pick<ModelProfile, 'id' | 'label' | 'model' | 'contextWindow' | 'reasoningEffort'> & ModelCatalogRequest) {
  const profile = await readResponse<ModelProfile>(await directorFetch(`${AGENT_PATH}/config`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config),
  }));
  if (profile.id !== config.id) throw new Error('导演服务版本与当前页面不一致。请更新服务后刷新页面。');
  return profile;
}

export async function clearModelSettings(id: string) {
  return readResponse<ModelSettings>(await directorFetch(`${AGENT_PATH}/config?id=${encodeURIComponent(id)}`, { method: 'DELETE' }));
}

export async function fetchAvailableModels(config: ModelCatalogRequest, signal: AbortSignal) {
  const { models } = await readResponse<{ models: ListedModel[] }>(await directorFetch(`${AGENT_PATH}/models`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config), signal,
  }));
  return models;
}

export async function getToolSettings(signal?: AbortSignal) {
  if (demoWorkspace) return (await import('./demoServices')).tools;
  const settings = await readResponse<ToolSettings>(await directorFetch(`${AGENT_PATH}/tools`, { cache: 'no-store', signal }));
  if (!tulaiWorkspace) return settings;
  const unavailable = { configured: false, hasKey: false, baseUrl: '' };
  return {
    disabled: settings.disabled, agentTiming: settings.agentTiming, searchService: 'tavily',
    search: Object.fromEntries(SEARCH_SERVICES.map(service => [service, unavailable])) as ToolSettings['search'],
    image: { ...DEFAULT_IMAGE_OPTIONS, ...unavailable },
  } satisfies ToolSettings;
}

export async function saveToolSettings(change: ToolSettingChange) {
  if (demoWorkspace) return (await import('./demoServices')).updateTools(change);
  return readResponse<ToolSettings>(await directorFetch(`${AGENT_PATH}/tools`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
  }));
}

export async function loadBundledImage(src: string, name: string, signal: AbortSignal) {
  const response = await fetch(src, { signal, mode: 'same-origin', redirect: 'error' });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.startsWith('image/')) throw new Error(`无法读取剧本图片 ${name}`);
  const file = await response.blob();
  if (!file.size || file.size > MAX_PROJECT_ASSET_BYTES) throw new Error(`图片 ${name} 须小于或等于 25 MB`);
  return file;
}

export async function prepareAgentAsset(metadata: Omit<AgentAsset, 'image'>, file?: Blob, signal?: AbortSignal): Promise<AgentAsset> {
  signal?.throwIfAborted();
  if (!file || !metadata.type.startsWith('image/')) return metadata;
  let image: ImageBitmap | HTMLImageElement;
  let url: string | undefined;
  try {
    if (metadata.type === 'image/svg+xml') {
      url = URL.createObjectURL(file);
      image = new Image();
      image.src = url;
      await image.decode();
    } else image = await createImageBitmap(file);
  } catch {
    if (url) URL.revokeObjectURL(url);
    throw new Error(`无法预览图片 ${metadata.name}`);
  }
  try {
    signal?.throwIfAborted();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法生成供模型阅读的图片');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { ...metadata, image: canvas.toDataURL('image/jpeg', 0.78) };
  } finally {
    if (image instanceof ImageBitmap) image.close();
    if (url) URL.revokeObjectURL(url);
  }
}

export type DirectorUpdate = Exclude<AgentEvent, { type: 'done' | 'error' }>;

export async function submitStageCheck(checkId: string, report: StageCheckReport, signal: AbortSignal, binding?: ReceiptBinding) {
  const response = await directorFetch(`${AGENT_PATH}/stage-check/${encodeURIComponent(checkId)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({binding,result:report}), signal,
  });
  if (response.status === 410) return;
  await readResponse(response);
}

export async function submitWorkspaceReceipt(id: string, result: WorkspaceResult, signal: AbortSignal, binding?: ReceiptBinding) {
  const response = await directorFetch(`${AGENT_PATH}/workspace-receipt/${encodeURIComponent(id)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({binding,result:result}), signal,
  });
  if (response.status !== 410) await readResponse(response);
}

export async function submitManuscriptSave(saveId: string, result: ManuscriptSaveResult, signal: AbortSignal, binding?: ReceiptBinding) {
  const response = await directorFetch(`${AGENT_PATH}/manuscript-save/${encodeURIComponent(saveId)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({binding,result:result}), signal,
  });
  if (response.status === 410) return;
  await readResponse(response);
}

export async function submitVideoExportReceipt(requestId: string, result: VideoExportReceipt, signal: AbortSignal, binding?: ReceiptBinding) {
  const response = await directorFetch(`${AGENT_PATH}/video-export/${encodeURIComponent(requestId)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({binding,result:result}), signal,
  });
  if (response.status !== 410) await readResponse(response);
}

export async function recoverImage(taskId: string, signal: AbortSignal) {
  const { image } = await readResponse<{ image: GeneratedImage }>(await directorFetch(`${AGENT_PATH}/image-recovery`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId }), signal,
  }));
  return image;
}

export async function requestCompaction(input: CompactionInput, signal: AbortSignal) {
  let result: CompactionResult | undefined;
  await requestAgentEvents('/context/compact', input, signal, event => {
    if (event.type === 'context-summary') result = event.result;
  });
  if (!result) throw new Error('导演服务未返回完整摘要');
  return result;
}

export async function requestDirector(input: AgentInput, signal: AbortSignal, onUpdate: (event: DirectorUpdate) => void | Promise<void>) {
  return requestAgentEvents('/run', input, signal, onUpdate);
}

async function requestAgentEvents(path: string, input: AgentInput | CompactionInput, signal: AbortSignal, onUpdate: (event: DirectorUpdate) => void | Promise<void>) {
  const response = await directorFetch(`${AGENT_PATH}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal });
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
    await readResponse(response);
    throw new Error('导演服务返回了未知格式');
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const pending = new Set<Promise<void>>();
  let updateFailed = false;
  let updateError: unknown;
  let partial: string[] = [];
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const lines = chunk.value.split('\n');
      const remainder = lines.pop() ?? '';
      if (!lines.length) {
        if (remainder) partial.push(remainder);
        continue;
      }
      if (partial.length) {
        partial.push(lines[0]);
        lines[0] = partial.join('');
      }
      partial = remainder ? [remainder] : [];
      for (const line of lines) {
        if (!line) continue;
        if (updateFailed) throw updateError;
        const event: AgentEvent | TulaiEvent = JSON.parse(line);
        if (event.type === 'tulai-review' || event.type === 'tulai-receipt') {
          if (!tulaiWorkspace) throw Error('当前工作区无法使用图来积分。');
          if (event.type === 'tulai-receipt') { recordReceipt(event); continue; }
          const subject = 'messages' in input ? input.messages.at(-1)?.text ?? input.title : '整理历史对话';
          const limit = await requestReview(event, subject, signal);
          signal.throwIfAborted();
          const decision = await directorFetch(`${AGENT_PATH}/review/${encodeURIComponent(event.id)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limit }), signal,
          });
          if (!limit && (decision.ok || decision.status === 410)) throw new ReviewCancelled();
          await readResponse(decision);
          continue;
        }
        if (event.type === 'done') {
          await Promise.all(pending);
          if (updateFailed) throw updateError;
          return;
        }
        if (event.type === 'error') throw new Error(event.message);
        const completion = onUpdate(event);
        if (completion && (event.type === 'stage-check' || event.type === 'save-manuscript' || event.type === 'workspace-request' || event.type === 'video-export')) {
          // Browser tools acknowledge their own events while the stream stays open for other members.
          const task = completion.catch(error => {
            if (!updateFailed) {
              updateFailed = true;
              updateError = error;
            }
            void reader.cancel().catch(() => {});
          }).finally(() => pending.delete(task));
          pending.add(task);
        } else if (completion) await completion;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    // Browser tools may still be saving a receipt when a round is stopped.
    await Promise.all(pending);
  }
  if (updateFailed) throw updateError;
  throw new Error('模型连接中断，请重试');
}
