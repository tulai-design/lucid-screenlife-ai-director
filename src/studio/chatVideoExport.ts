import { productionStageFor } from '../stages/production.ts';
import { reviewDubbing } from './dubbingReview.ts';
import { stageBinding } from '../stages/registry.ts';
import type { VideoExportReceipt } from '../director/agentProtocol';
import { assetsForScript, getProject, getEpisodeForExport, listAssets, type ProjectMessage, type ProjectVideoExport, type StudioEpisode, type StudioProject } from './projectStore';
import { submitVideoExport } from './videoExportClient';

export async function startChatVideoExport(project: StudioProject, episode: StudioEpisode, request: ProjectVideoExport,
  save: (result: ProjectVideoExport) => Promise<unknown>, signal?: AbortSignal,
): Promise<VideoExportReceipt> {
  let result: ProjectVideoExport;
  let receipt: VideoExportReceipt;
  let uploadStarted = false;
  try {
    const [current, assets] = await Promise.all([getEpisodeForExport(project.id, episode.id), listAssets(project.id)]);
    signal?.throwIfAborted();
    if (current.revision !== request.revision ||
        (request.revision === episode.revision && current.script !== episode.script) ||
        current.selectedManuscriptId !== episode.selectedManuscriptId ||
        (current.scriptManuscriptId !== undefined && current.scriptManuscriptId !== current.selectedManuscriptId)) {
      throw new Error('本集剧本已更新，请基于当前版本重新请求导出');
    }
    const stage = productionStageFor(current.stageId);
    if ('dubbing' in stage) {
      const latest = await getProject(project.id);
      const review = reviewDubbing(stage.dubbing.read(current.script), current, latest?.voiceProfiles, assets);
      if (review.blocker) throw new Error(review.blocker);
    }
    const referenced = assetsForScript(current.stageId, current.script, assets);
    uploadStarted = true;
    const job = await submitVideoExport({
      ...request.options, stageBinding: stageBinding(current.stageId), script: current.script, baseUrl: project.baseUrl, title: `${project.title} · ${current.title}`,
      episode: { projectId: project.id, episodeId: current.id, revision: current.revision },
    }, referenced, request.requestId);
    result = { ...request, status: 'submitted', job };
    receipt = { status: 'queued', jobId: job.id };
  } catch (failure) {
    const reason = (signal?.aborted && !uploadStarted ? '聊天已停止，未提交导出' :
      failure instanceof Error ? failure.message : '无法启动导出').slice(0, 500);
    result = { ...request, status: 'failed', error: reason };
    receipt = { status: 'failed', reason };
  }
  await save(result);
  return receipt;
}

export function updateChatVideoExport(message: ProjectMessage, requestId: string, result: ProjectVideoExport) {
  return message.videoExport?.requestId === requestId ? { ...message, videoExport: result } : message;
}
