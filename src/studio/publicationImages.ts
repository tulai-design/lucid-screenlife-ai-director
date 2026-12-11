import { bundledAssetType } from '../director/projectAssets';
import { resolveStoryAssetUrl } from '../director/storyLoader';
import type { PublicationImage } from '../portfolio/publication';
import { PUBLISH_LIMITS } from '../portfolio/publication';
import { coverRect, type CoverCrop } from '../portfolio/publicationArtwork';
import type { ProjectAsset, StudioProject } from './projectStore';

export interface ArtworkSource { ref: string; name: string; file?: Blob; url?: string }

export function publicationImages(project: StudioProject, assets: ProjectAsset[]): ArtworkSource[] {
  return [
    ...assets.filter(asset => asset.type.startsWith('image/')).map(asset => ({ ref: `asset:${asset.id}`, name: asset.name, file: asset.file })),
    ...project.bundledAssets.flatMap(ref => bundledAssetType(ref)?.startsWith('image/') && project.baseUrl ?
      [{ ref, name: ref.split('/').pop() ?? ref, url: resolveStoryAssetUrl(ref, project.baseUrl) }] : []),
  ];
}

export async function encodePublicationImage(source: ArtworkSource, crop?: CoverCrop): Promise<PublicationImage> {
  const local = source.file && URL.createObjectURL(source.file);
  try {
    const image = new Image();
    image.src = local || source.url || '';
    await image.decode().catch(() => { throw new Error(`无法读取图片「${source.name}」`); });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const rect = crop ? coverRect(width, height, crop) : { left: 0, top: 0, width, height };
    const scale = Math.min(1, 1600 / rect.width, 1200 / rect.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rect.width * scale));
    canvas.height = Math.max(1, Math.round(rect.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法处理发布图片');
    context.drawImage(image, rect.left, rect.top, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/webp', 0.9);
    const match = /^data:(image\/(?:webp|png));base64,(.+)$/.exec(url);
    if (!match || match[2].length > Math.ceil(PUBLISH_LIMITS.coverBytes / 3) * 4) throw new Error('图片处理结果超过 4 MiB，请选择尺寸较小的图片');
    return { type: match[1] as PublicationImage['type'], base64: match[2] };
  } finally {
    if (local) URL.revokeObjectURL(local);
  }
}
