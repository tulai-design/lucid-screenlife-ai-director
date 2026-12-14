import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Dialogue, Scene, themeStyle } from '../Scene';
import type { CutSample, Timeline } from '../engine/timeline';
import type { Work } from '../work';
import player from '../player.css?inline';
import effects from '../effects/effects.css?inline';

// An isolated viewport keeps vw, vh and media queries independent of the reviewer's screen.
// Only static styles enter srcDoc. All story content goes through React.
const viewport = `<!doctype html><html lang="zh-CN" data-fonts="bundled"><head><meta charset="utf-8"><style>
${player}
${effects}
html { overflow:hidden }
*, *::before, *::after { animation-play-state:paused !important; transition:none !important }
.vn[data-layout=adv] .vn-dialogue { min-height:140px; padding-bottom:24px }
.vn[data-layout=adv] .vn-dialogue p { font-size:25px }
</style></head><body></body></html>`;

type Props = { work: Work; cut: Timeline; sample: CutSample };
function Picture({ work, cut, sample }: Props) {
  const root = useRef<HTMLElement>(null);
  // getAnimations() omits completed CSS effects. Keep them addressable for backwards seeks.
  const animations = useRef(new Set<Animation>());
  const { frame, line, shown, offsetMs, index, expression, shake } = sample;
  const { prompt } = frame;
  const direction = prompt.kind === 'say' ? prompt.direction : undefined;
  const { theme } = work.story.manifest;
  useLayoutEffect(() => {
    const { revealMs } = cut.beats[index];
    const shock = line?.spans.filter(s => s.start < shown && s.cue?.shake).pop();
    for (const effect of root.current!.getAnimations({ subtree: true })) animations.current.add(effect);
    for (const animation of animations.current) {
      if (animation.playState === 'idle') { animations.current.delete(animation); continue; }
      const target = (animation.effect as KeyframeEffect).target as HTMLElement | null;
      const glyph = target?.dataset.glyph;
      const start = glyph !== undefined ? revealMs[Number(glyph)] : target?.dataset.shock && shock ? revealMs[shock.start] : 0;
      animation.currentTime = Math.max(0, offsetMs - start);
    }
  }, [cut, index, offsetMs, line, shown]);
  return <main className="vn" ref={root} style={themeStyle(theme)} data-box={theme?.dialogue} data-skin={direction?.box}
    data-node={frame.node} data-screen={prompt.kind} data-layout={direction?.layout ?? 'adv'}>
    <Scene work={work} frame={frame} previous={cut.beats[index - 1]?.frame} expression={expression} shake={shake} offsetMs={offsetMs} />
    {line && <Dialogue work={work} frame={frame} line={line} shown={shown} />}
  </main>;
}

export function CutPicture({ children, ...props }: Props & { children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState<HTMLElement>();
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      host.current!.style.setProperty('--scale', String(Math.min(width / 1280, height / 720)));
    });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);
  return <div className="cut-picture" ref={host}>
    <iframe title="成片画面" width={1280} height={720} tabIndex={-1} srcDoc={viewport}
      onLoad={event => setBody(event.currentTarget.contentDocument!.body)} />
    {body && createPortal(<Picture key={props.sample.frame.node} {...props} />, body)}
    {children}
  </div>;
}
