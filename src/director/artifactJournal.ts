import { z } from 'zod';
import { artifactRefSchema } from './artifactProtocol.ts';
import { crewRoleSchema } from './crewProtocol.ts';
import { PRODUCTION_PROTOCOL, revisionSchema, timestampSchema, uuidSchema, workspaceIdSchema } from './productionContract.ts';

// Durability checkpoints. These do not assert that an orchestration stage or a
// model task completed; the scheduler and structured handoff land in G04/G06.
const scope = { projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema };
export const artifactRunCheckpointSchema = z.strictObject({
  protocolVersion: z.literal(PRODUCTION_PROTOCOL), id: uuidSchema, ...scope,
  revision: revisionSchema, lastArtifact: artifactRefSchema, updatedAt: timestampSchema,
});
export const artifactTaskCheckpointSchema = z.strictObject({
  id: uuidSchema, ...scope, actor: z.enum([...crewRoleSchema.options, 'owner', 'stage']),
  lastArtifact: artifactRefSchema, status: z.literal('persisted'),
});
export const artifactTraceSchema = z.strictObject({
  id: uuidSchema, ...scope, taskId: uuidSchema, type: z.literal('artifact-saved'), ref: artifactRefSchema, at: timestampSchema,
});
