import { z } from 'zod';
import { stageContracts } from './installed/contracts.ts';

// Inputs have already been validated against their stage-specific schemas at the artifact boundary.
type Contract = typeof stageContracts[number];
type Describe = 'describeLayout' | 'describeBlocking' | 'summarizeWorld' | 'describeWorld' | 'remapWorld';
type Rest<T> = T extends [unknown, ...infer R] ? R : never;
type Scene = Parameters<Contract['checkStoryboard']>[0]['scenes'][number];
type Dispatch = Omit<Contract, Describe | 'actionLabels' | 'checkStoryboard'> & {
  actionLabels: Readonly<Record<string, string>>;
  checkStoryboard(value: { scenes: { initialLayout: Scene['initialLayout']; beats: Scene['beats'] }[] }, issue: Parameters<Contract['checkStoryboard']>[1]): void;
} & {
  [K in Describe]: (value: Parameters<Contract[K]>[0], ...args: Rest<Parameters<Contract[K]>>) => ReturnType<Contract[K]>;
};
// This layer has no React, renderer or prompt dependencies.
export { stageContracts };
export function contractsFor(id: unknown) {
  const stage = stageContracts.find(item => item.id === id);
  if (!stage) throw new Error('舞台未登记创作协议');
  return stage as Dispatch;
}
export const worldStateSchema = z.union(stageContracts.map(stage => stage.world));
