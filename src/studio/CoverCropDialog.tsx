import { useEffect, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { Check, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DEFAULT_COVER_CROP, MAX_COVER_ZOOM, coverRect, type CoverCrop } from '../portfolio/publicationArtwork';

const aspect = 16 / 9;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function percentages(width: number, height: number, crop: CoverCrop): Area {
  const rect = coverRect(width, height, crop);
  return { x: 100 * rect.left / width, y: 100 * rect.top / height, width: 100 * rect.width / width, height: 100 * rect.height / height };
}

function cropFromArea(width: number, height: number, area: Area): CoverCrop {
  const fit = coverRect(width, height, DEFAULT_COVER_CROP);
  const zoom = clamp(100 * fit.width / (width * area.width), 1, MAX_COVER_ZOOM);
  const rect = coverRect(width, height, { ...DEFAULT_COVER_CROP, zoom });
  return {
    zoom,
    x: width - rect.width > .01 ? clamp(area.x * width / (100 * (width - rect.width)), 0, 1) : .5,
    y: height - rect.height > .01 ? clamp(area.y * height / (100 * (height - rect.height)), 0, 1) : .5,
  };
}

export default function CoverCropDialog({ url, name, initial, onClose, onApply }: {
  url: string;
  name: string;
  initial: CoverCrop;
  onClose(): void;
  onApply(crop: CoverCrop): void;
}) {
  const [media, setMedia] = useState<{ width: number; height: number }>();
  const [failed, setFailed] = useState(false);
  const [point, setPoint] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(initial.zoom);
  const [seed, setSeed] = useState(initial);
  const [area, setArea] = useState<Area>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    const image = new Image();
    image.src = url;
    void image.decode().then(() => {
      if (current) setMedia({ width: image.naturalWidth, height: image.naturalHeight });
    }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [url]);

  function reset() {
    setSeed(DEFAULT_COVER_CROP);
    setZoom(1);
    setPoint({ x: 0, y: 0 });
    setArea(undefined);
    setRevision(value => value + 1);
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="studio-dialog studio-cover-editor" overlayClassName="studio-cover-editor-overlay">
      <DialogHeader>
        <DialogTitle>裁剪封面</DialogTitle>
        <DialogDescription>{name} · 16:9</DialogDescription>
      </DialogHeader>
      <div className="studio-cover-editor-stage">
        {media ? <Cropper key={revision} image={url} crop={point} zoom={zoom} aspect={aspect} minZoom={1} maxZoom={MAX_COVER_ZOOM}
          initialCroppedAreaPercentages={percentages(media.width, media.height, seed)}
          onCropChange={setPoint} onZoomChange={setZoom} onCropAreaChange={setArea} showGrid keyboardStep={2}
          cropperProps={{ 'aria-label': '封面裁剪区域，用方向键移动图片' }} />
          : <p role="status">{failed ? '无法读取这张图片，请重新选图。' : '正在读取图片…'}</p>}
      </div>
      <div className="studio-cover-editor-controls">
        <label><span>缩放</span><input type="range" min={1} max={MAX_COVER_ZOOM} step={.01} value={zoom} disabled={!media}
          onChange={event => setZoom(Number(event.target.value))} /></label>
        <output>{Math.round(zoom * 100)}%</output>
        <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={!media}><RotateCcw size={14} /> 重置</Button>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}><X size={14} /> 取消</Button>
        <Button type="button" disabled={!media || !area} onClick={() => { if (media && area) onApply(cropFromArea(media.width, media.height, area)); }}>
          <Check size={14} /> 应用裁剪
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
