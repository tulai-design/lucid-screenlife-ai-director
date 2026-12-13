import type { StageAgentProfile } from './agentProfile.ts';
import { matchesStage, type StageBinding } from './registry.ts';
import { agentProfiles } from './installed/agents.ts';

const profiles = new Map<string, StageAgentProfile>(agentProfiles.map(profile => [profile.id, profile]));

export function agentStageFor(id: string): StageAgentProfile {
  const profile = profiles.get(id);
  if (!profile) throw new Error(`舞台不支持创作：${id}`);
  return profile;
}

export function agentStageForBinding(binding: StageBinding) {
  const stage = agentStageFor(binding.stageId);
  if (!matchesStage(binding, { ...stage, stageId: binding.stageId })) throw new Error('Agent 舞台与项目版本不一致');
  return stage;
}
