import type { Direction } from './protocol.ts';

export const normalGlyphMs = 47;

type Cue = NonNullable<Direction['cues']>[number];
export function typeset(text: string, direction?: Direction) {
  const spans: { start: number; chars: string[]; cue?: Cue }[] = [];
  const draft = Array.from(direction?.draft ?? '');
  const pauses: number[] = draft.flatMap(() => [0,0]);
  const rates: number[] = draft.map(() => 1).concat(draft.map(() => .55));
  if (draft.length) pauses[draft.length] = 530;
  function append(value: string, cue?: Cue) {
    if (!value) return;
    const chars = Array.from(value);
    spans.push({ start: pauses.length, chars, cue });
    chars.forEach((_, index) => {
      pauses.push(index === 0 ? cue?.pause ?? 0 : 0);
      rates.push(cue?.speed === 'instant' ? 0 : cue?.speed === 'fast' ? .36 : cue?.speed === 'slow' ? 2.6 : 1);
    });
  }
  let offset = 0;
  for (const cue of direction?.cues ?? []) {
    const start = text.indexOf(cue.phrase, offset);
    if (start < 0) continue;
    append(text.slice(offset, start)); append(cue.phrase, cue); offset = start + cue.phrase.length;
  }
  append(text.slice(offset));
  return { spans, pauses, rates, draft, lettering: direction?.lettering };
}

export function cueState(line: ReturnType<typeof typeset> | undefined, shown: number) {
  const fired = line?.spans.filter(span => span.start < shown && span.cue) ?? [];
  const expression = fired.filter(span => span.cue?.expression).pop()?.cue?.expression;
  const shake = fired.filter(span => span.cue?.shake).length;
  return { expression, shake };
}
