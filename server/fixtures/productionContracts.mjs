import { STAGE_CAPABILITY_VERSION } from '../../src/director/stageCapabilities.ts';
import { STAGE_ENGINE_VERSION } from '../../src/director/stageEvidence.ts';
import { fixtureReport, fixtureReview } from './stageEvidence.mjs';
import { manuscriptMarkdown } from '../../src/director/artifactValidation.ts';
import { hashContract, PRODUCTION_PROTOCOL, ARTIFACT_SCHEMA_VERSION } from '../../src/director/productionContract.ts';
import { artifactRef, ARTIFACT_PREFIX } from '../../src/director/artifactProtocol.ts';
import { QC_RULES } from '../../src/director/qcProtocol.ts';

export const id = number => `10000000-0000-4000-8000-${number.toString(16).padStart(12, '0')}`;
export const scope = { projectId: id(1), episodeId: id(2), runId: id(3) };
export const execution = { framing: { preset: '16:9', stageScale: 'large' }, engineVersion: STAGE_ENGINE_VERSION, capabilityVersion: STAGE_CAPABILITY_VERSION, seed: 7 };
export const beat = { sceneId: 'Scene 01', beatId: 'Beat 01' };
export const manuscriptBody = {
  title: '凌晨两点零七分的撤回', scenes: [{ id: 'Scene 01', title: '深夜', timeAnchor: '02:07',
    objective: '写下室友出差的事实', hook: '旧号上线', beats: [{ id: 'Beat 01', windowIntent: '记事本', emotion: '不安',
      screenAction: '键入后犹豫，删除，再输入客套话。', dialogue: [{ characterId: 'lin', text: '在吗？', delivery: 'sent' }],
      subtext: '观众看见没有发出的真话', triggers: ['旧号上线'], pacing: '原草稿停留足够读完后再删除',
    }],
  }],
};
let sequence = 100;
export async function makeArtifact(kind, body, options = {}) {
  return { schemaVersion: ARTIFACT_SCHEMA_VERSION, ...scope, id: `${ARTIFACT_PREFIX[kind]}:${id(sequence++)}`, kind,
    taskId: id(sequence++), authorRole: { manuscript: 'writer', storyboard: 'cinematographer', audio_cue: 'sound_designer',
      script_candidate: 'script_engineer', script_check: 'stage', qc_report: 'qc_reviewer', asset: 'art_director', project_bible: 'director' }[kind],
    revision: 1, contentHash: await hashContract(body), createdAt: 1000, sceneIds: ['Scene 01'], upstreamRefs: [], summary: '测试交付', body, ...options,
  };
}

export async function finalFixture() {
  const manuscript = await makeArtifact('manuscript', structuredClone(manuscriptBody));
  const manuscriptRef = artifactRef(manuscript);
  const candidate = await makeArtifact('script_candidate', {
    manuscript: manuscriptRef, assets: [], script: '// Scene 01 / Beat 01\n{"op":"wait","ms":3600}\n', execution,
    lineMap: [{ beat, lines: { start: 2, end: 2 } }],
  }, { upstreamRefs: [manuscriptRef] });
  const candidateRef = artifactRef(candidate);
  const check = await makeArtifact('script_check', {
    checkId: id(71), runtimeReport: await fixtureReport(candidate.body.script, execution.framing), candidate: candidateRef, execution, status: 'passed', coverage: 'full', checkedSteps: 1, totalSteps: 1,
    issues: [], timingBasis: 'logical_timeline', sceneStates: [{
      sceneId: 'Scene 01', candidateHash: candidateRef.contentHash, logicalTimeMs: 3600, clock: { time: '02:07', date: null },
      wallpaperRef: '/wallpapers/win7-default.webp', windows: [], focusedWindowId: null, audioLoops: [], camera: { scale: 1, x: 0, y: 0 },
    }],
  }, { upstreamRefs: [candidateRef] });
  const checkRef = artifactRef(check);
  const qc = await makeArtifact('qc_report', {
    candidate: candidateRef, check: checkRef,
    review: await fixtureReview(id(71), candidate.body.script, { title: manuscript.body.title, text: manuscriptMarkdown(manuscript.body) }),
  }, { upstreamRefs: [candidateRef, checkRef] });
  const manuscriptApproval = { protocolVersion: PRODUCTION_PROTOCOL, ...scope, id: id(50), action: 'manuscript',
    target: manuscriptRef, status: 'approved', requestedBy: 'director', decidedBy: 'owner', decidedAt: 1000 };
  return { ...scope, manuscript, candidate, check, qc, manuscriptApproval, currentInputs: [manuscriptRef], execution };
}

export function envelope(inputArtifacts) {
  return { protocolVersion: PRODUCTION_PROTOCOL, ...scope, taskId: id(10), attempt: 1, targetRole: 'script_engineer',
    chatId: id(12), creativeIntent: '', doNotDo: [], stage: 'STORYBOARD_READY', sceneScope: ['Scene 01'], objective: '编译锁定原稿',
    inputArtifacts: inputArtifacts.map(ref => ({ ...ref, summary: '已确认的本场原稿' })), constraints: ['不增加字幕'],
    expectedOutput: 'artifact_ref', outputSchemaVersion: ARTIFACT_SCHEMA_VERSION, idempotencyKey: id(11), permissionRevision: 1, execution,
  };
}

export const qcAssessment = { ruleVersion: QC_RULES.version, verdict: 'PASS', rules: Object.fromEntries(['reading', 'motion', 'occlusion', 'audio_sync'].map(rule => [rule, { status: 'not_applicable', reason: '最小等待夹具，无对应行为' }])), evidence: [], issues: [], preserve: [] };
