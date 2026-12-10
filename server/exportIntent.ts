import type { VideoExportOptions } from '../src/director/stageApi.ts';

const COMMAND = /(?:^|[，。；,;\n]|请|帮我|直接|继续|再|就|开始|后)\s*(?:导出|渲染|出片)|(?:把|将)[^，。；？\n]{1,36}(?:导出|渲染|出片)|(?:导出|渲染)(?:成|为|吧|这一集|本集|一下|一份|当前)|^(?:please\s+)?(?:export|render)\b/i;
export const DENIED_EXPORT = /(?:不要|不用|无需|别|暂不|不必|先不|do not|don.t)\s*.{0,16}(?:导出|渲染|出片|export|render)/i;
export const OTHER_EXPORT_FORMAT = /\b(?:720p|2160p|4k|8k|webm|gif|mov)\b/i;
const DISCUSSION = /^(?:如何|怎么|请问|能否|能不能|什么是|how\b|what\b)|[?？]$|(?:如何|怎么|说明|介绍|解释|评估|讨论).{0,16}(?:导出|渲染)|(?:导出|渲染).{0,16}(?:的方案|的流程|有什么区别|的原理)/i;

export function requiresPassedStageCheck(text: string) {
  return /(?:试跑|校验|检查)[^。；\n]{0,22}(?:通过|成功)[^。；\n]{0,32}(?:导出|渲染|出片)/.test(text);
}

export function requestsScriptRevision(text: string) {
  return /(?:^|[，。；,;\n]|(?:请|先|帮我|想))\s*(?:修改|改写|重写|更新|调整|补写|重做)[^，。；\n]{0,14}(?:剧本|JSONL|脚本(?!\s*(?:成员|同事|角色|Agent)))|(?:先改|改好)[^，。；\n]{0,8}(?:一版|剧本)[^。；\n]{0,14}(?:再|后)(?:导出|渲染|出片)/i.test(text);
}

export function requestedExport(text: string, defaults: VideoExportOptions): VideoExportOptions | undefined {
  const request = text.trim();
  if (DENIED_EXPORT.test(request) || !COMMAND.test(request) || DISCUSSION.test(request) || OTHER_EXPORT_FORMAT.test(request)) return;
  const vertical = /竖屏|竖版|9\s*[：:]\s*16|\bportrait\b/i.test(request);
  const horizontal = /横屏|横版|16\s*[：:]\s*9|\blandscape\b/i.test(request);
  const hd = /\b1440p\b|\b2k\b/i.test(request);
  const standard = /\b1080p\b/i.test(request);
  if (vertical && horizontal || hd && standard) return;
  return {
    preset: vertical ? '9:16' : horizontal ? '16:9' : defaults.preset,
    resolution: hd ? '1440p' : standard ? '1080p' : defaults.resolution,
  };
}
