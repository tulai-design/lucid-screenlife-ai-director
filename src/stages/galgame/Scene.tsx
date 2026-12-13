import { useState, type CSSProperties } from 'react';
import type { Frame } from './engine/run';
import type { Direction, Manifest } from './engine/protocol';
import type { Work } from './work';
import { Surface } from './effects/Surface';
import { pose } from './effects/pose';

export function themeStyle(theme: Manifest['theme']) {
  if (!theme) return {};
  return { '--gold': theme.accent, '--paper': theme.paper, '--ink': theme.ink,
    '--corner': theme.corners === 'soft' ? '19px' : '3px',
    '--story': theme.font === 'sans' ? 'var(--font-ui)' : 'var(--serif)' } as CSSProperties;
}
function Layer({ asset, work, slot, dim }: { asset: string; work: Work; slot?: string; dim?: boolean }) {
  const [failed, setFailed] = useState(false);
  const className = slot ? `vn-actor vn-${slot}` : 'vn-bg';
  if (failed) return <span className={`${className} vn-missing`}>图片暂不可用 · {asset}</span>;
  return <img alt="" draggable={false} className={className} data-dim={dim} src={work.url(asset)} onError={() => setFailed(true)} />;
}
export { effectsOf } from './effects/catalog';

const signs = { exclaim: '!', question: '?', sweat: '💧', angry: '💢', heart: '♥', silence: '…', idea: '💡', music: '♫', sleep: 'Z zz', steam: '💨', blush: '' };
interface SceneProps {
  work: Work; frame: Frame; mini?: boolean; title?: boolean; previous?: Frame;
  expression?: string; paused?: boolean; snap?: boolean; reduced?: boolean; shake?: number;
}
export function Scene({ work, frame, mini, title, previous, expression, paused = false, snap = false, reduced = false, shake }: SceneProps) {
  const { world, prompt } = frame;
  const d = !title && prompt.kind === 'say' ? prompt.direction : undefined;
  const speaker = prompt.kind === 'say' ? prompt.speaker : undefined;
  const target = d?.target ?? speaker ?? Object.values(world.actors)[0]?.actor;
  const face = mini ? d?.cues?.filter(cue => cue.expression).pop()?.expression : expression;
  return <span className={mini ? 'vn-mini' : 'vn-scene'} aria-hidden="true" data-shock={!snap && shake ? (shake % 2 ? 'a' : 'b') : undefined} data-effect={d?.effect} data-atmosphere={d?.atmosphere}
    data-camera={d?.camera} data-transition={d?.transition} data-impact={d?.impact} data-particle={d?.particle}>
    <span className="vn-camera">
      {world.background && <Layer work={work} key={world.background} asset={world.background} />}
      {!mini && !d?.particle && work.story.manifest.weather === 'rain' && <span className="vn-rain" />}
      {Object.entries(world.actors).map(([slot, actor]) => {
        if (!actor) return null;
        const active = actor.actor === target;
        const wide = pose(slot, false, prompt.kind === 'say');
        const narrow = pose(slot, true, prompt.kind === 'say');
        const anchor = { '--wide-x': `${wide.x*100}%`, '--wide-y': `${wide.y*100}%`, '--wide-h': `${wide.height*100}%`,
          '--narrow-x': `${narrow.x*100}%`, '--narrow-y': `${narrow.y*100}%`, '--narrow-h': `${narrow.height*100}%` } as CSSProperties;
        const asset = active && face ? work.story.manifest.actors[actor.actor].expressions[face] ?? actor.image : actor.image;
        return <span className="vn-performer" key={actor.actor} style={anchor} data-move={active ? d?.movement : undefined}
          data-material={active ? d?.material : undefined} data-speaking={actor.actor === speaker && !title}>
          <Layer work={work} key={asset} slot={slot} asset={asset} dim={!!speaker && actor.actor !== speaker} />
          {!mini && active && d?.material === 'afterimage' && <span className="vn-trail"><Layer work={work} asset={asset} slot={slot} /></span>}
          {!mini && active && d?.emote && <span className="vn-emote" data-sign={d.emote}>{signs[d.emote]}</span>}
        </span>;
      })}
    </span>
    {!mini && <><span className="vn-light" /><span className="vn-impact" />
      {title && <span className="vn-particles">{Array.from({ length: 38 }, (_, i) =>
        <i key={i} style={{ left: `${i * 29 % 99}%`, top: `${i * 47 % 95}%`, animationDelay: `${-i * .63}s`,
          animationDuration: `${5 + i % 7}s`, width: 2 + i % 5 }} />)}</span>}
      {!title && <Surface expression={expression} work={work} frame={frame} previous={previous} paused={paused} snap={snap} reduced={reduced} />}
    </>}
  </span>;
}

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
export function Line({ line, shown }: { line: ReturnType<typeof typeset>; shown: number }) {
  const { draft, lettering } = line;
  if (shown < draft.length*2) return <span aria-hidden="true" className="vn-draft">{draft.slice(0,Math.min(shown,draft.length*2-shown)).join('')}</span>;
  return <span aria-hidden="true" data-lettering={lettering}>{line.spans.map(({ start, chars, cue }) => {
    const count = Math.max(0, shown - start);
    const animate = lettering || cue?.style === 'wave' || cue?.style === 'bounce';
    const content = animate ? chars.map((char, i) => <span className="vn-glyph" key={i} data-visible={i < count}
      style={{ '--phase': `${-i * .12}s` } as CSSProperties}>{char}</span>) :
      <>{chars.slice(0,count).join('')}{count < chars.length && <span style={{ visibility: 'hidden' }}>{chars.slice(count).join('')}</span>}</>;
    return <span key={start} data-mark={cue?.style} data-pending={!count}>
      {cue?.ruby ? <ruby>{content}<rt>{cue.ruby}</rt></ruby> : content}
    </span>;
  })}</span>;
}
