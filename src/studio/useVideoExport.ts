import { useEffect, useState } from 'react';
import { EXPORT_PATH, type ExportJobState, type ExportRequest } from '../director/stageApi';
import { getEpisodeForExport, type ProjectAsset } from './projectStore';
import { PRODUCTION_STORAGE_PREFIX } from '../director/productionContract';
import { exportActive, exportApiRequest as apiRequest, exportErrorStatus, submitVideoExport, type ExportAvailability } from './videoExportClient';

const SESSION_JOB = `${PRODUCTION_STORAGE_PREFIX}export`;

function rememberJob(id?: string) {
  try {
    if (id) sessionStorage.setItem(SESSION_JOB, id);
    else sessionStorage.removeItem(SESSION_JOB);
  } catch { /* Export also works with browser storage disabled. */ }
}

function restoreJob(): ExportJobState | null {
  try {
    const id = sessionStorage.getItem(SESSION_JOB);
    return id ? { id, title: '', status: 'preparing', stepIndex: -1, totalSteps: 0, line: 0 } : null;
  } catch {
    return null;
  }
}

export function useVideoExport() {
  const [availability, setAvailability] = useState<ExportAvailability | null>(null);
  const [job, setJob] = useState(restoreJob);
  const [starting, setStarting] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState('');
  const activeId = job && exportActive(job) ? job.id : null;
  const trackedId = activeId ?? (job?.status === 'completed' ? job.id : null);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<ExportAvailability>(EXPORT_PATH, { signal: controller.signal }).then(setAvailability, (failure: unknown) => {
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
        if (exportActive(next)) timer = window.setTimeout(poll, 700);
        if (next.status === 'completed') {
          timer = window.setTimeout(poll, Math.min(30_000, Math.max(2_000, (next.expiresAt ?? Infinity) - Date.now())));
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        setJob(null);
        rememberJob();
        if (exportErrorStatus(failure) === 404) return;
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
      if (payload.episode) {
        const { projectId, episodeId, revision } = payload.episode;
        const saved = await getEpisodeForExport(projectId, episodeId);
        if (saved.revision !== revision || saved.script !== payload.script || saved.stageId !== payload.stageBinding.stageId) {
          throw Error('当前画面和本集已保存的剧本不一致，请确认版本后再导出');
        }
      }
      const next = await submitVideoExport(payload, assets);
      rememberJob(next.id);
      setJob(next);
      return next;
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
