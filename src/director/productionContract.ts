import { z } from 'zod';

/** Target protocol. Runtime adoption happens in G01–G03, without legacy readers. */
export const PRODUCTION_PROTOCOL = 'lucid-production/3' as const;
export const ARTIFACT_SCHEMA_VERSION = 3 as const;
export const PRODUCTION_WORKSPACE = { name: 'lucid-production-workspace-v3', version: 1 } as const;
export const PRODUCTION_STORAGE_PREFIX = 'lucid:production:3:';
export const PRODUCTION_BUDGET = { memberSoftRounds: 8, memberHardRounds: 12, maxSceneRepairs: 2, bibleTokens: 1500 } as const;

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
