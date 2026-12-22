import { demoWorkspace, tulaiWorkspace, workspaceKey } from './demoConfig';
import { useEffect, useState } from 'react';
import { EXPORT_PATH, type ExportJobState, type ExportRequest } from '../director/stageApi';
import { getEpisodeForExport, type ProjectAsset } from './projectStore';
import { PRODUCTION_STORAGE_PREFIX } from '../director/productionContract';
import { exportActive, exportApiRequest as apiRequest, exportErrorStatus, submitVideoExport, type ExportAvailability } from './videoExportClient';

type Format = 'mp4' | 'wav';

function rememberJob(key: string, id?: string) {
  try {
    if (demoWorkspace) return;
    if (id) sessionStorage.setItem(workspaceKey(key), id);
    else sessionStorage.removeItem(workspaceKey(key));
  } catch { /* Export also works with browser storage disabled. */ }
}

function restoreJob(key: string, format: Format): ExportJobState | null {
  try {
    if (demoWorkspace) return null;
    const id = sessionStorage.getItem(workspaceKey(key));
    return id ? { id, format, title: '', status: 'preparing', stepIndex: -1, totalSteps: 0, line: 0 } : null;
  } catch {
    return null;
  }
}

export function useMediaExports() {
  const [availability, setAvailability] = useState<ExportAvailability | null>(null);
  useEffect(() => {
    if (tulaiWorkspace) { setAvailability({ available: false, message: '当前舞台暂不支持本机导出' }); return; }
    if (demoWorkspace) { setAvailability({ available: false, message: '自由体验不连接导出服务' }); return; }
    const controller = new AbortController();
    void apiRequest<ExportAvailability>(EXPORT_PATH, { signal: controller.signal }).then(setAvailability, (failure: unknown) => {
      if (!controller.signal.aborted) setAvailability({ available: false, message: failure instanceof Error ? failure.message : '导出服务未连接' });
    });
    return () => controller.abort();
  }, []);

  const video = useExportJob('mp4');
  const mix = useExportJob('wav');
  return { availability, video, mix };
}

// Both files remain available after exporting the other format or refreshing the studio.
function useExportJob(format: Format) {
  const key = `${PRODUCTION_STORAGE_PREFIX}export:${format}`;
  const [job, setJob] = useState(() => restoreJob(key, format));
  const [starting, setStarting] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState('');
  const activeId = job && exportActive(job) ? job.id : null;
  const trackedId = activeId ?? (job?.status === 'completed' ? job.id : null);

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
        rememberJob(key);
        if (exportErrorStatus(failure) === 404) return;
        setError(failure instanceof Error ? failure.message : '读取导出进度失败');
      }
    };
    timer = window.setTimeout(poll, 400);
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [key, trackedId]);

  async function start(payload: ExportRequest, assets: ProjectAsset[] = []) {
    setStarting(true);
    setError('');
    setJob(null);
    rememberJob(key);
    try {
      if (payload.episode) {
        const { projectId, episodeId, revision } = payload.episode;
        const saved = await getEpisodeForExport(projectId, episodeId);
        if (saved.revision !== revision || saved.script !== payload.script || saved.stageId !== payload.stageBinding.stageId) {
          throw Error('当前画面和本集已保存的剧本不一致，请确认版本后再导出');
        }
      }
      const next = await submitVideoExport({ ...payload, format }, assets);
      rememberJob(key, next.id);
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
    rememberJob(key);
  }

  async function release() {
    if (job?.status !== 'completed' || releasing) return;
    setReleasing(true);
    setError('');
    try {
      await apiRequest(`${EXPORT_PATH}/${job.id}`, { method: 'DELETE' });
      dismiss();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '清理服务器文件失败');
    } finally {
      setReleasing(false);
    }
  }

  return {
    format, job, starting, releasing, error, busy: starting || activeId !== null, start, cancel, dismiss, release,
    downloadUrl: job?.status === 'completed' ? `${EXPORT_PATH}/${job.id}/file` : null,
  };
}
