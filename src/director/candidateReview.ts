import { manualPlaybackReview, quantitativeQc } from './quantitativeQc.ts';
import { qcIssueSchema, QC_RULES } from './qcProtocol.ts';
import { beatRefSchema, canonicalJson, contentHashSchema, hashContract, textSchema } from './productionContract.ts';
import { z } from 'zod';
import { stageEvidenceSchema, type StageEvidence } from './stageEvidence.ts';

const preserveSchema = z.array(z.strictObject({ beat: beatRefSchema, description: textSchema(500) })).max(2);
export const qcReportDraftSchema = z.strictObject({
  explanation: textSchema(2000).describe('审片观察与判断。机器量化结论由系统合并。'),
  findings: z.array(qcIssueSchema.pick({ severity: true, message: true, recommendation: true }).extend({
    rule: z.enum(['runtime', 'capability']),
    line: z.number().int().positive().describe('存在实际试跑证据的候选原始行号。'),
  })).max(5).optional(),
  preserve: preserveSchema.optional(),
});

export const candidateReviewSchema = z.strictObject({
  ruleVersion: z.literal(QC_RULES.version), auditHash: contentHashSchema, checkId: z.uuid(), candidateHash: contentHashSchema, manuscriptHash: contentHashSchema,
  verdict: z.enum(['PASS', 'REVISE']),
  findings: z.array(qcIssueSchema).max(100),
  rules: z.strictObject({
    reading: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
    motion: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
    occlusion: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
    audio_sync: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
  }),
  explanation: textSchema(2000), preserve: preserveSchema,
}).superRefine((review, ctx) => {
  const failed = review.findings.length > 0 || Object.values(review.rules).some(status => status === 'fail' || status === 'unavailable');
  if (review.verdict === 'PASS' && failed || review.verdict === 'REVISE' && !failed) ctx.addIssue({ code: 'custom', message: '审片结论与检查结果不一致' });
});
export type CandidateReview = z.infer<typeof candidateReviewSchema>;

export function needsPlaybackEvidence(review: CandidateReview, evidence?: StageEvidence) {
  if (manualPlaybackReview(evidence)) return false;
  const sampling = evidence?.observation;
  return Object.values(review.rules).includes('unavailable') && (!review.findings.length
    || Boolean(evidence && (evidence.mode !== 'playback' || !sampling?.complete || sampling.maxSampleGapMs > QC_RULES.maxSampleGapMs)));
}

export async function buildCandidateReview(draft: z.infer<typeof qcReportDraftSchema>, input: {
  evidence: StageEvidence; checkId: string; manuscript: { title: string; text: string }; scenes: readonly string[];
}) {
  const { evidence, checkId, manuscript, scenes } = input;
  const audit = quantitativeQc(evidence);
  const additional = (draft.findings ?? []).map(({ line, ...finding }) => {
    const proof = audit.evidence.find(item => item.lines.start === line && scenes.includes(item.beat.sceneId));
    if (!proof) throw new Error(`候选第 ${line} 行没有可引用的审片证据。请在说明中记录未证实的观察。`);
    return { ...finding, beat: proof.beat, lines: proof.lines, evidenceIds: [proof.id] };
  });
  const preserve = draft.preserve ?? [];
  if (preserve.some(item => !scenes.includes(item.beat.sceneId) || !evidence.steps.some(step => step.sceneId === item.beat.sceneId && (step.beatId ?? 'Beat 01') === item.beat.beatId))) {
    throw new Error('保留亮点需引用本次审片场次中实际存在的 Beat');
  }
  return candidateReviewSchema.parse({
    ruleVersion: audit.ruleVersion, auditHash: await hashContract(audit), checkId, candidateHash: evidence.sourceHash,
    manuscriptHash: await hashContract(manuscript), verdict: audit.verdict === 'REVISE' || additional.length ? 'REVISE' : 'PASS',
    findings: [...audit.issues, ...additional], rules: Object.fromEntries(Object.entries(audit.rules).map(([rule, result]) => [rule, result.status])),
    explanation: draft.explanation, preserve,
  });
}
export function reviewMatchesEvidence(review: CandidateReview, evidence: StageEvidence) {
  if (review.candidateHash !== evidence.sourceHash) return false;
  const audit = quantitativeQc(evidence);
  for (const rule of Object.keys(audit.rules) as (keyof typeof audit.rules)[]) if (review.rules[rule] !== audit.rules[rule].status) return false;
  if (audit.issues.some(issue => !review.findings.some(finding => canonicalJson(finding) === canonicalJson(issue)))) return false;
  for (const finding of review.findings) {
    if (['reading','motion','occlusion','audio_sync'].includes(finding.rule) && !audit.issues.some(issue => canonicalJson(issue) === canonicalJson(finding))) return false;
    if (!finding.evidenceIds.every(id => audit.evidence.some(proof => proof.id === id && proof.beat.sceneId === finding.beat.sceneId && proof.beat.beatId === finding.beat.beatId && finding.lines.start <= proof.lines.start && finding.lines.end >= proof.lines.end))) return false;
  }
  if (review.preserve.some(item => !evidence.steps.some(step => step.sceneId === item.beat.sceneId && (step.beatId ?? 'Beat 01') === item.beat.beatId))) return false;

  return true;
}
export async function validateCandidateReview(review: unknown, input: { script: string; checkId: string; evidence: unknown; manuscript: { title: string; text: string } }) {
  const parsed = candidateReviewSchema.parse(review);
  const evidence = stageEvidenceSchema.parse(input.evidence);
  if (parsed.checkId !== input.checkId || await hashContract(input.script) !== parsed.candidateHash ||
      await hashContract({ title: input.manuscript.title, text: input.manuscript.text }) !== parsed.manuscriptHash || !reviewMatchesEvidence(parsed, evidence)) throw new Error('审片结果不对应当前定稿、候选或真实试跑证据');
  if (parsed.auditHash !== await hashContract(quantitativeQc(evidence))) throw new Error('量化审片 hash 已变化');
  if (parsed.findings.some(finding => finding.lines.end > input.script.split(/\r?\n/).length)) throw new Error('审片问题行号超出候选范围');
  return parsed;
}
