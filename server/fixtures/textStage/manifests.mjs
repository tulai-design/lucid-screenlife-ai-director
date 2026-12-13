import { listings as publicListings, productions as publicStages } from '../../../src/stages/installed/manifests.ts';
export { defaultStage, bundledStoryStage } from '../../../src/stages/installed/manifests.ts';

// Identical versions are intentional. A version pair is not an identity.
const { engineVersion, capabilityVersion } = publicStages[0];
export const text = { id: 'test-text', name: '文字舞台', exports: [], engineVersion, capabilityVersion };
export const listings = [...publicListings, { id: 'play-only', name: '仅体验' }];
export const productions = [text, ...publicStages];
