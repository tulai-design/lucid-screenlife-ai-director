import type { StageProgress } from '../director/stageApi';
import { productionStageFor, type ParsedDirectorStep } from '../stages/production';
import type { ProductionStageId } from '../stages/registry';
import type { ProjectAsset } from './projectStore';

export const clock = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${(Math.floor(ms % 60000 / 10) / 100).toFixed(2).padStart(5, '0')}`;

export function stepSummary(step: ParsedDirectorStep['step']) {
  if ('text' in step && typeof step.text === 'string') return step.text;
  if ('target' in step && typeof step.target === 'string') return step.target;
  if ('appId' in step) return step.appId;
  if ('ms' in step && typeof step.ms === 'number') return `${step.ms} ms`;
  if ('src' in step) return step.src;
  if ('asset' in step && typeof step.asset === 'string') return step.asset;
  if ('actor' in step && typeof step.actor === 'string') return step.actor;
  if ('title' in step && typeof step.title === 'string') return step.title;
  return '';
}

export function shotCue(stageId: ProductionStageId, script: string, line: number) {
  if (!line) return;
  const stage = productionStageFor(stageId);
  if ('describeCue' in stage) return stage.describeCue(script, line);
  const step = stage.parseDirectorScript(script).steps.find(item => item.line === line);
  if (step) return [`第 ${line} 行`, step.step.op, stepSummary(step.step)].filter(Boolean).join(' · ').slice(0, 180);
}

export function cutArtwork(stageId: ProductionStageId, script: string, assets: ProjectAsset[]) {
  const stage = productionStageFor(stageId);
  if ('episodeStill' in stage) {
    const still = stage.episodeStill(script);
    if (still?.url) return { url: still.url };
    return { assetId: still?.ref?.replace(/^asset:/, '') };
  }
  const refs = new Set(stage.referencedAssets(script));
  return { assetId: assets.find(asset => refs.has(asset.id) && asset.type.startsWith('image/'))?.id };
}

export interface ShotReference {
  version: string;
  cue: string;
  position: string;
  artwork: { url?: string; assetId?: string };
}

export function shotReference(version: string, cue: string, progress: StageProgress, artwork: ShotReference['artwork']): ShotReference {
  const position = progress.elapsedMs == null ? `第 ${progress.stepIndex + 1} 步` : clock(progress.elapsedMs);
  return { version, cue, position, artwork };
}

export function withShot(text: string, shot?: ShotReference) {
  return shot ? `请修改${shot.version}的这一处，其他节拍保持不变。\n${shot.cue} · ${shot.position}\n${text}` : text;
}
