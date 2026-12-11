import { z } from 'zod';
import { contentHashSchema, hashContract, textSchema } from './productionContract.ts';
import { stageEvidenceSchema, type StageEvidence } from './stageEvidence.ts';

export const candidateReviewSchema = z.strictObject({
  checkId: z.uuid(), candidateHash: contentHashSchema, manuscriptHash: contentHashSchema,
  verdict: z.enum(['PASS', 'REVISE']),
  findings: z.array(z.strictObject({ severity: z.enum(['P0', 'P1']), line: z.number().int().positive(), message: textSchema(500) })).max(30),
  rules: z.strictObject({
    reading: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
    motion: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
    occlusion: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
    audio_sync: z.enum(['pass', 'fail', 'unavailable', 'not_applicable']),
  }),
  explanation: textSchema(2000), preserve: z.array(textSchema(500)).max(2),
}).superRefine((review, ctx) => {
  const failed = review.findings.length > 0 || Object.values(review.rules).some(status => status === 'fail' || status === 'unavailable');
  if (review.verdict === 'PASS' && failed || review.verdict === 'REVISE' && !failed) ctx.addIssue({ code: 'custom', message: '审片结论与检查结果不一致' });
});
export type CandidateReview = z.infer<typeof candidateReviewSchema>;
export function reviewMatchesEvidence(review: CandidateReview, evidence: StageEvidence) {
  if (review.candidateHash !== evidence.sourceHash) return false;
  const audio = evidence.steps.some(step => step.audioEvents.length > 0 || step.op === 'type' || step.op.startsWith('qq.') || step.op.startsWith('os.'));
  if (audio && evidence.limitations.includes('audio_not_observed') && ['pass', 'not_applicable'].includes(review.rules.audio_sync)) return false;
  const reading = evidence.steps.some(step => step.visibleText.some(sample => /input|textarea|lastMsg/.test(sample.anchor)) || step.subtitle.visible || step.op === 'type' || step.op === 'subtitle' || step.op === 'qq.incoming');
  if (reading && (review.rules.reading === 'not_applicable' || evidence.steps.some(step => step.timing !== 'exact') && review.rules.reading === 'pass')) return false;
  const motion = evidence.steps.some(step => step.op.startsWith('camera.'));
  if (motion && (review.rules.motion === 'not_applicable' || evidence.limitations.includes('timing_estimated') && review.rules.motion === 'pass')) return false;
  const subtitles = evidence.steps.some(step => step.subtitle.visible || Boolean(step.declaredSubtitle?.text));
  if (subtitles && (review.rules.occlusion === 'not_applicable' || evidence.limitations.includes('sampling_not_continuous') && review.rules.occlusion === 'pass')) return false;
  return true;
}
export async function validateCandidateReview(review: unknown, input: { script: string; checkId: string; evidence: unknown; manuscript: { title: string; text: string } }) {
  const parsed = candidateReviewSchema.parse(review);
  const evidence = stageEvidenceSchema.parse(input.evidence);
  if (parsed.checkId !== input.checkId || await hashContract(input.script) !== parsed.candidateHash ||
      await hashContract({ title: input.manuscript.title, text: input.manuscript.text }) !== parsed.manuscriptHash || !reviewMatchesEvidence(parsed, evidence)) throw new Error('审片结果不对应当前定稿、候选或真实试跑证据');
  if (parsed.findings.some(finding => finding.line > input.script.split(/\r?\n/).length)) throw new Error('审片问题行号超出候选范围');
  return parsed;
}
