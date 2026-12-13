import { useEffect, useRef, useState } from 'react';
import Loader from '@/components/kokonutui/loader';
import { STAGE_READY, type DirectorStageApi, type StageFraming } from '../director/stageApi';
import { productionManifest, matchesStage, stageBinding, studioStagePath, type ProductionStageId } from '../stages/registry';
import { useStageFit } from '../director/useStageFit';

interface Props {
  stageId: ProductionStageId;
  framing: StageFraming;
  picking: boolean;
  onReady(api: DirectorStageApi): void;
  onPick(target: string): void;
}

export default function StageMonitor({ stageId, framing, picking, onReady, onPick }: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const { surface, frameStyle, iframeStyle } = useStageFit(framing);
  const callbacks = useRef({ onReady, onPick });
  callbacks.current = { onReady, onPick };
  const [api, setApi] = useState<DirectorStageApi | null>(null);
  const [hovered, setHovered] = useState('');
  const [incompatible, setIncompatible] = useState(false);

  const acceptApi = () => {
    const instance = frameRef.current?.contentWindow?.__SIM_DIRECTOR__;
    const valid = instance && matchesStage(instance, stageBinding(stageId));
    setIncompatible(Boolean(instance && !valid));
    setApi(valid ? instance : null);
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
  }, [stageId]);

  useEffect(() => {
    if (api) callbacks.current.onReady(api);
  }, [api]);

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
      <div className="studio-monitor-fit" ref={surface}>
        <div className={`studio-screen${picking ? ' is-picking' : ''}`} style={frameStyle}>
          <iframe
            ref={frameRef}
            src={studioStagePath('preview', stageId)}
            title={`${productionManifest(stageId).shortName} 舞台预览`}
            allow="autoplay"
            tabIndex={-1}
            onLoad={acceptApi}
            style={{ ...iframeStyle, pointerEvents: picking ? 'auto' : 'none' }}
          />
          {incompatible && <div className="studio-monitor-loading" role="alert">预览舞台版本不匹配，请刷新页面</div>}
          {!api && !incompatible && <div className="studio-monitor-loading" role="status"><Loader size="sm" title="正在加载舞台…" subtitle="" className="text-primary" /></div>}
          {picking && <output className="studio-anchor-tip">{hovered || '点选舞台中的元素'}</output>}
        </div>
      </div>
    </div>
  );
}
