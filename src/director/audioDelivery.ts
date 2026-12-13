// Strip only the negative video target. A separate positive audio command remains actionable.
const NO_VIDEO = /(?:不需要|不要|不用|无需|不带|不必|禁止|别|暂不|先不|不|勿|do not|don['’]t)\s*(?:再|去|直接|给我|单独)?\s*(?:生成|制作|做|导出|渲染|输出|出|export|render|generate)?\s*(?:任何|一个|一份|本集的?)?\s*(?:画面|视频|MP4|video)(?:\s*(?:视频|MP4))?/gi;

export function deniesVideo(text: string) {
  return text.replace(NO_VIDEO, '') !== text || /(?:只|仅)(?:需要|要|听|导出|输出|保留)\s*(?:声音|原声|音频|音轨|混音|WAV)/i.test(text);
}

/** A request for an existing soundtrack never authorizes writing, synthesis or a paid media call. */
export function audioDelivery(text: string) {
  const request = text.trim();
  if (/有声(?:书|剧|小说|故事)|广播剧|音频(?:版)?故事|听书|(?:只听|纯听|单独听|闭眼|不看画面|不看视频|光听|靠声音).{0,18}(?:懂|明白|理解|剧情|故事|听清)|(?:改编|改成|改为|改做|做成).{0,10}(?:纯音频|音频版|声音版)|audio drama|audiobook/i.test(request)) return 'adapt';
  const target = request.replace(NO_VIDEO, '');
  if (!/导出|渲染|export/i.test(target) || !/音频|声音|原声|混音|声轨|音轨|配音|配乐|环境声|音效|人声|旁白|对白|干声|\b(?:wav|mp3|flac|m4a|aac|audio|ogg)\b/i.test(target)) return;
  const picture = target.replace(/(?:视频|画面)(?:中|里)?的?(?:原声|声音|音轨|音频)/g, '');
  if (/MP4|视频|画面/i.test(picture)) return /WAV/i.test(target) ? 'discuss' : undefined;
  if (/[?？]|如何|怎么|能否|能不能|是否|讨论|说明|介绍|解释|评估|方案|流程|如果|(?:不要|不用|无需|别|暂不|不必|先不|do not|don.t)[^，。；,;\n]{0,14}(?:导出|渲染|export)/i.test(target)) return 'discuss';
  if (/(?:补|合成|生成|录制|加上).{0,10}(?:配音|旁白|对白|人声)|(?:听懂|改编)/.test(target)) return 'adapt';
  if (/(?:改动|修改|调整|改写|重写|加长|停顿|多停|删掉|换掉|生成|制作).{0,40}(?:导出|渲染)|(?:导出|渲染).{0,30}(?:之前|前先)/.test(target)) return 'discuss';
  if (/\b(?:mp3|flac|m4a|aac|ogg)\b|单声道|(?:24|32)\s*(?:bit|位)|44[.．]1\s*k|44100|96\s*k|分轨|干声|(?:只|仅|单独)(?:要|导出)?(?:配音|人声|音效|配乐|环境声|对白|旁白)|去掉(?:配音|音乐|人声)/i.test(target)) return 'unsupported';
  return /(?:^|[，。；,;\n]|请|帮我|确认|直接|继续|再|就|开始|后|只|仅|单独)\s*(?:导出|渲染)|(?:把|将)[^，。；？\n]{1,50}(?:导出|渲染)|^(?:please\s+)?export\b/i.test(target) ? 'mix' : 'discuss';
}
