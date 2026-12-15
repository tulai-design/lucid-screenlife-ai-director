import { compileStory } from '../engine/compile.ts';
import { compileTimeline } from '../engine/timeline.ts';
import { StoryError } from '../engine/protocol.ts';
import { readProduction } from '../production.ts';
import { bundledUrl } from '../catalog.ts';
import { measure } from '../../../utils/measureAudio.ts';

export async function loadProductionCut(source: string, signal: AbortSignal, partial = false, mode: 'local' | 'replay' = 'local') {
  const { manifest, info, edits, script, steps, errors } = readProduction(source, mode, partial);
  if (!manifest || !info || errors.length) throw new StoryError(errors.map(e => ({ ...e, severity: 'error', file: 'cut.jsonl', code: 'SOURCE' })));
  const url = (id: string) => info.assets[id]?.src ?? bundledUrl(manifest.assets[id].file);
  const used = new Set<string>(Object.keys(info.assets));
  for (const actor of Object.values(info.actors)) for (const image of Object.values(actor.expressions)) used.add(image);
  for (const { step } of steps) {
    if ('asset' in step) used.add(step.asset);
    if (step.op === 'say') {
      if (step.voice) used.add(step.voice);
      if (step.direction?.mask) used.add(step.direction.mask);
      for (const cue of step.direction?.cues ?? []) if (cue.sound) used.add(cue.sound);
    }
  }
  const durations = new Map<string, number>();
  const ids = [...used];
  for (let i = 0; i < ids.length; i += 6) await Promise.all(ids.slice(i, i + 6).map(async key => {
    signal.throwIfAborted();
    const path = url(key), asset = manifest.assets[key];
    if (info.assets[key] && new URL(path, location.origin).origin !== location.origin) throw Error(`素材 ${key} 不属于当前站点`);
    const response = await fetch(path, { signal, mode: 'same-origin', redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith(asset.type + '/')) throw Error(`无法读取 ${key} 的 ${asset.type} 文件`);
    const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
    const sha = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    if (!info.assets[key] && sha !== asset.sha256) throw Error(`内置素材 ${key} 版本不匹配`);
    manifest.assets[key] = { ...asset, sha256: sha };
    if (asset.type === 'audio') durations.set(sha, await measure(path, signal));
    else {
      const image = new Image();
      image.src = path;
      await image.decode().catch(() => { throw Error(`无法解码图片 ${key}`); });
    }
  }));
  signal.throwIfAborted();
  const story = await compileStory(manifest, script);
  const cut = await compileTimeline(story, edits, durations);
  return { work: { story, url }, steps, cut, durations };
}
export type ProductionCut = Awaited<ReturnType<typeof loadProductionCut>>;
