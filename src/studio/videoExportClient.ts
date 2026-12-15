import { directorFetch } from './demoConfig.ts';
import { EXPORT_PATH, EXPORT_REQUEST_HEADER, type ExportJobState, type ExportRequest } from '../director/stageApi';
import { MAX_RENDER_ASSET_BYTES } from '../director/projectAssets';
import type { ProjectAsset } from './projectStore';

export interface ExportAvailability { available: boolean; message?: string }

export async function exportApiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await directorFetch(path, { cache: 'no-store', ...options });
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('导出服务未连接');
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || '导出请求失败'), { status: response.status });
  return data as T;
}

export function exportErrorStatus(error: unknown) {
  return error instanceof Error && 'status' in error ? error.status : undefined;
}

export function exportActive(job: ExportJobState) {
  return job.status === 'preparing' || job.status === 'rendering' || job.status === 'encoding';
}

export const EXPORT_LABELS: Record<ExportJobState['status'], string> = {
  preparing: '正在准备舞台', rendering: '正在回放剧本', encoding: '正在编码 MP4',
  completed: 'MP4 已就绪', failed: '导出失败', cancelled: '已取消导出',
};

export function renderProgress(job: ExportJobState) {
  if (job.status !== 'rendering') return;
  if (job.mix) return { fraction: job.mix.completedMs / job.mix.durationMs,
    text: `${job.mix.completedMs / 1000} / ${job.mix.durationMs / 1000} 秒` };
  const done = job.frames?.completed ?? Math.max(0, job.stepIndex + 1);
  const total = job.frames?.total ?? job.totalSteps;
  if (!total) return;
  return { fraction: done / total, text: `${done} / ${total} ${job.frames ? '帧' : '步'}` };
}

export function exportLabel(job: ExportJobState) {
  if (job.format === 'wav') {
    if (job.status === 'completed') return 'WAV 已就绪';
    if (job.status === 'encoding') return '正在核对 WAV';
    if (job.status === 'rendering') return '正在混音';
  }
  return job.frames && job.status === 'rendering' ? '正在逐帧渲染' : EXPORT_LABELS[job.status];
}

export function exportSize(bytes: number) {
  return bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export async function submitVideoExport(payload: ExportRequest, assets: ProjectAsset[], requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set(EXPORT_REQUEST_HEADER, requestId);
  let body: string | FormData = JSON.stringify(payload);
  if (assets.length) {
    if (assets.reduce((size, asset) => size + asset.file.size, 0) > MAX_RENDER_ASSET_BYTES) throw new Error('一次导出的素材上限为 96 MB');
    const form = new FormData();
    form.set('request', body);
    for (const asset of assets) form.set(`asset:${asset.id}`, asset.file, asset.name);
    body = form;
  } else headers.set('Content-Type', 'application/json');
  return exportApiRequest<ExportJobState>(EXPORT_PATH, { method: 'POST', headers, body, signal: AbortSignal.timeout(175_000) });
}
