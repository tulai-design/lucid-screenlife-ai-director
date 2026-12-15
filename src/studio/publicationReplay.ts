import type { ProductionStageId } from '../stages/registry.ts';
import { MAX_RENDER_ASSET_BYTES } from '../director/projectAssets.ts';
import { prepareReplayScript } from '../portfolio/replayScript.ts';
import type { ProjectAsset } from './projectStore.ts';

export function publicationReplay(stageId: ProductionStageId, script: string, baseUrl: string | null, assets: ProjectAsset[]) {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  const referenced = new Map<string, ProjectAsset>();
  try {
    prepareReplayScript(stageId, script, baseUrl, (id, kind) => {
      const asset = byId.get(id);
      if (!asset) throw new Error(`找不到本集引用的素材 ${id}`);
      if (!asset.file.type.startsWith(`${kind}/`)) throw new Error(`素材 ${asset.name} 与剧本声明的类型 ${kind} 不符`);
      referenced.set(id, asset);
      return `asset:${id}`;
    });
    const files = [...referenced.values()];
    const bytes = files.reduce((total, asset) => total + asset.file.size, 0);
    if (bytes > MAX_RENDER_ASSET_BYTES) return { error: '单集引用的素材不能超过 96 MiB' };
    return { files };
  } catch (failure) {
    return { error: failure instanceof Error ? failure.message : '无法读取剧本' };
  }
}
