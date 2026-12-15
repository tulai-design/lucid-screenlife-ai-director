import type { ProductionStageId } from '../stages/registry.ts';
import { productionStageFor } from '../stages/production.ts';
import { ASSET_ID, bundledAssetType } from '../director/projectAssets.ts';

const storyBase = /^\/stories\/[\w-]+\/$/;
const storyAsset = /^\/stories\/[\w-]+\/(assets\/.+)$/;
export function prepareReplayScript(stageId: ProductionStageId, script: string, baseUrl: string | null, resolveAsset: (id: string, kind: 'image' | 'audio' | 'video') => string) {
  if (baseUrl !== null && !storyBase.test(baseUrl)) throw new Error('剧本的内置素材目录无效');
  const stage = productionStageFor(stageId);
  const { steps, errors } = 'parsePublicationScript' in stage ? stage.parsePublicationScript(script) : stage.parseDirectorScript(script);
  if (errors.length) throw new Error(`第 ${errors[0].line} 行：${errors[0].message}`);
  if (!steps.length) throw new Error('请先添加可以回放的剧本步骤');

  function mediaUrl(value: string, kind: 'image' | 'audio' | 'video') {
    const path = value.trim();
    if (!path) return value;
    if (path.startsWith('asset:') && ASSET_ID.test(path.slice(6))) return resolveAsset(path.slice(6), kind);
    const bundled = storyAsset.exec(path);
    if (bundled && bundledAssetType(`./${bundled[1]}`)) return path;
    const relative = path.startsWith('./') ? path : `./${path}`;
    if (baseUrl && bundledAssetType(relative)) return baseUrl + relative.slice(2);
    if (stage.isBundledMedia(path)) return path;
    throw new Error('请把外部媒体或嵌入图片保存到项目资源库，再在剧本里使用 asset: 引用');
  }

  // Adapters with a publication script emit only performed commands. Win7 preserves its Event annotations.
  const lines = 'parsePublicationScript' in stage || script.trimStart().startsWith('[') ? [] : script.split('\n');
  for (const { step, line } of steps) {
    try {
      stage.visitMedia(step, problem => { throw new Error(problem.message); }, (record, key, ref, kind) => {
        record[key] = mediaUrl(ref, kind);
      });
      lines[line - 1] = JSON.stringify(step);
    } catch (error) {
      throw new Error(`第 ${line} 行：${error instanceof Error ? error.message : '素材引用无效'}`);
    }
  }
  return lines.join('\n');
}
