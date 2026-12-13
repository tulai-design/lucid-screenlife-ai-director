import { compileStory } from './engine/compile.ts';
import { manifestSchema, type Story } from './engine/protocol.ts';

export interface Work { story: Story; reel?: Story; reelError?: string; url: (id: string) => string }

export async function loadWork(directory: string, signal: AbortSignal): Promise<Work> {
  const read = async (file: string) => {
    const response = await fetch(`${directory}/${file}`, { signal, cache: 'no-cache' });
    if (!response.ok) throw new Error(`未能加载 ${file}`);
    return response;
  };
  const manifest = manifestSchema.parse(await (await read('manifest.json')).json());
  const story = await compileStory(manifest, await (await read(manifest.script)).text());
  const url = (key: string) => {
    const asset = manifest.assets[key];
    return `${directory}/${asset.file}?v=${asset.sha256.slice(0, 12)}`;
  };
  if (!manifest.reel) return { story, url };
  const { afterEnding, reel, ...shared } = manifest;
  try {
    const bonus = await compileStory({ ...shared, ...reel, showcase: true }, await (await read(reel.script)).text());
    return { story, url, reel: bonus };
  } catch (error) {
    if (signal.aborted) throw error;
    return { story, url, reelError: `番外暂不可用。${(error as Error).message}` };
  }
}
