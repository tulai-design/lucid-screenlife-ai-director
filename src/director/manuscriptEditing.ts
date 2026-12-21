import { z } from 'zod';
import { artifactRefSchema, manuscriptBodySchema } from './artifactProtocol.ts';
import type { EditorialNote } from './agentProtocol.ts';
import { artifactFailure } from './artifactValidation.ts';
import { sceneIdSchema, beatIdSchema } from './productionContract.ts';

type Body = z.infer<typeof manuscriptBodySchema>;
const sceneFields = ['title', 'timeAnchor', 'objective', 'hook'] as const;
const beatFields = ['screenAction', 'visualIntent', 'emotion', 'subtext', 'pacing', 'dialogue', 'triggers'] as const;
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

export const selectedNotesSchema = z.array(z.strictObject({
  number: z.number().int().positive(), artifact: artifactRefSchema, quotes: z.array(z.string().min(1).max(6000)).min(1).max(100),
  reason: z.string().trim().min(1).max(6000), suggestion: z.string().trim().min(1).max(6000).optional(),
})).min(1).max(100);

export const limitsEditsToQuotes = (request: string) =>
  /(?:只|仅)(?:要|需|用)?(?:按|照|用|采纳|根据|参考|改)|(?:其他|其余|别的|剩下的).{0,8}(?:别|不)/.test(request);

export function notesForWriter(notes: EditorialNote[] | undefined, request?: string) {
  if (!notes?.length) return;
  const guide = request && limitsEditsToQuotes(request)
    ? '只改所选意见引文所在的句子，每条至少改一处。'
    : '作者指定的审稿意见，仅作修改参考。';
  return guide + '\n' +
    JSON.stringify(notes.map(({ number, quotes, reason, suggestion }) => ({ number, quotes, reason, suggestion })));
}

// When an author explicitly restricts a prose edit to chosen notes, a unique
// excerpt elsewhere in the manuscript is not a valid edit target. Compare the
// changed span, not just the surrounding text the model happened to quote.
function checkNoteEdits(text: string, edits: { start: number; end: number; text: string }[], notes: EditorialNote[]) {
  const ranges = notes.map(note => note.quotes.map(quote => {
    const offset = text.indexOf(quote);
    if (offset < 0 || offset !== text.lastIndexOf(quote)) {
      artifactFailure('STALE_ARTIFACT', `审稿第${note.number}条已无法在该版本唯一定位。`);
    }
    const boundary = /[。！？!?；;\r\n]/;
    let start = offset, end = offset + quote.length;
    while (start > 0 && !boundary.test(text[start - 1])) start--;
    while (end < text.length && !boundary.test(text[end - 1])) end++;
    return { start, end };
  }));
  const matched = new Set<number>();
  edits.forEach(({ start, end, text: after }, index) => {
    let left = 0, right = after.length;
    while (start < end && left < right && text[start] === after[left]) { start++; left++; }
    while (start < end && left < right && text[end - 1] === after[right - 1]) { end--; right--; }
    let inside = false;
    ranges.forEach((quotes, n) => {
      if (quotes.some(range => start >= range.start && end <= range.end)) {
        matched.add(n);
        inside = true;
      }
    });
    if (!inside) artifactFailure('INVALID_CONTRACT', '修改超出了所选意见引用的句子，原稿未改动。', ['edits', index]);
  });
  const missed = notes.find((_, index) => !matched.has(index));
  if (missed) artifactFailure('INVALID_CONTRACT', `修改没有涉及审稿第${missed.number}条引用的句子，原稿未改动。`);
}

// Only the addressed text is mutable. The title of the work, structure, IDs,
// speakers, delivery types and all untouched strings come from the saved body.
export function editManuscript(source: Body, raw: unknown, request: string, scope?: readonly string[], notes?: EditorialNote[]): Body {
  const { edits } = manuscriptEditsSchema.parse(raw);
  const next = structuredClone(source);
  const addresses = new Set<string>();
  const replacements: { start: number; end: number; text: string }[] = [];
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
      [row.visualIntent, row.screenAction, row.emotion, row.pacing, row.subtext, ...row.triggers, ...row.dialogue.map(line => line.text)]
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
    if (field === 'markdown') {
      if (sceneId || beatId || index !== undefined || !source.markdown) return fail('仅未分场原文可以改 markdown。', position);
      if (!moreThanOne && /\r?\n[ \t]*\r?\n/.test(before)) fail('局部修改请只替换相关段落中的原句。', position);
      // Locate every excerpt in the same immutable draft. An earlier edit must
      // never create a new match or remove an ambiguity for a later one.
      const start = source.markdown.indexOf(before);
      const end = start + before.length;
      if (start < 0 || start !== source.markdown.lastIndexOf(before) || before === after) {
        fail('请逐字提供正文内唯一的待修改原文，且修改前后不能相同。', position);
      }
      if (replacements.some(item => start < item.end && item.start < end)) fail('同一段原文不能重复或交叉修改。', position);
      replacements.push({ start, end, text: after });
      return;
    }
    const key = JSON.stringify([sceneId, beatId, field, index]);
    if (addresses.has(key)) fail('同一字段的改动请合并为一次替换。', position);
    addresses.add(key);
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
  if (next.markdown && replacements.length) {
    if (notes?.length && limitsEditsToQuotes(request)) {
      checkNoteEdits(next.markdown, replacements, notes);
    }
    for (const { start, end, text } of replacements.sort((a, b) => b.start - a.start)) {
      next.markdown = next.markdown.slice(0, start) + text + next.markdown.slice(end);
    }
    if (!next.markdown.trim() || next.markdown === source.markdown) fail('修改后正文为空或没有变化。', 0);
  }
  if (scenes.size > 1 && (scene || !moreThanOne) || beats.size > 1 && !moreThanOne && (!scene || beat)) fail('局部修改超出作者指定范围，请保留其余场次与节拍。', 0);
  return manuscriptBodySchema.parse(next);
}
