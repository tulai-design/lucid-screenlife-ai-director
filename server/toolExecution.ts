import type { ToolCall } from './chatCompletion.ts';
const ranks: Record<string, number> = { writer: 1, art_director: 2, sound_designer: 2, cinematographer: 3, script_engineer: 4, qc_reviewer: 5 };
export async function executeToolBatch<T>(calls: ToolCall[], execute: (call: ToolCall) => Promise<T>, roughCut = false): Promise<T[]> {
  const output = new Map<ToolCall, T>();
  const rank = (call: ToolCall) => {
    if (call.function.name !== 'delegate_to_member') return call.function.name === 'propose_script_edits' ? 6 : 0;
    try { return ranks[JSON.parse(call.function.arguments).member] ?? 0; } catch { return 0; }
  };
  if (roughCut && calls.some(call => rank(call) === ranks.script_engineer)) {
    const batch = async (items: ToolCall[]) => Promise.all(items.map(async call => output.set(call, await execute(call))));
    for (const call of calls.filter(call => rank(call) === 0)) output.set(call, await execute(call));
    await Promise.all([
      batch(calls.filter(call => rank(call) > 0 && rank(call) < ranks.script_engineer)),
      batch(calls.filter(call => rank(call) === ranks.script_engineer)).then(() => batch(calls.filter(call => rank(call) === ranks.qc_reviewer))),
    ]);
    await batch(calls.filter(call => rank(call) === 6));
    return calls.map(call => output.get(call)!);
  }
  for (const group of [...new Set(calls.map(rank))].sort((a,b) => a-b)) {
    const selected = calls.filter(call => rank(call) === group);
    if (group === 0) for (const call of selected) output.set(call, await execute(call));
    else await Promise.all(selected.map(async call => output.set(call, await execute(call))));
  }
  return calls.map(call => output.get(call)!);
}
