import { useLayoutEffect, useRef, useState } from 'react';
import { stageViewport, type StageFraming } from './stageApi';

// Keep the simulator's layout viewport stable. Only the outer frame follows
// the space left by the player controls or the studio's preview grid.
export function useStageFit(framing: StageFraming) {
  const surface = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!surface.current) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setSize({ width: contentRect.width, height: contentRect.height });
    });
    observer.observe(surface.current);
    return () => observer.disconnect();
  }, []);

  const { width, height } = stageViewport(framing.preset, framing.stageScale);
  const scale = Math.min(size.width / width, size.height / height);
  return {
    surface,
    orientation: width === height ? 'square' : width > height ? 'landscape' : 'portrait',
    frameStyle: { width: width * scale, height: height * scale },
    iframeStyle: { width, height, transform: `scale(${scale})` },
  };
}
