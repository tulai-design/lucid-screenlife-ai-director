import { SCRIPT_MEDIA_FIELDS } from './media.ts';
import type { StageStepEvidence } from '../../../director/stageEvidence.ts';

export function visitMedia(
  step: unknown,
  reject: (problem: { target: string; message: string }) => void,
  visit: (record: Record<string, unknown>, key: string, ref: string, kind: 'image' | 'audio' | 'video') => void,
  depth = 0,
) {
  if (!step || typeof step !== 'object' || depth > 24) return;
  if (Array.isArray(step)) {
    for (const child of step) visitMedia(child, reject, visit, depth + 1);
    return;
  }
  const record = step as Record<string, unknown>;
  // A simulated browser address is navigation, never an image to fetch.
  if (record.op === 'os.open' && record.appId === 'ie6') {
    const url = (record.payload as { url?: unknown } | undefined)?.url;
    if (typeof url === 'string' && url.trim()) reject({ target: 'ie.search', message: '舞台只提供模拟搜索，无法访问真实地图或外部网页。请省略 payload.url，设置 payload.pageId 为 baidu，向 ie.search 输入关键词，再点击 ie.search.submit。' });
    return;
  }
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'string' && (SCRIPT_MEDIA_FIELDS as readonly string[]).includes(key) && value.trim()) {
      const kind = record.op === 'audio.play' ? 'audio' : (record.op === 'video.play' || record.op === 'qqplayer.control' || key === 'videoUrl') ? 'video' : 'image';
      visit(record, key, value.trim(), kind);
    } else if (typeof value === 'object') visitMedia(value, reject, visit, depth + 1);
  }
}

// Match the text and automatic interface sounds observed by this renderer.
export const review = {
  hasCameraMotion(op: string) { return op.startsWith('camera.'); },
  hasReading(step: StageStepEvidence) {
    return ['type', 'qq.incoming', 'subtitle'].includes(step.op)
      || [...step.beforeText, ...step.visibleText].some(text => /input|textarea|lastMsg|qq\.msg|ie\.block|cmd\.output|xunlei\.task/.test(text.anchor));
  },
  hasInterfaceSound(op: string) {
    return op === 'type' || /^(qq\.|os\.)/.test(op);
  },
  continuesReading(from: string, to: string, continuedFrom?: string) {
    return from.startsWith('qq.chat.input:') && from === continuedFrom && to.startsWith('qq.msg:');
  },
};
