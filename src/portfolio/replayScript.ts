import { parseDirectorScript } from '../director/parser.ts';
import { ASSET_ID, bundledAssetType, SCRIPT_MEDIA_FIELDS } from '../director/projectAssets.ts';

const mediaFields = new Set<string>(SCRIPT_MEDIA_FIELDS);
const storyBase = /^\/stories\/[\w-]+\/$/;
const storyAsset = /^\/stories\/[\w-]+\/(assets\/.+)$/;
const wallpaper = /^\/wallpapers\/[\w-]+\.(?:jpe?g|png|webp)$/i;

export function prepareReplayScript(script: string, baseUrl: string | null, resolveAsset: (id: string) => string) {
  if (baseUrl !== null && !storyBase.test(baseUrl)) throw new Error('剧本的内置素材目录无效');
  const { steps, errors } = parseDirectorScript(script);
  if (errors.length) throw new Error(`第 ${errors[0].line} 行：${errors[0].message}`);
  if (!steps.length) throw new Error('请先添加可以回放的剧本步骤');

  function mediaUrl(value: string) {
    const path = value.trim();
    if (!path) return value;
    if (path.startsWith('asset:') && ASSET_ID.test(path.slice(6))) return resolveAsset(path.slice(6));
    const bundled = storyAsset.exec(path);
    if (bundled && bundledAssetType(`./${bundled[1]}`)) return path;
    const relative = path.startsWith('./') ? path : `./${path}`;
    if (baseUrl && bundledAssetType(relative)) return baseUrl + relative.slice(2);
    if (wallpaper.test(path)) return path;
    throw new Error('请把外部媒体或嵌入图片保存到项目资源库，再在剧本里使用 asset: 引用');
  }

  const lines = script.trimStart().startsWith('[') ? Array<string>(steps.length).fill('') : script.split('\n');
  for (const { step, line } of steps) {
    try {
      // Walk decoded properties so escaped keys, nested payloads and JSON array scripts use the same rules.
      lines[line - 1] = JSON.stringify(step, (field, value: unknown) =>
        mediaFields.has(field) && typeof value === 'string' ? mediaUrl(value) : value);
    } catch (error) {
      throw new Error(`第 ${line} 行：${error instanceof Error ? error.message : '素材引用无效'}`);
    }
  }
  return lines.join('\n');
}
