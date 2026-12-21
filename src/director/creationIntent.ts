import type { AgentInput, AgentMessage } from './agentProtocol.ts';
import { ordinalNumber } from './manuscriptEditing.ts';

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

export function existingMediaOnly(text: string) {
  return /(?:仅|只)(?:能|允许|可以|先)?(?:使?用|复用)(?:当前|现有|已有|内置)(?:的)?(?:素材|资源|图片和声音|$|[，。；、,;\s])|(?:不要|不必|不用|无需|禁止|别|不许|先不|暂不|不)(?:再|去|直接|实际)?(?:生成|制作|调用|做|用|添加|新增)?(?:任何|新的?)?(?:收费|付费|花钱|新素材|素材|媒体|生成工具)|(?:不要|不用|禁止|别|先不|暂不)(?:再|实际)?生成(?:了|任何东西)?(?:$|[，。；、,;\s])/.test(text);
}

// Scope generation to the owner's request. Crew discussion, pasted receipts and older turns are not consent.
export function requestedMedia(text: string) {
  const parts = clauses(text).filter(part => !/[?？]|如何|怎么|能否|能不能|是否|如果|估价|报价|权限|配置|不要|不用|无需|不必|禁止|别(?:再|去|做|动|生成|画|用|给|合成)|不(?:做|生成|配音|画|需要)|先不|暂不|只讨论/.test(part));
  const deny = existingMediaOnly(text);
  const image = !deny && !/(?:不要|不用|无需|禁止|别|先不|暂不|不)(?:再|去)?(?:生成|画|做|用)?(?:任何|新的?)?(?:图|插画|主图|立绘|生图)/.test(text) &&
    parts.some(part => /(?:生图工具|生成|绘制|画|生一张).{0,25}(?:张|图片|主图|插画|立绘|背景图)|(?:请|帮我|直接|现在|用工具)生图/.test(part));
  const speech = !deny && !/(?:不要|不用|无需|禁止|别|先不|暂不|不)(?:再|去)?(?:生成|做|动|改|合成)?(?:任何|新的?)?(?:配音|语音|录音|补录|重录)/.test(text) &&
    parts.some(part => /(?:用|请|给|做|要|生成|合成|安排|录制|加上|补上|男女主).{0,55}(?:配音|试音|录音|语音)|^(?:配音|试音)(?:试试|一下|吧|$)/i.test(part));
  return { image, speech };
}

export function turnMedia(input: AgentInput) {
  if (input.manuscriptDecision) return input.manuscriptDecision.action === 'cut' ? { image: input.manuscriptDecision.image, speech: input.manuscriptDecision.speech } : {};
  if (input.designDecision || input.visualDecision || input.recovery) return {};
  return requestedMedia(input.messages.at(-1)?.text ?? '');
}

export function protectsScript(text: string) {
  return /(?:别|不要|不用|不必|无需|禁止|不)(?:再|去)?(?:动|改|修改|改动|重写|调整)(?:本集|正式|现有|当前)?(?:剧本|脚本|原稿)/.test(text);
}

export function wantsStandaloneAudio(request: string) {
  const text = request.trim();
  if (/[?？]|不(?:要|用|必|生成|制作|实际|调用|付费|收费)|别(?:生成|制作|做|调用|实际)|等待确认|暂不|先不|只(?:想|要)?(?:问|查|了解)|(?:先|只|仅)(?:估价|估算|报价|查询|检查|测试权限)|费用|权限|能力|文档|参数|配置|如果|是否|能不能|能否|如何|怎么|剧本|JSONL|视频|成片|分镜/i.test(text)) return false;
  return /^(?:(?:请|帮我|给我|现在|直接)\s*)*(?:让\s*音效(?:成员|角色)?\s*)?(?:用\s*(?:seed[ -]?audio(?:[ -]?1\.5)?|fish\s*audio)\s*)?(?:生成|合成|制作|做)[^。；\n]{0,80}(?:音频|音效|环境声|雨声|配乐|音乐|旁白|人声|对白音轨|语音|配音)/i.test(text);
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

/** Only hold production requests that need an image. Questions and independent work stay available. */
export function visualCutIntent(request: string) {
  if (/(?:不用|不要用|别用|无需|不采用|跳过|不等|暂不使用)(?:这张|该|刚才的|这幅)?(?:图|主图|插画|图片|画面)/.test(request)) return;
  const actions = clauses(request).filter(part => !DISCUSSION.test(part) && !NEGATED_ACTION.test(part) && !scriptReadOnly(part) &&
    !/不要|暂不|先不|禁止|别(?:再|做|用)|只讨论|是否|能否|能不能|怎么/.test(part));
  if (actions.some(part => /(?:使?用|采用|选用|复用|沿用|等到|拿到|取得|收到|等)(?:刚才|上一轮|这|那|该|此|新|的|张|幅|双人|关键|已经|入库)*(?:主图|图片|插画|图|画面)|用它做.{0,8}(?:画面|背景)/.test(part))) return 'image';
  if (actions.some(part => /开拍|拍出来|(?:做|剪|交付?|更新|编排|生成|制作|提交|完成|给我|出).{0,12}粗剪/.test(part)) ||
      requestsScriptRevision(request) || wantsScriptDelivery(request) && !wantsExistingScript(request)) return 'cut';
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

const STORY_IDEA = /打磨|大致(?:的)?方向|灵感|脑暴|构思|聊聊|点子|创意|想法|人物动机|剧情走向|帮我想|故事怎么|怎么写|故事好不好|讨论|帮我看看.*故事|想(?:做|写|创作|拍|讲).{0,18}(?:故事|小说|剧本|短片)|故事(?:叫|名)|[男女]主|角色设定|单集|分几集/;
const STORY_ORDER = /(?:写|来|出)第[一二三四五六七八九十两\d]+版|^(?:可以|先|那就|直接|请)?(?:动笔|来一版|开始写)(?:吧|了|！|!|。|\s)*$|(?:帮我|给我|直接|开始|先|请|就|让(?:编剧|编辑)|@编剧|来)[^。！？，,\n]{0,12}(?:写|出|起草|创作|扩写|整理成)(?:一[份个稿版篇段集]|个初稿|个故事|个原稿|初稿|原稿|故事|正文|大纲|出来)|^(?:写|来|出)一(?:稿|版|份原稿)|(?:创作|撰写|写|保存|扩写|交付|生成)(?:一[个份版篇])?(?:原稿|小说正文|故事正文|故事大纲|分场大纲)|^(?:直接|开始|就|先|那就|请|现在)*(?:动笔|写吧|写起来|开始写)(?:吧|了|！|!|。|\s)*$|你(?:来)?定.{0,8}写/;
const NO_WRITING = /(?:不要|先不|不用|无需|别|不急着|不想|暂不|先别)(?:再|直接|急着|开始|让编剧)?(?:重写|动笔|写|出稿|改|保存|派工|开工)|只(?:是|想)?(?:聊|讨论|看看)|先讨论|想聊|先聊|你觉得|合适吗|合理吗|是不是|[?？]$/;
const DRAFT_EDIT = /修改|改为|改成|改一下|调整|换成|换为|换一下|替换|润色|删掉|改掉|修订|改一改|改一句|试试用|改用|(?:把|将).{1,25}(?:换|改|删)|(?:改|换)(?:下|一处|第)|(?:原稿|这版).{0,10}(?:改|换)|(?:再|更).{1,6}(?:一些|一点)/;
const STORY_REWRITE = /重写|另写|另起|推倒重来|重新(?:写|创作|构思|来一[版稿])|换个故事|再写一[篇版稿]|换一版/;
const NON_STORY = /JSONL|正式剧本|粗剪|舞台|运镜|播放|试跑|脚本|权限|工具|配置|模型|成员|上传|资源库|发布|导出|素材|音频|视频|生成图|生图|画一[幅张]|画[男女]主|创建剧集|新建|新开|删除|定稿|存入|查询|搜索/i;

const episodeProse = /写\s*(这[一]?集|本集|下一集|第\s*([一二三四五六七八九十两零\d]+)\s*集)的?(?:小说(?:正文)?|故事正文)[吧！!。\s]*$/;

/** A novel as a deliverable, as opposed to a genre or the source of an adaptation. */
export function wantsProse(request: string) {
  if (/写完整(?:了)?[，, ]+一[个篇部]小说(?:[。！!，,\s]|$)/.test(request) && !NO_WRITING.test(request)) return true;
  if (!NO_WRITING.test(request) && !/我想(?:自己)?写|大纲|分场|剧本|脚本|改编/.test(request) &&
      clauses(request).some(part => episodeProse.test(part))) return true;
  return clauses(request).some(part => !NO_WRITING.test(part) && !/我想(?:自己)?写|不要|不用|别写|大纲|分场|剧本|脚本|改编/.test(part) &&
    /(?:出|来|写(?:[这那][个篇本部])?|给我|改成|整理成|创作)(?:(?:一[个篇版份段部本]|个|篇)[\p{Script=Han}]{0,16}(?=小说)|(?:一[个篇版份段部本]|个|篇)?(?:像|类似)?)(?:小说(?:类似的|一样的|式的|形式的|体|正文|稿子?)?|故事正文|散文)(?:稿子?|的稿子|吧|给我|看看|[！!\s])*$/u.test(part));
}

const excludesSource = /(?:不用|不要|无需|不必|不想|禁止|别|不|先不)\s*(?:再)?(?:承接|沿用|延续|接着|参考|按|续写|接上|根据|基于|读|查阅|对照|核对|看|比较|用)/;
const sourceClauses = (request: string) => request.split(/[，,。；;\n]/).filter(part => !excludesSource.test(part));

/** Only collect explicitly named earlier episodes. Never silently expand a range. */
export function earlierEpisodes(request: string, current: number) {
  request = sourceClauses(request).join('，');
  const numbers = new Set<number>();
  if (/前几集|前面几集|所有前集|前[一二三四五六七八九十两\d]+集|第.{1,4}集?\s*(?:到|至|[-~])\s*第?.{1,4}集/.test(request.replace(/前一集/g, '上一集'))) {
    throw new Error('请逐一指定要核对的集号，例如“对照第一集和第二集定稿，检查这版有没有穿帮”。');
  }
  if (/上一?集|前一集/.test(request)) numbers.add(current - 1);
  for (const match of request.matchAll(/第\s*([一二三四五六七八九十两零\d]+)\s*集/g)) {
    const n = ordinalNumber(match[1]);
    if (n !== current) numbers.add(n);
  }
  if ([...numbers].some(n => !Number.isSafeInteger(n) || n < 1 || n >= current)) throw new Error('只能对照当前集之前已定稿的剧集，请核对集号。');
  return numbers;
}

const continuation = /(?:承接|沿用|延续|接着|参考|按照?|续写|接上|根据|基于|读完|读一下|查阅)\s*(?:了|一下)?\s*(?:上[一]?集|前一集|前几集|前[一二三四五六七八九十两\d]+集|第\s*[一二三四五六七八九十两零\d]+\s*(?:集|到|至|[-~]))/;
function continuesProse(request: string) {
  return wantsProse(request) && !NO_WRITING.test(request) && !DISCUSSION.test(request) &&
    !/剧本|改编|开拍|拍摄方案|新建|创建|重写/.test(request) &&
    (sourceClauses(request).some(part => continuation.test(part)) ||
      !excludesSource.test(request) && /(?:继续写|续写|接着写)\s*(?:本集|这一集|下一集|第[一二三四五六七八九十两\d]+集)的?(?:小说|故事正文)/.test(request));
}

export function continuationEpisodes(request: string, current: number) {
  if (!wantsProse(request) || NO_WRITING.test(request) || DISCUSSION.test(request)) return [];
  // Check the destination even when the author didn't ask for earlier material.
  const targets = clauses(request).map(part => episodeProse.exec(part));
  if (targets.some(target => target?.[2] && ordinalNumber(target[2]) !== current)) {
    throw new Error(`当前打开的是第${current}集。请先打开要写的那一集，原稿会保存在当前集。`);
  }
  const sources = sourceClauses(request).filter(part => continuation.test(part)).join('，');
  if (targets.some(target => target?.[1] === '下一集') &&
      !(sources && earlierEpisodes(sources, current).has(current - 1))) {
    throw new Error(`当前打开的是第${current}集。请先打开要写的下一集，再说“参考上一集定稿，写本集小说”。`);
  }
  if (!continuesProse(request)) return [];
  if (/第\s*[一二三四五六七八九十两\d]+\s*版|未定稿|草稿/.test(request)) throw new Error('跨集续写只读取作者选定的定稿，请先确认要承接的版本。');
  if (current === 1 && !sources) return [];
  const numbers = earlierEpisodes(sources || '上一集', current);
  if (!numbers.size && /(?:继续写|续写|接着写)/.test(request)) return current === 1 ? [] : [current - 1];
  if (!numbers.size) throw new Error('请指定当前集之前的定稿，续写会保存在当前集。');
  return [...numbers].sort((a, b) => a - b);
}

// Only the first explicit boundary belongs to the command. Preserve separators between works.
export function prosePaste(text: string) {
  const boundary = /^[ \t]*(?:={3,}|(?:文风参考|参考文笔|范文|参考文章)[：:])[ \t]*\r?\n/m.exec(text);
  if (boundary) {
    const request = text.slice(0, boundary.index).trim();
    const reference = text.slice(boundary.index + boundary[0].length);
    if ((!boundary[0].includes('=') || /参考|范文|文风/.test(request)) && wantsProse(request) && reference.trim()) {
      return { request, reference };
    }
  }
  return { request: text };
}

export function draftViewRequest(text: string) {
  if (text.length > 160) return false;
  const request = text.trim().replace(/《[^》]+》/g, '原稿');
  if (NON_STORY.test(request) || DRAFT_EDIT.test(request) || STORY_REWRITE.test(request) || /剧本|怎么|评价|分析|觉得|建议|哪里|如何|是否|好不好|合理|区别|对比/.test(request)) return false;
  const verb = /(?:看看|看一下|看|读一下|打开|展示|发给我|发我)/;
  if (/(?:原稿|稿子|全文|正文|制作工件|这版|上一版|第[一二三四五六七八九十两\d]+版).{0,18}(?:发给我|发我|给我看|展示|打开)|(?:发给我|发我).{0,8}才能看/.test(request)) return true;
  if (/^(?:还是|用|回到|恢复|选|就用)(?:上[一1]版|第.{1,4}版)(?:好|吧|了)?[。！!]*$/.test(request)) return true;
  const body = request.replace(/^(?:请|那|先|再|给我|让我|我想|我想要|帮我|能否|可以|直接|重新|把|你|我|我要|想|能不能|就|\s)+/, '')
    .replace(/[呢啊吗吧呀。！!？?，,\s]+$/, '');
  return body.match(verb)?.index === 0 && /^(?:这|那|新|旧|上|一|个|份|全文|正文|完整|原稿|稿子?|初稿|最新|刚才|写的|编剧|的|第[一二三四五六七八九十两\d]+版|v\d+|版|\s)*$/i.test(body.replace(verb, ''));
}

export function writingMode(mode: ReturnType<typeof creativeMode>) {
  return mode === 'write' || mode === 'rewrite' || mode === 'revise';
}

// A short follow-up can refer to the open manuscript without repeating the title.
export function planFollowup(request: string) {
  return /^(?:先|帮我|请|给我|我|想|看|一下|一份|个|一版|只|做|出|拍摄|方案|分镜|设计包|别|不|要|开拍|吧|[，。！、,\s])+$/.test(request.trim());
}

function plansFromManuscript(request: string) {
  return /^(?:请|帮我|先|就)?(?:按|用|把|根据|基于|照着?)\s*(?:第\s*[一二三四五六七八九十两\d]+\s*版|这[篇个份版]|最新[版稿]|上一版|《[^》]+》|原稿|小说)/.test(request) &&
    /(?:给我|做|出|提供|设计|写)(?:一[份个版])?(?:拍摄方案|方案|分镜|设计包)/.test(request) &&
    !/怎么|是否|只讨论|只聊|别(?:给|出|做|写)|不(?:想|用|要|必)?(?:给|出|做|写)|[？?]$/.test(request);
}

// Preserve the author's selection without forwarding the entire critique.
const noteNumber = /第?\s*([一二三四五六七八九十两零\d]+)\s*条?/g;
const noteSelection = /(?:按|照着?|根据|采纳|用|参考)(?:刚才|上次|刚刚)?的?(?:编辑|审稿|读稿)?(?:给的|提的|的)?\s*(第\s*[一二三四五六七八九十两零\d]+\s*条?(?:\s*[、和及与]\s*第?\s*[一二三四五六七八九十两零\d]+\s*条?)*)(?:的?(?:修改)?(?:建议|意见|批注))?/;
function selectedNoteList(part: string) {
  const match = noteSelection.exec(part);
  return match && /条/.test(match[1]) && /编辑|审稿|读稿|建议|意见|批注/.test(match[0]) ? match : undefined;
}

export function requestedEditorialNotes(request: string): number[] {
  if (/先不(?:改|动|写)|别动笔|先聊|先讨论|怎么改|如何改|是否|你觉得|[?？]\s*$/.test(request)) return [];
  const seen = new Set<number>();
  for (const part of request.split(/[，,。；;\n]/)) {
    if (/(?:别|没想|不想|不打算|不用|无需|不要|不必|先别|不是要?|不)(?:再|去)?(?:按|照|用|根据|采纳|参考|改|修改|动)/.test(part)) continue;
    const match = selectedNoteList(part);
    if (!match) continue;
    if (!/改|换|调整|删|润色|修订|重写|另写/.test(part.slice(match.index + match[0].length))) continue;
    for (const [, raw] of match[1].matchAll(noteNumber)) seen.add(ordinalNumber(raw));
  }
  return [...seen];
}

// Opening a card, asking for a critique and commissioning a rewrite are distinct actions.
function editorialRequest(request: string, hasDraft: boolean) {
  const text = request.replace(/《[^》]+》/g, '原稿');
  if (/剧本|脚本|粗剪|视频|舞台|画面|音轨|配音|审片|分镜|开拍|(?:不必|不要|不需要|不用|先不|别)(?:再|帮我)?审稿|如何审稿|怎么审稿|什么是审稿/.test(text)) return false;
  const reviewOnly = /只(?:要|给|提|说)?(?:建议|意见|审稿)|(?:不必|不要|不需要|不用|无需|先不|别)(?:直接|帮我)?(?:改|修改|重写|动|润色)/.test(text);
  if (!reviewOnly && (wantsProse(text) || clauses(text).some(part => !NO_WRITING.test(part) &&
      /重写|改写|写一[篇版部个]|续写|润色|改成|改为|改掉|修改(?!建议|意见)|修订|删掉/.test(part)))) return false;
  if (/审稿|审一下稿|(?:请|让)编辑(?:帮我)?(?:读|看|评|审|检查|核对)|(?:评[价析]|点评|评一评).{0,10}(?:原稿|小说|稿子|这版)/.test(text)) return true;
  if (!hasDraft && !/原稿|小说|稿子|故事|第.{1,4}版/.test(text)) return false;
  if (/(?:[“「\u0022][^”」\u0022\n]+[”」\u0022]|这[句段]|这一[句段]).{0,22}(?:哪里不对|哪儿不对|不对劲|哪里有问题|有什么问题|有毛病|说得通|合理吗|成立吗|读得通|逻辑)/.test(text)) return true;
  const continuity = /(?:检查|看看|核对|分析|有没有|是否|排查|找找).{0,24}(?:逻辑|穿帮|连贯|矛盾|一致|人物关系|时间线|动机|漏洞|集定稿)|(?:穿帮|前后矛盾|逻辑漏洞|逻辑问题|自相矛盾|前后不一致).{0,5}[吗呢?？]/;
  const compare = /(?:比较|对比|比一比).{0,20}(?:版|原稿)|哪一?版.{0,8}(?:好|喜欢|选|强)|(?:喜欢|选)哪一?版|(?:几版|几份原稿).{0,15}排个?序/;
  return continuity.test(text) || compare.test(text);
}

/** Restrict only clear creative requests. Administrative and delivery actions keep their own routes. */
export function creativeMode(input: AgentInput) {
  const request = input.messages.at(-1)?.text.trim() ?? '';
  if (input.visualDecision) return input.visualDecision.action === 'cut' ? 'cut' : 'other';
  if (input.manuscriptDecision) return input.manuscriptDecision.action;
  if (input.designDecision) return 'cut';
  if (!NON_STORY.test(request) && requestedEditorialNotes(request).length) {
    return STORY_REWRITE.test(request.replace(/(?:不必|不要|不用|别)重写/g, '')) ? 'rewrite' : 'revise';
  }
  if (selectedNoteList(request) && /(?:没想|不想|不打算|不必|不要|不用|先别|别|不是要?|不)(?:按|照|用|根据|采纳|参考)/.test(request) &&
      !clauses(request).some(part => !selectedNoteList(part) && !NO_WRITING.test(part) && (DRAFT_EDIT.test(part) || STORY_REWRITE.test(part)))) return 'explore';
  if (editorialRequest(request, Boolean(input.reviewDraft || input.editorialDrafts || input.episode?.manuscript || input.manuscriptCatalog?.length))) return 'editorial';
  if (continuesProse(request)) return 'write';
  // Story text often mentions QQ going online, invitations or a character publishing a post.
  // Evaluate the instruction separately when the author ends a paste with an explicit command.
  const parts = clauses(request).filter(Boolean);
  const last = parts.at(-1) ?? '';
  const instruction = /^(?:@脚本\s*)?(?:现在|就|按这个故事|按原文|请|帮我|直接|照这个|照这版|给我|开始|先)*(?:开拍|拍(?:出来|成短片)?|做一版粗剪)[吧了！!\s]*$/.test(last) ? last : request;
  const media = turnMedia(input);
  if ((media.image || media.speech) && !/先别拍|先不拍|暂不开拍|只看方案|先出方案|只讨论|先讨论|先给我看方案|先给我一份拍摄方案/.test(request) &&
      (protectsScript(request) || !/原稿|编写|写一|故事|开拍|剧本|粗剪|拍出来/.test(request))) return 'other';
  if (plansFromManuscript(instruction) || /先别拍|暂时不拍|先不拍|不想拍|不要拍(?!成)|别动剧本|不用开拍|(?:别|不要|不用|暂不|先不|不急着)\s*(?:开拍|拍摄|拍出来|制作剧本|生成剧本)/.test(instruction) ||
      /(?:先|只|帮我|请)(?:给我|让我)?(?:要|提供|写|设计)?(?:看看?|讨论|确认|出|做)?(?:一下)?(?:一份|个|一版)?(?:怎么拍|拍摄方案|方案|分镜|设计包)/.test(instruction)) return 'plan';
  const draft = input.reviewDraft || input.episode?.manuscript?.artifact;
  const activeStory = Boolean(draft && (!input.scriptCandidates?.length && !input.script?.trim() || /原稿|故事|小说|对白|台词/.test(request)));
  if (draft && draftViewRequest(request) && (!input.scriptCandidates?.length || /稿|编剧|小说|正文|原文|制作工件/.test(request))) return 'review';
  const scriptAction = wantsScriptDelivery(instruction) || /(?:直接|制作|生成|修改|编写|重写|核对|看|读取).{0,14}剧本|开拍|拍出来|拍成|做成短片/.test(instruction);
  if (!NON_STORY.test(instruction) && !scriptAction) {
    const positiveEdit = parts.some(part => !NO_WRITING.test(part) && DRAFT_EDIT.test(part) && !/怎么|是否|能否|建议|意见/.test(part.replace(/(?:按|照着?|根据|采纳).{0,12}(建议|意见)/, '')));
    if (activeStory && positiveEdit && /(?:不用|不要|别)重写|(?:其余|其他|剩下|别的).{0,8}(?:别|不要|不用)改/.test(request) &&
        !/先聊|讨论|先不(?:写|改)|[?？]$/.test(request)) return 'revise';
    if (NO_WRITING.test(request) && (draft || STORY_IDEA.test(request) || STORY_ORDER.test(request) || STORY_REWRITE.test(request) || DRAFT_EDIT.test(request))) return 'explore';
    if (activeStory && wantsProse(request) && /(?:改成|整理成|重写|改写)/.test(request)) return 'rewrite';
    if (STORY_REWRITE.test(request)) {
      if (activeStory && /第.{1,4}[场拍段]|[这那]一?[场句段]|结尾|开头|对白|台词/.test(request)) return 'revise';
      return 'rewrite';
    }
    if ((activeStory || /原稿/.test(request)) && DRAFT_EDIT.test(request)) return 'revise';
    if (wantsProse(request) || parts.some(part => STORY_ORDER.test(part) && !/我想(?:自己)?写/.test(part))) return 'write';
    const administrative = /核对|检查|读取|让(?:编剧|脚本|审片|美术|音效|摄影)|保存|提交|开工|执行|联网|创建|继续制作|邀请|加群|生成|派工|确认|^继续[。！!]*$/.test(request);
    if (!administrative && !keepsApprovedManuscript(input) && !input.team?.mentions?.length) {
      const greeting = /^(你好|嗨|哈喽|在吗|hello|hi)[呀啊吗？！!?.。\s]*$/i.test(request);
      const ongoing = !input.script?.trim() && !input.scriptCandidates?.length &&
        input.messages.slice(0, -1).some(item => item.role === 'user' && STORY_IDEA.test(item.text));
      if (greeting || STORY_IDEA.test(request) || activeStory || ongoing) return 'explore';
    }
  }
  if (/发布|上线|导出|应用到|保存到|配置|权限|邀请|移出|删除项目|创建剧集|先确认原稿|(?:定稿|保存)(?:一份)?(?:故事|原稿)/.test(instruction) || input.team?.mentions?.some(role => role !== 'script_engineer')) return 'other';
  const action = clauses(instruction.replace(/^(?:@脚本\s*)/, '')).some(part => !DISCUSSION.test(part) && !NEGATED_ACTION.test(part) &&
    !/(?:不|别|不要|不用)(?:再|先)?拍|能不能|能否|是否|如果/.test(part) && /开拍|拍出来|拍成|(?:按|照)(?:这个(?:故事)?|这版|着|原文)拍|做成(?:短片|视频|屏幕电影)|(?:给我|出|生成|制作|做|剪)(?:一版|个|一份)?粗剪/.test(part));
  if (action || requestsScriptRevision(request) || wantsScriptDelivery(request) && !wantsExistingScript(request) ||
    (input.scriptCandidates?.length || input.script?.trim()) && !DISCUSSION.test(request) && !NEGATED_ACTION.test(request) && /(?:慢|快|响|轻|短|长|提前|延后|延长|缩短|停顿|多停|音量|放大|缩小|调高|调低|改成|换成).{0,12}(?:点|些|秒|毫秒|%|帧|倍)|(?:第.{1,3}场|粗剪|[vV]\d+).{0,15}(?:改成|换成|改为|删掉|去掉)/.test(request)) return 'cut';
  if (!/保存|提交|定稿|搜索|查找|生成|试跑|工具|制作|请.*成员|让.*编剧/.test(request) &&
    /开场|灵感|脑暴|构思|聊聊|点子|创意|想法|人物动机|剧情走向|帮我想|故事怎么|怎么写|故事好不好|讨论|帮我看看.*故事/.test(request)) return 'explore';
  return 'other';
}

// A short story and a short instruction can have identical lengths. Only borrow
// earlier material when the entire turn is a direction or an edit to a known cut.
export function roughCutSource(history: AgentMessage[], hasCandidate: boolean) {
  const request = history.at(-1)?.text.trim() ?? '';
  const direction = /^(?:@脚本|请|现在|那就|就|按|把|照着?|用|之前的|刚才的|上面的|这(?:个|篇|版|段|些|份)?|故事|小说|内容|原文|它|帮我|给我|直接|可以|开始|继续|拍摄|开拍|拍|出来?|成|视频|短片|屏幕电影|先|剪|做|生成|制作|一版|一个|粗剪|吧|了|[\s，。！!,、.])+$/u;
  const edit = !/换个故事|新故事|另一篇|重新开拍/.test(request) &&
    (requestsScriptRevision(request) || /(?:改|调|再|停顿|音量|延长|缩短|延后|提前|慢|快|响|轻|停|换成|放大|缩小|[vV]\s*\d+|第.{1,4}场)/.test(request) && !/开拍|拍成|拍出来/.test(request));
  if (hasCandidate && (direction.test(request) || edit)) return { reuse: true, text: request };
  if (!direction.test(request)) return { reuse: false, text: request };
  const previous = history.slice(0, -1).reverse().find(item => {
    if (!item.text.trim() || direction.test(item.text.trim())) return false;
    if (item.role === 'user' || item.member === 'writer') return true;
    return (!item.member || item.member === 'director') && !/[？?]$/.test(item.text.trim()) &&
      !/^(?:好的?|明白|收到|可以|没问题)[。！!，,\s]*$/.test(item.text.trim());
  });
  return { reuse: false, text: previous?.role === 'user' ? prosePaste(previous.text).request : previous?.text ?? request };
}
