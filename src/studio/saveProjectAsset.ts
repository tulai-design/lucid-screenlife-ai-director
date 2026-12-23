import { mediaLimit } from '../director/tulaiMedia';
import type { ProductionArtifact } from '../director/artifactProtocol';
import { artifactFailure } from '../director/artifactValidation';
import { ASSET_ID, bundledAssetType, isSupportedAsset, MAX_PROJECT_ASSET_BYTES, MAX_RENDER_ASSET_BYTES } from '../director/projectAssets';
import { productionStageFor } from '../stages/production.ts';
import type { WorkspaceCommand } from '../director/workspaceTools';
import { mediaArtifact, readArtifact, saveArtifact, type ArtifactScope } from './artifactStore';
import { listAssets, type ProjectAsset, type StudioProject } from './projectStore';

type SaveAsset = Extract<WorkspaceCommand, { name: 'save_asset' }>;

export async function saveProjectAsset(project: StudioProject, { data, sourceArtifact }: SaveAsset, scope: ArtifactScope, signal: AbortSignal) {
  if (project.id !== scope.projectId) artifactFailure('SCOPE_MISMATCH', '源素材不属于当前项目');
  const { source, purpose, idempotencyKey } = data;
  let file: Blob;
  let name: string;
  let type: string;
  let originalSource: { artifact: Extract<ProductionArtifact, { kind: 'asset' }>; asset: ProjectAsset } | undefined;
  if (source.startsWith('asset:')) {
    if (!ASSET_ID.test(source.slice(6)) || sourceArtifact?.id !== source || sourceArtifact.kind !== 'asset') {
      artifactFailure('ASSET_MISSING', '需要当前任务目录中的素材工件', ['source']);
    }
    const original = await readArtifact(scope, sourceArtifact);
    if (original.kind !== 'asset') artifactFailure('ASSET_MISSING', '源工件必须是媒体素材', ['source']);
    const existing = (await listAssets(project.id)).find(asset => `asset:${asset.id}` === source);
    if (!existing) artifactFailure('ASSET_MISSING', '素材文件已不存在', ['source']);
    originalSource = { artifact: original, asset: existing };
    ({ file, name, type } = existing);
  } else {
    const builtInSound = Object.values(productionStageFor(project.stageId).SOUND_URLS).some(path => path === source);
    const bundledType = bundledAssetType(source);
    const bundled = bundledType && project.bundledAssets.includes(source) && project.baseUrl && /^\/stories\/[\w-]+\/$/.test(project.baseUrl);
    if (!builtInSound && !bundled) artifactFailure('ASSET_MISSING', '源文件未登记在当前项目或内置音效目录', ['source']);
    const path = builtInSound ? source : `${project.baseUrl}${source.slice(2)}`;
    type = builtInSound ? (source.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav') : bundledType!;
    if (!isSupportedAsset(type)) artifactFailure('INVALID_CONTRACT', '此文件格式无法保存为项目素材', ['source']);
    const response = await fetch(path, { signal, redirect: 'error' });
    const actualType = response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !actualType?.startsWith(`${type.split('/')[0]}/`)) artifactFailure('ASSET_MISSING', '无法读取源媒体文件', ['source']);
    file = new Blob([await response.blob()], { type });
    name = source.split('/').at(-1)!;
  }
  signal.throwIfAborted();
  const origin = originalSource?.artifact.body.origin;
  const hostedAudio = type.startsWith('audio/') && origin?.kind === 'generated' && origin.provider === '图来';
  const limit = type.startsWith('video/') ? MAX_RENDER_ASSET_BYTES : hostedAudio ? mediaLimit : MAX_PROJECT_ASSET_BYTES;
  if (!isSupportedAsset(type) || !file.size || file.size > limit) {
    artifactFailure('INVALID_CONTRACT', '素材格式或文件大小超出限制', ['source']);
  }
  if (scope.actor === 'sound_designer' && !type.startsWith('audio/')) artifactFailure('PERMISSION_DENIED', '音效成员可登记音频素材', ['source']);
  const entry: ProjectAsset = { id: crypto.randomUUID(), projectId: project.id, name, type, file, addedAt: Date.now() };
  const template = await mediaArtifact(entry);
  if (template?.kind !== 'asset') artifactFailure('ASSET_MISSING', '无法创建素材工件', ['source']);
  if (originalSource) {
    const { artifact } = originalSource;
    if (template.body.fileHash !== artifact.body.fileHash) artifactFailure('STALE_ARTIFACT', '源媒体文件与已锁定版本不符', ['source']);
    // Generation already saved the file and registered its handoff in this task.
    if (artifact.body.origin.kind === 'generated' && artifact.runId === scope.runId &&
        artifact.taskId === scope.taskId && artifact.authorRole === scope.actor) {
      signal.throwIfAborted();
      return originalSource;
    }
  }
  const artifact = await saveArtifact(scope, {
    kind: 'asset', idempotencyKey, summary: name, media: entry,
    body: { ...template.body, purpose, origin: sourceArtifact ? { kind: 'reference', ref: sourceArtifact } : { kind: 'builtin', path: source } },
  }, signal);
  return { artifact, asset: { ...entry, id: artifact.id.slice(6), addedAt: artifact.createdAt } };
}
