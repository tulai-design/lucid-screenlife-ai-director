import type { AgentInput, AgentMessage } from './agentProtocol.ts';

/** An acknowledgement after approval cannot authorize a new manuscript revision. */
export function keepsApprovedManuscript(input: AgentInput) {
  if (!input.episode?.manuscript) return false;
  const request = input.messages.at(-1)?.text.trim() ?? '';
  return Boolean(input.manuscriptDecision) || /^(?:嗯[，, ]*)?(?:可以的?|好的?|行|没问题|确认了?|定稿了?|已(?:经)?定稿了?|确认定稿了?|就这版|继续(?:制作|编排|推进|往下)?)\s*[。！!.]*$/i.test(request);
}

const SCRIPT = /JSONL|剧本|脚本(?!\s*(?:成员|同事|角色|Agent|试跑))/i;
const STORY = /原稿|故事(?:稿|大纲|定稿|原文)|小说稿|分场大纲/;
const SKIP_MANUSCRIPT = /(?:不需要|无需|不用|不要|不必)(?:为本集|为这一集|先|单独)?(?:写|准备|确认|选一份|先写)?(?:一份|一个|本集|独立的|单独的)?\s*(?:原稿|故事稿|小说稿|故事原文)|(?:跳过|免去|省略|不写)[^，。；\n]{0,10}(?:原稿|故事稿|小说稿|故事原文)/;
const DIRECT_SCRIPT = /直接[^，。；\n]{0,14}(?:写|编排|制作|生成)[^，。；\n]{0,10}(?:JSONL|剧本|脚本)/i;
const DISCUSSION = /^(?:如何|怎么|为什么|为啥|请问|能否|能不能|什么是)|[?？]$/;
const NEGATED_ACTION = /(?:不要|不用|无需|不必|别|暂不|先不)\s*(?:保存|制作|编写|生成|提交|应用|修改|写)/i;
const VERSION = /(?:第\s*[一二三四五六七八九十两\d]+\s*版|更早的一版|上一版|上一个|最早(?:的一版)?)/;
const SCRIPT_READ = /^(?:(?:请|帮我|先|再|还要|然后|顺便)\s*)*(?:查看|读取|读|阅读|看看|看一下|查一下|核对|检查|回看|对照)/;
const FOLLOWUP_WRITE = /(?:然后|之后|以后|后|再|并|接着)(?:请|帮我|直接|把.{1,20})?\s*(?:写|编排|编写|生成|制作|改写|修改|调整|修订|提交|交付|保存|应用)/;

const clauses = (text: string) => text.trim().split(/[\n，。；、,;]+/).map(clause => clause.trim());
const scriptReadOnly = (clause: string) => SCRIPT_READ.test(clause) && !FOLLOWUP_WRITE.test(clause);

export function wantsStandaloneAudio(request: string) {
  const text = request.trim();
  if (/[?？]|不(?:要|用|必|生成|制作|实际|调用|付费|收费)|别(?:生成|制作|做|调用|实际)|等待确认|暂不|先不|只(?:想|要)?(?:问|查|了解)|(?:先|只|仅)(?:估价|估算|报价|查询|检查|测试权限)|费用|权限|能力|文档|参数|配置|如果|是否|能不能|能否|如何|怎么|剧本|JSONL|视频|成片|分镜/i.test(text)) return false;
  return /^(?:(?:请|帮我|给我|现在|直接)\s*)*(?:让\s*音效(?:成员|角色)?\s*)?(?:用\s*seed[ -]?audio(?:[ -]?1\.5)?\s*)?(?:生成|合成|制作|做)[^。；\n]{0,80}(?:音频|音效|环境声|雨声|配乐|音乐|旁白|人声|对白音轨)/i.test(text);
}

export function wantsDirectScript(messages: AgentMessage[]) {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role !== 'user' || DISCUSSION.test(message.text.trim())) continue;
    const parts = clauses(message.text);
    if (parts.some(clause => SKIP_MANUSCRIPT.test(clause) && !DISCUSSION.test(clause) && !/(?:是否|考虑|也许|可能|未必|重写|重选|重做|再写|重新)/.test(clause))) return true;
    if (/(?:先|还是先|需要先|重新)[^，。；\n]{0,14}(?:写|完成|确认|保存|定稿)[^，。；\n]{0,10}(?:原稿|故事大纲|小说稿)/.test(message.text) ||
        wantsManuscriptFinalization(message.text, true)) return false;
    if (parts.some(clause => !DISCUSSION.test(clause) && !NEGATED_ACTION.test(clause) && DIRECT_SCRIPT.test(clause))) return true;
  }
  return false;
}

export function wantsScriptDelivery(request: string) {
  return clauses(request).some(clause => {
    if (DISCUSSION.test(clause) || NEGATED_ACTION.test(clause) || scriptReadOnly(clause) || /(?:只(?:先)?(?:想)?|先)(?:讨论|规划|评估|看看)/.test(clause)) return false;
    return SCRIPT.test(clause) &&
      /(?:保存|存为|存入|应用|确定|确认|定稿|采用|生成|编排|编写|重写|改写|修改|交付|制作|直接写|提交|产出|写下来|导入)|(?:把|将).{0,45}(?:改成|转成|编成|写成)/i.test(clause);
  });
}

export function requestsScriptRevision(request: string) {
  return clauses(request).some(clause => !DISCUSSION.test(clause) && !NEGATED_ACTION.test(clause) && !scriptReadOnly(clause) &&
    /(?:^|(?:请|先|帮我|想|需要))\s*(?:修改|改写|重写|更新|调整|补写|重做|修订|补充)[^。；\n]{0,16}(?:剧本|JSONL|脚本(?!\s*(?:成员|同事|角色|Agent))|第[一二三四五六七八九十两\d]+场)|(?:先改|改好)[^。；\n]{0,8}(?:一版|剧本)|(?:剧本|JSONL|脚本)[^。；\n]{0,14}(?:修改|重写|调整|修订)/i.test(clause));
}

export function wantsExistingScript(request: string) {
  return !VERSION.test(request) && !requestsScriptRevision(request) && wantsScriptDelivery(request) &&
    !/(?:生成|编排|编写|制作|写一份|写一个|新建)[^，。；\n]{0,20}(?:JSONL|剧本|脚本)/i.test(request) &&
    /保存|存为|存入|应用|确定|确认|定稿|采用|提交|导入/.test(request);
}

export function wantsLatestCandidate(request: string) {
  return wantsExistingScript(request) || (!DISCUSSION.test(request.trim()) && !VERSION.test(request) && !requestsScriptRevision(request) &&
    /(?:就用|采用|就按|使用)(?:刚才|上面|前面)?(?:这(?:个|版|一版|份)|当前(?:这版)?|最近(?:一版)?)|(?:不改|不用变|无需修改)[^。；\n]{0,16}(?:导出|保存|应用)|^(?:(?:请|帮我)\s*)?确认定稿[。！!]?\s*$/.test(request));
}

export function wantsManuscriptFinalization(request: string, explicit = false) {
  return clauses(request).some(clause => !DISCUSSION.test(clause) &&
    !/(?:不用|不要|无需|别|暂不|先不|还没|不着急|已经|已选|已确认)/.test(clause) &&
    !SCRIPT.test(clause) && (!explicit || STORY.test(clause) || /故事|大纲/.test(clause)) &&
    /(?:帮我|建议|推荐|选一份|确认|提议|设为|作为|定为|挑一份|按此|把)[^\n]{0,18}(?:定稿|选稿)|^(?:帮我|请)?\s*定稿[吧。！!\s]*$/.test(clause));
}
