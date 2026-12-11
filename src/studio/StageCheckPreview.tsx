import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, GripVertical, Square, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RunningStageCheck } from './useDirectorRuns';

export default function StageCheckPreview({ check }: { check: RunningStageCheck }) {
  const [collapsed, setCollapsed] = useState(false);
  const [stopping, setStopping] = useState(false);
  const { dock, controls, viewport, frame, width, height } = check.surface;
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const position = useRef<{ x: number; y: number } | null>(null);
  const place = (x: number, y: number) => {
    const margin = 8;
    const bounds = dock.getBoundingClientRect();
    x = Math.max(margin, Math.min(x, document.documentElement.clientWidth - bounds.width - margin));
    y = Math.max(margin, Math.min(y, document.documentElement.clientHeight - bounds.height - margin));
    position.current = { x, y };
    Object.assign(dock.style, { inset: 'auto', left: `${x}px`, top: `${y}px` });
  };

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

  useLayoutEffect(() => {
    const fit = () => {
      if (position.current) place(position.current.x, position.current.y);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [dock, collapsed]);

  const toggleLabel = collapsed ? '展开试跑画面' : '收起试跑画面';
  return createPortal(<header className="studio-stage-check-toolbar">
    <Button type="button" variant="ghost" size="icon-sm" className="studio-stage-check-grip"
      title="拖动试跑小窗（也可用方向键）" aria-label="移动试跑小窗"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        const bounds = dock.getBoundingClientRect();
        drag.current = { pointerId: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const offset = drag.current;
        if (offset?.pointerId === event.pointerId) place(event.clientX - offset.x, event.clientY - offset.y);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!direction) return;
        event.preventDefault();
        const { left, top } = dock.getBoundingClientRect();
        place(left + direction[0] * 24, top + direction[1] * 24);
      }}>
      <GripVertical aria-hidden="true" />
    </Button>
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
