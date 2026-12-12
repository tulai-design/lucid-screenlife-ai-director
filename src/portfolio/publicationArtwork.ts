import { ASSET_ID, bundledAssetType } from '../director/projectAssets.ts';

export interface CoverCrop {
  zoom: number;
  x: number;
  y: number;
}

export const DEFAULT_COVER_CROP = { zoom: 1, x: 0.5, y: 0.5 } as const satisfies CoverCrop;
export const MAX_COVER_ZOOM = 3;
export const PUBLICATION_TITLE_FONTS = { sans: '黑体', serif: '宋体', mono: '等宽' } as const;
export type PublicationTitleFont = keyof typeof PUBLICATION_TITLE_FONTS;

export function isPublicationTitleFont(value: unknown): value is PublicationTitleFont {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PUBLICATION_TITLE_FONTS, value);
}

export interface PublicationArtwork {
  cover?: { ref: string; crop: CoverCrop } | null;
  titleImage?: string | null;
  titleFont?: PublicationTitleFont;
}

export function isArtworkRef(value: unknown): value is string {
  return typeof value === 'string' &&
    (value.startsWith('asset:') ? ASSET_ID.test(value.slice(6)) : Boolean(bundledAssetType(value)?.startsWith('image/')));
}

export function isCoverCrop(value: unknown): value is CoverCrop {
  const crop = value as Partial<CoverCrop> | null;
  const inRange = (number: unknown, min: number, max: number) => typeof number === 'number' && number >= min && number <= max;
  return Boolean(crop && inRange(crop.zoom, 1, MAX_COVER_ZOOM) && inRange(crop.x, 0, 1) && inRange(crop.y, 0, 1));
}

export function coverRect(imageWidth: number, imageHeight: number, { x, y, zoom }: CoverCrop) {
  const aspect = 16 / 9;
  const width = Math.min(imageWidth, imageHeight * aspect) / zoom;
  const height = width / aspect;
  return { left: (imageWidth - width) * x, top: (imageHeight - height) * y, width, height };
}
