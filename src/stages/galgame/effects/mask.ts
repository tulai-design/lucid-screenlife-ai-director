/** Decode once at a bounded resolution. A failed image leaves the caller's crossfade in place. */
export function loadMask(url: string, ready?: () => void) {
  const image = new Image();
  const mask = document.createElement('canvas');
  const ctx = mask.getContext('2d');
  const layer = document.createElement('canvas');
  const painted = layer.getContext('2d');
  let levels: Uint8ClampedArray | undefined;
  let pixels: ImageData | undefined;
  image.onload = () => {
    if (!ctx) return;
    mask.width = 384;
    mask.height = 216;
    ctx.drawImage(image, 0, 0, mask.width, mask.height);
    const { data } = ctx.getImageData(0, 0, mask.width, mask.height);
    levels = new Uint8ClampedArray(mask.width * mask.height);
    for (let i = 0; i < levels.length; i++) {
      levels[i] = .2126 * data[i*4] + .7152 * data[i*4+1] + .0722 * data[i*4+2];
    }
    pixels = ctx.createImageData(mask.width, mask.height);
    ready?.();
  };
  image.src = url;
  return {
    frame(progress: number, old: HTMLCanvasElement) {
      if (!ctx || !painted || !levels || !pixels) return;
      if (layer.width !== old.width || layer.height !== old.height) {
        layer.width = old.width;
        layer.height = old.height;
      }
      const threshold = progress * 287 - 32;
      for (let i = 0; i < levels.length; i++) pixels.data[i*4+3] = (levels[i] - threshold) * 8;
      ctx.putImageData(pixels, 0, 0);
      // Mask the outgoing layer only, preserving new particles and impacts below it.
      painted.globalCompositeOperation = 'copy';
      painted.drawImage(old, 0, 0);
      painted.globalCompositeOperation = 'destination-in';
      painted.drawImage(mask, 0, 0, layer.width, layer.height);
      return layer;
    },
    dispose() { image.onload = null; },
  };
}
