import type { ArtifactRef } from './artifactProtocol';
import { stageEvidenceSchema, type EvidenceRunInput, type StageEvidence } from './stageEvidence.ts';
import type { StageFraming } from './stageApi.ts';
import type { StageBinding } from '../stages/registry.ts';
import { APP_NAME } from '../branding.ts';

export const STAGE_CHECK_TIMEOUT = 55000;
export const stageCheckTimeout = (mode?: 'validation' | 'playback') => mode === 'playback' ? 15 * 60_000 : STAGE_CHECK_TIMEOUT;
export const STAGE_CHECK_MAX_ISSUES = 10;
export const STAGE_CHECK_MAX_SCRIPT = 140000;
export const STAGE_CHECK_MESSAGE = `${APP_NAME}:stage-check`;
export type StageCheckPurpose = 'candidate' | 'probe';

export interface StageCheckRequest {
  stageBinding: StageBinding;
  checkId: string;
  script: string;
  framing?: StageFraming;
  throughLine?: number;
  scene?: string;
  capture?: EvidenceRunInput;
  mode?: 'validation' | 'playback';
  purpose?: StageCheckPurpose;
  candidateArtifact?: ArtifactRef;
}

export interface StageCheckIssue {
  code: 'syntax' | 'asset' | 'anchor' | 'step' | 'stage' | 'timeout' | 'line_map';
  line: number;
  message: string;
  target?: string;
}

export interface StageCheckReport {
  audit?: import('./qcProtocol').QcAssessment;
  auditHash?: string;
  status: 'passed' | 'failed' | 'unavailable';
  checkedSteps: number;
  throughLine?: number;
  failedAtLine?: number;
  issues: StageCheckIssue[];
  evidence?: StageEvidence;
  artifacts?: { candidate: ArtifactRef; check: ArtifactRef };
}

export function isStageCheckReport(value: unknown): value is StageCheckReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as StageCheckReport;
  const lineNumber = (line: number) => Number.isInteger(line) && line >= 0 && line <= STAGE_CHECK_MAX_SCRIPT;
  return (report.evidence === undefined ? report.status !== 'passed' : stageEvidenceSchema.safeParse(report.evidence).success) && ['passed', 'failed', 'unavailable'].includes(report.status) && lineNumber(report.checkedSteps)
    && (report.throughLine === undefined || lineNumber(report.throughLine))
    && (report.failedAtLine === undefined || lineNumber(report.failedAtLine))
    && Array.isArray(report.issues) && report.issues.length <= STAGE_CHECK_MAX_ISSUES
    && report.issues.every(issue => issue && ['syntax', 'asset', 'anchor', 'step', 'stage', 'timeout', 'line_map'].includes(issue.code)
      && lineNumber(issue.line) && typeof issue.message === 'string' && issue.message.length <= 500
      && (issue.target === undefined || typeof issue.target === 'string' && issue.target.length <= 250));
}

export function stageCheckSummary(report: StageCheckReport) {
  if (report.status === 'passed') return `试跑通过 · ${report.checkedSteps} 步`;
  const first = report.issues[0];
  return `${first?.line ? `L${first.line} · ` : ''}${first?.message ?? '试跑未通过'}`;
}
