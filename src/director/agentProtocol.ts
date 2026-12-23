import type { StageBinding } from '../stages/registry.ts';
import type { RunFence, ReceiptBinding } from './recoveryProtocol.ts';
import { saveManuscriptSchema } from './artifactValidation.ts';
import { artifactRefSchema, type ArtifactRef, type ProductionArtifact } from './artifactProtocol.ts';
import type { z } from 'zod';
import type { CandidateReview } from './candidateReview';
import { CREW_ROLES, ROLE_PRESETS, SPECIALIST_CREW_ROLES, type AgentRoleId, type SpecialistCrewRole } from './crewProtocol.ts';
import { PRODUCTION_PROTOCOL, contractIssueSchema, type ContractIssue } from './productionContract.ts';
import type { DirectorSkill, DirectorToolId } from './capabilities';
import type { StageCheckReport, StageCheckRequest } from './stageCheckProtocol';
import type { StageFraming, MediaExportOptions, VideoExportOptions } from './stageApi';
import type { CompactionResult, ContextCapacity, ContextUsage } from './contextProtocol';
import type { ScriptCandidate } from './scriptDelivery';
import type { ModelProtocol, ReasoningEffort } from './modelReasoning';

import type { WorkspaceCommand } from './workspaceTools';

export const AGENT_PATH = '/api/director/agent';
export const AGENT_ASSET_CATALOG_LIMIT = 200;
export const MANUSCRIPT_TEXT_LIMIT = 60_000;
export const MANUSCRIPT_CATALOG_LIMIT = 50;
export const MANUSCRIPT_REASON_LIMIT = 300;
export const EPISODE_TITLE_LIMIT = 70;
export const EPISODE_SUMMARY_LIMIT = 1_000;
export const RESEARCH_TEXT_LIMIT = 2_000;
export const RESOURCE_URL_LIMIT = 2_048;
export const APIMART_TASK_ID = /^[\w-]{1,160}$/;

export const STUDIO_ROLES = Object.fromEntries(CREW_ROLES.map(id => {
  const role = ROLE_PRESETS[id];
  return [id, { name: role.shortName, title: role.displayName, description: role.defaultResponsibilities[0],
    skills: role.defaultResponsibilities.join('。'), constraints: role.defaultConstraints.join('。'),
  }];
})) as Record<AgentRoleId, { name: string; title: string; description: string; skills: string; constraints: string }>;

export const SPECIALIST_ROLES = SPECIALIST_CREW_ROLES;
export type SpecialistRole = SpecialistCrewRole;
export type StudioRole = AgentRoleId;
export type RoleInstructions = { responsibilities?: string; constraints?: string };
export type RoleConfig = RoleInstructions & { profileId?: string; skillIds?: string[]; toolIds?: DirectorToolId[] };
export type RoleSettings = Partial<Record<StudioRole, RoleConfig>>;
export const ROLE_INSTRUCTION_LIMIT = 1500;

export function isSpecialistRole(value: unknown): value is SpecialistRole {
  return SPECIALIST_ROLES.some(role => role === value);
}

export interface ModelProfile extends ContextCapacity {
  tulai?: import('./tulai').TulaiTier;
  id: string;
  label: string;
  configured: boolean;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  protocol?: ModelProtocol;
  reasoningEffort?: ReasoningEffort;
}

export interface ModelSettings {
  protocolVersion: typeof PRODUCTION_PROTOCOL;
  available: boolean;
  profiles: ModelProfile[];
}

export interface ScriptEdit {
  startLine: number;
  deleteCount: number;
  replacement: string;
}

export interface ScriptProposal {
  roughCut?: boolean;
  summary: string;
  script: string;
  edits: ScriptEdit[];
  checkId?: string;
  checkReport?: StageCheckReport;
  checkFraming?: StageFraming;
  qcReview?: CandidateReview;
  artifacts?: { candidate: ArtifactRef; check: ArtifactRef; qc?: ArtifactRef };
}

export interface AgentToolCall {
  id: string;
  name: string;
  state: 'running' | 'done' | 'error';
  detail?: string;
  sources?: SearchSource[];
  stageCheck?: StageCheckReport;
  stageCheckId?: string;
  trace?: { input?: string; output?: string; inputTokens?: number; outputTokens?: number; truncated?: boolean;
    error?: import('./modelDiagnostics').UpstreamDiagnostic['error']; upstream?: import('./modelDiagnostics').UpstreamDiagnostic };
  image?: { size?: string; assetRef?: string };
  creation?: import('./tulaiMedia.ts').MediaProposal;
  media?: { kind: 'audio' | 'music' | 'video'; aspectRatio?: string; assetRefs?: string[]; missingProfileText?: string };
}

export interface AgentDelivery {
  id: string;
  member: SpecialistRole;
}

export type VideoExportReceipt =
  | { status: 'queued'; jobId: string }
  | { status: 'approval-required'; reason: string }
  | { status: 'failed'; reason: string };

export function isVideoExportReceipt(value: unknown): value is VideoExportReceipt {
  if (!value || typeof value !== 'object') return false;
  const receipt = value as Partial<{ status: string; jobId: unknown; reason: unknown }>;
  if (receipt.status === 'queued') return typeof receipt.jobId === 'string' && /^[a-f0-9-]{36}$/.test(receipt.jobId);
  return (receipt.status === 'approval-required' || receipt.status === 'failed') &&
    typeof receipt.reason === 'string' && Boolean(receipt.reason.trim()) && receipt.reason.length <= 500;
}

export interface SearchSource {
  title: string;
  url: string;
  snippet?: string;
  provider?: string;
  searchedAt?: number;
  citationId?: string;
}

export interface AgentEpisode {
  baseRevision?: number;
  source?: { title: string; text: string; artifact: ArtifactRef };
  sceneIds?: string[];
  number: number;
  title: string;
  summary: string;
  directScript?: boolean;
  manuscript?: { title: string; text: string; artifact: ArtifactRef };
}

export interface GeneratedImage {
  id: string;
  name: string;
  type: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
}

export type ManuscriptDraft = z.infer<typeof saveManuscriptSchema>;

/** Local link from a numbered reader note back to the one draft it discusses.
 * Comparisons and ambiguous quotes are readable but have no edit target. */
export interface EditorialNote {
  number: number;
  artifact?: ArtifactRef;
  quotes: string[];
  reason: string;
  suggestion?: string;
}

export interface ManuscriptReference {
  id: string;
  title: string;
  excerpt: string;
  artifact: ArtifactRef;
  episodeNumber?: number;
}

export interface ManuscriptProposal {
  resourceId: string;
  artifact: ArtifactRef;
  reason: string;
  automatic?: boolean;
  expanded?: boolean;
}

export interface ManuscriptDecision {
  image?: boolean;
  speech?: boolean;
  action: 'plan' | 'cut';
  approvalId: string;
  artifact: ArtifactRef;
}

export type ManuscriptSaveResult =
  | ({ saved: true } & ManuscriptReference)
  | { saved: false; error: string; issues?: ContractIssue[] };

export function isManuscriptReference(value: unknown): value is ManuscriptReference {
  const item = value as Partial<ManuscriptReference> | null | undefined;
  return Boolean(item && typeof item.id === 'string' && /^ms:[a-f0-9-]{36}$/.test(item.id) &&
    typeof item.title === 'string' && item.title.trim() && item.title.length <= EPISODE_TITLE_LIMIT &&
    artifactRefSchema.safeParse(item.artifact).success && item.artifact?.id === item.id && item.artifact?.kind === 'manuscript' && typeof item.excerpt === 'string' && item.excerpt.length <= MANUSCRIPT_REASON_LIMIT &&
    (item.episodeNumber === undefined || Number.isSafeInteger(item.episodeNumber) && item.episodeNumber > 0));
}

export function isManuscriptDraft(value: unknown): value is ManuscriptDraft {
  return saveManuscriptSchema.safeParse(value).success;
}

export function isManuscriptSaveResult(value: unknown): value is ManuscriptSaveResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<{ saved: boolean; error: string; issues: ContractIssue[] }>;
  return result.saved === true ? isManuscriptReference(value)
    : result.saved === false && typeof result.error === 'string' && Boolean(result.error.trim()) && result.error.length <= 500 && (result.issues === undefined || Array.isArray(result.issues) && result.issues.length <= 30 && result.issues.every(issue => contractIssueSchema.safeParse(issue).success));
}

export interface AgentMessage {
  role: 'user' | 'assistant';
  text: string;
  member?: StudioRole;
}

export interface AgentAsset {
  ref: string;
  name: string;
  type: string;
  image?: string;
}

export interface AgentInput {
  stageBinding: StageBinding;
  chatId: string;
  creativeBrief: import('./creativeBrief.ts').CreativeBrief;
  runFence?: RunFence;
  reviewDraft?: ArtifactRef;
  revisingProse?: boolean;
  editorialDrafts?: { version: number; artifact: ArtifactRef }[];
  /** References to earlier approved manuscripts explicitly named for this continuation. */
  episodeSources?: { episodeNumber: number; artifact: ArtifactRef }[];
  selectedNotes?: EditorialNote[];
  visualDecision?: import('./visualApproval.ts').VisualDecision;
  manuscriptDecision?: ManuscriptDecision;
  designDecision?: import('./designPlan.ts').DesignDecision;
  recovery?: { tasks: import('./handoffProtocol').HandoffRecord[]; outputs: ArtifactRef[]; toolReturn?: import('./recoveryProtocol').ToolReturn };

  protocolVersion: typeof PRODUCTION_PROTOCOL;
  projectBible?: Extract<ProductionArtifact, { kind: 'project_bible' }>;
  artifacts: { ref: ArtifactRef; summary: string; authorRole?: StudioRole | 'owner' | 'stage' }[];
  artifactScope: { projectId: string; episodeId: string; runId: string };
  profileId: string;
  reasoningEffort?: ReasoningEffort | 'default';
  title: string;
  projectDescription?: string;
  episode?: AgentEpisode;
  research?: SearchSource[];
  script: string;
  team?: {
    members: SpecialistRole[];
    removedMembers?: SpecialistRole[];
    mentions: SpecialistRole[];
    roles: RoleSettings;
  };
  skills?: DirectorSkill[];
  messages: AgentMessage[];
  proseReference?: string;
  contextSummary?: string;
  parentCandidate?: ArtifactRef;
  scriptCandidates?: ScriptCandidate[];
  assets: AgentAsset[];
  voiceProfiles?: import('./speech').VoiceProfile[];
  voiceReview?: import('./speech').VoiceReviewSummary;
  assetCatalog?: Omit<AgentAsset, 'image'>[];
  stageCheck?: boolean;
  stageFraming?: StageFraming;
  manuscriptStorage?: boolean;
  workspaceTools?: boolean;
  manuscriptCatalog?: ManuscriptReference[];
  videoExport?: VideoExportOptions;
}

export type AgentEvent =
  | { type:'model-request'; id:string; diagnostic:import('./modelDiagnostics').RequestDiagnostic }
  | { type: 'handoff'; id: string; record: import('./handoffProtocol').HandoffRecord }
  | { type: 'member-text'; id: string; delta: string }
  | { type: 'artifact-saved'; id: string; artifact: ArtifactRef; summary: string }
  | { type: 'message-start'; id: string; member: StudioRole; modelLabel: string; roughCut?: ScriptProposal; task?: string; assignedBy?: 'director' | 'owner'; receives?: AgentDelivery[] }
  | { type: 'member-joined'; id: string; member: SpecialistRole; invitedBy: 'director' | 'owner' }
  | { id: string; type: 'text-delta'; delta: string }
  | { id: string; type: 'reasoning-delta'; step: number; delta: string }
  | { id: string; type: 'reasoning-end'; step: number; durationMs: number }
  | { id: string; type: 'context-usage'; usage: ContextUsage }
  | { id: string; type: 'context-summary'; result: CompactionResult }
  | { id: string; type: 'tool'; tool: AgentToolCall }
  | { id: string; type: 'citation-sources'; sources: SearchSource[] }
  | { id: string; type: 'workspace-request'; binding?: ReceiptBinding; requestId: string; command: WorkspaceCommand }
  | { id: string; type: 'save-manuscript'; binding?: ReceiptBinding; saveId: string; draft: ManuscriptDraft }
  | { id: string; type: 'manuscript-proposal'; proposal: ManuscriptProposal }
  | { id: string; type: 'stage-check'; binding?: ReceiptBinding; check: StageCheckRequest }
  | { id: string; type: 'stage-check-script'; checkId: string; script: string; scene?: string; framing?: StageFraming; purpose?: StageCheckRequest['purpose'] }
  | { type: 'video-export'; binding?: ReceiptBinding; id: string; requestId: string; options: MediaExportOptions; autoStart: boolean }
  | { type: 'message-end'; id: string; editorialNotes?: EditorialNote[]; designDraft?: import('./designPlan.ts').DesignDraft; designBrief?: import('./creativeBrief.ts').CreativeBrief; text?: string; failure?: string; proposal?: ScriptProposal; exportAfterApply?: MediaExportOptions }
  | { type: 'done' }
  | { type: 'error'; message: string };
