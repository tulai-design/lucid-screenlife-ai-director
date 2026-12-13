import { galgameAgent } from '../galgame/agent.ts';
import { win7Agent } from '../win7/agent.ts';

export const agentProfiles = [win7Agent, galgameAgent] as const;
