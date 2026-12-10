import { randomUUID } from 'node:crypto';
import { isVideoExportReceipt, type AgentEvent, type VideoExportReceipt } from '../src/director/agentProtocol.ts';
import type { VideoExportOptions } from '../src/director/stageApi.ts';

export type RequestVideoExport = (
  messageId: string, options: VideoExportOptions, autoStart: boolean, signal: AbortSignal,
) => Promise<VideoExportReceipt>;

export function agentVideoExports() {
  const pending = new Map<string, (receipt: VideoExportReceipt) => void>();

  function accept(requestId: string, value: unknown) {
    if (!isVideoExportReceipt(value)) return 'invalid';
    const finish = pending.get(requestId);
    if (!finish) return 'missing';
    finish(value);
    return 'ok';
  }

  function runner(emit: (event: AgentEvent) => void): RequestVideoExport {
    return async (messageId, options, autoStart, signal) => {
      signal.throwIfAborted();
      const requestId = randomUUID();
      if (!autoStart) {
        emit({ type: 'video-export', id: messageId, requestId, options, autoStart });
        return { status: 'approval-required', reason: '已显示导出参数，等待群主确认' };
      }
      return new Promise((resolve, reject) => {
        function release() {
          clearTimeout(timeout);
          pending.delete(requestId);
          signal.removeEventListener('abort', abort);
        }
        function abort() { release(); reject(signal.reason); }
        const timeout = setTimeout(() => {
          release();
          resolve({ status: 'failed', reason: '浏览器提交导出超时，请在聊天中查看任务状态' });
        }, 185_000);
        pending.set(requestId, receipt => { release(); resolve(receipt); });
        signal.addEventListener('abort', abort, { once: true });
        try { emit({ type: 'video-export', id: messageId, requestId, options, autoStart }); }
        catch (error) { release(); reject(error); }
      });
    };
  }

  return { accept, runner };
}
