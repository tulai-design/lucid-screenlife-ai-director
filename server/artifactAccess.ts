import { artifactRef, artifactSchema, sameArtifact, type ArtifactRef } from '../src/director/artifactProtocol.ts';
import { artifactSelectorSchema } from '../src/director/artifactTools.ts';
import { ArtifactValidationError, artifactFailure, artifactIssues } from '../src/director/artifactValidation.ts';
import { hashContract } from '../src/director/productionContract.ts';
import type { RequestWorkspace } from './workspaceRequests.ts';

export async function fetchArtifact(request: RequestWorkspace, id: string, ref: ArtifactRef, signal: AbortSignal) {
  const receipt = await request(id, { name: 'read_artifact', data: { ref } }, signal);
  if ('error' in receipt) throw new ArtifactValidationError(receipt.issues ?? artifactIssues(new Error(receipt.error)));
  const artifact = artifactSchema.parse(receipt.output.artifact);
  if (!sameArtifact(artifactRef(artifact), ref) || await hashContract(artifact.body) !== ref.contentHash) throw new Error('工件回执与指定引用/hash 不一致');
  return artifact;
}

/** Search results are reference material only. Never add them to production dependencies. */
export function resolveArtifactRead(raw: unknown, scope: { projectId: string; episodeId: string },
  current: readonly ArtifactRef[], searched: readonly ArtifactRef[], locked?: ArtifactRef, latestDraft?: ArtifactRef) {
  const { id, revision, kind, version } = artifactSelectorSchema.parse(raw);
  const local = (ref: ArtifactRef) => ref.projectId === scope.projectId;
  if (!id) {
    if (kind !== 'manuscript' || revision !== undefined) artifactFailure('INVALID_CONTRACT', '请用 id 和可选的 revision，或用 kind 选择本集原稿。');
    const ref = version === 'latest' ? latestDraft : locked;
    if (!ref || ref.kind !== 'manuscript' || !local(ref) || ref.episodeId !== scope.episodeId) {
      artifactFailure('EVIDENCE_MISSING', '未选定对应的本集原稿，请先查找项目资料再按 id 读取。');
    }
    return ref;
  }
  if (version || kind) artifactFailure('INVALID_CONTRACT', '按 id 查询时只需提供可选的 revision。');
  const matches = [...current, ...searched].filter(ref => local(ref) && ref.id === id && (revision === undefined || ref.revision === revision));
  if (!matches.length) artifactFailure('EVIDENCE_MISSING', '目录中未找到该版本。跨集或历史版本请先用 search_project_resources 查找，再传入 id 和 revision。', ['id']);
  const ref = matches.reduce((a,b) => a.revision > b.revision ? a : b);
  if (matches.some(item => item.revision === ref.revision && !sameArtifact(item, ref))) artifactFailure('STALE_ARTIFACT', '工件目录中的版本冲突，请重新查找。');
  return ref;
}
