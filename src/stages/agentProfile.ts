import type { AgentRoleId, CrewSkillId } from '../director/crewProtocol.ts';

/** Trusted model-facing definition. It can describe existing tools, never grant them. */
export interface StageAgentProfile {
  readonly id: string;
  readonly name: string;
  readonly exports?: readonly ('server' | 'browser')[];
  readonly audioExport?: 'wav';
  readonly publication?: boolean;
  readonly fixedFraming?: import('../director/stageApi.ts').StageFraming;
  readonly engineVersion: string;
  readonly capabilityVersion: string;
  readonly roles: Readonly<Partial<Record<AgentRoleId, string>>>;
  readonly skills: Readonly<Partial<Record<CrewSkillId, string>>>;
  readonly directorOperations?: string;
  readonly scriptGuidance: string;
  readonly scriptExamples?: string;
  readonly manuscriptGuidance: string;
  readonly scriptFormat: string;
  readonly groups: Readonly<Record<string, { name: string; summary?: object; detail: object; mediaGeneration?: boolean }>>;
  readonly operations: readonly string[];
  describeOperation(op: string): unknown;
  /** Self-contained technical reference for a first trial without lookups or sample stories. */
  trialGuide?(): object;
  readonly parameters: {
    readonly save_manuscript: object;
    readonly revise_manuscript: object;
    readonly prose_manuscript: object;
    readonly save_storyboard?: object;
    readonly save_audio_cue?: object;
  };
}

export function stageBrief(stage: StageAgentProfile, role: AgentRoleId) {
  return `当前舞台是 ${stage.name}（${stage.id}）。${stage.roles[role] ?? ''}`;
}
