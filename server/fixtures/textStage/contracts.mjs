import { z } from 'zod';
import { stageContracts as installed } from '../../../src/stages/installed/contracts.ts';
import { text } from './manifests.mjs';

export const stageContracts = [...installed, {
  ...text, delivery: z.literal('paragraph'), requires: z.array(z.literal('page')).optional(),
  directionsIn: () => [], actionLabels: { page: '换段' },
  layout: { alignment: z.enum(['center', 'left']) }, blocking: { transition: z.literal('cut') },
  world: z.strictObject({ paragraph: z.string().min(1) }),
  remapWorld() {}, checkStoryboard() {},
}];
