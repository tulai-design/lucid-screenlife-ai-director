import { PRODUCTION_WORKSPACE } from '../director/productionContract.ts';

import { demoWorkspace, studioIdentity, workspaceKey } from './demoConfig.ts';

async function openWorkspace() {
  // Only this module sees the temporary factory. Do not replace window.indexedDB.
  const factory = demoWorkspace ? new (await import('fake-indexeddb')).IDBFactory() : indexedDB;
  return factory.open(workspaceKey(PRODUCTION_WORKSPACE.name), PRODUCTION_WORKSPACE.version);
}
let opening: Promise<IDBDatabase> | undefined;

export function database(): Promise<IDBDatabase> {
  studioIdentity();
  if (!opening) opening = openWorkspace().then(request => new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      opening = undefined;
      reject(new Error('请关闭其他导演台标签页，再刷新以升级本地项目库'));
    };
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('projects', { keyPath: 'id' });
      const artifacts = db.createObjectStore('artifacts', { keyPath: ['id', 'revision'] });
      for (const field of ['projectId', 'episodeId', 'runId', 'taskId', 'kind']) artifacts.createIndex(field, field);
      for (const name of ['artifactHeads', 'artifactWrites', 'productionRuns', 'taskAttempts', 'traceEvents', 'approvals', 'repairCycles', 'runLeases', 'workspaceReceipts', 'providerOperations']) {
        const store = db.createObjectStore(name, { keyPath: 'id' });
        store.createIndex('projectId', 'projectId');
      }
      for (const name of ['assets', 'chats', 'episodes', 'resources']) {
        db.createObjectStore(name, { keyPath: 'id' }).createIndex('project', 'projectId');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => {
      if (!blocked) { opening = undefined; reject(request.error); }
    };
  }));
  return opening;
}

export function closeWorkspaceDatabase() {
  void opening?.then(db => db.close(), () => {});
  opening = undefined;
}

export function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function write<T>(stores: string | string[], run: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const db = await database();
  const tx = db.transaction(stores, 'readwrite');
  const complete = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('本地保存已中断'));
  });
  try {
    const [value] = await Promise.all([run(tx), complete]);
    return value;
  } catch (error) {
    try { tx.abort(); } catch { /* Already closed. */ }
    throw error;
  }
}

