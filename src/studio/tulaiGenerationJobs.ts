import { acceptsMedia, generationNames, mediaExtensions, type Generation, type MediaFile, type MediaQuote } from '../director/tulaiMedia.ts';
import type { VoiceLine, VoiceTake } from '../director/speech.ts';
import type { PortraitQuote } from '../director/tulai.ts';
import { ARTIFACT_STORES, mediaArtifact, notifyArtifacts, prepareArtifact } from './artifactStore.ts';
import { database, result, write } from './workspaceDatabase.ts';
import type { ProjectAsset } from './projectStore.ts';

export type GenerationScope = { projectId: string; episodeId: string; chatId: string };
export type GenerationJob = GenerationScope & {
  kind: 'tulai-portrait' | 'tulai-media'; generation?: Generation; id: string; order: string; serviceId: string; tier: string; units: number;
  requestKey: string; prompt: string; runId: string; taskId: string; assetId: string; createdAt: number;
  proposalId?: string; fileHash?: string; secondHash?: string; secondId?: string; take?: VoiceTake;
};

const store = 'providerOperations';
const missing = '原项目、剧集或对话已变化，无法写入。请从图来账号中心取回素材。';

export async function generationJobs(projectId: string): Promise<GenerationJob[]> {
  const db = await database();
  const values = await result<(GenerationJob | { kind?: undefined })[]>(db.transaction(store)
    .objectStore(store).index('projectId').getAll(projectId));
  return values.filter((row): row is GenerationJob => row.kind === 'tulai-portrait' || row.kind === 'tulai-media')
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Commit the recovery address before placing an order. A second tab cannot
// claim this quote again, even if the first confirmation response was lost.
export class UnresolvedGeneration extends Error {}
export class UnresolvedVoice extends UnresolvedGeneration {}

export async function rememberGeneration(scope: GenerationScope, quote: PortraitQuote | MediaQuote, prompt: string,
  line?: Pick<VoiceLine, 'actor' | 'speaker' | 'node' | 'text'>, proposalId?: string) {
  const generation = 'kind' in quote ? quote.kind : 'portrait';
  if (line && (generation !== 'speech' || line.text !== prompt)) throw Error('台词已变化，请重新核对。');
  const take: VoiceTake | undefined = generation === 'speech' && 'deliveryVersion' in quote ? {
    text: prompt, speed: 1, direction: '', referenceId: voiceReference(quote.serviceId, quote.deliveryVersion),
    episodeId: scope.episodeId, ...(line && { actor: line.actor, speaker: line.speaker, node: line.node }),
  } : undefined;
  const job: GenerationJob = {
    projectId: scope.projectId, episodeId: scope.episodeId, chatId: scope.chatId, generation,
    kind: generation === 'portrait' ? 'tulai-portrait' : 'tulai-media',
    id: 'tulai:' + generation + ':' + quote.id, order: quote.id, serviceId: quote.serviceId,
    ...(proposalId && { proposalId }), ...(generation === 'music' && { secondId: crypto.randomUUID() }), ...(take && { take }),
    tier: quote.tier, units: quote.units, requestKey: quote.requestKey, prompt,
    assetId: crypto.randomUUID(), taskId: crypto.randomUUID(), runId: crypto.randomUUID(), createdAt: Date.now(),
  };
  await write([store, 'projects', 'episodes', 'chats'], async tx => {
    const project = await result(tx.objectStore('projects').get(scope.projectId));
    const episode = await result(tx.objectStore('episodes').get(scope.episodeId));
    const chat = await result(tx.objectStore('chats').get(scope.chatId));
    if (!project || episode?.projectId !== scope.projectId || episode.stageId !== project.stageId ||
        chat?.projectId !== scope.projectId || chat.episodeId !== scope.episodeId) throw Error(missing);
    const operations = tx.objectStore(store);
    if (line || proposalId) {
      const pending = await result<GenerationJob[]>(operations.index('projectId').getAll(scope.projectId));
      if (proposalId && pending.some(item => item.proposalId === proposalId && !item.fileHash)) {
        throw new UnresolvedGeneration('这份草稿已有订单，请先到媒体素材取回，或核对后移除记录。');
      }
      if (line && pending.some(item => item.kind === 'tulai-media' && item.generation === 'speech' &&
          item.episodeId === scope.episodeId && item.take?.node === line.node && !item.fileHash)) {
        throw new UnresolvedVoice('本句已有一笔订单，请先取回录音或核对后移除记录。');
      }
    }
    await result(operations.add(job));
  });
  return job;
}

function matches(a: GenerationJob | undefined, b: GenerationJob) {
  return a?.kind === b.kind && a.generation === b.generation && a.proposalId === b.proposalId && a.secondId === b.secondId && a.projectId === b.projectId && a.chatId === b.chatId && a.episodeId === b.episodeId &&
    a.runId === b.runId && a.taskId === b.taskId && a.assetId === b.assetId && a.order === b.order && a.serviceId === b.serviceId;
}
export function forgetGeneration(job: GenerationJob) {
  return write([store], async tx => {
    const operations = tx.objectStore(store);
    if (matches(await result(operations.get(job.id)), job)) await result(operations.delete(job.id));
  });
}

// An existing portrait record has no generation field. Keep it readable
// through upgrades, without migrating self-hosted provider operations.
export const generationOf = (job: GenerationJob) => job.generation ?? 'portrait';
export const voiceReference = (id: string, version: number) => 'tulai_' + id + '_v' + version;

// Report "saved" only after a separate read has verified every original file.
export async function readGeneration(job: GenerationJob) {
  const db = await database();
  const tx = db.transaction([store, 'assets']);
  const [current, first, second] = await Promise.all([
    result<GenerationJob | undefined>(tx.objectStore(store).get(job.id)),
    result<ProjectAsset | undefined>(tx.objectStore('assets').get(job.assetId)),
    job.secondId ? result<ProjectAsset | undefined>(tx.objectStore('assets').get(job.secondId)) : undefined,
  ]);
  if (!current || !matches(current, job) || !current.fileHash) throw Error(missing);
  const assets: ProjectAsset[] = [];
  for (const [asset, hash] of [[first, current.fileHash], [second, current.secondHash]] as const) {
    if (!hash) continue;
    if (!asset || asset.projectId !== job.projectId) throw Error(missing);
    const artifact = await mediaArtifact(asset);
    if (artifact?.kind !== 'asset' || artifact.body.fileHash !== hash) throw Error('未能核对项目里的素材文件。');
    assets.push(asset);
  }
  return assets;
}

function projectFile(job: GenerationJob, file: Blob, index: number, count: number): ProjectAsset {
  const kind = generationOf(job);
  const mime = file.type as MediaFile['mime'];
  const image = kind === 'portrait' || kind === 'edit';
  if (image ? file.type !== 'image/webp' || !file.size || file.size > 8 * 1024 * 1024 :
    !acceptsMedia(kind, { mime, bytes: file.size })) throw Error('素材格式或大小不正确。');
  const extension = image ? 'webp' : mediaExtensions[mime];
  const title = job.take?.speaker ? job.take.speaker.slice(0, 30).replace(/[^\p{L}\p{N} _-]/gu, '') + ' · 配音' : generationNames[kind];
  const name = title + '-' + job.order.slice(0, 8) + (count > 1 ? '-' + (index + 1) : '') + '.' + extension;
  const id = index === 0 ? job.assetId : job.secondId;
  if (!id) throw Error('无法核对素材编号。');
  return { id, projectId: job.projectId, name, type: file.type, file,
    addedAt: job.createdAt, source: { kind: 'generated', ...(job.proposalId && { proposalId: job.proposalId }), ...(kind === 'music' && { music: true }) },
    ...(job.take && { voiceTake: job.take }) };
}

// Both music candidates, attribution and the recovery marker belong to
// one transaction. Retrying a local save never places a generation order.
export async function storeGeneration(job: GenerationJob, files: Blob[], signal: AbortSignal) {
  signal.throwIfAborted();
  const kind = generationOf(job);
  if (files.length < 1 || files.length > (kind === 'music' ? 2 : 1)) throw Error('请核对原单文件数量。');
  const writes: { id: string; hash: string; prepared: Awaited<ReturnType<typeof prepareArtifact>> }[] = [];
  for (const [index, file] of files.entries()) {
    const media = projectFile(job, file, index, files.length);
    const template = await mediaArtifact(media);
    if (template?.kind !== 'asset') throw Error('无法读取素材。');
    const actor = file.type.startsWith('audio/') ? 'sound_designer' : 'art_director';
    const origin = { kind: 'generated', provider: '图来', taskId: job.order,
      ...(files.length > 1 && { resultIndex: index + 1 }) };
    const prepared = await prepareArtifact({ ...job, actor }, {
      kind: 'asset', media, summary: media.name, idempotencyKey: job.id + (index ? ':2' : ''), body: { ...template.body, origin },
    }, signal);
    writes.push({ id: media.id, hash: template.body.fileHash, prepared });
  }
  const fileHash = writes[0].hash;
  const secondHash = writes[1]?.hash;
  if (secondHash === fileHash) throw Error('两份文件相同，请核对原单。');
  await write(ARTIFACT_STORES, async tx => {
    const operations = tx.objectStore(store);
    const current = await result<GenerationJob | undefined>(operations.get(job.id));
    if (!current || !matches(current, job)) throw Error(missing);
    if (current.fileHash && (current.fileHash !== fileHash || current.secondHash !== secondHash)) throw Error('原单文件已变化。');
    if (!current.fileHash) {
      for (const entry of writes) {
        if (await result(tx.objectStore('assets').getKey(entry.id))) throw Error('素材编号冲突。');
        await entry.prepared.commit(tx);
      }
      await result(operations.put({ ...current, fileHash, secondHash }));
    }
    signal.throwIfAborted();
  });
  notifyArtifacts(job.projectId);
  return readGeneration(job);
}
