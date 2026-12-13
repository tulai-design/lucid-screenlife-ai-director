import type { ScriptEdit } from './agentProtocol.ts';
import type { ProductionArtifact } from './artifactProtocol.ts';
import { ordinalNumber } from './manuscriptEditing.ts';
import { productionStageFor } from '../stages/production.ts';
import { evidenceLayout, stageStepLocation } from './stageEvidence.ts';

type Parent = Extract<ProductionArtifact, { kind: 'script_candidate' }>['body'];
const ordinal = (request: string, kind: '场' | '拍') => {
  const matches = [...request.matchAll(kind === '场' ? /第\s*([零一二三四五六七八九十两\d]+)\s*场|\bScene\s+(\d+)/gi :
    /第\s*([零一二三四五六七八九十两\d]+)\s*拍|\bBeat\s+(\d+)/gi)];
  const numbers = new Set(matches.map(match => ordinalNumber(match[1] ?? match[2])));
  if (numbers.size > 1) throw Error('请一次选择一场中的一拍。');
  return [...numbers][0];
};

export function targetsBeat(request: string) {
  return /第\s*[零一二三四五六七八九十两\d]+\s*[场拍]|\b(?:Scene|Beat)\s+\d+/i.test(request);
}

export function locateBeat(parent: Parent, request: string) {
  // The quoted dialogue is context. A line about waiting or a loud voice is not an editing command.
  request = request.replace(/(· 节点 [a-zA-Z][\w.-]*) · .*?「[^\n]*」 · \d+:\d{2}\.\d{2}/g, '$1');
  const scene = ordinal(request, '场'), beat = ordinal(request, '拍');
  const volume = /音量|响一点|响些|响点|大声|小声|调响|(?:声音|音轨|音乐|音效|咳嗽声|提示音).{0,10}(?:轻一点|调低|调高|大一点|小一点)/.test(request);
  const pause = /停顿|等待|多停|少停|停半秒/.test(request);
  const lines = parent.script.split(/\r?\n/);
  const stage = productionStageFor(parent.execution.stageId);
  const dialogue = 'dialoguePause' in stage ? stage.dialoguePause : undefined;
  const { steps } = stage.parseDirectorScript(parent.script);
  if (parent.script.trimStart().startsWith('[')) throw Error('请先为剧本标注场次和节拍。');
  const layout = evidenceLayout(parent.script, steps);
  // Candidate storage assigns setup steps to Beat 01. Only explicit beats are editable.
  const rows = parent.lineMap.filter(row => {
    const loc = stageStepLocation(layout, row.lines.start);
    return loc.beatId === row.beat.beatId && loc.sceneId === row.beat.sceneId &&
      (scene === undefined || Number(row.beat.sceneId.slice(6)) === scene) &&
      (beat === undefined || Number(row.beat.beatId.slice(5)) === beat);
  });
  const choices = [...new Set(rows.map(row => row.beat.sceneId + ' / ' + row.beat.beatId))];
  if (!rows.length) throw Error('这版粗剪没有指定的场次或节拍，请重新选择。');
  const commands = rows.map(row => ({ row, step: JSON.parse(lines[row.lines.start - 1]) }));
  const tracks = commands.filter(({step}) => ['audio.play', 'audio.volume', 'audio.sfx'].includes(step.op));
  const requestedId = /(?:音轨|track)\s*(?:ID)?[：:\s]+([a-z0-9_.-]+)/i.exec(request)?.[1];
  const named = tracks.filter(({step}) => typeof step.id === 'string' && step.id && request.includes(step.id));
  const track = requestedId ? tracks.filter(({step}) => step.id === requestedId) : named.length ? named : tracks.filter(({step}) => {
    const ref = [step.id, step.src, step.sound].join(' ');
    if (/咳嗽|咳声/.test(request)) return /咳|cough/i.test(ref);
    if (/配乐|背景音乐/.test(request)) return /music|bgm|配乐|音乐/i.test(ref);
    if (/提示音|消息音/.test(request)) return /message|msg|提示|消息|notify/i.test(ref);
    return true;
  });
  if (volume && track.length !== 1) throw Error('无法唯一确定独立音轨，请指定拍号和音轨 ID。可选音轨：' +
    (tracks.map(({step}) => step.id ?? step.sound ?? step.src).join('、') || '本段没有独立音轨'));
  if (volume && track[0].step.op === 'audio.sfx') throw Error('内置音效没有独立音量控制，请选择可调音轨。');
  const selected = volume ? track[0].row.beat : rows[0].beat;
  if (!volume && choices.length !== 1) throw Error('请选择具体位置：' + choices.join('、'));
  const group = rows.filter(row => row.beat.sceneId === selected.sceneId && row.beat.beatId === selected.beatId);
  const start = group[0].lines.start, end = group.at(-1)!.lines.end;
  if (layout.markers.filter(marker => marker.sceneId === selected.sceneId).length !== 1) throw Error('场次编号重复，请先区分同名场次。');
  const span = steps.filter(step => {
    const loc = stageStepLocation(layout, step.line);
    return loc.sceneId === selected.sceneId && loc.beatId === selected.beatId;
  });
  if (span.length !== group.length || group.some((row, i) =>
    row.lines.start !== row.lines.end || span[i].line !== row.lines.start
  ) || lines.slice(start, end).some(line => /^\s*\/\/.*\b(?:Beat|Scene)\s+\d+/i.test(line))) {
    throw Error('这一拍缺少明确标记或有重复位置，请先核对场次和节拍。');
  }
  const node = dialogue && /节点[：:\s]+([a-zA-Z][\w.-]*)/.exec(request)?.[1];
  const selectedCommands = commands.filter(({row,step}) => group.includes(row) && (!node || node === step.id));
  if (node && !selectedCommands.length) throw Error('指定节点不属于这一拍，请核对候选版本。');
  const spoken = selectedCommands.filter(({ step }) => step.op === dialogue?.op);
  const waits = spoken.length ? spoken : selectedCommands.filter(({step}) => step.op === 'wait');
  if (pause && waits.length !== 1) throw Error('这一拍的等待位置不唯一，请指定只有一处等待的节拍。');
  const direction = /响一点|响点|响些|大声|调高|大一点/.test(request) ? 1 : /小声|轻一点|调低|小一点/.test(request) ? -1 : 0;
  return { ...selected, start, end, direction, volumeLine: volume ? track[0].row.lines.start : undefined,
    ...(pause && spoken.length && dialogue && { pauseField: dialogue.field }),
    waitLine: pause ? waits[0].row.lines.start : undefined, halfSecond: pause && /半秒|500\s*毫秒|0\.5\s*秒/.test(request)
      ? (/缩短|减少|少停|快半秒/.test(request) ? -500 : 500) : undefined };
}

export type BeatRange = ReturnType<typeof locateBeat>;

export function checkBeatEdits(range: BeatRange, edits: ScriptEdit[]) {
  if (!Array.isArray(edits) || edits.some(edit => edit.startLine < range.start || edit.startLine > range.end ||
    edit.startLine + edit.deleteCount - 1 > range.end)) throw Error('修改超出选定节拍的原始行范围');
}

export function checkBeatResult(original: string, revised: string, range: BeatRange) {
  const before = original.split(/\r?\n/), after = revised.split(/\r?\n/);
  const end = range.end + after.length - before.length;
  if (end < range.start || before.slice(0, range.start - 1).some((line,i) => line !== after[i]) ||
    before.slice(range.end).some((line,i) => line !== after[end+i])) throw Error('不能更改选定节拍以外的指令');
  const comments = (lines: string[]) => lines.flatMap((line, index) => /^\s*(?:\/\/|#)/.test(line) ? [[index,line]] : []);
  if (JSON.stringify(comments(before.slice(range.start-1,range.end))) !== JSON.stringify(comments(after.slice(range.start-1,end))) || !after.slice(range.start-1,end).some(line => /^\s*\{/.test(line))) throw Error('不能删除节拍或改变定位标记');
  const changes: string[] = [];
  if (range.volumeLine || range.waitLine) {
    if (end !== range.end) throw Error('调整音量或等待不能增删指令');
    for (let line = range.start; line <= range.end; line++) {
      const field = line === range.volumeLine ? 'volume' : line === range.waitLine ? (range.pauseField ?? 'ms') : undefined;
      if (!field) {
        if (before[line-1] !== after[line-1]) throw Error('不能改变其他音轨或指令');
        continue;
      }
      const old = JSON.parse(before[line-1]), next = JSON.parse(after[line-1]);
      const from = old[field] ?? (field === range.pauseField ? 0 : 1), to = next[field];
      if (!Number.isFinite(to) || from === to || field === 'volume' && (to < 0 || to > 1 || (to - from) * range.direction < 0) || Object.keys(next).length !== Object.keys({ ...old, [field]: to }).length ||
        Object.keys(old).some(key => key !== field && JSON.stringify(old[key]) !== JSON.stringify(next[key])) ||
        field !== 'volume' && (!Number.isSafeInteger(to) || to < (field === 'ms' ? 1 : 0)) ||
        field !== 'volume' && range.halfSecond && to - from !== range.halfSecond) throw Error('请只调整指定音量和停顿，并核对变化量');
      changes.push(field !== 'volume' ? `${field === range.pauseField ? '句尾停顿' : '等待'} ${from} → ${to} 毫秒` : `${old.id ?? old.sound ?? '音轨'} 音量 ${from} → ${to}`);
    }
  }
  if (before.join('\n') === after.join('\n')) throw Error('选定节拍没有变化');
  return { end, changes };
}
