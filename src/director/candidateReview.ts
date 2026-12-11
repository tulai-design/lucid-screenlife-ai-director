import { quantitativeQc } from './quantitativeQc.ts';
import { qcIssueSchema, QC_RULES } from './qcProtocol.ts';
import { beatRefSchema } from './productionContract.ts';
import { z } from 'zod';
import { canonicalJson, contentHashSchema, hashContract, textSchema } from './productionContract.ts';
import { stageEvidenceSchema, type StageEvidence } from './stageEvidence.ts';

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
  explanation: textSchema(2000), preserve: z.array(z.strictObject({ beat: beatRefSchema, description: textSchema(500) })).max(2),
}).superRefine((review, ctx) => {
  const failed = review.findings.length > 0 || Object.values(review.rules).some(status => status === 'fail' || status === 'unavailable');
  if (review.verdict === 'PASS' && failed || review.verdict === 'REVISE' && !failed) ctx.addIssue({ code: 'custom', message: '审片结论与检查结果不一致' });
});
export type CandidateReview = z.infer<typeof candidateReviewSchema>;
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
