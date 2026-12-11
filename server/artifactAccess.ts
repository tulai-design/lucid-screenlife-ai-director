import { artifactRef, artifactSchema, sameArtifact, type ArtifactRef } from '../src/director/artifactProtocol.ts';
import { ArtifactValidationError, artifactIssues } from '../src/director/artifactValidation.ts';
import { hashContract } from '../src/director/productionContract.ts';
import type { RequestWorkspace } from './workspaceRequests.ts';

export async function fetchArtifact(request: RequestWorkspace, id: string, ref: ArtifactRef, signal: AbortSignal) {
  const receipt = await request(id, { name: 'read_artifact', data: { ref } }, signal);
  if ('error' in receipt) throw new ArtifactValidationError(receipt.issues ?? artifactIssues(new Error(receipt.error)));
  const artifact = artifactSchema.parse(receipt.output.artifact);
  if (!sameArtifact(artifactRef(artifact), ref) || await hashContract(artifact.body) !== ref.contentHash) throw new Error('工件回执与指定引用/hash 不一致');
  return artifact;
}
