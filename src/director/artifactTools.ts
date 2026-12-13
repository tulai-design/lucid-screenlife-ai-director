import type { StageAgentProfile } from '../stages/agentProfile.ts';
import { designDraftSchema, directorDesignSchema } from './designPlan.ts';
import { z } from 'zod';
import { readArtifactSchema, saveStoryboardSchema, saveAudioCueSchema, submitQcSchema } from './artifactValidation.ts';
import { qcReportDraftSchema } from './candidateReview.ts';
import { artifactIdSchema } from './artifactProtocol.ts';
import { revisionSchema } from './productionContract.ts';

// The browser RPC accepts only a full, validated reference. Models see selectors instead.
export const artifactSelectorSchema = z.strictObject({
  id: artifactIdSchema.optional(), revision: revisionSchema.optional(),
  kind: z.literal('manuscript').optional(), version: z.enum(['locked', 'latest']).optional(),
});
export const ARTIFACT_TOOL_SCHEMAS = { read_artifact: readArtifactSchema, save_storyboard: saveStoryboardSchema, save_audio_cue: saveAudioCueSchema, submit_qc_report: submitQcSchema } as const;
const readParameters = z.toJSONSchema(artifactSelectorSchema, { target: 'draft-07', unrepresentable: 'any' });
const qcParameters = z.toJSONSchema(qcReportDraftSchema, { target: 'draft-07', unrepresentable: 'any' });
export function artifactToolsFor(stage: StageAgentProfile) {
  const parameters = {
    read_artifact: readParameters, submit_qc_report: qcParameters,
    save_storyboard: stage.parameters.save_storyboard, save_audio_cue: stage.parameters.save_audio_cue,
  };
  return Object.entries(parameters).flatMap(([name, schema]) => schema ? [{ type: 'function', function: {
    name, description: name === 'read_artifact' ? '读取锁定原稿传 {"kind":"manuscript"}，本轮最新审阅稿加 version:"latest"。其他工件传 id，可加 revision。跨集和历史版本先搜索目录。无需复制 ref、项目 ID 或哈希。'
      : name === 'submit_qc_report' ? '提交审片说明与可选的补充发现、保留亮点。系统绑定本次指派候选与最新播放凭证，并生成量化规则、证据和最终结论。'
      : '保存制作工件。summary 和 body 同级，不能写在 body 内。只使用当前工件引用。修订时提供 previous，重试复用同一 idempotencyKey。成功以浏览器落盘回执为准。',
    parameters: schema,
  } }] : []);
}
export type ArtifactCommand = { [K in keyof typeof ARTIFACT_TOOL_SCHEMAS]: { name: K; data: z.infer<typeof ARTIFACT_TOOL_SCHEMAS[K]> } }[keyof typeof ARTIFACT_TOOL_SCHEMAS];
export function isArtifactTool(name: string): name is keyof typeof ARTIFACT_TOOL_SCHEMAS { return Object.prototype.hasOwnProperty.call(ARTIFACT_TOOL_SCHEMAS, name); }
export function parseArtifactCommand(name: keyof typeof ARTIFACT_TOOL_SCHEMAS, value: unknown): ArtifactCommand {
  return { name, data: ARTIFACT_TOOL_SCHEMAS[name].parse(value) } as ArtifactCommand;
}

// A structured reply only. Persistence belongs to the author's explicit action on the card.
export const designTool = (director: boolean) => ({ type: 'function', function: {
  name: 'propose_design', description: '将拍摄方案交给作者编辑。events 屏幕事件，camera 运镜与节奏，visual 视觉，sound 声音。每项是 Markdown，可省略。分场用 ## Scene 01 / Beat 01 标题。只引用已有 asset:UUID。不会保存工件或开拍。',
  parameters: z.toJSONSchema(director ? directorDesignSchema : designDraftSchema, { target: 'draft-07', unrepresentable: 'any' }),
} });
