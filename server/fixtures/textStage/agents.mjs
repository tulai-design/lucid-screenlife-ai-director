import { z } from 'zod';
import { agentProfiles as installed } from '../../../src/stages/installed/agents.ts';
import { writingFor } from '../../../src/director/artifactValidation.ts';
import { manuscriptEditsSchema } from '../../../src/director/manuscriptEditing.ts';
import { text } from './manifests.mjs';

const writing = writingFor(text.id);
const json = schema => z.toJSONSchema(schema, { target: 'draft-07', unrepresentable: 'any' });
export const agentProfiles = [...installed, {
  ...text, roles: {}, skills: {}, scriptGuidance: '使用 page.show 呈现段落。', manuscriptGuidance: '对白按段落呈现。',
  scriptFormat: '一行一段。', groups: { page: { name: '段落', detail: {} } }, operations: ['page.show'], describeOperation: op => ({ op }),
  parameters: {
    save_manuscript: json(writing.saveManuscriptSchema), prose_manuscript: json(writing.proseManuscriptSchema),
    revise_manuscript: json(manuscriptEditsSchema), save_storyboard: json(writing.saveStoryboardSchema),
  },
}];
