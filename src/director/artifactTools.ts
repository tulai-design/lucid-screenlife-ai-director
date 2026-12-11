import { z } from 'zod';
import { readArtifactSchema, saveStoryboardSchema, saveAudioCueSchema, submitQcSchema } from './artifactValidation.ts';
import { qcReportDraftSchema } from './candidateReview.ts';
export const ARTIFACT_TOOL_SCHEMAS = { read_artifact: readArtifactSchema, save_storyboard: saveStoryboardSchema, save_audio_cue: saveAudioCueSchema, submit_qc_report: submitQcSchema } as const;
export const ARTIFACT_TOOLS = Object.entries(ARTIFACT_TOOL_SCHEMAS).map(([name, schema]) => ({ type: 'function', function: {
  name, description: name === 'read_artifact' ? '按目录中的完整工件引用读取正文，拒绝跨项目和过期引用。'
    : name === 'submit_qc_report' ? '提交审片说明与可选的补充发现、保留亮点。系统绑定本次指派候选与最新播放凭证，并生成量化规则、证据和最终结论。'
    : '保存类型化制作工件。只使用当前工件引用；修订时提供 previous，重试复用同一 idempotencyKey。成功以浏览器落盘回执为准。',
  parameters: z.toJSONSchema(name === 'submit_qc_report' ? qcReportDraftSchema : schema, { target: 'draft-07', unrepresentable: 'any' }),
} }));
export type ArtifactCommand = { [K in keyof typeof ARTIFACT_TOOL_SCHEMAS]: { name: K; data: z.infer<typeof ARTIFACT_TOOL_SCHEMAS[K]> } }[keyof typeof ARTIFACT_TOOL_SCHEMAS];
export function isArtifactTool(name: string): name is keyof typeof ARTIFACT_TOOL_SCHEMAS { return Object.prototype.hasOwnProperty.call(ARTIFACT_TOOL_SCHEMAS, name); }
export function parseArtifactCommand(name: keyof typeof ARTIFACT_TOOL_SCHEMAS, value: unknown): ArtifactCommand {
  return { name, data: ARTIFACT_TOOL_SCHEMAS[name].parse(value) } as ArtifactCommand;
}
