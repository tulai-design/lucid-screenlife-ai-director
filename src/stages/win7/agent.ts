import { z } from 'zod';
import { manuscriptEditsSchema } from '../../director/manuscriptEditing.ts';
import { writingFor, saveAudioCueSchema } from '../../director/artifactValidation.ts';
import type { StageAgentProfile } from '../agentProfile.ts';
import { win7 } from './manifest.ts';
import { roleGuidance, skillGuidance, manuscriptGuidance, directorOperations, scriptGuidance } from './director/guidance.ts';
import { STAGE_CAPABILITIES } from './director/stageCapabilities.ts';
import { describeScriptOperation, SCRIPT_FORMAT, SCRIPT_OPERATIONS } from './director/scriptReference.ts';

// Derive the model's parameters from the same contracts used to validate Win7 writes.
const { proseManuscriptSchema, saveManuscriptSchema, saveStoryboardSchema } = writingFor(win7.id);
const json = { target: 'draft-07', unrepresentable: 'any' } as const;
export const win7Agent = {
  ...win7,
  roles: roleGuidance, skills: skillGuidance, manuscriptGuidance, directorOperations, scriptGuidance,
  scriptFormat: SCRIPT_FORMAT,
  groups: Object.fromEntries(Object.entries(STAGE_CAPABILITIES).map(([id, detail]) => [id, {
    name: detail.name, mediaGeneration: id === 'audio', summary: { windows: detail.windows }, detail,
  }])),
  operations: Object.keys(SCRIPT_OPERATIONS), describeOperation: describeScriptOperation,
  parameters: {
    save_manuscript: z.toJSONSchema(saveManuscriptSchema, json),
    prose_manuscript: z.toJSONSchema(proseManuscriptSchema, json),
    revise_manuscript: z.toJSONSchema(manuscriptEditsSchema, json),
    save_storyboard: z.toJSONSchema(saveStoryboardSchema, json),
    save_audio_cue: z.toJSONSchema(saveAudioCueSchema, json),
  },
} satisfies StageAgentProfile;
