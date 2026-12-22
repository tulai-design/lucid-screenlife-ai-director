import type { PortraitQuote } from '../director/tulai.ts';
import { ARTIFACT_STORES, mediaArtifact, notifyArtifacts, prepareArtifact } from './artifactStore.ts';
import { database, result, write } from './workspaceDatabase.ts';
import type { ProjectAsset } from './projectStore.ts';

export type PortraitScope = { projectId: string; episodeId: string; chatId: string };
export type PortraitJob = PortraitScope & {
  kind: 'tulai-portrait'; id: string; order: string; serviceId: string; tier: string; units: number;
  requestKey: string; prompt: string; runId: string; taskId: string; assetId: string; createdAt: number;
  fileHash?: string;
};

const store = 'providerOperations';
const missing = '原项目、剧集或对话已变化，无法写入。请从图来账号中心取回立绘。';

export async function portraitJobs(projectId: string): Promise<PortraitJob[]> {
  const db = await database();
  const values = await result<(PortraitJob | { kind?: undefined })[]>(db.transaction(store)
    .objectStore(store).index('projectId').getAll(projectId));
  return values.filter((row): row is PortraitJob => row.kind === 'tulai-portrait')
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Commit the recovery address before placing an order. A second tab cannot
// claim this quote again, even if the first confirmation response was lost.
export async function rememberPortrait(scope: PortraitScope, quote: PortraitQuote, prompt: string) {
  const job: PortraitJob = {
    ...scope, kind: 'tulai-portrait', id: 'tulai:portrait:' + quote.id, order: quote.id, serviceId: quote.serviceId,
    tier: quote.tier, units: quote.units, requestKey: quote.requestKey, prompt,
    assetId: crypto.randomUUID(), taskId: crypto.randomUUID(), runId: crypto.randomUUID(), createdAt: Date.now(),
  };
  await write([store, 'projects', 'episodes', 'chats'], async tx => {
    const project = await result(tx.objectStore('projects').get(scope.projectId));
    const episode = await result(tx.objectStore('episodes').get(scope.episodeId));
    const chat = await result(tx.objectStore('chats').get(scope.chatId));
    if (!project || episode?.projectId !== scope.projectId || episode.stageId !== project.stageId ||
        chat?.projectId !== scope.projectId || chat.episodeId !== scope.episodeId) throw Error(missing);
    await result(tx.objectStore(store).add(job));
  });
  return job;
}

function matches(a: PortraitJob | undefined, b: PortraitJob) {
  return a?.kind === 'tulai-portrait' && a.projectId === b.projectId && a.chatId === b.chatId && a.episodeId === b.episodeId &&
    a.runId === b.runId && a.taskId === b.taskId && a.assetId === b.assetId && a.order === b.order && a.serviceId === b.serviceId;
}
export function forgetPortrait(job: PortraitJob) {
  return write([store], async tx => {
    const operations = tx.objectStore(store);
    if (matches(await result(operations.get(job.id)), job)) await result(operations.delete(job.id));
  });
}

// Report "saved" only after a separate read has verified the original bytes.
export async function readPortrait(job: PortraitJob) {
  const db = await database();
  const tx = db.transaction([store, 'assets']);
  const [current, asset] = await Promise.all([
    result<PortraitJob | undefined>(tx.objectStore(store).get(job.id)),
    result<ProjectAsset | undefined>(tx.objectStore('assets').get(job.assetId)),
  ]);
  if (!matches(current, job) || !asset || asset.projectId !== job.projectId) throw Error(missing);
  const artifact = await mediaArtifact(asset);
  if (artifact?.kind !== 'asset' || artifact.body.fileHash !== current?.fileHash) throw Error('未能核对项目里的立绘文件。');
  return asset;
}

export async function storePortrait(job: PortraitJob, file: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  if (file.type !== 'image/webp' || file.size === 0 || file.size > 8 * 1024 * 1024) throw Error('立绘文件格式或大小不正确。');
  const name = '立绘-' + job.order.slice(0, 8) + '.webp';
  const media: ProjectAsset = { id: job.assetId, projectId: job.projectId, name, type: file.type, file,
    addedAt: job.createdAt, source: { kind: 'generated' } };
  const template = await mediaArtifact(media);
  if (template?.kind !== 'asset') throw Error('无法读取立绘。');
  const origin = { kind: 'generated' as const, provider: '图来', taskId: job.order };
  const prepared = await prepareArtifact({ ...job, actor: 'art_director' }, {
    kind: 'asset', media, summary: name, idempotencyKey: job.id, body: { ...template.body, origin },
  }, signal);
  // File, attribution and recovery marker change atomically. Retrying a local
  // save does not create another asset or issue another generation request.
  await write(ARTIFACT_STORES, async tx => {
    const operations = tx.objectStore(store);
    const current = await result<PortraitJob | undefined>(operations.get(job.id));
    if (!current || !matches(current, job)) throw Error(missing);
    if (current.fileHash && current.fileHash !== template.body.fileHash) throw Error('原单文件已变化。');
    if (!current.fileHash) {
      if (await result(tx.objectStore('assets').getKey(job.assetId))) throw Error('立绘素材编号冲突。');
      await prepared.commit(tx);
      await result(operations.put({ ...current, fileHash: template.body.fileHash }));
    }
    signal.throwIfAborted();
  });
  notifyArtifacts(job.projectId);
  return readPortrait(job);
}
