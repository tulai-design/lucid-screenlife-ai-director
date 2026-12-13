// Pure script and agent bindings for the studio. Never import the React runtime here.
import { productionManifest } from './registry.ts';
import { productionAdapters } from './installed/adapters.ts';

export function productionStageFor(id: unknown) {
  const stage = productionManifest(id);
  const adapter = productionAdapters.find(item => item.id === stage.id);
  if (!adapter) throw new Error('舞台尚未接入制作');
  return adapter;
}

export type ParsedDirectorStep = ReturnType<ReturnType<typeof productionStageFor>['parseDirectorScript']>['steps'][number];
