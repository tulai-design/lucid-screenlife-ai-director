import { z } from 'zod';
import { artifactRefSchema, type ProductionArtifact } from './artifactProtocol.ts';
import { qcIssueSchema } from './qcProtocol.ts';
import { beatRefSchema, canonicalJson } from './productionContract.ts';
import { parseDirectorScript } from './parser.ts';
import { evidenceLayout } from './stageEvidence.ts';

export const repairAssignmentSchema = z.strictObject({
  candidate: artifactRefSchema, review: artifactRefSchema, sceneScope: z.array(z.string()).min(1),
  findings: z.array(qcIssueSchema).max(100), preserve: z.array(z.strictObject({ beat: beatRefSchema, description: z.string() })).max(2),
});
export type RepairAssignment = z.infer<typeof repairAssignmentSchema>;
export function scriptBeatBlocks(script: string) {
  const parsed = parseDirectorScript(script), layout = evidenceLayout(script, parsed.steps);
  const blocks = new Map<string, string[]>();
  for (const row of parsed.steps) {
    const scene = layout.markers.find(marker => row.line >= marker.line && row.line <= marker.throughLine)?.sceneId ?? 'Scene 01';
    const key = `${scene}/${layout.beatByLine[row.line] ?? 'Beat 01'}`;
    blocks.set(key, [...blocks.get(key) ?? [], canonicalJson(row.step)]);
  }
  return blocks;
}
export function validateRepairSource(original: string, next: string, assignment: RepairAssignment, manuscript: Extract<ProductionArtifact, { kind: 'manuscript' }>) {
  const before = scriptBeatBlocks(original), after = scriptBeatBlocks(next);
  const allowed = new Set(assignment.findings.filter(issue => assignment.sceneScope.includes(issue.beat.sceneId)).map(issue => `${issue.beat.sceneId}/${issue.beat.beatId}`));
  // Missing measurement is resolved by re-running the same candidate, not arbitrary rewrites.
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    if (!allowed.has(key) && canonicalJson(before.get(key) ?? []) !== canonicalJson(after.get(key) ?? [])) throw new Error(`返工修改了未指派的 ${key}，请仅修复报告定位的 Beat`);
  }
  validateCoreDialogue(next, manuscript);
}
export function validateCoreDialogue(script: string, manuscript: Extract<ProductionArtifact, { kind: 'manuscript' }>) {
  const strings: string[] = [];
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, entry] of Object.entries(value)) {
      if (['text','draft','content'].includes(key) && typeof entry === 'string') strings.push(entry);
      else if (entry && typeof entry === 'object') collect(entry);
    }
  };
  parseDirectorScript(script).steps.forEach(row => collect(row.step));
  for (const scene of manuscript.body.scenes) for (const beat of scene.beats) for (const dialogue of beat.dialogue) {
    if (!strings.some(text => text.includes(dialogue.text))) throw new Error(`候选丢失了 ${scene.id}/${beat.id} 的已确认对白，请退回编剧确认`);
  }
}
