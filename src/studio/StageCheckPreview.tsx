import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, MonitorPlay, Square, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RunningStageCheck } from './useDirectorRuns';

export default function StageCheckPreview({ check }: { check: RunningStageCheck }) {
  const [collapsed, setCollapsed] = useState(false);
  const [stopping, setStopping] = useState(false);
  const { dock, controls, viewport, frame, width, height } = check.surface;
  useLayoutEffect(() => {
    dock.dataset.preview = collapsed ? 'collapsed' : 'expanded';
    dock.setAttribute('aria-label', '试跑小窗');
    viewport.style.aspectRatio = `${width} / ${height}`;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const scale = Math.min(contentRect.width / width, contentRect.height / height);
      frame.style.transform = `scale(${scale})`;
      frame.style.left = `${(contentRect.width - width * scale) / 2}px`;
      frame.style.top = `${(contentRect.height - height * scale) / 2}px`;
    });
    if (!collapsed) observer.observe(viewport);
    return () => {
      observer.disconnect();
      delete dock.dataset.preview;
      dock.removeAttribute('aria-label');
      viewport.style.removeProperty('aspect-ratio');
      frame.style.removeProperty('transform');
      frame.style.removeProperty('left');
      frame.style.removeProperty('top');
    };
  }, [dock, viewport, frame, width, height, collapsed]);

  const toggleLabel = collapsed ? '展开试跑画面' : '收起试跑画面';
  return createPortal(<header className="studio-stage-check-toolbar">
    <MonitorPlay size={16} aria-hidden="true" />
    <div className="studio-stage-check-title" role="status">
      <strong title={check.scene}>{check.scene}</strong>
      <small><VolumeX size={12} aria-hidden="true" />{check.realtime ? '实时试跑' : '快速试跑'} · 静音</small>
    </div>
    <Button variant="ghost" size="icon-sm" title={toggleLabel} aria-label={toggleLabel} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>
      {collapsed ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
    </Button>
    <Button variant="ghost" size="xs" title="停止试跑" disabled={stopping} onClick={() => { setStopping(true); check.stop(); }}>
      <Square size={12} aria-hidden="true" /> 停止试跑
    </Button>
  </header>, controls);
}
