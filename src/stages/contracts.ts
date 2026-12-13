import { z } from 'zod';
import { stageContracts } from './installed/contracts.ts';

// This layer has no React, renderer or prompt dependencies.
export { stageContracts };
export function contractsFor(id: unknown) {
  const stage = stageContracts.find(item => item.id === id);
  if (!stage) throw new Error('舞台未登记创作协议');
  return stage;
}
export const worldStateSchema = z.union(stageContracts.map(stage => stage.world));
