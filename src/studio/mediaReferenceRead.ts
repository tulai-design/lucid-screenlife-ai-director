import { MEDIA_REFERENCE_CHUNK_BYTES, mediaReferenceReadSchema, type MediaReferenceRead } from '../director/mediaReferences';
import { currentArtifact, type ArtifactScope } from './artifactStore';
import { database, result } from './workspaceDatabase';
import type { ProjectAsset } from './projectStore';

async function duration(file: Blob, signal: AbortSignal) {
  if (!/^(audio|video)\//.test(file.type)) return undefined;
  const media = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number | undefined>((resolve, reject) => {
      const stop = () => { cleanup(); reject(signal.reason); };
      const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); media.onloadedmetadata = null; media.onerror = null; };
      const done = () => { const seconds = media.duration; cleanup(); resolve(Number.isFinite(seconds) && seconds > 0 ? seconds : undefined); };
      const timer = setTimeout(done, 7000);
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) { stop(); return; }
      media.onloadedmetadata = done; media.onerror = done;
      media.preload = 'metadata'; media.src = url;
    });
  } finally { media.removeAttribute('src'); media.load(); URL.revokeObjectURL(url); }
}
export async function readMediaReference(scope: ArtifactScope, raw: MediaReferenceRead, signal: AbortSignal) {
  const input = mediaReferenceReadSchema.parse(raw);
  if (input.ref.projectId !== scope.projectId || input.ref.episodeId && input.ref.episodeId !== scope.episodeId) throw new Error('参考素材不属于当前项目或剧集');
  const db = await database();
  const tx = db.transaction(['projects', 'episodes', 'assets', 'artifacts', 'artifactHeads', 'approvals', 'repairCycles', 'resources']);
  const artifact = await currentArtifact(tx, input.ref);
  if (artifact.kind !== 'asset') throw new Error('参考文件不是媒体工件');
  const asset = await result<ProjectAsset>(tx.objectStore('assets').get(input.ref.id.slice(6)));
  if (input.offset >= asset.file.size) throw new Error('参考素材读取位置越界');
  signal.throwIfAborted();
  const bytes = new Uint8Array(await asset.file.slice(input.offset, input.offset + MEDIA_REFERENCE_CHUNK_BYTES).arrayBuffer());
  let encoded = '';
  for (let start = 0; start < bytes.length; start += 8192) encoded += String.fromCharCode(...bytes.subarray(start, start + 8192));
  const seconds = input.offset === 0 ? await duration(asset.file, signal) : undefined;
  signal.throwIfAborted();
  return { name: asset.name, type: asset.type, fileHash: artifact.body.fileHash, byteLength: asset.file.size, offset: input.offset, base64: btoa(encoded),
    ...(seconds !== undefined && { durationSeconds: seconds }) };
}
