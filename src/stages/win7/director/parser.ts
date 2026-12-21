import type { DirectorStep, ParseResult, ParsedDirectorStep } from './types';
import { BUILTIN_SOUND_IDS } from './soundCatalog.ts';
import { SCRIPT_OPERATIONS } from './scriptReference.ts';

const REQUIRED_STRINGS: Record<string, string[]> = {
  'os.open': ['appId'], 'os.focus': ['appId'], 'os.close': ['target'],
  'os.aeroColor': ['id'], 'os.screensaver': ['mode'], 'os.balloon': ['title', 'message'],
  'os.dialog': ['title', 'message'], 'os.desktop.addFile': ['id', 'label', 'content'],
  'qq.history': ['targetId'], 'qq.incoming': ['from', 'text'], 'qq.typing': ['friendId'],
  'qq.online': ['friendId'], 'qq.nudge': ['friendId'], 'qq.skin': ['skinId'],
  'cursor.hover': ['target'], 'cursor.select': ['target'], type: ['text'], key: ['key'],
  'camera.macro': ['target'], subtitle: ['text'],
  'audio.sfx': ['sound'], 'audio.play': ['src'],
  'audio.volume': ['id'], 'video.play': ['id', 'src'],
  'os.layout': ['instanceId'],
  'qq.recall': ['friendId', 'messageId'],
  'qq.scrollLock': ['targetId'],
  'qq.file': ['targetId', 'id', 'fileName'],
  'qq.call': ['targetId', 'state'],
  'qqplayer.control': ['action'],
  'xunlei.task': ['action'],
  'taskmgr.process': ['action'],
  scroll: ['target'],
  'ie.tab': ['action'],
  'os.fs.mount': ['id', 'name'],
  'os.fs.unmount': ['id'],
  'os.fs.add': ['parentPath'],
};

const REQUIRED_ARRAYS: Record<string, string> = {
  'qq.friends': 'friends', 'qq.groups': 'groups', 'qq.history': 'messages', parallel: 'steps',
};

const REQUIRED_BOOLEANS: Record<string, string> = {
  'audio.silence': 'muted',
  'os.network': 'connected', 'qq.typing': 'active', 'camera.follow': 'enabled', 'qq.scrollLock': 'locked',
};

const REQUIRED_NUMBERS: Record<string, string> = {
  wait: 'ms', 'camera.fade': 'opacity', 'camera.vignette': 'strength',
};

function stepError(input: unknown): string | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return '该步需要 JSON 对象';
  const step = input as Record<string, unknown>;
  const op = step.op;
  if (typeof op !== 'string') return '缺少有效的 "op" 字段';
  if (!Object.prototype.hasOwnProperty.call(SCRIPT_OPERATIONS, op)) return `未知指令 op: "${op}"`;

  for (const field of REQUIRED_STRINGS[op] ?? []) {
    if (typeof step[field] !== 'string') return `${op} 的 ${field} 需要文本`;
  }
  const arrayField = REQUIRED_ARRAYS[op];
  if (arrayField && !Array.isArray(step[arrayField])) return `${op} 的 ${arrayField} 需要数组`;
  if (op === 'qq.groups' && Array.isArray(step.groups)) {
    for (const group of step.groups) {
      if (!group || typeof group.id !== 'string' || !group.id.trim() || typeof group.name !== 'string' || !group.name.trim()) {
        return 'qq.groups 需要有效的群 ID 和群名称';
      }
      const ids = group.friendIds;
      if (ids !== undefined && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id.trim()) ||
          new Set(ids).size !== ids.length)) return 'qq.groups 的 friendIds 需要不重复的好友 ID 数组';
    }
  }
  const booleanField = REQUIRED_BOOLEANS[op];
  if (booleanField && typeof step[booleanField] !== 'boolean') return `${op} 的 ${booleanField} 需要 true 或 false`;
  const numberField = REQUIRED_NUMBERS[op];
  if (numberField && (typeof step[numberField] !== 'number' || !Number.isFinite(step[numberField]))) return `${op} 的 ${numberField} 需要数字`;
  for (const field of ['duration', 'ms', 'hold', 'cps']) {
    const value = step[field];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (field === 'cps' && value === 0))) {
      return `${op} 的 ${field} 需要有效的${field === 'cps' ? '正数' : '非负数'}`;
    }
  }
  if ((op === 'audio.play' || op === 'audio.sfx') && step.triggerEventId !== undefined && (typeof step.triggerEventId !== 'string' || !/^[A-Za-z0-9_:-]{1,100}$/.test(step.triggerEventId))) return `${op} 的 triggerEventId 需使用 Event 注释中的有效编号`;
  if (op === 'audio.sfx' && !BUILTIN_SOUND_IDS.includes(step.sound as never)) return 'audio.sfx 的声音 ID 不在内置目录中';
  if (op === 'audio.volume' || op === 'audio.play' || op === 'video.play') {
    if ((op === 'audio.volume' || step.volume !== undefined) && (typeof step.volume !== 'number' || !Number.isFinite(step.volume) || step.volume < 0 || step.volume > 1)) return `${op} 的 volume 需要 0 到 1`;
    for (const key of ['loop', 'wait', 'muted']) if (step[key] !== undefined && typeof step[key] !== 'boolean') return `${op} 的 ${key} 需要 true 或 false`;
    if (step.loop && step.wait) return `${op} 循环播放不能等待结束`;
    if (step.id !== undefined && (typeof step.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(step.id))) return `${op} 的 id 需为 1–80 位字母、数字、下划线或连字符`;
    if ('src' in step && (typeof step.src !== 'string' || !step.src.trim())) return `${op} 的 src 不能为空`;
  }
  if (op === 'video.play') {
    for (const key of ['x', 'y', 'width', 'height']) if (step[key] !== undefined && (typeof step[key] !== 'number' || !Number.isFinite(step[key]) || step[key] < 0 || (key === 'width' || key === 'height') && step[key] === 0)) return `video.play 的 ${key} 无效`;
  }
  if (op === 'os.layout') {
    for (const field of ['x', 'y', 'width', 'height']) if (typeof step[field] !== 'number' || !Number.isFinite(step[field]) || step[field] < 0 || (field === 'width' || field === 'height') && step[field] === 0) return `os.layout 的 ${field} 无效`;
    if (step.focus !== undefined && typeof step.focus !== 'boolean') return 'os.layout 的 focus 需要 true 或 false';
  }
  if (op === 'qq.incoming' && step.id !== undefined && (typeof step.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(step.id))) return 'qq.incoming 的 id 无效';
  if (op === 'qq.recall' && (step.text !== undefined && typeof step.text !== 'string' || !step.friendId || !step.messageId)) return 'qq.recall 的目标或提示文字无效';
  if (op === 'qq.scrollLock' && step.scrollToBottom !== undefined && typeof step.scrollToBottom !== 'boolean') return 'qq.scrollLock 的 scrollToBottom 需要 true 或 false';
  if (op === 'scroll') {
    const hasTo = step.to !== undefined;
    const hasBy = step.by !== undefined;
    const hasInto = step.intoView !== undefined;
    if (!hasTo && !hasBy && !hasInto) return 'scroll 需要提供 to、by 或 intoView 之一';
    if (hasTo && step.to !== 'top' && step.to !== 'bottom' && (typeof step.to !== 'number' || !Number.isFinite(step.to) || step.to < 0)) return 'scroll 的 to 需要 top、bottom 或非负数字';
    if (hasBy && (typeof step.by !== 'number' || !Number.isFinite(step.by))) return 'scroll 的 by 需要有限数字';
    if (hasInto && (typeof step.intoView !== 'string' || !step.intoView.trim())) return 'scroll 的 intoView 需要非空锚点文本';
    if (step.align !== undefined && !['start', 'center', 'end', 'nearest'].includes(String(step.align))) return 'scroll 的 align 需要 start、center、end 或 nearest';
  }
  if (op === 'ie.page') {
    const page = step.page as Record<string, unknown> | undefined;
    if (!page || typeof page !== 'object' || Array.isArray(page)) return 'ie.page 的 page 需要对象';
    if (typeof page.id !== 'string' || !page.id.trim()) return 'ie.page 的 page.id 不能为空';
    if (typeof page.title !== 'string' || !page.title.trim()) return 'ie.page 的 page.title 不能为空';
    if (!Array.isArray(page.blocks)) return 'ie.page 的 page.blocks 需要数组';
  }
  if (op === 'ie.tab') {
    if (!['open', 'switch', 'close', 'navigate'].includes(String(step.action))) return 'ie.tab 的 action 需要 open、switch、close 或 navigate';
    if ((step.action === 'switch' || step.action === 'close') && (typeof step.tabId !== 'string' || !step.tabId.trim())) return `ie.tab ${step.action} 需要提供 tabId`;
    if (step.action === 'navigate' && (typeof step.pageId !== 'string' || !step.pageId.trim())) return 'ie.tab navigate 需要提供 pageId';
  }
  if (op === 'os.fs.mount') {
    if (step.usedPercent !== undefined && (typeof step.usedPercent !== 'number' || !Number.isFinite(step.usedPercent) || step.usedPercent < 0 || step.usedPercent > 100)) return 'os.fs.mount 的 usedPercent 需要 0 到 100';
    for (const key of ['notify', 'openExplorer']) if (step[key] !== undefined && typeof step[key] !== 'boolean') return `os.fs.mount 的 ${key} 需要 true 或 false`;
  }
  if (op === 'os.fs.unmount' && step.notify !== undefined && typeof step.notify !== 'boolean') return 'os.fs.unmount 的 notify 需要 true 或 false';
  if (op === 'os.fs.add') {
    const node = step.node as Record<string, unknown> | undefined;
    if (!node || typeof node !== 'object' || Array.isArray(node)) return 'os.fs.add 的 node 需要对象';
    if (typeof node.id !== 'string' || !node.id.trim() || typeof node.name !== 'string' || !node.name.trim()) return 'os.fs.add 的 node.id 和 node.name 不能为空';
    if (node.type !== 'folder' && node.type !== 'file') return 'os.fs.add 的 node.type 需要 folder 或 file';
  }
  if (op === 'qq.file') {
    if (step.sender !== undefined && step.sender !== 'me' && step.sender !== 'friend') return 'qq.file 的 sender 需要 me 或 friend';
    if (step.progress !== undefined && (typeof step.progress !== 'number' || !Number.isFinite(step.progress) || step.progress < 0 || step.progress > 100)) return 'qq.file 的 progress 需要 0 到 100';
    if (step.status !== undefined && !['pending', 'transferring', 'done', 'cancelled', 'rejected'].includes(String(step.status))) return 'qq.file 的 status 无效';
  }
  if (op === 'qq.call') {
    if (step.kind !== undefined && step.kind !== 'voice' && step.kind !== 'video') return 'qq.call 的 kind 需要 voice 或 video';
    if (!['ringing', 'connected', 'ended', 'missed'].includes(String(step.state))) return 'qq.call 的 state 需要 ringing、connected、ended 或 missed';
    if (step.incoming !== undefined && typeof step.incoming !== 'boolean') return 'qq.call 的 incoming 需要 true 或 false';
  }
  if (op === 'qqplayer.control') {
    if (!['load', 'play', 'pause', 'stop', 'seek', 'mute', 'playlist', 'toolbox', 'rate'].includes(String(step.action))) return 'qqplayer.control 的 action 无效';
    if (step.action === 'load' && (typeof step.src !== 'string' || !step.src.trim())) return 'qqplayer.control load 需要提供 src';
    if (step.timeSec !== undefined && (typeof step.timeSec !== 'number' || !Number.isFinite(step.timeSec) || step.timeSec < 0)) return 'qqplayer.control 的 timeSec 需要非负数字';
    if (step.volume !== undefined && (typeof step.volume !== 'number' || !Number.isFinite(step.volume) || step.volume < 0 || step.volume > 1)) return 'qqplayer.control 的 volume 需要 0 到 1';
    if (step.rate !== undefined && (typeof step.rate !== 'number' || !Number.isFinite(step.rate) || step.rate < 0.5 || step.rate > 2)) return 'qqplayer.control 的 rate 需要 0.5 到 2';
    if (step.open !== undefined && typeof step.open !== 'boolean') return 'qqplayer.control 的 open 需要 true 或 false';
  }
  if (op === 'xunlei.task') {
    if (!['upsert', 'remove', 'clear'].includes(String(step.action))) return 'xunlei.task 的 action 需要 upsert、remove 或 clear';
    if (step.action !== 'clear' && (typeof step.id !== 'string' || !step.id.trim())) return `xunlei.task ${step.action} 需要提供 id`;
    if (step.progress !== undefined && (typeof step.progress !== 'number' || !Number.isFinite(step.progress) || step.progress < 0 || step.progress > 100)) return 'xunlei.task 的 progress 需要 0 到 100';
    if (step.status !== undefined && !['downloading', 'paused', 'stalled', 'done', 'error'].includes(String(step.status))) return 'xunlei.task 的 status 无效';
  }
  if (op === 'cmd.run') {
    if (step.output !== undefined && (!Array.isArray(step.output) || !step.output.every((l) => typeof l === 'string'))) return 'cmd.run 的 output 需要字符串数组';
    if (step.clear !== undefined && typeof step.clear !== 'boolean') return 'cmd.run 的 clear 需要 true 或 false';
  }
  if (op === 'taskmgr.process') {
    if (!['upsert', 'kill', 'clear'].includes(String(step.action))) return 'taskmgr.process 的 action 需要 upsert、kill 或 clear';
    if (step.action !== 'clear' && (typeof step.id !== 'string' || !step.id.trim())) return `taskmgr.process ${step.action} 需要提供 id`;
    if (step.action === 'upsert' && (typeof step.name !== 'string' || !step.name.trim())) return 'taskmgr.process upsert 需要提供 name';
  }
  if (step.target !== undefined && typeof step.target !== 'string') return `${op} 的 target 需要文本锚点`;
  if (op === 'camera.fit') {
    const hasTarget = typeof step.target === 'string' && step.target.trim().length > 0;
    const hasTargets = Array.isArray(step.targets) && step.targets.length > 0 && step.targets.every((t) => typeof t === 'string' && t.trim().length > 0);
    if (!hasTarget && !hasTargets) return 'camera.fit 需要提供 target 或非空 targets 数组';
  }
  if ((op === 'camera.save' || op === 'camera.restore') && step.name !== undefined && (typeof step.name !== 'string' || !step.name.trim())) return `${op} 的 name 需要非空字符串`;
  if (op === 'camera.aspect' && step.ratio !== 'full' && step.ratio !== '16:9' && step.ratio !== '9:16') return 'camera.aspect 的 ratio 需要 full、16:9 或 9:16';
  if (op === 'parallel' && Array.isArray(step.steps)) {
    for (const [index, child] of step.steps.entries()) {
      const error = stepError(child);
      if (error) return `parallel 第 ${index + 1} 步：${error}`;
    }
  }
  return null;
}

export function parseDirectorScript(input: string): ParseResult {
  const trimmed = input.trim();
  if (!trimmed) return { steps: [], errors: [] };

  // Allow JSON array format as well as JSONL!
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      if (!Array.isArray(arr)) {
        return { steps: [], errors: [{ line: 1, message: 'JSON 根节点必须是数组或逐行 JSONL' }] };
      }
      const steps: ParsedDirectorStep[] = [];
      const errors: Array<{ line: number; message: string }> = [];
      arr.forEach((item, idx) => {
        const error = stepError(item);
        if (error) {
          errors.push({ line: idx + 1, message: error });
          return;
        }
        steps.push({ line: idx + 1, raw: JSON.stringify(item), step: item as DirectorStep });
      });
      return { steps, errors };
    } catch (err) {
      return {
        steps: [],
        errors: [{ line: 1, message: `JSON 解析失败: ${(err as Error).message}` }],
      };
    }
  }

  // Standard JSONL line-by-line (supports blank lines and // or # comments)
  const lines = input.split(/\r?\n/);
  const steps: ParsedDirectorStep[] = [];
  const errors: Array<{ line: number; message: string }> = [];

  lines.forEach((rawLine, index) => {
    const lineNum = index + 1;
    const text = rawLine.trim();
    if (!text || text.startsWith('//') || text.startsWith('#')) return;
    try {
      const obj = JSON.parse(text);
      const error = stepError(obj);
      if (error) {
        errors.push({ line: lineNum, message: error });
        return;
      }
      steps.push({ line: lineNum, raw: text, step: obj as DirectorStep });
    } catch (err) {
      errors.push({ line: lineNum, message: `JSON 语法错误: ${(err as Error).message}` });
    }
  });

  return { steps, errors };
}

export function serializeJsonl(steps: readonly unknown[]): string {
  return steps.map((s) => JSON.stringify(s)).join('\n');
}
