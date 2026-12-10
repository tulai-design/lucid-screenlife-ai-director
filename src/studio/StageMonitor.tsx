import { useEffect, useRef, useState } from 'react';
import Loader from '@/components/kokonutui/loader';
import { STAGE_PATH, STAGE_READY, stageViewport, type DirectorStageApi, type StageFraming } from '../director/stageApi';

interface Props {
  framing: StageFraming;
  picking: boolean;
  onReady(api: DirectorStageApi): void;
  onPick(target: string): void;
}

export default function StageMonitor({ framing, picking, onReady, onPick }: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const monitorRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onPick });
  callbacks.current = { onReady, onPick };
  const [api, setApi] = useState<DirectorStageApi | null>(null);
  const [hovered, setHovered] = useState('');
  const [scale, setScale] = useState(0.25);
  const { width, height } = stageViewport(framing.preset, framing.stageScale);

  const acceptApi = () => {
    const instance = frameRef.current?.contentWindow?.__SIM_DIRECTOR__;
    if (instance) setApi(instance);
  };

  useEffect(() => {
    const ready = (event: MessageEvent) => {
      if (event.origin === location.origin && event.source === frameRef.current?.contentWindow && event.data === STAGE_READY) {
        acceptApi();
      }
    };
    window.addEventListener('message', ready);
    acceptApi();
    return () => window.removeEventListener('message', ready);
  }, []);

  useEffect(() => {
    if (api) callbacks.current.onReady(api);
  }, [api]);

  useEffect(() => {
    const monitor = monitorRef.current;
    if (!monitor) return;
    const observer = new ResizeObserver(([entry]) => {
      const viewport = entry.contentRect;
      setScale(Math.min(viewport.width / width, viewport.height / height));
    });
    observer.observe(monitor);
    return () => observer.disconnect();
  }, [width, height]);

  useEffect(() => {
    const stage = frameRef.current?.contentDocument;
    if (!picking || !api || !stage) return;
    const findTarget = (event: Event) => {
      const node = event.target as Element | null;
      const anchor = node?.closest?.('[data-director-id], [data-director-subid]');
      return anchor?.getAttribute('data-director-subid') || anchor?.getAttribute('data-director-id') || '';
    };
    const move = (event: MouseEvent) => setHovered(findTarget(event));
    const click = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type !== 'click') return;
      const target = findTarget(event);
      if (target) callbacks.current.onPick(target);
    };
    stage.addEventListener('mousemove', move, true);
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu']) stage.addEventListener(type, click, true);
    return () => {
      stage.removeEventListener('mousemove', move, true);
      for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu']) stage.removeEventListener(type, click, true);
    };
  }, [api, picking]);

  return (
    <div className="studio-monitor">
      <div className="studio-monitor-fit" ref={monitorRef}>
        <div className={`studio-screen${picking ? ' is-picking' : ''}`} style={{ width: width * scale, height: height * scale }}>
          <iframe
            ref={frameRef}
            src={STAGE_PATH}
            title="Win7 舞台预览"
            allow="autoplay"
            tabIndex={-1}
            onLoad={acceptApi}
            style={{ width, height, transform: `scale(${scale})`, pointerEvents: picking ? 'auto' : 'none' }}
          />
          {!api && <div className="studio-monitor-loading" role="status"><Loader size="sm" title="正在加载舞台…" subtitle="" className="text-primary" /></div>}
          {picking && <output className="studio-anchor-tip">{hovered || '点选舞台中的元素'}</output>}
        </div>
      </div>
    </div>
  );
}
