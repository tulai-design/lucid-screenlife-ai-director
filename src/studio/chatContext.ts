import { AGENT_ASSET_CATALOG_LIMIT, EPISODE_TITLE_LIMIT, MANUSCRIPT_CATALOG_LIMIT, MANUSCRIPT_REASON_LIMIT, MANUSCRIPT_TEXT_LIMIT, SPECIALIST_ROLES,
  isSpecialistRole, type AgentAsset, type AgentInput, type AgentMessage, type RoleSettings, type SpecialistRole,
} from '../director/agentProtocol.ts';
import { LOCAL_SKILL_ID, type DirectorSkill } from '../director/capabilities.ts';
import type { VideoExportOptions } from '../director/stageApi.ts';
import type { ProjectAsset, ProjectMessage, ProjectResource, StudioChat, StudioEpisode, StudioProject } from './projectStore.ts';
import { passedCandidates } from './projectStore.ts';
import { wantsDirectScript, wantsManuscriptFinalization } from '../director/creationIntent.ts';

export type BundledAgentAsset = Omit<AgentAsset, 'image'> & { src: string };

interface InputContext {
  project: StudioProject;
  episode: StudioEpisode;
  assets: ProjectAsset[];
  bundled: ReadonlyMap<string, BundledAgentAsset>;
  resources: ProjectResource[];
  manuscriptEpisodes: ReadonlyMap<string, number>;
  videoExport?: VideoExportOptions;
  roles: RoleSettings;
  skills: DirectorSkill[];
  disabledSkills: readonly string[];
}

function manuscriptCandidate(chat: StudioChat, episodeTitle: string) {
  const draft = [...chat.messages].reverse().find(message => message.role === 'assistant' && message.member === 'writer' &&
    !message.failure && !message.replyStatus && message.text.length >= 300 && message.text.length <= MANUSCRIPT_TEXT_LIMIT &&
    /大纲|原稿|分场|正文|故事稿/.test(message.text) && !/\x60{3}\s*(?:jsonl|ndjson)/i.test(message.text));
  if (!draft) return;
  const heading = draft.text.match(/^#{1,4}\s+(.+?)\s*$/m)?.[1];
  return { title: (heading || `${episodeTitle} · 故事稿`).slice(0, EPISODE_TITLE_LIMIT), text: draft.text };
}

export function prepareContextInput(context: InputContext, chat: StudioChat, profileId: string, history: AgentMessage[],
  assets: AgentAsset[], research: Extract<ProjectResource, { kind: 'research' }>[], mentions: SpecialistRole[],
): AgentInput {
  const { project, episode, resources, manuscriptEpisodes, bundled, roles, skills, disabledSkills, videoExport } = context;
  const manuscript = resources.find(resource => resource.kind === 'manuscript' && resource.id === episode.selectedManuscriptId);
  const manuscriptCatalog = resources.flatMap(resource => {
    if (resource.kind !== 'manuscript') return [];
    return [{ id: resource.id, title: resource.title, excerpt: resource.text.slice(0, MANUSCRIPT_REASON_LIMIT),
      episodeNumber: manuscriptEpisodes.get(resource.chatId) }];
  }).sort((first, second) => Number(second.episodeNumber === episode.number) - Number(first.episodeNumber === episode.number)).slice(0, MANUSCRIPT_CATALOG_LIMIT);
  const enabled = new Set(skills.filter(skill => !disabledSkills.includes(skill.id)).map(skill => skill.id));
  const activeRoles: RoleSettings = Object.fromEntries((['director', ...SPECIALIST_ROLES] as const).map(role => [
    role, { ...roles[role], skillIds: roles[role]?.skillIds?.filter(id => enabled.has(id)) },
  ]));
  const assigned = new Set(Object.values(activeRoles).flatMap(role => role.skillIds ?? []));
  const assetCatalog = [
    ...[...bundled.values()].map(({ ref, name, type }) => ({ ref, name, type })),
    ...context.assets.map(({ id, name, type }) => ({ ref: `asset:${id}`, name: name.slice(0, 255), type })),
  ].slice(0, AGENT_ASSET_CATALOG_LIMIT);
  const request = history.at(-1)?.text ?? '';
  return {
    profileId, title: project.title, projectDescription: project.description, script: episode.script, messages: history, assets,
    scriptCandidates: passedCandidates(chat),
    episode: {
      number: episode.number, title: episode.title, summary: episode.summary, allowLegacyScriptEditing: episode.allowLegacyScriptEditing,
      directScript: episode.directScript || wantsDirectScript([...chat.messages.flatMap(message => message.role === 'user' ? [{ role: 'user' as const, text: message.text }] : []),
        ...history.slice(-1)]),
      manuscript: manuscript?.kind === 'manuscript' ? { title: manuscript.title, text: manuscript.text } : undefined,
    },
    research: research.map(({ title, url, snippet }) => ({ title, url, snippet })),
    assetCatalog, stageCheck: true, manuscriptStorage: true, manuscriptCatalog, videoExport,
    manuscriptCandidate: !manuscriptCatalog.length && wantsManuscriptFinalization(request) ? manuscriptCandidate(chat, episode.title) : undefined,
    team: { members: chat.members, mentions: mentions.filter(isSpecialistRole), roles: activeRoles },
    skills: skills.filter(skill => LOCAL_SKILL_ID.test(skill.id) && assigned.has(skill.id)),
  };
}
