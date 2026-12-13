import { artifactRef, sameArtifact, type ArtifactRef, type ProductionArtifact } from '../director/artifactProtocol.ts';
import { ARTIFACT_LABELS, artifactFailure, artifactIssues, manuscriptMarkdown } from '../director/artifactValidation.ts';
import type { HandoffRecord } from '../director/handoffProtocol.ts';
import { hashContract } from '../director/productionContract.ts';
import { productionStageFor } from '../stages/production.ts';
import { resolveSceneTitle, sceneMarkers } from '../director/scriptScenes.ts';
import type { SeriesCommand } from '../director/seriesWorkspace.ts';
import { sameStageFraming, type StageFraming } from '../director/stageApi.ts';
import { ARTIFACT_STORES, currentArtifact, listArtifacts, readArtifact, requireManuscriptApproval } from './artifactStore.ts';
import { isProposalStale, listAssets, listChats, listResources, passedCandidates, type ProjectResource, type StudioEpisode, type StudioProject } from './projectStore.ts';
import { publicationImages } from './publicationImages.ts';
import { publicationReplay } from './publicationReplay.ts';
import { listRecoveryRuns } from './runRecovery.ts';
import { database, result } from './workspaceDatabase.ts';

type ReadEpisode = Extract<SeriesCommand, { name: 'read_episode' }>['data'];

function contentPage(text: string, offset = 0) {
  let end = Math.min(text.length, offset + 6000);
  if (end < text.length && /[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end--;
  return { text: text.slice(offset, end), offset, nextOffset: end < text.length ? end : null };
}

async function approvedManuscript(episode: StudioEpisode) {
  if (!episode.selectedManuscriptId) return;
  const tx = (await database()).transaction(ARTIFACT_STORES);
  const latest = await result<StudioEpisode | undefined>(tx.objectStore('episodes').get(episode.id));
  if (!latest || latest.projectId !== episode.projectId) artifactFailure('SCOPE_MISMATCH', '剧集已不存在');
  const resource = await result<ProjectResource | undefined>(tx.objectStore('resources').get(latest.selectedManuscriptId ?? ''));
  if (resource?.kind !== 'manuscript' || resource.projectId !== episode.projectId || resource.artifact.episodeId !== episode.id) return;
  await requireManuscriptApproval(tx, latest, resource.artifact);
  const manuscript = await currentArtifact(tx, resource.artifact);
  return manuscript.kind === 'manuscript' ? { body: manuscript.body, ref: resource.artifact } : undefined;
}

async function episodeReview(episode: StudioEpisode, framing: StageFraming) {
  const [chats, artifacts] = await Promise.all([listChats(episode.projectId), listArtifacts(episode.projectId)]);
  const episodeChats = chats.filter(chat => chat.episodeId === episode.id);
  const trials = episodeChats.flatMap(chat => chat.messages.flatMap(message => (message.tools ?? [])
    .filter(tool => tool.name === 'test_scene' && tool.stageCheck && tool.stageCheckSnapshot?.purpose !== 'probe')
    .map(tool => ({ tool, chatId: chat.id }))))
    .sort((a, b) => (b.tool.endedAt ?? 0) - (a.tool.endedAt ?? 0));
  const trial = trials[0]?.tool;
  const latestCheckRef = trial?.stageCheck?.artifacts?.check;
  const reviews = artifacts.filter(item => item.ref.episodeId === episode.id && item.ref.kind === 'qc_report' && item.status === 'current')
    .sort((a, b) => b.createdAt - a.createdAt);
  const latestReview = latestCheckRef && reviews.find(item => item.upstreamRefs.some(ref => sameArtifact(ref, latestCheckRef)));
  const readReview = (entry: typeof latestReview) => entry && readArtifact({
    projectId: episode.projectId, episodeId: episode.id, actor: 'director',
  }, entry.ref)
    .then(item => item.kind === 'qc_report' ? { verdict: item.body.review.verdict, findings: item.body.review.findings.slice(0, 5) } : undefined)
    .catch(() => undefined);
  const pending = episodeChats.flatMap(chat => [
    ...(chat.visualApprovals ?? []).filter(item => item.status === 'pending' || item.status === 'rejected')
      .map(item => ({ kind: 'visual', status: item.status, chatId: chat.id })),
    ...chat.messages.flatMap(message => [
      message.manuscriptProposal?.status === 'pending' &&
        (message.manuscriptProposal.previousId === (episode.selectedManuscriptId ?? null) || message.manuscriptProposal.resourceId === episode.selectedManuscriptId) && 'manuscript',
      message.proposal?.status === 'pending' && !isProposalStale(episode, message.proposal) && 'script',
      message.videoExport?.status === 'approval' && message.videoExport.revision === episode.revision && 'export',
      message.bibleProposals?.some(item => item.status === 'pending') && 'project_bible',
      message.workspaceDeletions?.some(item => item.status === 'pending') && 'delete',
    ].filter(Boolean).map(kind => ({ kind, status: 'pending', chatId: chat.id }))),
  ]);
  const savedChecks = episodeChats.flatMap(passedCandidates).filter(check => {
    const ref = check.artifacts?.check;
    return check.script === episode.script && check.framing && sameStageFraming(check.framing, framing) &&
      (!ref || artifacts.some(item => item.status === 'current' && sameArtifact(item.ref, ref)));
  });
  const savedReview = reviews.find(item => savedChecks.some(check => {
    const proof = check.artifacts?.check;
    return proof && item.upstreamRefs.some(ref => sameArtifact(ref, proof));
  }));
  return {
    latestTrial: trial && { checkId: trial.stageCheckId, status: trial.stageCheck?.status, purpose: trial.stageCheckSnapshot?.purpose,
      checkedSteps: trial.stageCheck?.checkedSteps, issues: trial.stageCheck?.issues.slice(0, 5), chatId: trials[0].chatId,
      matchesSavedScript: trial.stageCheckSnapshot?.script === episode.script, review: await readReview(latestReview) ?? null },
    pending: pending.slice(0, 20), pendingCount: pending.length,
    savedScriptChecked: savedChecks.length > 0,
    savedScriptReview: await readReview(savedReview) ?? null,
  };
}

export async function readEpisode(project: StudioProject, episode: StudioEpisode, data: ReadEpisode, framing: StageFraming, readingRunId: string) {
  if (episode.projectId !== project.id) artifactFailure('SCOPE_MISMATCH', '只能读取当前项目的剧集');
  const overview = { episodeId: episode.id, number: episode.number, title: episode.title, summary: episode.summary, revision: episode.revision };
  if (data.view === 'script') {
    const parsed = productionStageFor(episode.stageId).parseDirectorScript(episode.script);
    const scenes = sceneMarkers(episode.script, parsed.steps);
    const scene = data.scene ? resolveSceneTitle(data.scene, scenes).match : undefined;
    if (data.scene && !scene) return { ...overview, status: 'scene_not_found', scenes: scenes.slice(0, 200) };
    const lines = episode.script.split('\n');
    const first = scene?.line ?? 1;
    const numbered = episode.script.trim() ? lines.slice(first - 1, scene?.throughLine)
      .map((line, index) => `${index + first}: ${line}`).join('\n') : '';
    return { ...overview, status: numbered ? 'saved' : 'empty', scriptHash: await hashContract(episode.script),
      scenes: scenes.slice(0, 200), ...contentPage(numbered, data.offset) };
  }
  if (data.view === 'manuscript') {
    const manuscript = await approvedManuscript(episode);
    if (!manuscript) return { ...overview, status: 'no_approved_manuscript' };
    const scenes = manuscript.body.scenes.map(({ id, title }) => ({ id, title }));
    const selected = data.scene ? manuscript.body.scenes.filter(row => row.id === data.scene) : manuscript.body.scenes;
    if (!selected.length && (data.scene || !manuscript.body.markdown)) return { ...overview, status: 'scene_not_found', scenes };
    return { ...overview, status: 'approved', artifact: manuscript.ref, scenes,
      ...contentPage(manuscriptMarkdown(manuscript.ref.stageId, { ...manuscript.body, scenes: selected }), data.offset) };
  }
  const effectiveFraming = episode.framing ?? framing;
  const review = await episodeReview(episode, effectiveFraming);
  if (data.view === 'publication') {
    const assets = await listAssets(project.id);
    const replay = publicationReplay(episode.stageId, episode.script, project.baseUrl, assets);
    const images = publicationImages(project, assets);
    const missingArtwork = [episode.publicationArtwork?.cover?.ref, episode.publicationArtwork?.titleImage]
      .filter(ref => ref && !images.some(image => image.ref === ref));
    return { ...overview, framing: effectiveFraming,
      replayReady: !replay.error, replayError: replay.error, assetCount: replay.files?.length ?? 0,
      customCoverConfigured: Boolean(episode.publicationArtwork?.cover), missingArtwork,
      hasPublicationDraft: Boolean(episode.publicationDraft), savedScriptChecked: review.savedScriptChecked,
      savedScriptReview: review.savedScriptReview, pending: review.pending, pendingCount: review.pendingCount };
  }
  const [runs, checkedManuscript, tasks] = await Promise.all([
    listRecoveryRuns(project.id),
    approvedManuscript(episode).then(manuscript => ({ approvedManuscript: manuscript?.ref ?? null }),
      error => ({ approvedManuscript: null, manuscriptIssue: artifactIssues(error)[0] })),
    database().then(db => result<HandoffRecord[]>(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(project.id))),
  ]);
  const latest = runs.find(run => run.episodeId === episode.id && run.id !== readingRunId);
  return { ...overview, ...checkedManuscript, hasSavedScript: Boolean(episode.script.trim()),
    ...(latest && { latestRun: { stage: latest.stage, status: latest.status, updatedAt: latest.updatedAt, chatId: latest.chatId,
      assignments: tasks.filter(item => item.envelope?.runId === latest.id && item.envelope.episodeId === episode.id)
        .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12).map(item => ({
          role: item.envelope.targetRole, state: item.state, objective: item.envelope.objective, issues: item.outcome?.issues.slice(0, 3),
        })),
    } }),
    ...review };
}

export async function searchProjectResources(projectId: string, data: Extract<SeriesCommand, { name: 'search_project_resources' }>['data'], episodes: StudioEpisode[]) {
  const { query = '', offset = 0, episodeNumber, history } = data;
  const terms = query.normalize('NFKC').toLowerCase().split(/\s+/);
  const matches = (text: string) => {
    const normalized = text.normalize('NFKC').toLowerCase();
    return terms.every(term => normalized.includes(term));
  };
  const entries: { id: string; title: string; type: string; createdAt: number; text?: string; url?: string; ref?: ReturnType<typeof artifactRef>; episodeNumber?: number; status?: string; authorRole?: string; approved?: boolean }[] = [];
  const resources = await listResources(projectId);
  for (const resource of resources) {
    if (resource.kind === 'manuscript') continue;
    const { id, title, createdAt } = resource;
    const item = resource.kind === 'research' ? { id, type: 'link', title, text: resource.snippet, url: resource.url, createdAt }
      : { id, type: 'note', title, text: resource.text, url: undefined, createdAt };
    if (matches([title, item.url, item.text].join('\n'))) entries.push(item);
  }
  const rows = await listArtifacts(projectId);
  const heads = new Map(rows.map(row => [row.ref.id, row]));
  const versions = history ? await result<ProductionArtifact[]>((await database()).transaction('artifacts').objectStore('artifacts').index('projectId').getAll(projectId)) : [];
  const catalog = history ? versions.map(item => ({ ref: artifactRef(item), summary: item.summary, createdAt: item.createdAt, authorRole: item.authorRole })) : rows;
  const numbers = new Map(episodes.map(item => [item.id, item.number]));
  const approvedDrafts = new Map<string, ArtifactRef>();
  const approvals = (await database()).transaction('approvals').objectStore('approvals');
  await Promise.all(episodes.map(async episode => {
    if (!episode.manuscriptApprovalId || !episode.selectedManuscriptId) return;
    const approval = await result(approvals.get(episode.manuscriptApprovalId));
    if (approval?.action === 'manuscript' && approval.status === 'approved' && approval.target.id === episode.selectedManuscriptId) {
      approvedDrafts.set(episode.id, approval.target);
    }
  }));
  const historicalText = new Map(versions.flatMap(item => item.kind === 'manuscript' ? [[item.contentHash, manuscriptMarkdown(item.stageId, item.body)] as const] : []));
  const manuscripts = new Map(resources.flatMap(item => item.kind === 'manuscript' ? [[item.id, item.text] as const] : []));
  for (const { ref, summary, createdAt, authorRole } of catalog) {
    const head = heads.get(ref.id), number = ref.episodeId ? numbers.get(ref.episodeId) : undefined;
    if (!head || ref.episodeId && (!number || episodeNumber && number !== episodeNumber) || ref.kind === 'manuscript' && !manuscripts.has(ref.id)) continue;
    const status = sameArtifact(head.ref, ref) ? head.status : 'historical';
    if (!history && status !== 'current') continue;
    const text = history ? historicalText.get(ref.contentHash) : manuscripts.get(ref.id);
    if (matches([ref.id, ref.kind, ARTIFACT_LABELS[ref.kind], summary, text].join('\n'))) {
      const selected = ref.episodeId && approvedDrafts.get(ref.episodeId);
      const approved = ref.kind === 'manuscript' ? status === 'current' && !!selected && sameArtifact(selected, ref) : undefined;
      entries.push({ id: ref.id, type: ref.kind, title: summary, ref, episodeNumber: number, status, createdAt, authorRole, approved });
    }
  }
  entries.sort((a, b) => b.createdAt - a.createdAt);
  return { results: entries.slice(offset, offset + 8), total: entries.length, nextOffset: offset + 8 < entries.length ? offset + 8 : null };
}
