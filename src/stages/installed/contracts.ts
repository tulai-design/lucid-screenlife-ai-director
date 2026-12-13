import { galgameContracts } from '../galgame/contracts.ts';
import { win7Contracts } from '../win7/director/contracts.ts';

export const stageContracts = [win7Contracts, galgameContracts] as const;
