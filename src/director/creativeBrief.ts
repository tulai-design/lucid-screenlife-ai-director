import { z } from 'zod';
import { textSchema } from './productionContract.ts';

// The director may add detail for one assignment. Only the author's selected
// material and instructions follow a cut into its next revision.
export const delegationBrief = {
  creativeIntent: z.string().trim().max(1000).optional().describe('这次要保留的效果和原因，沿用作者取舍。'),
  doNotDo: z.array(textSchema(500)).max(30).optional().describe('作者明确否掉的做法，逐条列出。技术限制写在 constraints。'),
};
export const creativeBriefSchema = z.strictObject({
  creativeIntent: z.string().trim().max(4000), doNotDo: z.array(textSchema(500)).max(60),
});
export type CreativeBrief = z.infer<typeof creativeBriefSchema>;
export const QC_OBJECTIVE = '独立审阅锁定原稿、候选与试跑证据；复审只参考自身先前问题。';

const clean = (text: string) => text.trim().replace(/\s+/g, ' ');
function normalize(...parts: (Partial<CreativeBrief> | undefined)[]): CreativeBrief {
  const intentions = parts.flatMap(part => part?.creativeIntent?.split('\n').map(clean).filter(Boolean) ?? []);
  const exclusions = parts.flatMap(part => part?.doNotDo?.map(clean) ?? []);
  return { creativeIntent: [...new Set(intentions)].join('\n'), doNotDo: [...new Set(exclusions)].sort() };
}

export function creativeBrief(...parts: (Partial<CreativeBrief> | undefined)[]): CreativeBrief {
  return creativeBriefSchema.parse(normalize(...parts));
}

export function sameBrief(a: CreativeBrief, b: CreativeBrief) {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

function authorProse(request: string) {
  return request.replace(/```[\s\S]*?(?:```|$)/g, '□')
    .replace(/`[^`\n]*`|“[^”]*”|「[^」]*」|『[^』]*』|"[^"\n]*"|^\s*>.*$/gm, '□');
}

// Extract directions from a single author turn, excluding code and quoted dialogue.
export function authorBrief(request: string): CreativeBrief {
  const prose = authorProse(request).replace(/^(名字叫做?|片名|剧名|标题)[：:]\s*/gm, '$1 ');
  const intentions: string[] = [], doNotDo: string[] = [];
  for (const sentence of prose.split(/[。！!；;\n]+/)) {
    if (/[？?]/.test(sentence) || /^\s*(?:[^，,：:]{1,12}[：:]|如果|假如)/.test(sentence)) continue;
    let keep = false;
    for (const raw of sentence.split(/[，,]/)) {
      const line = raw.trim().replace(/^(?:@\S+\s+)?(?:请|这次|这一版|这版|我希望|希望|一定要|务必|也|先|但是|但)*/, '').trim();
      if (!line || line.includes('□') || line.length > 500 || /^(?:不要|别)(?:忘掉|取消|清除|忽略)(?:之前|原来|原有)/.test(line)) continue;
      if (/^(?:不要|别(?!人|的|处|墅|离|扭|名|样)|禁止|不能|避免|不许|不加|不配|不用|不花钱(?:生成|制作|买)|不使用|不付费)/.test(line)) {
        // A plan's waiting condition expires when the author chooses to shoot it.
        if (!/^(?:不要|别|不用)(?:先|直接|急着|现在|再|让编剧)?(?:开拍|拍摄|拍|拍出来|开始制作|动笔|写|写稿|写原稿|重写|改稿|保存|派工|邀请成员)(?:了|吧)?$/.test(line)) doNotDo.push(line);
      } else if (/^(?:我想让|想让|让)?(?:男主|女主|主角)|^(?:我想|想|准备|计划)?(?:打磨|讲一个|做一个|写一个).{0,40}(?:故事|小说|青春|剧本)|^(?:叫做|名字叫|剧名|片名|背景设在|设定在|故事发生|每集|一共|分成|计划拍|就做|做成)|^(?:BG|HE|BE)\b|(?:主角|男主|女主).{0,35}(?:记录|日记|相遇|暗恋)|(?:是|改成)\s*(?:BG|HE|BE)\b|^(?:可以是|采用|用).{0,15}(?:写日记|日记体|第一人称)|^(?:大概|先|就)?[一二三四五六七八九十两\d]+集/i.test(line)) {
        intentions.push(line);
      } else if (/^(?:让观众|保留|保持|突出|体现|表现出|想让观众|我想让观众|要让观众)/.test(line) || keep && /^(?:因为|为了|这样)/.test(line)) {
        intentions.push(line);
        keep = true;
      }
    }
  }
  // The composer also calls this on pasted manuscripts. Keep the complete raw
  // request for the director instead of treating an oversized list as a contract.
  const inferred = normalize({ creativeIntent: intentions.join('\n'), doNotDo });
  const fields = creativeBriefSchema.shape;
  return {
    creativeIntent: fields.creativeIntent.safeParse(inferred.creativeIntent).data ?? '',
    doNotDo: fields.doNotDo.safeParse(inferred.doNotDo).data ?? [],
  };
}

// A new instruction about the same effect can supersede an earlier direction.
// A plain timing edit keeps the selected version's brief intact.
export function revisionBrief(previous: CreativeBrief | undefined, current: CreativeBrief, request: string) {
  if (!previous || /(?:^|[。！!，,；;\n])\s*(?:请)?(?:忘掉|取消|清除|忽略)(?:之前|原来|原有)的?(?:要求|限制|禁区|取舍)(?:[。！!，,；;\n]|$)/.test(authorProse(request))) return current;
  return creativeBrief({
    creativeIntent: current.creativeIntent || previous.creativeIntent,
    doNotDo: current.doNotDo.length ? current.doNotDo : previous.doNotDo,
  });
}
