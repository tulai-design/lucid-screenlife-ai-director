import { listings, productions, defaultStage, bundledStoryStage } from './installed/manifests.ts';

// A free-play stage only needs a listing and a renderer. No OS, windows or JSONL required.
interface StageListing {
  id: string;
  name: string;
  category: string;
  description: string;
  cover: string;
}

export const STAGES = listings satisfies readonly StageListing[];
export type StageId = typeof STAGES[number]['id'];
export const SIMULATOR_PATH = '/simulator';
export const simulatorPath = (id: StageId) => `${SIMULATOR_PATH}/${id}`;

// Only stages with a production adapter can own a project.
export const PRODUCTION_MANIFESTS = productions;
export const DEFAULT_STAGE = defaultStage;
export const BUNDLED_STORY_STAGE = bundledStoryStage;
export type ProductionStageId = typeof PRODUCTION_MANIFESTS[number]['id'];
export interface StageBinding {
  stageId: ProductionStageId;
  engineVersion: string;
  capabilityVersion: string;
}

export function productionManifest(id: unknown) {
  const manifest = PRODUCTION_MANIFESTS.find(stage => stage.id === id);
  if (!manifest) throw new Error('制作舞台缺失、未知或仅支持体验');
  return manifest;
}

export function stageBinding(id: unknown): StageBinding {
  const { id: stageId, engineVersion, capabilityVersion } = productionManifest(id);
  return { stageId, engineVersion, capabilityVersion };
}

export function supportsExport(id: ProductionStageId, mode: 'browser' | 'server') {
  return productionManifest(id).exports.some(method => method === mode);
}

export function supportsPublication(id: ProductionStageId) {
  const stage = productionManifest(id);
  return !('publication' in stage) || stage.publication !== false;
}

export function matchesStage(value: Partial<StageBinding> | undefined, expected: StageBinding) {
  return Boolean(value && expected && value.stageId === expected.stageId && value.engineVersion === expected.engineVersion &&
    value.capabilityVersion === expected.capabilityVersion);
}

const modes = ['preview', 'check', 'replay', 'offline-export'] as const;
type ProductionMode = typeof modes[number];
export type StageProps = { mode: 'simulator' | ProductionMode };
export function studioStagePath(mode: ProductionMode, id: ProductionStageId) {
  const path = `/stage/${productionManifest(id).id}`;
  return mode === 'preview' ? path : `${path}?mode=${mode}`;
}

export function isStoryPlayback(params: URLSearchParams) {
  return Boolean(params.get('story')) && params.get('autoplay') === '1' && params.get('hud') === '0';
}

export function resolveStage(path: string, params: URLSearchParams) {
  // Direct links to bundled stories also open in an iframe inside the cinema.
  if (path === SIMULATOR_PATH && isStoryPlayback(params)) {
    return { id: BUNDLED_STORY_STAGE.id, mode: 'simulator' as const };
  }
  const simulator = STAGES.find(stage => simulatorPath(stage.id) === path);
  if (simulator) return { id: simulator.id, mode: 'simulator' as const };
  const stage = path === '/stage' ? DEFAULT_STAGE : PRODUCTION_MANIFESTS.find(item => studioStagePath('preview', item.id) === path);
  if (!stage) return;
  const requested = params.get('mode') ?? 'preview';
  const mode = modes.find(value => value === requested);
  if (mode === 'offline-export' && !supportsExport(stage.id, 'browser') || mode === 'replay' && !supportsPublication(stage.id)) return;
  if (mode) return { id: stage.id, mode };
}
