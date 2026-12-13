import { CREW_SKILLS } from '../director/crewProtocol.ts';
import { z } from 'zod';
import { CREW_ROLES, ROLE_PRESETS } from '../director/crewProtocol.ts';
import { PRODUCTION_STORAGE_PREFIX } from '../director/productionContract.ts';
import { LOCAL_SKILL_ID, TOOL_IDS, type DirectorToolId } from '../director/capabilities.ts';
import type { RoleConfig, RoleSettings, StudioRole } from '../director/agentProtocol.ts';

export const ROLE_SETTINGS_KEY = `${PRODUCTION_STORAGE_PREFIX}role-settings`;
const configSchema = z.strictObject({
  profileId: z.string().min(1).max(80).optional(), responsibilities: z.string().max(1500).optional(), constraints: z.string().max(1500).optional(),
  toolIds: z.array(z.enum(TOOL_IDS as [DirectorToolId, ...DirectorToolId[]])).max(TOOL_IDS.length).optional(),
  skillIds: z.array(z.string().refine(id => LOCAL_SKILL_ID.test(id) || CREW_SKILLS.some(skill => skill === id))).max(30).optional(),
});
export function parseRoleConfig(role: StudioRole, value: unknown): RoleConfig {
  const config = configSchema.parse(value);
  if (config.toolIds && (new Set(config.toolIds).size !== config.toolIds.length || config.toolIds.some(id => !ROLE_PRESETS[role].allowedTools.includes(id)))) throw new Error('角色包含重复或未授权工具');
  if (config.skillIds && new Set(config.skillIds).size !== config.skillIds.length) throw new Error('角色包含重复技能');
  return config;
}
export function parseRoleSettings(value: unknown): RoleSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('角色设置无效');
  const result: RoleSettings = {};
  for (const [role, config] of Object.entries(value)) {
    if (!(CREW_ROLES as readonly string[]).includes(role)) throw new Error('角色 ID 无效');
    result[role as StudioRole] = parseRoleConfig(role as StudioRole, config);
  }
  return result;
}
