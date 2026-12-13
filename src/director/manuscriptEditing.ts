import { z } from 'zod';
import { manuscriptBodySchema } from './artifactProtocol.ts';
import { artifactFailure } from './artifactValidation.ts';
import { sceneIdSchema, beatIdSchema } from './productionContract.ts';

type Body = z.infer<typeof manuscriptBodySchema>;
const sceneFields = ['title', 'timeAnchor', 'objective', 'hook'] as const;
const beatFields = ['screenAction', 'windowIntent', 'emotion', 'subtext', 'pacing', 'dialogue', 'triggers'] as const;
export const manuscriptEditsSchema = z.strictObject({
  edits: z.array(z.strictObject({
    sceneId: sceneIdSchema.optional(), beatId: beatIdSchema.optional(),
    field: z.enum(['markdown', ...sceneFields, ...beatFields]),
    index: z.number().int().nonnegative().optional().describe('仅 dialogue 和 triggers 使用，从 0 开始。'),
    before: z.string().min(1).max(6000).describe('原字段内唯一的待替换片段，逐字复制。'),
    after: z.string().max(6000),
  })).min(1).max(100),
});

export function ordinalNumber(text: string) {
  if (/^\d+$/.test(text)) return Number(text);
  const digit = (value: string) => '零一二三四五六七八九'.indexOf(value.replace('两', '二'));
  const [tens, ones] = text.split('十');
  return ones === undefined ? digit(tens) : (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0);
}

// Only the addressed text is mutable. The title of the work, structure, IDs,
// speakers, delivery types and all untouched strings come from the saved body.
export function editManuscript(source: Body, raw: unknown, request: string, scope?: readonly string[]): Body {
  const { edits } = manuscriptEditsSchema.parse(raw);
  const next = structuredClone(source);
  const addresses = new Set<string>();
  const scene = /第\s*([一二三四五六七八九十两零\d]+)\s*场|Scene\s*(\d+)/i.exec(request);
  const beat = /第\s*([一二三四五六七八九十两零\d]+)\s*拍|Beat\s*(\d+)/i.exec(request);
  const moreThanOne = /(?:全[稿篇部剧文]|所有|每[场个一]|各处|通篇|统一|多处|整[体部]|一并|都改|都换)/.test(
    request.replace(/(?:其他|其余|别的|剩下的)[^，。；\n]*(?:不改|别改|不变|别动|保留)/g, ''));
  // When the author quotes a line, or names a unique item to replace, do not
  // accept a valid-looking patch to a different beat.
  const mentions = [...request.matchAll(/[“「"]([^”」"]{2,100})[”」"]|(?:把|将|没有|不用|不要)([^，。；\n]{2,30}?)(?:这件事|改成|换成|改为|换为|替换为)/g)]
    .map(match => (match[1] ?? match[2]).trim());
  const pinned = new Set<string>();
  if (!moreThanOne && !scene && !beat) for (const term of mentions) {
    const matches = source.scenes.flatMap(item => item.beats.filter(row =>
      [row.windowIntent, row.screenAction, row.emotion, row.pacing, row.subtext, ...row.triggers, ...row.dialogue.map(line => line.text)]
        .some(value => value.includes(term))).map(row => `${item.id}/${row.id}`));
    if (matches.length === 1) pinned.add(matches[0]);
  }
  const scenes = new Set<string>(), beats = new Set<string>();
  const fail = (message: string, index: number): never => artifactFailure('INVALID_CONTRACT', message, ['edits', index]);
  edits.forEach(({ sceneId, beatId, field, index, before, after }, position) => {
    function replace(original: string) {
      if (original.indexOf(before) < 0 || original.indexOf(before) !== original.lastIndexOf(before) || before === after) {
        fail('请逐字提供该字段内唯一的待修改原文，且修改前后不能相同。', position);
      }
      return original.replace(before, () => after);
    }
    const key = JSON.stringify([sceneId, beatId, field, index]);
    if (addresses.has(key)) fail('同一字段的改动请合并为一次替换。', position);
    addresses.add(key);
    if (field === 'markdown') {
      if (sceneId || beatId || index !== undefined || !next.markdown) return fail('仅未分场原文可以改 markdown。', position);
      if (!moreThanOne && before.includes('\n\n')) fail('局部修改请只替换相关段落中的原句。', position);
      next.markdown = replace(next.markdown);
      return;
    }
    const target = next.scenes.find(item => item.id === sceneId);
    if (!target || scope?.length && !scope.includes(target.id) || scene && Number(target.id.slice(6)) !== ordinalNumber(scene[1] ?? scene[2])) return fail('改动不在指定场次内。', position);
    scenes.add(target.id);
    if (field !== 'dialogue' && field !== 'triggers' && index !== undefined) fail('此字段不接受 index。', position);
    if (field === 'title' || field === 'timeAnchor' || field === 'hook' || field === 'objective') {
      if (beatId || beat || !moreThanOne && !/场名|标题|时间|钩子|场末|目标|结尾|悬念|场景|场次|第.{1,4}场/.test(request)) return fail('本次只修改节拍，保留场次信息。', position);
      target[field] = replace(target[field]);
      return;
    }
    const row = target.beats.find(item => item.id === beatId);
    if (!row || beat && Number(row.id.slice(5)) !== ordinalNumber(beat[1] ?? beat[2])) return fail('请使用原稿中指定的 Beat 编号。', position);
    const location = `${target.id}/${row.id}`;
    if (pinned.size === 1 && !pinned.has(location)) return fail('修改位置与作者指出的原文不符。', position);
    beats.add(location);
    if (field === 'dialogue' || field === 'triggers') {
      if (index === undefined || index >= row[field].length) return fail('请提供有效的原文索引，从 0 开始。', position);
      if (field === 'dialogue') row.dialogue[index].text = replace(row.dialogue[index].text);
      else row.triggers[index] = replace(row.triggers[index]);
    } else row[field] = replace(row[field]);
  });
  if (scenes.size > 1 && (scene || !moreThanOne) || beats.size > 1 && !moreThanOne && (!scene || beat)) fail('局部修改超出作者指定范围，请保留其余场次与节拍。', 0);
  return manuscriptBodySchema.parse(next);
}
