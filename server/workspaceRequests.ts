import { contractIssueSchema } from '../src/director/productionContract.ts';
import { randomUUID } from 'node:crypto';
import type { AgentEvent } from '../src/director/agentProtocol.ts';
import { MEDIA_APPROVAL_MS, type WorkspaceCommand, type WorkspaceResult } from '../src/director/workspaceTools.ts';

export type RequestWorkspace = (id: string, command: WorkspaceCommand, signal: AbortSignal) => Promise<WorkspaceResult>;

export function workspaceRequests() {
  const pending = new Map<string, (reply: WorkspaceResult) => void>();
  return {
    accept(id: string, value: unknown) {
      const resolve = pending.get(id);
      if (!resolve) return 'missing';
      const reply = value as WorkspaceResult | null;
      if (!reply || typeof reply !== 'object' || ('error' in reply
        ? typeof reply.error !== 'string' || !reply.error || reply.error.length > 500
        : typeof reply.detail !== 'string' || reply.detail.length > 500 || !reply.output || typeof reply.output !== 'object' || Array.isArray(reply.output))) return 'invalid';
      if ('error' in reply && reply.issues !== undefined && (!Array.isArray(reply.issues) || reply.issues.length > 30 || reply.issues.some(issue => !contractIssueSchema.safeParse(issue).success))) return 'invalid';
      resolve(reply);
      return 'ok';
    },
    runner(emit: (event: AgentEvent) => void): RequestWorkspace {
      return (id, command, signal) => {
        signal.throwIfAborted();
        const requestId = randomUUID();
        return new Promise((resolve, reject) => {
          function cleanup() {
            clearTimeout(timer);
            signal.removeEventListener('abort', abort);
            pending.delete(requestId);
          }
          function abort() { cleanup(); reject(signal.reason); }
          const timer = setTimeout(() => {
            cleanup();
            reject(new Error('浏览器未能及时确认工作区操作，请检查当前项目'));
          }, command.name === 'confirm_media_charge' ? MEDIA_APPROVAL_MS + 5_000 : 15_000);
          pending.set(requestId, reply => { cleanup(); resolve(reply); });
          signal.addEventListener('abort', abort, { once: true });
          try { emit({ type: 'workspace-request', id, requestId, command }); }
          catch (error) { cleanup(); reject(error); }
        });
      };
    },
  };
}
