import { artifactRef, sameArtifact, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { ArtifactValidationError } from '../director/artifactValidation.ts';
import { ARTIFACT_SCHEMA_VERSION, hashContract } from '../director/productionContract.ts';
import { projectBibleContext } from '../director/productionContext.ts';
import { currentArtifact, listArtifacts, inspectArtifact, requireManuscriptApproval, saveArtifact, ARTIFACT_STORES } from './artifactStore.ts';
import { database, result } from './workspaceDatabase.ts';
import { getProject, listEpisodes, listResources, type StudioProject, type StudioEpisode } from './projectStore.ts';
import type { StageFraming } from '../director/stageApi.ts';

export async function prepareProjectBible(project: StudioProject, episode: StudioEpisode, chatId: string, runId: string, framing: StageFraming, readOnly = false) {
  const db = await database();
  const tx = db.transaction(ARTIFACT_STORES);
  const currentEpisode = await result<StudioEpisode | undefined>(tx.objectStore('episodes').get(episode.id));
  let manuscript: Extract<ProductionArtifact, { kind: 'manuscript' }> | undefined;
  if (currentEpisode?.selectedManuscriptId) {
    const resource = await result(tx.objectStore('resources').get(currentEpisode.selectedManuscriptId));
    const approval = await result(tx.objectStore('approvals').get(currentEpisode.manuscriptApprovalId ?? ''));
    if (resource?.artifact && approval?.status === 'approved' && sameArtifact(approval.target, resource.artifact)) {
      await requireManuscriptApproval(tx, currentEpisode, resource.artifact);
      const approved = await currentArtifact(tx, resource.artifact);
      if (approved.kind === 'manuscript') manuscript = approved;
    }
  }

  const [latest, entries] = await Promise.all([getProject(project.id), listArtifacts(project.id)]);
  const priorEntry = entries.filter(item => item.ref.kind === 'project_bible').sort((a, b) => b.createdAt - a.createdAt)[0];
  const stored = priorEntry ? await inspectArtifact(project.id, priorEntry.ref) : undefined;
  const prior = stored?.kind === 'project_bible' ? stored : undefined;
  const ownerNotes = latest?.continuity?.text;
  const sceneIds = manuscript?.body.scenes.length ? manuscript.body.scenes.map(scene => scene.id) : undefined;
  if (readOnly) return { approved: Boolean(manuscript), bible: priorEntry?.status === 'current' ? prior : undefined, sceneIds };
  if (!manuscript && !prior && !ownerNotes) return { approved: false, bible: undefined, sceneIds };

  const facts: NonNullable<typeof prior>['body']['facts'] = [];
  const episodeNumbers = new Map([[episode.id, episode.number]]);
  if (prior?.body.facts.length) {
    const [episodes, resources] = await Promise.all([listEpisodes(project.id), listResources(project.id)]);
    const selected = new Set(episodes.filter(row => row.id !== episode.id && row.manuscriptApprovalId).map(row => row.selectedManuscriptId));
    for (const row of episodes) episodeNumbers.set(row.id, row.number);
    const refs = new Map(resources.flatMap(item => item.kind === 'manuscript' && selected.has(item.id) ? [[item.id, item.artifact]] : []));
    const available = new Set(entries.filter(item => item.status === 'current' && item.ref.kind === 'manuscript').map(item => item.ref.id));
    facts.push(...prior.body.facts.filter(fact => {
      const ref = refs.get(fact.source.id);
      return ref && available.has(ref.id) && sameArtifact(ref, fact.source);
    }));
  }
  if (manuscript) {
    for (const scene of manuscript.body.scenes) {
      const digest = (await hashContract({ source: manuscript.id, scene: scene.id })).slice(7);
      const id = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
      facts.push({ id, text: `第 ${episode.number} 集 ${scene.id}「${scene.title}」的已确认目标：${scene.objective}`, source: artifactRef(manuscript) });
    }
  }
  facts.sort((a, b) => (episodeNumbers.get(a.source.episodeId ?? '') ?? 0) - (episodeNumbers.get(b.source.episodeId ?? '') ?? 0));
  const body: Extract<ProductionArtifact, { kind: 'project_bible' }>['body'] = {
    framing: prior?.body.framing ?? { preset: framing.preset, stageScale: framing.stageScale ?? 'normal' },
    characters: prior?.body.characters ?? [], facts: facts.slice(-200), timeline: prior?.body.timeline ?? [],
    constraints: (latest?.description ?? project.description).trim().slice(0, 300).match(/[\s\S]{1,500}/g) ?? [],
    assetIndex: prior?.body.assetIndex.filter(ref => entries.some(item => item.status === 'current' && sameArtifact(item.ref, ref))) ?? [],
    ...(ownerNotes && { ownerNotes }),
    ...((prior?.body.sceneSummariesLimited || facts.length > 200) && { sceneSummariesLimited: true as const }),
  };
  const scope = { projectId: project.id, episodeId: episode.id, chatId, runId, taskId: runId, actor: 'owner' as const };
  const context = { title: project.title, artifactScope: scope, stageFraming: framing };
  const check: Extract<ProductionArtifact, { kind: 'project_bible' }> = {
    schemaVersion: ARTIFACT_SCHEMA_VERSION, stageId: project.stageId, id: prior?.id ?? `bible:${runId}`, kind: 'project_bible', revision: (prior?.revision ?? 0) + 1,
    contentHash: 'sha256:' + '0'.repeat(64), projectId: project.id, episodeId: null, runId, taskId: runId,
    authorRole: 'owner', createdAt: Date.now(), sceneIds: [], upstreamRefs: [], summary: project.title, body,
  };
  // The full approved manuscripts remain available through read_episode.
  // Keep owner-approved notes in the shared prompt and fit automatic scene summaries around them.
  for (;;) {
    try { projectBibleContext(check, context); break; }
    catch (error) {
      if (!(error instanceof ArtifactValidationError && error.issues[0]?.code === 'BUDGET_EXCEEDED') || !body.facts.length) throw error;
      body.facts.shift();
      body.sceneSummariesLimited = true;
    }
  }
  const hash = await hashContract(body);
  if (prior?.contentHash === hash && priorEntry?.status === 'current') return { approved: Boolean(manuscript), bible: prior, sceneIds };
  const bible = await saveArtifact(scope, { kind: 'project_bible', previous: priorEntry?.ref, body, summary: `${project.title} · 已确认设定`, idempotencyKey: `bible:${hash}` });
  return { approved: Boolean(manuscript), bible: bible.kind === 'project_bible' ? bible : undefined, sceneIds };
}
