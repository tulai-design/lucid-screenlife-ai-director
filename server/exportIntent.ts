import { FRAME_RATIOS, type VideoExportOptions } from '../src/director/stageApi.ts';
export { requestsScriptRevision } from '../src/director/creationIntent.ts';

const COMMAND = /(?:^|[，。；,;\n]|请|帮我|直接|继续|再|就|开始|后)\s*(?:导出|渲染|出片)|(?:把|将)[^，。；？\n]{1,36}(?:导出|渲染|出片)|(?:导出|渲染)(?:成|为|吧|这一集|本集|一下|一份|当前)|^(?:please\s+)?(?:export|render)\b/i;
export const DENIED_EXPORT = /(?:不要|不用|无需|别|暂不|不必|先不|do not|don.t)\s*[^，。；,;\n]{0,16}(?:导出|渲染|出片|export|render)/i;
export const OTHER_EXPORT_FORMAT = /\b(?:720p|2160p|4k|8k|webm|gif|mov)\b/i;
export function audioOnlyExport(text: string) {
  return !/MP4|视频|画面/i.test(text) && /(?:导出|渲染|export).{0,18}(?:音频|声音|混音|音轨|配音|\b(?:wav|mp3|flac|m4a|aac|audio)\b)|(?:音频|混音|音轨|配音).{0,8}导出/i.test(text);
}
const DISCUSSION = /^(?:如何|怎么|请问|能否|能不能|什么是|how\b|what\b)|[?？]$|(?:如何|怎么|说明|介绍|解释|评估|讨论).{0,16}(?:导出|渲染)|(?:导出|渲染).{0,16}(?:的方案|的流程|有什么区别|的原理)/i;

export function directReplayPublication(text: string): { episodeNumber?: number } | undefined {
  const request = text.trim().replace(/[，,；;]\s*(?:(?:不用|不要|无需|别)\s*(?:导出|渲染)(?:\s*MP4)?)[。！!\s]*$/i, '').trim();
  if (/[?？]/.test(request)) return;
  const match = /^(?:(?:请|帮我|麻烦|现在|就)\s*)*(?:把\s*(?:本集|当前(?:这一)?集|这一集)(?:的(?:剧本|\s*JSONL))?\s*|用\s*(?:已保存的?|现有的?|当前的?)\s*(?:剧本|JSONL)\s*)?(?:直接\s*)?(?:公开\s*)?发布\s*(?:(?:本集|这一集|当前(?:这一)?集)|第\s*(\d{1,5})\s*集)?(?:\s*到\s*(?:服务器(?:上)?|作品集))?[。！!\s]*$/i.exec(request);
  if (!match) return;
  if (!match[1]) return {};
  const episodeNumber = Number(match[1]);
  if (episodeNumber > 0) return { episodeNumber };
}

export function requiresPassedStageCheck(text: string) {
  return /(?:试跑|校验|检查)[^。；\n]{0,22}(?:通过|成功)[^。；\n]{0,32}(?:导出|渲染|出片)/.test(text);
}

export function requestedExport(text: string, defaults: VideoExportOptions): VideoExportOptions | undefined {
  const request = text.trim();
  if (DENIED_EXPORT.test(request) || !COMMAND.test(request) || DISCUSSION.test(request) || OTHER_EXPORT_FORMAT.test(request) || audioOnlyExport(request)) return;
  const ratios = new Set([...request.matchAll(/(?<!\d)(16|9|4|1)\s*[:：]\s*(10|16|9|3|1)(?!\d)/g)].map(([, width, height]) => `${width}:${height}`));
  if (/方形|正方形|\bsquare\b/i.test(request)) ratios.add('1:1');
  const presets = FRAME_RATIOS.filter(ratio => ratios.has(ratio));
  const vertical = /竖屏|竖版|\bportrait\b/i.test(request);
  const horizontal = /横屏|横版|\blandscape\b/i.test(request);
  const hd = /\b1440p\b|\b2k\b/i.test(request);
  const standard = /\b1080p\b/i.test(request);
  const large = /放大(?:桌面|内容|界面|窗口)|(?:内容|界面|窗口|桌面)\s*(?:放大|变大|大一点)|1[.．]5\s*[×x倍]/i.test(request);
  const normal = /原(?:始)?比例|原尺寸|(?<![.\d])1\s*[×x倍](?!\d)/i.test(request);
  const highQuality = /高清文字|高画质|高码率|文字更清晰|更清晰|\bhigh[- ]quality\b/i.test(request);
  const standardQuality = /标准画质|标准码率|省空间|\bstandard[- ]quality\b/i.test(request);
  if (presets.length > 1 || vertical && horizontal || hd && standard || large && normal || highQuality && standardQuality) return;
  const specified = presets[0];
  if (specified && (vertical && specified !== '9:16' || horizontal && (specified === '9:16' || specified === '1:1'))) return;
  return {
    ...defaults,
    preset: specified ?? (vertical ? '9:16' : horizontal ? '16:9' : defaults.preset),
    resolution: hd ? '1440p' : standard ? '1080p' : defaults.resolution,
    ...(large || normal ? { stageScale: large ? 'large' : 'normal' } : {}),
    ...(highQuality || standardQuality ? { quality: highQuality ? 'high' : 'standard' } : {}),
  };
}
