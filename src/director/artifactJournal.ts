import { z } from 'zod';
import { artifactRefSchema } from './artifactProtocol.ts';
import { crewRoleSchema } from './crewProtocol.ts';
import { PRODUCTION_PROTOCOL, revisionSchema, timestampSchema, uuidSchema, workspaceIdSchema } from './productionContract.ts';

// Owner/stage artifact journal entries are distinct from model handoff records.
// Production run lifecycle is defined in recoveryProtocol.ts.
const scope = { projectId: workspaceIdSchema, episodeId: workspaceIdSchema, runId: uuidSchema };
export const artifactTaskCheckpointSchema = z.strictObject({
  id: uuidSchema, ...scope, actor: z.enum([...crewRoleSchema.options, 'owner', 'stage']),
  lastArtifact: artifactRefSchema, status: z.literal('persisted'),
});
export const artifactTraceSchema = z.strictObject({
  id: uuidSchema, ...scope, taskId: uuidSchema, type: z.literal('artifact-saved'), ref: artifactRefSchema, at: timestampSchema,
});
