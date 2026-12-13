import type { Direction } from './protocol.ts';

export const normalGlyphMs = 47;
export const keyIntervalMs = 65;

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

type Line = ReturnType<typeof typeset>;

export function revealTimes(line: Line, speed = normalGlyphMs) {
  let elapsed = 0;
  return line.rates.map((rate, i) => {
    elapsed += rate * speed + line.pauses[i];
    return Math.round(elapsed);
  });
}

/** Use the actual reveal clock, including inline pauses. Erasures and instant spans are silent. */
export function typingCues(line: Line, times: number[]) {
  const keys: { index: number; atMs: number }[] = [];
  let last = -Infinity;
  function add(char: string, index: number) {
    const atMs = times[index];
    if (!line.rates[index] || atMs - last < keyIntervalMs || !/[\p{L}\p{N}]/u.test(char)) return;
    keys.push({ index, atMs });
    last = atMs;
  }
  line.draft.forEach(add);
  for (const span of line.spans) span.chars.forEach((char, i) => add(char, span.start + i));
  return keys;
}

export function cueState(line: ReturnType<typeof typeset> | undefined, shown: number) {
  const fired = line?.spans.filter(span => span.start < shown && span.cue) ?? [];
  const expression = fired.filter(span => span.cue?.expression).pop()?.cue?.expression;
  const shake = fired.filter(span => span.cue?.shake).length;
  return { expression, shake };
}
