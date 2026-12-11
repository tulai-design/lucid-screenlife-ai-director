import { artifactRef } from '../director/artifactProtocol.ts';
import { ARTIFACT_SCHEMA_VERSION, hashContract } from '../director/productionContract.ts';
import { projectBibleContext } from '../director/productionContext.ts';
import { currentArtifact, listArtifacts, inspectArtifact, requireManuscriptApproval, saveArtifact, ARTIFACT_STORES } from './artifactStore.ts';
import { database, result } from './workspaceDatabase.ts';
import type { StudioProject, StudioEpisode } from './projectStore.ts';
import type { StageFraming } from '../director/stageApi.ts';

export async function prepareProjectBible(project: StudioProject, episode: StudioEpisode, chatId: string, runId: string, framing: StageFraming) {
  if (!episode.selectedManuscriptId) return { approved: false as const, bible: undefined, sceneIds: undefined };
  const db = await database(), tx = db.transaction(ARTIFACT_STORES);
  const resource = await result(tx.objectStore('resources').get(episode.selectedManuscriptId));
  const currentEpisode = await result(tx.objectStore('episodes').get(episode.id));
  if (!resource?.artifact) return { approved: false as const, bible: undefined, sceneIds: undefined };
  const approval = await result(tx.objectStore('approvals').get(currentEpisode?.manuscriptApprovalId ?? ''));
  if (!approval || approval.target.id !== resource.artifact.id || approval.target.revision !== resource.artifact.revision || approval.target.contentHash !== resource.artifact.contentHash) return { approved: false as const, bible: undefined, sceneIds: undefined };
  await requireManuscriptApproval(tx, currentEpisode, resource.artifact);
  const manuscript = await currentArtifact(tx, resource.artifact);
  if (manuscript.kind !== 'manuscript') return;
  const priorEntry = (await listArtifacts(project.id)).filter(item => item.ref.kind === 'project_bible').sort((a,b) => b.createdAt-a.createdAt)[0];
  const prior = priorEntry ? await inspectArtifact(project.id, priorEntry.ref) : undefined;
  const facts = prior?.kind === 'project_bible' ? prior.body.facts.filter(fact => fact.source.episodeId !== episode.id) : [];
  for (const scene of manuscript.body.scenes) {
    const digest = (await hashContract({ source: manuscript.id, scene: scene.id })).slice(7);
    const id = `${digest.slice(0,8)}-${digest.slice(8,12)}-8${digest.slice(13,16)}-8${digest.slice(17,20)}-${digest.slice(20,32)}`;
    facts.push({ id, text: `第 ${episode.number} 集 ${scene.id}「${scene.title}」的已确认目标：${scene.objective}`, source: artifactRef(manuscript) });
  }
  const body = { framing: { preset: framing.preset, stageScale: framing.stageScale ?? 'normal' },
    characters: prior?.kind === 'project_bible' ? prior.body.characters : [], facts, timeline: prior?.kind === 'project_bible' ? prior.body.timeline : [],
    constraints: project.description.match(/[\s\S]{1,500}/g) ?? [], assetIndex: [] };
  const hash = await hashContract(body);
  const scope = { projectId: project.id, episodeId: episode.id, chatId, runId, taskId: runId, actor: 'owner' as const };
  if (prior?.kind === 'project_bible' && prior.contentHash === hash && priorEntry?.status === 'current') return { approved: true as const, bible: prior, sceneIds: manuscript.body.scenes.map(scene => scene.id) };
  projectBibleContext({ schemaVersion: ARTIFACT_SCHEMA_VERSION, id: `bible:${runId}`, kind: 'project_bible', revision: (prior?.revision ?? 0) + 1, contentHash: hash, projectId: project.id, episodeId: null, runId, taskId: runId, authorRole: 'owner', createdAt: Date.now(), sceneIds: [], upstreamRefs: facts.map(fact => fact.source), summary: project.title, body }, { title: project.title, artifactScope: scope, stageFraming: framing });
  const bible = await saveArtifact(scope, { kind: 'project_bible', previous: priorEntry?.ref, body, summary: `${project.title} · 已确认设定`, idempotencyKey: `bible:${hash}` });
  projectBibleContext(bible, { title: project.title, artifactScope: scope, stageFraming: framing });
  return { approved: true as const, bible: bible.kind === 'project_bible' ? bible : undefined, sceneIds: manuscript.body.scenes.map(scene => scene.id) };
}
