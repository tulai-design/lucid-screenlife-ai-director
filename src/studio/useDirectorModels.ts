import { useEffect, useRef, useState } from 'react';
import type { ModelProfile, RoleSettings, StudioRole } from '../director/agentProtocol';
import { isContextWindow } from '../director/contextProtocol';
import { isModelProtocol, supportedEffort } from '../director/modelReasoning';
import { clearModelSettings, getModelSettings } from './agentClient';
import { STUDIO_STORAGE_NAMESPACE } from '../branding';

const PROFILES_KEY = `${STUDIO_STORAGE_NAMESPACE}:studio:model-profiles`;
const ROLES_KEY = `${STUDIO_STORAGE_NAMESPACE}:studio:role-settings`;
const LEGACY_SKILLS = 'win7-stage:studio:skill-models';

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

function cachedProfiles(): ModelProfile[] {
  const saved = read<unknown>(PROFILES_KEY, read<unknown>('win7-stage:studio:model-profiles', []));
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
  const saved = read<RoleSettings | null>(ROLES_KEY, read<RoleSettings | null>('win7-stage:studio:role-settings', null));
  if (saved) return saved;
  const previous = read<Partial<Record<'story' | 'dialogue' | 'camera', string>>>(LEGACY_SKILLS, {});
  return {
    director: { profileId: previous.story },
    writer: { profileId: previous.dialogue },
    visual: { profileId: previous.camera },
  };
}

export function useDirectorModels(report: (message: string) => void) {
  const [profiles, setProfiles] = useState(cachedProfiles);
  const [roles, setRoles] = useState(initialRoles);
  const currentRoles = useRef(roles);
  const [available, setAvailable] = useState(false);
  const [connectionError, setConnectionError] = useState('');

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
  }, []);

  function persist(next: ModelProfile[]) {
    setProfiles(next);
    try { localStorage.setItem(PROFILES_KEY, JSON.stringify(next.map(({ id, label, baseUrl, model, contextWindow, protocol, reasoningEffort }) => ({
      id, label, baseUrl, model, contextWindow, protocol, reasoningEffort,
    })))); }
    catch { report('当前浏览器无法记住模型配置'); }
  }

  function upsert(profile: ModelProfile) {
    const existing = profiles.some(item => item.id === profile.id);
    persist(existing ? profiles.map(item => item.id === profile.id ? profile : item) : [...profiles, profile]);
  }

  function saveRoles(next: RoleSettings) {
    try { localStorage.setItem(ROLES_KEY, JSON.stringify(next)); }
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

  return { profiles, roles, configureRole, available, connectionError, upsert, remove };
}
