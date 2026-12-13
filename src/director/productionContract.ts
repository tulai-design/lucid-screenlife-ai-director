import { matchesStage, PRODUCTION_MANIFESTS, stageBinding, type ProductionStageId } from '../stages/registry.ts';
import { z } from 'zod';

/** One protocol and storage namespace for browser, server and production fixtures. */
export const PRODUCTION_PROTOCOL = 'lucid-production/8' as const;
export const ARTIFACT_SCHEMA_VERSION = 8 as const;
export const PRODUCTION_WORKSPACE = { name: 'lucid-production-workspace-v8', version: 1 } as const;
export const PRODUCTION_STORAGE_PREFIX = 'lucid:production:8:';
export const PRODUCTION_BUDGET = { maxSceneRepairs: 2, bibleTokens: 1500 } as const;

// A shared reference must not advertise every registered stage to the model.
export const stageIdSchema = z.string().refine((id): id is ProductionStageId => PRODUCTION_MANIFESTS.some(stage => stage.id === id), '未知制作舞台');
const stageBindingFields = { stageId: stageIdSchema, engineVersion: z.string(), capabilityVersion: z.string() };
export const stageBindingSchema = z.strictObject(stageBindingFields)
  .refine(value => PRODUCTION_MANIFESTS.some(stage => stage.id === value.stageId && matchesStage(value, stageBinding(stage.id))), '舞台引擎或能力版本不一致');

export const uuidSchema = z.uuid();
export const contentHashSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/);
export const revisionSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
export const timestampSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const msSchema = z.number().int().min(0).max(86_400_000);
export const textSchema = (max = 2000) => z.string().trim().min(1).max(max);
export const workspaceIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9:-]{0,159}$/);
export const scopeSchema = z.strictObject({ projectId: workspaceIdSchema, episodeId: workspaceIdSchema.nullable() });
export const framingSchema = z.strictObject({
  preset: z.enum(['16:9', '16:10', '4:3', '1:1', '9:16']), stageScale: z.enum(['normal', 'large']),
});
const ordinal = (prefix: string) => z.string().regex(new RegExp(`^${prefix} [0-9]{2,4}$`))
  .refine(value => Number(value.slice(prefix.length + 1)) > 0, '编号必须大于零');
export const sceneIdSchema = ordinal('Scene');
export const beatIdSchema = ordinal('Beat');
export const beatRefSchema = z.strictObject({ sceneId: sceneIdSchema, beatId: beatIdSchema });
export const lineRangeSchema = z.strictObject({ start: revisionSchema, end: revisionSchema })
  .refine(value => value.end >= value.start, '结束行不能早于开始行');
export const timeRangeSchema = z.strictObject({ startMs: msSchema, endMs: msSchema })
  .refine(value => value.endMs > value.startMs, '时间段必须具有正时长');
export const rectSchema = z.strictObject({
  x: z.number().finite(), y: z.number().finite(), width: z.number().positive(), height: z.number().positive(),
});
export const errorCodes = ['INVALID_CONTRACT', 'VERSION_MISMATCH', 'SCOPE_MISMATCH', 'STALE_ARTIFACT', 'CAPABILITY_MISSING',
  'ASSET_MISSING', 'PERMISSION_DENIED', 'EVIDENCE_MISSING', 'APPROVAL_REQUIRED', 'BUDGET_EXCEEDED'] as const;
export const contractIssueSchema = z.strictObject({
  code: z.enum(errorCodes), path: z.array(z.union([z.string().max(100), z.number().int().nonnegative()])).max(20),
  message: textSchema(500), scene: beatRefSchema.optional(), lines: lineRangeSchema.optional(),
});
export type ContractIssue = z.infer<typeof contractIssueSchema>;

/** Canonical JSON hash; arrays and script text are preserved exactly. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  throw new TypeError('工件 hash 只接受完整 JSON 数据，不接受 undefined 或非有限数值');
}

export async function hashContract(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value));
  const result = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return `sha256:${Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
