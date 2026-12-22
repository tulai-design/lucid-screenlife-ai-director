import { runFenceSchema, type RunFence } from '../director/recoveryProtocol.ts';
import { result, database, write } from './workspaceDatabase.ts';
import { artifactFailure } from '../director/artifactValidation.ts';
import { workspaceKey } from './demoConfig.ts';

export const RUN_CHANGED = 'lucid:run-checkpoint';
export const LEASE_MS = 20_000;
export const runLeaseId = (projectId: string, episodeId: string) => `${projectId}:${episodeId}`;
export const productionLock = (projectId: string, episodeId: string) => workspaceKey(`lucid:production:${runLeaseId(projectId,episodeId)}`);
export const backgroundLeaseId = (runId: string) => `background:${runId}`;
export function announceRun() { window.dispatchEvent(new Event(RUN_CHANGED)); }
export async function assertRunFence(tx: IDBTransaction, fence: RunFence) {
  runFenceSchema.parse({projectId:fence.projectId,episodeId:fence.episodeId,runId:fence.runId,attempt:fence.attempt,token:fence.token});
  const store = tx.objectStore('runLeases');
  const foreground = await result(store.get(runLeaseId(fence.projectId, fence.episodeId)));
  const lease = foreground?.token === fence.token ? foreground : await result(store.get(backgroundLeaseId(fence.runId)));
  if (!lease || lease.projectId !== fence.projectId || lease.episodeId !== fence.episodeId || lease.token !== fence.token || lease.runId !== fence.runId || lease.attempt !== fence.attempt || lease.expiresAt <= Date.now()) artifactFailure('STALE_ARTIFACT','执行权已变化，拒绝旧运行的写入和回执');
  return lease;
}
export async function checkRunFence(fence: RunFence) { const db=await database(); await assertRunFence(db.transaction('runLeases'),fence); }

/** Own the foreground until the run settles or its playable cut is committed. */
export async function withProductionLock<T>(projectId: string, episodeId: string, signal: AbortSignal, run: (ownedWebLock: boolean) => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  if (!navigator.locks) {
    const id=`mutex:${runLeaseId(projectId,episodeId)}`,token=crypto.randomUUID();
    await write('runLeases',async tx=>{
      const store=tx.objectStore('runLeases'),held=await result(store.get(id));
      if(held?.expiresAt>Date.now())throw Error('本集在另一页面执行，当前浏览器不支持并行恢复');
      await result(store.put({id,projectId,token,expiresAt:Date.now()+LEASE_MS}));
    });
    const timer=setInterval(()=>{void write('runLeases',async tx=>{const store=tx.objectStore('runLeases'),held=await result(store.get(id));if(held?.token===token)await result(store.put({...held,expiresAt:Date.now()+LEASE_MS}));}).catch(()=>{});},5000);
    try{return await run(false);}finally{clearInterval(timer);await write('runLeases',async tx=>{const store=tx.objectStore('runLeases');if((await result(store.get(id)))?.token===token)await result(store.delete(id));});}
  }
  return navigator.locks.request(productionLock(projectId,episodeId), { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('本集正在另一个标签页执行，请在原页面停止或等待完成');
    signal.throwIfAborted(); return run(true);
  });
}
export function maintainRunLease(fence: RunFence, onLost: (error: unknown) => void) {
  let ended=false;
  const timer=setInterval(()=>{ void write('runLeases',async tx=>{
    const lease = await assertRunFence(tx, fence);
    const store = tx.objectStore('runLeases');
    await result(store.put({...lease,expiresAt:Date.now()+LEASE_MS}));
  }).catch(error=>{if(!ended)onLost(error);}); },5000);
  return ()=>{ended=true;clearInterval(timer);};
}
