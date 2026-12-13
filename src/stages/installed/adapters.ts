import { galgameProduction } from '../galgame/production.ts';
import { win7Production } from '../win7/production.ts';

export const productionAdapters = [win7Production, galgameProduction] as const;
