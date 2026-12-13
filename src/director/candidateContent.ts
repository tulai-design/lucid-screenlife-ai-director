import type { ProductionArtifact } from './artifactProtocol.ts';
import { ArtifactValidationError } from './artifactValidation.ts';
import { productionStageFor } from '../stages/production.ts';

export function validateCoreDialogue(script: string, manuscript: Extract<ProductionArtifact, { kind: 'manuscript' }>) {
  const problems = productionStageFor(manuscript.stageId).candidateIssues(script, manuscript);
  if (problems.length) throw new ArtifactValidationError(problems);
}
