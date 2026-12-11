import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { ImageCropper } from '@ark-ui/react/image-cropper';
import { connect, machine, type Machine } from '@zag-js/image-cropper';
import { normalizeProps, useMachine } from '@zag-js/react';
import { Minus, Move, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEFAULT_COVER_CROP, MAX_COVER_ZOOM, coverRect, type CoverCrop } from '../portfolio/publicationArtwork';

const aspect = 16 / 9;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface Size { width: number; height: number }

// Ark exposes the current pan offset but has no initial-offset prop. Restore it
// in Zag so loading, resizing, dragging and keyboard input share one transform.
function useCoverCropper(media: Size, initial: CoverCrop) {
  const id = useId();
  const fit = coverRect(media.width, media.height, DEFAULT_COVER_CROP);
  const minimum = Math.max(media.width / fit.width, media.height / fit.height);
  const rect = coverRect(media.width, media.height, initial);
  const actions = machine.implementations!.actions!;
  const clampPan = (viewport: Size, zoom: number, offset: { x: number; y: number }) => {
    const factor = zoom / minimum;
    const maxX = Math.max(0, viewport.width * (factor * media.width / fit.width - 1) / 2);
    const maxY = Math.max(0, viewport.height * (factor * media.height / fit.height - 1) / 2);
    return { x: clamp(offset.x, -maxX, maxX), y: clamp(offset.y, -maxY, maxY) };
  };
  const configured: Machine = {
    ...machine,
    implementations: {
      ...machine.implementations,
      actions: {
        ...actions,
        updatePanOffset(params) {
          const { context, event } = params;
          const start = context.get('pointerStart');
          const origin = context.get('offsetStart');
          if (!start || !origin || !event.point) return;
          context.set('offset', clampPan(context.get('viewportRect'), context.get('zoom'), {
            x: origin.x + event.point.x - start.x,
            y: origin.y + event.point.y - start.y,
          }));
        },
        nudgePan(params) {
          const { context, event } = params;
          const step = event.ctrlKey || event.metaKey ? 50 : event.shiftKey ? 10 : 2;
          const offset = context.get('offset');
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
          const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
          context.set('offset', clampPan(context.get('viewportRect'), context.get('zoom'), { x: offset.x + dx, y: offset.y + dy }));
        },
        updateZoom(params) {
          actions.updateZoom(params);
          params.send({ type: 'CLAMP_COVER_PAN' });
        },
        clampCoverPan({ context }) {
          context.set('offset', clampPan(context.get('viewportRect'), context.get('zoom'), context.get('offset')));
        },
        setCoverPan({ context, event }) {
          context.set('offset', event.offset);
        },
      },
    },
    on: {
      ...machine.on,
      CLAMP_COVER_PAN: { actions: ['clampCoverPan'] },
      SET_COVER_PAN: { actions: ['setCoverPan'] },
    },
  };
  const service = useMachine(configured, {
    id, aspectRatio: aspect, fixedCropArea: true, minWidth: 1, minHeight: 1,
    defaultZoom: minimum * initial.zoom,
    minZoom: minimum, maxZoom: minimum * MAX_COVER_ZOOM, zoomStep: minimum * .05, zoomSensitivity: 1,
    translations: {
      rootLabel: '封面构图',
      rootRoleDescription: '图片裁剪器',
      previewLoading: '正在读取图片',
      previewDescription: ({ zoom }) => `缩放 ${Math.round((zoom ?? minimum) / minimum * 100)}%`,
      selectionLabel: () => '调整封面构图',
      selectionRoleDescription: '裁剪视口',
      selectionInstructions: '拖动图片或用方向键移动图片，滚轮或加减键缩放。',
      selectionValueText: () => '固定 16:9 画幅',
    },
  });
  const cropper = connect(service, normalizeProps);
  const { width, height } = cropper.viewportRect;
  const previousSize = useRef<Size | undefined>(undefined);
  const [appliedSize, setAppliedSize] = useState<Size>();
  useEffect(() => {
    if (!width || !height) return;
    const previous = previousSize.current;
    previousSize.current = { width, height };
    if (previous?.width === width && previous.height === height) return;
    const offset = previous ? {
      x: cropper.offset.x * width / previous.width,
      y: cropper.offset.y * height / previous.height,
    } : {
      x: (media.width / 2 - rect.left - rect.width / 2) * width / rect.width,
      y: (media.height / 2 - rect.top - rect.height / 2) * height / rect.height,
    };
    service.send({ type: 'SET_COVER_PAN', offset });
    queueMicrotask(() => setAppliedSize({ width, height }));
  }, [width, height, cropper.offset, media, rect, service]);
  return { cropper, minimum, ready: appliedSize?.width === width && appliedSize.height === height };
}

export default function CoverCropEditor({ url, media, initial, disabled, onReset, onChange }: {
  url: string;
  media: Size;
  initial: CoverCrop;
  disabled: boolean;
  onReset(): void;
  onChange(crop: CoverCrop): void;
}) {
  const [startingCrop] = useState(initial);
  const [focused, setFocused] = useState(false);
  const { cropper, minimum, ready } = useCoverCropper(media, startingCrop);
  const zoom = clamp(cropper.zoom / minimum, 1, MAX_COVER_ZOOM);
  const imageAspect = media.width / media.height;
  const scaleX = Math.max(1, imageAspect / aspect) / minimum;
  const scaleY = Math.max(1, aspect / imageAspect) / minimum;
  const rect = coverRect(media.width, media.height, { ...DEFAULT_COVER_CROP, zoom });
  const { width, height } = cropper.viewportRect;
  const normalize = (offset: number, room: number) => room > .01 ? clamp(.5 - offset / room, 0, 1) : .5;
  const x = width ? normalize(cropper.offset.x * rect.width / width, media.width - rect.width) : startingCrop.x;
  const y = height ? normalize(cropper.offset.y * rect.height / height, media.height - rect.height) : startingCrop.y;
  const report = useRef(onChange);
  report.current = onChange;
  const initialGeometry = useRef<CoverCrop | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    const previous = initialGeometry.current;
    initialGeometry.current = { zoom, x, y };
    if (previous && (Math.abs(previous.zoom - zoom) > 1e-5 || Math.abs(previous.x - x) > 1e-5 || Math.abs(previous.y - y) > 1e-5)) {
      report.current({ zoom, x, y });
    }
  }, [ready, zoom, x, y]);

  return <ImageCropper.RootProvider value={cropper} className="studio-publication-cover-crop"
    data-active={focused} data-ready={ready} aria-disabled={disabled || undefined}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <ImageCropper.Viewport className="studio-publication-crop-viewport"
      style={{ '--cover-scale-x': scaleX, '--cover-scale-y': scaleY } as CSSProperties}
      onWheelCapture={event => { if (!focused || disabled) event.stopPropagation(); }}
      onPointerDown={event => {
        if (disabled) { event.preventDefault(); event.stopPropagation(); return; }
        if (event.button === 0) event.currentTarget.querySelector<HTMLElement>('[data-part="selection"]')?.focus({ preventScroll: true });
      }}>
      <div aria-hidden="true" className="studio-publication-crop-image-fit">
        <ImageCropper.Image src={url} alt="" className="studio-publication-crop-image" />
      </div>
      <ImageCropper.Selection className="studio-publication-crop-selection" tabIndex={disabled ? -1 : 0}
        onKeyDown={event => { if (disabled) event.preventDefault(); }} />
    </ImageCropper.Viewport>
    <div className="studio-publication-crop-hint"><Move size={13} aria-hidden="true" /> 拖动调整构图</div>
    <div className="studio-publication-crop-toolbar" role="group" aria-label="封面缩放">
      <Button type="button" variant="ghost" size="icon-xs" aria-label="缩小封面" disabled={disabled || zoom <= 1}
        onClick={() => cropper.zoomBy(-minimum * .1)}><Minus /></Button>
      <output aria-label="封面缩放比例">{Math.round(zoom * 100)}%</output>
      <Button type="button" variant="ghost" size="icon-xs" aria-label="放大封面" disabled={disabled || zoom >= MAX_COVER_ZOOM}
        onClick={() => cropper.zoomBy(minimum * .1)}><Plus /></Button>
      <Button type="button" variant="ghost" size="icon-xs" aria-label="重置封面构图" title="重置" disabled={disabled} onClick={onReset}><RotateCcw /></Button>
    </div>
  </ImageCropper.RootProvider>;
}
