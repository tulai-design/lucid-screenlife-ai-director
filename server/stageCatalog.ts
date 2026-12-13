import { STAGE_CAPABILITIES } from '../src/director/stageCapabilities.ts';
import { describeScriptOperation, SCRIPT_FORMAT, SCRIPT_OPERATIONS } from '../src/director/scriptReference.ts';

function selected(one: unknown, many: unknown, catalog: object, limit: number, label: string) {
  if (many !== undefined && (!Array.isArray(many) || !many.length || many.length > limit)) throw Error(`${label}列表须包含 1 至 ${limit} 项`);
  const keys = [...new Set([...(one === undefined ? [] : [one]), ...(many ?? [])])];
  if (keys.some(key => typeof key !== 'string' || !Object.hasOwn(catalog, key))) throw Error(`找不到该${label}，请先查询目录`);
  return keys as string[];
}

/** Reuse only answers already present in the same model conversation. */
export function inspectStage(raw: Record<string, unknown>, previous: Set<string>, canInspectMedia: boolean) {
  const apps = selected(raw.app, raw.apps, STAGE_CAPABILITIES, 8, '舞台应用') as (keyof typeof STAGE_CAPABILITIES)[];
  const ops = selected(raw.op, raw.ops, SCRIPT_OPERATIONS, 16, 'JSONL 指令');
  const detail = [...apps.map(key => STAGE_CAPABILITIES[key].name), ...ops].join(' · ') || '已查看舞台应用与指令目录';
  const key = JSON.stringify([apps, ops]);
  if (previous.has(key)) return { detail, output: { apps, ops, note: '同一任务前面已经返回这些定义，请直接使用已有结果。' } };
  previous.add(key);
  if (!apps.length && !ops.length) return { detail, output: {
    apps: Object.entries(STAGE_CAPABILITIES).map(([id, capability]) => ({ id, name: capability.name, windows: capability.windows })),
    ops: Object.keys(SCRIPT_OPERATIONS), scriptFormat: SCRIPT_FORMAT,
  } };
  const application = (app: keyof typeof STAGE_CAPABILITIES) => ({ app, ...STAGE_CAPABILITIES[app],
    ...(app === 'audio' && { generation: canInspectMedia ? '音频生成另查 inspect_media_generation' : '查看本轮是否提供 generate_media 及其参数说明' }) });
  return { detail, output: {
    ...(raw.apps ? { apps: apps.map(application) } : apps.length && application(apps[0])),
    ...(raw.ops ? { operations: ops.map(describeScriptOperation) } : ops.length && { operation: describeScriptOperation(ops[0]) }),
  } };
}
