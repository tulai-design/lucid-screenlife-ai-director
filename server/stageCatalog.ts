import type { StageAgentProfile } from '../src/stages/agentProfile.ts';

function selected(one: unknown, many: unknown, keys: readonly string[], limit: number, label: string) {
  if (many !== undefined && (!Array.isArray(many) || !many.length || many.length > limit)) throw Error(`${label}列表须包含 1 至 ${limit} 项`);
  const selection = [...new Set([...(one === undefined ? [] : [one]), ...(many ?? [])])];
  if (selection.length > limit || selection.some(key => typeof key !== 'string' || !keys.includes(key))) throw Error(`找不到该${label}或超出查询上限，请先查询目录`);
  return selection as string[];
}

/** Reuse only answers already present in the same model conversation. */
export function inspectStage(raw: Record<string, unknown>, previous: Set<string>, canInspectMedia: boolean, profile: StageAgentProfile) {
  const { id, name, engineVersion, capabilityVersion, groups, operations } = profile;
  const stage = { id, name, engineVersion, capabilityVersion };
  const apps = selected(raw.app, raw.apps, Object.keys(groups), 8, '舞台能力分组');
  const ops = selected(raw.op, raw.ops, operations, 16, 'JSONL 指令');
  const detail = [...apps.map(key => groups[key].name), ...ops].join(' · ') || '已查看舞台能力与指令目录';
  const key = JSON.stringify([id, engineVersion, capabilityVersion, apps, ops, canInspectMedia]);
  if (previous.has(key)) return { detail, output: { stage, apps, ops, note: '同一任务前面已经返回这些定义，请直接使用已有结果。' } };
  previous.add(key);
  if (!apps.length && !ops.length) return { detail, output: {
    stage, apps: Object.entries(groups).map(([id, group]) => ({ id, name: group.name, ...group.summary })),
    ops: operations, scriptFormat: profile.scriptFormat,
  } };
  const group = (app: string) => ({ app, name: groups[app].name, ...groups[app].detail,
    ...(groups[app].mediaGeneration && { generation: canInspectMedia ? '音频生成另查 inspect_media_generation' : '查看本轮是否提供 generate_media 及其参数说明' }) });
  return { detail, output: {
    stage,
    ...(raw.apps ? { apps: apps.map(group) } : apps.length && group(apps[0])),
    ...(raw.ops ? { operations: ops.map(op => profile.describeOperation(op)) } : ops.length && { operation: profile.describeOperation(ops[0]) }),
  } };
}
