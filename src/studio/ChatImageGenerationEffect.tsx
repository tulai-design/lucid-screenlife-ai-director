import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ImageGeneration, type ImageGenerationHandle } from 'img-fx';

let webglSupported: boolean | undefined;
function canRenderEffect() {
  if (webglSupported !== undefined) return webglSupported;
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    webglSupported = Boolean(context);
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { webglSupported = false; }
  return webglSupported;
}

class EffectBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

function Mosaic({ src, onRevealed }: { src?: string; onRevealed(): void }) {
  const effect = useRef<ImageGenerationHandle>(null);
  const images = useMemo(() => src ? [src] : [], [src]);

  useEffect(() => {
    if (!src) return;
    const frame = requestAnimationFrame(() => effect.current?.triggerReveal({ hold: 'manual' }));
    const fallback = window.setTimeout(onRevealed, 3600);
    return () => { cancelAnimationFrame(frame); clearTimeout(fallback); };
  }, [src, onRevealed]);

  return <ImageGeneration ref={effect} preset="pixels-organic" theme="dark" images={images} borderRadius={8}
    className="studio-chat-image-fx" aria-hidden="true" onCycle={event => { if (event.phase === 'visible') onRevealed(); }}>
    <div className="studio-chat-image-fx-surface" />
  </ImageGeneration>;
}

export default function ChatImageGenerationEffect(props: { src?: string; onRevealed(): void }) {
  return canRenderEffect() ? <EffectBoundary><Mosaic {...props} /></EffectBoundary> : null;
}
