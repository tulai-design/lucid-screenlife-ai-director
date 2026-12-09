import { useEffect, useState } from 'react';
import { EXPORT_PATH, type ExportJobState, type ExportRequest } from '../director/stageApi';
import { MAX_RENDER_ASSET_BYTES } from '../director/projectAssets';
import type { ProjectAsset } from './projectStore';
import { APP_NAME } from '../branding';

interface Availability { available: boolean; message?: string }
const SESSION_JOB = `${APP_NAME}:studio:export`;
const LEGACY_SESSION_JOB = 'win7-stage:studio:export';

function rememberJob(id?: string) {
  try {
    if (id) sessionStorage.setItem(SESSION_JOB, id);
    else sessionStorage.removeItem(SESSION_JOB);
    sessionStorage.removeItem(LEGACY_SESSION_JOB);
  } catch { /* Export also works with browser storage disabled. */ }
}

function restoreJob(): ExportJobState | null {
  try {
    const id = sessionStorage.getItem(SESSION_JOB) ?? sessionStorage.getItem(LEGACY_SESSION_JOB);
    return id ? { id, title: '', status: 'preparing', stepIndex: -1, totalSteps: 0, line: 0 } : null;
  } catch {
    return null;
  }
}

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...options });
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('导出服务未连接');
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || '导出请求失败'), { status: response.status });
  return data as T;
}

export function useVideoExport() {
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [job, setJob] = useState(restoreJob);
  const [starting, setStarting] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState('');
  const activeId = job && ['preparing', 'rendering', 'encoding'].includes(job.status) ? job.id : null;
  const trackedId = activeId ?? (job?.status === 'completed' ? job.id : null);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Availability>(EXPORT_PATH, { signal: controller.signal }).then(setAvailability, (failure: unknown) => {
      if (!controller.signal.aborted) setAvailability({ available: false, message: failure instanceof Error ? failure.message : '导出服务未连接' });
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!trackedId) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const poll = async () => {
      try {
        const next = await apiRequest<ExportJobState>(`${EXPORT_PATH}/${trackedId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setJob(next);
        if (['preparing', 'rendering', 'encoding'].includes(next.status)) timer = window.setTimeout(poll, 700);
        if (next.status === 'completed') {
          timer = window.setTimeout(poll, Math.min(30_000, Math.max(2_000, (next.expiresAt ?? Infinity) - Date.now())));
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        setJob(null);
        rememberJob();
        if (failure instanceof Error && 'status' in failure && failure.status === 404) return;
        setError(failure instanceof Error ? failure.message : '读取导出进度失败');
      }
    };
    timer = window.setTimeout(poll, 400);
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [trackedId]);

  async function start(payload: ExportRequest, assets: ProjectAsset[] = []) {
    setStarting(true);
    setError('');
    setJob(null);
    rememberJob();
    try {
      let init: RequestInit = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
      if (assets.length) {
        if (assets.reduce((size, asset) => size + asset.file.size, 0) > MAX_RENDER_ASSET_BYTES) throw new Error('一次导出的素材上限为 96 MB');
        const form = new FormData();
        form.set('request', JSON.stringify(payload));
        for (const asset of assets) form.set(`asset:${asset.id}`, asset.file, asset.name);
        init = { method: 'POST', body: form };
      }
      const next = await apiRequest<ExportJobState>(EXPORT_PATH, init);
      rememberJob(next.id);
      setJob(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '启动导出失败');
    } finally {
      setStarting(false);
    }
  }

  async function cancel() {
    if (!activeId) return;
    try {
      await apiRequest(`${EXPORT_PATH}/${activeId}`, { method: 'DELETE' });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '取消导出失败');
    }
  }

  function dismiss() {
    setJob(null);
    setError('');
    rememberJob();
  }

  async function release() {
    if (job?.status !== 'completed' || releasing) return;
    setReleasing(true);
    setError('');
    try {
      await apiRequest(`${EXPORT_PATH}/${job.id}`, { method: 'DELETE' });
      dismiss();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '清理服务器成片失败');
    } finally {
      setReleasing(false);
    }
  }

  return {
    availability, job, starting, releasing, error, busy: starting || activeId !== null, start, cancel, dismiss, release,
    downloadUrl: job?.status === 'completed' ? `${EXPORT_PATH}/${job.id}/file` : null,
  };
}
