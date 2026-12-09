import { DirectorStep, ParseResult, ParsedDirectorStep } from './types';

const VALID_OPS = new Set<string>([
  'scene',
  'os.open',
  'os.focus',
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
  'parallel',
]);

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
        if (!item || typeof item !== 'object' || typeof item.op !== 'string') {
          errors.push({ line: idx + 1, message: '缺少有效的 "op" 字段' });
          return;
        }
        if (!VALID_OPS.has(item.op)) {
          errors.push({ line: idx + 1, message: `未知指令 op: "${item.op}"` });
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
      if (!obj || typeof obj !== 'object' || typeof obj.op !== 'string') {
        errors.push({ line: lineNum, message: '该行缺少有效的 "op" 字段' });
        return;
      }
      if (!VALID_OPS.has(obj.op)) {
        errors.push({ line: lineNum, message: `未知指令 op: "${obj.op}"` });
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
