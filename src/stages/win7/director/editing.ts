import type { EditClip, TimelineBuilder, TrimField } from '../../../director/editTimeline.ts';
import { parseDirectorScript } from './parser.ts';
import { declaredStepDuration, defaultDuration, incomingTiming } from './timing.ts';
import type { DirectorStep } from './types.ts';

// Only blocking instructions advance the desktop clock. Background animations can overlap them.
const actions: Record<Exclude<keyof typeof defaultDuration, 'subtitle'>, [label: string, blocking: boolean, minimum?: number]> = {
  'camera.focus': ['聚焦', true], 'camera.fit': ['取景', true], 'camera.macro': ['特写', true],
  'camera.reset': ['复位', true], 'camera.restore': ['回原构图', true], 'camera.fade': ['淡变', true], 'camera.creep': ['慢推', false, 400],
  'camera.shake': ['震动', false, 80], 'camera.spotlight': ['聚光', false], 'camera.follow': ['跟随', false],
  'cursor.move': ['移动', true, 80], 'cursor.hover': ['悬停', true, 80],
  'cursor.click': ['单击', true, 80], 'cursor.dblclick': ['双击', true, 80],
  'cursor.drag': ['拖动', true, 1], 'cursor.select': ['选中', true, 160],
  scroll: ['滚动', true],
  'audio.volume': ['音量渐变', true],
};
const delays: Partial<Record<DirectorStep['op'], number>> = {
  scene: 60, key: 60, 'camera.aspect': 60, 'camera.cut': 24, 'camera.save': 0, 'os.open': 120, 'os.focus': 140, 'os.layout': 80, 'os.network': 160, 'os.close': 100,
  'os.dialog': 160, 'os.shutdown': 250, 'os.desktop.addFile': 100, 'qq.login': 150, 'qq.logout': 150, 'qq.recall': 80, 'qq.scrollLock': 60,
  'qq.file': 80, 'qq.call': 100, 'qqplayer.control': 80, 'xunlei.task': 60, 'cmd.run': 80, 'taskmgr.process': 80,
  'ie.page': 40, 'ie.tab': 80, 'os.fs.mount': 100, 'os.fs.unmount': 80, 'os.fs.add': 40,
};
const field = (key: string, label: string, value: number, min = 0): TrimField => ({ key, label, value, min });

export const desktopTimeline: TimelineBuilder = async script => {
  const { steps, errors } = parseDirectorScript(script);
  if (errors.length) throw Error(errors[0].message);
  const clips: EditClip[] = [];
  let cursor = 0;
  function project(step: DirectorStep, line: number, start: number, nested = false): number {
    function add(track: string, color: EditClip['color'], label: string, length: number, trim?: TrimField, tail?: TrimField) {
      clips.push({ line, start, track, color, label, length, ...(!nested && { trim, tail }) });
      return length;
    }
    switch (step.op) {
      case 'parallel': return step.steps.reduce((max, child) => Math.max(max, project(child, line, start, true)), 0);
      case 'wait': return add('等待', 'slate', '等待', step.ms, field('ms', '等待时长', step.ms));
      case 'subtitle': {
        const duration = step.text ? step.duration ?? defaultDuration.subtitle : 0;
        add('字幕', 'violet', step.text || '清除字幕', duration, step.text ? field('duration', '字幕时长', duration) : undefined);
        return step.text && step.blocking ? duration : 0;
      }
      case 'qq.incoming': {
        if (step.instant) return add('消息', 'teal', step.text, 0);
        const { readMs, typingMs } = incomingTiming(step);
        if (![readMs, typingMs].every(value => Number.isFinite(value) && value >= 0)) throw Error(`第 ${line} 行消息时长无效`);
        return add('消息', 'teal', step.text, readMs + typingMs, field('readMs', '读消息', readMs), field('typingMs', '对方输入', typingMs));
      }
      case 'type': return add('输入', 'blue', step.text, declaredStepDuration(step).ms);
      case 'audio.sfx': return add('声音', 'teal', step.sound, 0);
      case 'audio.play': case 'video.play': return add(step.op === 'audio.play' ? '声音' : '视频', 'teal', `${step.id ?? '播放'}${step.wait ? ' · 时长待定' : ''}`, 0);
      case 'audio.stop': case 'video.stop': return add(step.op === 'audio.stop' ? '声音' : '视频', 'slate', `停止 ${step.id ?? ''}`, 0);
    }
    if (step.op === 'camera.spotlight' && (step.enabled === false || !step.target)) return add('镜头', 'amber', '关闭聚光', 0);
    if (step.op in actions) {
      const op = step.op as keyof typeof actions;
      const [label, blocking, min = 0] = actions[op];
      const fallback = defaultDuration[op];
      const duration = Math.max(min, 'duration' in step ? step.duration ?? fallback : fallback);
      const pointer = step.op.startsWith('cursor.');
      const hold = step.op === 'cursor.select' ? step.hold ?? 850 : step.op === 'cursor.hover' ? step.hold ?? 0 : 0;
      add(pointer ? '鼠标' : step.op === 'audio.volume' ? '声音' : '镜头', pointer ? 'blue' : 'amber', label, duration + hold,
        field('duration', '动作时长', duration, min), step.op === 'cursor.hover' || step.op === 'cursor.select' ? field('hold', '停留时长', hold) : undefined);
      const overhead = op === 'cursor.click' ? 155 : op === 'cursor.dblclick' ? 275 : op === 'cursor.drag' ? 550 : 0;
      return blocking ? duration + hold + overhead : 0;
    }
    const ms = delays[step.op] ?? 0;
    return add('桌面', 'slate', step.op === 'os.open' ? `打开 ${step.appId}` : step.op, ms);
  }
  for (const { step, line } of steps) cursor += project(step, line, cursor);
  if (!Number.isFinite(cursor) || cursor > 86_400_000 || clips.some(c => !Number.isFinite(c.length) || c.length > 86_400_000)) throw Error('剧本时长超出可编辑范围');
  return { clips, duration: cursor, positioning: 'replay' };
};
