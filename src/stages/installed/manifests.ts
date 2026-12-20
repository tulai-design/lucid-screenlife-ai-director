import { galgame } from '../galgame/manifest.ts';
import { iphone } from '../iphone/manifest.ts';
import { macos } from '../macos/manifest.ts';
import { win7 } from '../win7/manifest.ts';

// Free-play and production have separate admission requirements.
export const listings = [win7, galgame, iphone, macos] as const;
export const productions = [win7, galgame] as const;
export const defaultStage = win7;
export const bundledStoryStage = win7;
