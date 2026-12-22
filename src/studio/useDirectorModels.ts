import { studioPreferences, tulaiWorkspace } from './demoConfig';
import { useEffect, useRef, useState } from 'react';
import type { ModelProfile, RoleSettings, StudioRole } from '../director/agentProtocol';
import { isContextWindow } from '../director/contextProtocol';
import { isModelProtocol, supportedEffort } from '../director/modelReasoning';
import { clearModelSettings, getModelSettings } from './agentClient';
import { PRODUCTION_STORAGE_PREFIX } from '../director/productionContract';
import { parseRoleSettings, ROLE_SETTINGS_KEY } from './roleSettings';

const PROFILES_KEY = `${PRODUCTION_STORAGE_PREFIX}model-profiles`;
const ROLES_KEY = ROLE_SETTINGS_KEY;

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(studioPreferences.getItem(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

function cachedProfiles(): ModelProfile[] {
  if (tulaiWorkspace) return [];
  const saved = read<unknown>(PROFILES_KEY, []);
  if (!Array.isArray(saved)) return [];
  return saved.filter((item): item is ModelProfile => Boolean(item && typeof item.id === 'string' && typeof item.label === 'string' && typeof item.baseUrl === 'string' && typeof item.model === 'string'))
    .map(({ id, label, baseUrl, model, contextWindow, protocol, reasoningEffort }) => ({
      id, label, baseUrl, model, contextWindow: isContextWindow(contextWindow) ? contextWindow : undefined,
      protocol: isModelProtocol(protocol) ? protocol : undefined,
      reasoningEffort: supportedEffort({ baseUrl, model, protocol: isModelProtocol(protocol) ? protocol : undefined }, reasoningEffort),
      configured: false, hasKey: false,
    }));
}

function initialRoles(): RoleSettings {
  try { return parseRoleSettings(read(ROLES_KEY, {})); }
  catch { return {}; }
}

export function useDirectorModels(report: (message: string) => void) {
  const [profiles, setProfiles] = useState(cachedProfiles);
  const [roles, setRoles] = useState(initialRoles);
  const currentRoles = useRef(roles);
  const [available, setAvailable] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [generation, setGeneration] = useState(0);
  function refresh() {
    setConnectionError('');
    setAvailable(false);
    setProfiles([]);
    setGeneration(n => n + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    void getModelSettings(controller.signal).then(settings => {
      if (controller.signal.aborted) return;
      setAvailable(settings.available);
      setProfiles([...settings.profiles, ...cachedProfiles().filter(item => !settings.profiles.some(profile => profile.id === item.id))]);
    }, (failure: unknown) => {
      if (!controller.signal.aborted) setConnectionError(failure instanceof Error ? failure.message : '无法加载导演服务的模型配置');
    });
    return () => controller.abort();
  }, [generation]);

  function persist(next: ModelProfile[]) {
    setProfiles(next);
    try { studioPreferences.setItem(PROFILES_KEY, JSON.stringify(next.map(({ id, label, baseUrl, model, contextWindow, contextWindowSource, protocol, reasoningEffort }) => ({
      id, label, baseUrl, model, contextWindow: contextWindowSource ? undefined : contextWindow, protocol, reasoningEffort,
    })))); }
    catch { report('当前浏览器无法记住模型配置'); }
  }

  function upsert(profile: ModelProfile) {
    const existing = profiles.some(item => item.id === profile.id);
    persist(existing ? profiles.map(item => item.id === profile.id ? profile : item) : [...profiles, profile]);
  }

  function saveRoles(next: RoleSettings) {
    next = parseRoleSettings(next);
    try { studioPreferences.setItem(ROLES_KEY, JSON.stringify(next)); }
    catch { report('当前浏览器无法记住角色配置'); }
    currentRoles.current = next;
    setRoles(next);
  }

  function configureRole(role: StudioRole, change: NonNullable<RoleSettings[StudioRole]>) {
    const current = currentRoles.current;
    saveRoles({ ...current, [role]: { ...current[role], ...change } });
  }

  async function remove(id: string) {
    if (available) await clearModelSettings(id);
    persist(profiles.filter(profile => profile.id !== id));
    saveRoles(Object.fromEntries(Object.entries(currentRoles.current).map(([role, config]) => [role, config.profileId === id ? { ...config, profileId: undefined } : config])));
  }

  return { profiles, roles, configureRole, available, connectionError, upsert, remove, refresh };
}
