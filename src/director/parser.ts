import type { DirectorStep, ParseResult, ParsedDirectorStep } from './types';
import { BUILTIN_SOUND_IDS } from './soundCatalog.ts';

const VALID_OPS = new Set<string>([
  'scene',
  'os.open',
  'os.focus',
  'os.layout',
  'os.network',
  'os.close',
  'os.wallpaper',
  'os.aeroColor',
  'os.screensaver',
  'os.balloon',
  'os.dialog',
  'os.dialog.close',
  'os.config',
  'os.boot',
  'os.shutdown',
  'os.bsod',
  'os.bsod.clear',
  'os.desktop.addFile',
  'os.desktop.reset',
  'qq.profile',
  'qq.friends',
  'qq.groups',
  'qq.history',
  'qq.resetData',
  'qq.login',
  'qq.loginConfig',
  'qq.logout',
  'qq.incoming',
  'qq.recall',
  'qq.typing',
  'qq.online',
  'qq.nudge',
  'qq.skin',
  'cursor.show',
  'cursor.hide',
  'cursor.move',
  'cursor.click',
  'cursor.dblclick',
  'cursor.hover',
  'cursor.drag',
  'cursor.select',
  'type',
  'key',
  'camera.aspect',
  'camera.focus',
  'camera.fit',
  'camera.macro',
  'camera.cut',
  'camera.creep',
  'camera.shake',
  'camera.spotlight',
  'camera.drift',
  'camera.follow',
  'camera.reset',
  'camera.vignette',
  'camera.fade',
  'subtitle',
  'wait',
  'audio.sfx',
  'audio.play',
  'audio.stop',
  'audio.volume',
  'video.play',
  'video.stop',
  'parallel',
]);

const REQUIRED_STRINGS: Record<string, string[]> = {
  'os.open': ['appId'], 'os.focus': ['appId'], 'os.close': ['target'],
  'os.aeroColor': ['id'], 'os.screensaver': ['mode'], 'os.balloon': ['title', 'message'],
  'os.dialog': ['title', 'message'], 'os.desktop.addFile': ['id', 'label', 'content'],
  'qq.history': ['targetId'], 'qq.incoming': ['from', 'text'], 'qq.typing': ['friendId'],
  'qq.online': ['friendId'], 'qq.nudge': ['friendId'], 'qq.skin': ['skinId'],
  'cursor.hover': ['target'], 'cursor.select': ['target'], type: ['text'], key: ['key'],
  'camera.fit': ['target'], 'camera.macro': ['target'], subtitle: ['text'],
  'audio.sfx': ['sound'], 'audio.play': ['src'],
  'audio.volume': ['id'], 'video.play': ['id', 'src'],
  'os.layout': ['instanceId'],
  'qq.recall': ['friendId', 'messageId'],
};

const REQUIRED_ARRAYS: Record<string, string> = {
  'qq.friends': 'friends', 'qq.groups': 'groups', 'qq.history': 'messages', parallel: 'steps',
};

const REQUIRED_BOOLEANS: Record<string, string> = {
  'os.network': 'connected', 'qq.typing': 'active', 'camera.follow': 'enabled',
};

const REQUIRED_NUMBERS: Record<string, string> = {
  wait: 'ms', 'camera.fade': 'opacity', 'camera.vignette': 'strength',
};

function stepError(input: unknown): string | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return '该步需要 JSON 对象';
  const step = input as Record<string, unknown>;
  const op = step.op;
  if (typeof op !== 'string') return '缺少有效的 "op" 字段';
  if (!VALID_OPS.has(op)) return `未知指令 op: "${op}"`;

  for (const field of REQUIRED_STRINGS[op] ?? []) {
    if (typeof step[field] !== 'string') return `${op} 的 ${field} 需要文本`;
  }
  const arrayField = REQUIRED_ARRAYS[op];
  if (arrayField && !Array.isArray(step[arrayField])) return `${op} 的 ${arrayField} 需要数组`;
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
  if (step.target !== undefined && typeof step.target !== 'string') return `${op} 的 target 需要文本锚点`;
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

export function serializeJsonl(steps: DirectorStep[]): string {
  return steps.map((s) => JSON.stringify(s)).join('\n');
}
