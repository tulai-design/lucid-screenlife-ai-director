import { studioPreferences } from './demoConfig';
import { agentStageFor } from '../stages/agents.ts';
import type { ProductionStageId } from '../stages/registry.ts';
import { CREW_SKILLS } from '../director/crewProtocol.ts';
import { skillsForStage } from '../director/crewSkills.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PRODUCTION_STORAGE_PREFIX } from '../director/productionContract';
import { LOCAL_SKILL_ID, MAX_LOCAL_SKILLS, MAX_SKILL_TEXT, type DirectorSkill, type ToolSettingChange, type ToolSettings } from '../director/capabilities';
import { getToolSettings, saveToolSettings } from './agentClient';

const KEY = `${PRODUCTION_STORAGE_PREFIX}skills`;

function loadSkills() {
  try {
    const saved = JSON.parse(studioPreferences.getItem(KEY) ?? '{}') as { custom?: DirectorSkill[]; disabled?: string[] };
    const custom = (Array.isArray(saved?.custom) ? saved.custom : []).filter(item => item && LOCAL_SKILL_ID.test(item.id) &&
      typeof item.name === 'string' && item.name.trim() && item.name.length <= 64 &&
      typeof item.description === 'string' && item.description.trim() && item.description.length <= 240 &&
      typeof item.instructions === 'string' && item.instructions.trim() && item.instructions.length <= MAX_SKILL_TEXT).slice(0, MAX_LOCAL_SKILLS);
    const ids = [...CREW_SKILLS, ...custom.map(skill => skill.id)];
    const disabled = (Array.isArray(saved?.disabled) ? saved.disabled : []).filter(id => ids.includes(id));
    return { custom, disabled };
  } catch { return { custom: [], disabled: [] }; }
}

export function useCapabilities(stageId: ProductionStageId) {
  const builtins = useMemo(() => skillsForStage(agentStageFor(stageId)), [stageId]);
  const [library, setLibrary] = useState(loadSkills);
  const current = useRef(library);
  const [settings, setSettings] = useState<ToolSettings>();
  const [toolError, setToolError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void getToolSettings(controller.signal).then(setSettings, (error: unknown) => {
      if (!controller.signal.aborted) setToolError(error instanceof Error ? error.message : '无法读取导演服务的工具配置');
    });
    return () => controller.abort();
  }, []);

  function persist(next: typeof library) {
    try { studioPreferences.setItem(KEY, JSON.stringify(next)); }
    catch { throw new Error('当前浏览器无法保存技能'); }
    current.current = next;
    setLibrary(next);
  }

  function saveSkill(skill: DirectorSkill) {
    const skills = current.current;
    const exists = skills.custom.some(item => item.id === skill.id);
    if (!exists && skills.custom.length >= MAX_LOCAL_SKILLS) throw new Error(`最多可保存 ${MAX_LOCAL_SKILLS} 项导入技能`);
    persist({ ...skills, custom: exists ? skills.custom.map(item => item.id === skill.id ? skill : item) : [...skills.custom, skill] });
  }

  function setSkillEnabled(id: string, enabled: boolean) {
    const skills = current.current;
    persist({ ...skills, disabled: enabled ? skills.disabled.filter(item => item !== id) : [...new Set([...skills.disabled, id])] });
  }

  function removeSkill(id: string) {
    const skills = current.current;
    persist({ custom: skills.custom.filter(item => item.id !== id), disabled: skills.disabled.filter(item => item !== id) });
  }

  async function updateTools(change: ToolSettingChange) {
    const next = await saveToolSettings(change);
    setSettings(next);
    setToolError('');
  }

  function getSkillLibrary() {
    const { custom, disabled } = current.current;
    return { skills: [...builtins, ...custom], disabled };
  }

  return {
    getSkillLibrary,
    skills: [...builtins, ...library.custom], disabledSkills: library.disabled, saveSkill, setSkillEnabled, removeSkill,
    settings, toolError, updateTools,
  };
}
