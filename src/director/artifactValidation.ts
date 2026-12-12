import { BUILTIN_SOUND_IDS } from './soundCatalog.ts';
import { z } from 'zod';
import { manuscriptBodySchema, artifactRefSchema, storyboardBodySchema, audioCueBodySchema, qcReportBodySchema, candidateBodySchema, sameArtifact, type ArtifactRef, type ProductionArtifact } from './artifactProtocol.ts';
import { STAGE_ENGINE_VERSION } from './stageEvidence.ts';
import { STAGE_CAPABILITY_VERSION, STAGE_CAPABILITIES } from './stageCapabilities.ts';
import { textSchema, uuidSchema, type ContractIssue } from './productionContract.ts';

export const ARTIFACT_LABELS = { project_bible: '项目设定', manuscript: '原稿', storyboard: '分镜', audio_cue: '声音表', asset: '媒体', script_candidate: '候选剧本', script_check: '试跑凭证', qc_report: '审片报告' } as const;
export const saveManuscriptSchema = manuscriptBodySchema.safeExtend({ idempotencyKey: uuidSchema, previous: artifactRefSchema.optional() });
export const saveStoryboardSchema = z.strictObject({ idempotencyKey: uuidSchema, previous: artifactRefSchema.optional(), summary: textSchema(500), body: storyboardBodySchema });
export const saveAudioCueSchema = z.strictObject({ idempotencyKey: uuidSchema, previous: artifactRefSchema.optional(), summary: textSchema(500), body: audioCueBodySchema });
export const submitQcSchema = z.strictObject({ idempotencyKey: uuidSchema, previous: artifactRefSchema.optional(), summary: textSchema(500), body: qcReportBodySchema });
export const readArtifactSchema = z.strictObject({ ref: artifactRefSchema });
export class ArtifactValidationError extends Error {
  constructor(readonly issues: ContractIssue[]) {
    super(issues.map(issue => issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message).join('；'));
    this.name = 'ArtifactValidationError';
  }
}
export function artifactFailure(code: ContractIssue['code'], message: string, path: ContractIssue['path'] = []): never {
  throw new ArtifactValidationError([{ code, message, path }]);
}
export function bodyRefs(body: unknown): ArtifactRef[] {
  const references = new Map<string, ArtifactRef>();
  function visit(value: unknown) {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const ref = artifactRefSchema.safeParse(value);
    if (ref.success) {
      const prior = references.get(ref.data.id);
      if (prior && JSON.stringify(prior) !== JSON.stringify(ref.data)) artifactFailure('STALE_ARTIFACT', '同一依赖不能引用多个版本');
      references.set(ref.data.id, ref.data);
    } else Object.values(value).forEach(visit);
  }
  visit(body); return [...references.values()];
}
const builtinSounds = new Set<string>(BUILTIN_SOUND_IDS);
export function registeredAnchor(anchor: string) {
  if (anchor.startsWith('window:') && !Object.values(STAGE_CAPABILITIES).some(capability => (capability.windows as readonly string[]).includes(anchor.slice(7)))) return false;
  return Object.values(STAGE_CAPABILITIES).some(capability => capability.anchors.some(pattern => {
    const regex = '^' + pattern.split(/(<[^>]+>)/g).map(part => part.startsWith('<') ? '[A-Za-z0-9_-]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$';
    return new RegExp(regex).test(anchor);
  }));
}
export function validateArtifactCapabilities(kind: ProductionArtifact['kind'], body: unknown, available: readonly ArtifactRef[]) {
  const problems: ContractIssue[] = [];
  const issue = (code: ContractIssue['code'], path: ContractIssue['path'], message: string) => problems.push({ code, path, message });
  for (const ref of bodyRefs(body)) {
    const current = available.find(value => value.id === ref.id);
    if (!current) issue(ref.kind === 'asset' ? 'ASSET_MISSING' : 'STALE_ARTIFACT', ['upstreamRefs', ref.id], '依赖不在当前可用工件目录');
    else if (!sameArtifact(current, ref)) issue('STALE_ARTIFACT', ['upstreamRefs', ref.id], '依赖版本或作用域不匹配');
  }
  if (kind === 'storyboard') {
    const value = storyboardBodySchema.parse(body);
    if (value.execution.capabilityVersion !== STAGE_CAPABILITY_VERSION || value.execution.engineVersion !== STAGE_ENGINE_VERSION) issue('VERSION_MISMATCH', ['execution'], '请使用当前舞台引擎和能力版本');
    value.scenes.forEach((scene, si) => {
      if (scene.initialLayout.windows.filter(window => window.focused).length > 1) issue('INVALID_CONTRACT', ['scenes', si, 'initialLayout'], '只能有一个焦点窗口');
      for (const window of scene.initialLayout.windows) if (!Object.values(STAGE_CAPABILITIES).some(capability => (capability.windows as readonly string[]).includes(window.appId))) issue('CAPABILITY_MISSING', ['scenes', si, 'initialLayout', window.appId], '未登记的舞台应用');
      scene.beats.forEach((beat, bi) => {
        for (const anchor of [...beat.anchors, beat.camera.focus]) if (!registeredAnchor(anchor)) issue('CAPABILITY_MISSING', ['scenes', si, 'beats', bi, 'anchors'], `未登记锚点 ${anchor}；运行态可见性另由试跑检查`);
      });
    });
  }
  if (kind === 'audio_cue') {
    const value = audioCueBodySchema.parse(body);
    if (value.capabilityVersion !== STAGE_CAPABILITY_VERSION) issue('VERSION_MISMATCH', ['capabilityVersion'], '声音能力版本已变化');
    value.cues.forEach((cue, i) => {
      if (cue.source.kind === 'builtin' && !builtinSounds.has(cue.source.soundId)) issue('CAPABILITY_MISSING', ['cues', i, 'source'], '未登记的内置音源');
      if (cue.action === 'fade') issue('CAPABILITY_MISSING', ['cues', i, 'action'], '当前舞台尚未提供音轨淡变');
    });
  }
  if (problems.length) throw new ArtifactValidationError(problems);
}
export function manuscriptMarkdown(body: Extract<ProductionArtifact, { kind: 'manuscript' }>['body']) {
  if (body.markdown !== undefined) return body.markdown;
  return `# ${body.title}\n\n` + body.scenes.map(scene => `## ${scene.id} ${scene.title}\n\n时间：${scene.timeAnchor}\n\n目标：${scene.objective}\n\n` + scene.beats.map(beat =>
    `### ${beat.id}\n\n窗口：${beat.windowIntent}；情绪：${beat.emotion}\n\n画面行为：${beat.screenAction}\n\n对白：${beat.dialogue.map(line => `${line.characterId}（${line.delivery}）：${line.text}`).join('\n')}\n\n潜台词：${beat.subtext}\n\n触发：${beat.triggers.join('；')}\n\n节奏：${beat.pacing}`
  ).join('\n\n') + `\n\n钩子：${scene.hook}`).join('\n\n');
}

/** Shared server preflight and browser validation. Body references resolve before any write. */
export function validateArtifactDependencies(kind: ProductionArtifact['kind'], body: unknown, dependencies: ProductionArtifact[]) {
  const manuscript = dependencies.find(item => item.kind === 'manuscript');
  const problems: ContractIssue[] = [];
  const beats = (sceneId: string, beatId: string, path: ContractIssue['path']) => {
    if (manuscript?.body.markdown) return;
    if (manuscript?.kind !== 'manuscript' || !manuscript.body.scenes.some(scene => scene.id === sceneId && scene.beats.some(beat => beat.id === beatId)))
      problems.push({ code: 'INVALID_CONTRACT', path, scene: { sceneId, beatId }, message: 'Scene/Beat 不存在于锁定原稿' });
  };
  if (kind === 'storyboard') {
    const value = storyboardBodySchema.parse(body);
    if (new Set(value.scenes.map(scene => scene.sceneId)).size !== value.scenes.length) artifactFailure('INVALID_CONTRACT', '场次重复', ['scenes']);
    value.scenes.forEach((scene, si) => {
      if (new Set(scene.beats.map(beat => beat.beatId)).size !== scene.beats.length) artifactFailure('INVALID_CONTRACT', 'Beat 重复', ['scenes', si, 'beats']);
      if (new Set(scene.initialLayout.windows.map(window => window.instanceId)).size !== scene.initialLayout.windows.length) artifactFailure('INVALID_CONTRACT', '窗口实例重复', ['scenes', si, 'initialLayout']);
      scene.beats.forEach((beat, bi) => {
        beats(scene.sceneId, beat.beatId, ['scenes', si, 'beats', bi]);
        for (const ref of beat.assets) {
          const asset = dependencies.find(item => sameArtifact(item, ref));
          if (asset?.kind !== 'asset' || asset.body.mediaType !== 'image') artifactFailure('ASSET_MISSING', '分镜需要图片素材', ['scenes', si, 'beats', bi, 'assets']);
        }
      });
    });
  }
  if (kind === 'audio_cue') {
    const value = audioCueBodySchema.parse(body);
    [...value.cues, ...value.silence].forEach((cue, i) => beats(cue.beat.sceneId, cue.beat.beatId, ['cues', i, 'beat']));
    if (new Set(value.cues.map(cue => cue.id)).size !== value.cues.length) artifactFailure('INVALID_CONTRACT', '声音事件 ID 重复', ['cues']);
    value.cues.forEach((cue, i) => {
      if (cue.source.kind !== 'asset') return;
      const ref = cue.source.ref;
      const asset = dependencies.find(item => sameArtifact(item, ref));
      if (asset?.kind !== 'asset' || asset.body.mediaType !== 'audio') artifactFailure('ASSET_MISSING', '声音表需要音频素材', ['cues', i, 'source']);
    });
  }
  if (kind === 'script_candidate') {
    const value = candidateBodySchema.parse(body);
    value.lineMap.forEach((row, i) => { beats(row.beat.sceneId, row.beat.beatId, ['lineMap', i]);
      if (row.lines.end > value.script.split(/\r?\n/).length) artifactFailure('INVALID_CONTRACT', '映射行号超出候选原文', ['lineMap', i, 'lines']);
    });
  }
  if (problems.length) throw new ArtifactValidationError(problems);
}
export function artifactIssues(error: unknown): ContractIssue[] {
  if (error instanceof ArtifactValidationError) return error.issues.slice(0, 30);
  if (error instanceof z.ZodError) return error.issues.slice(0, 30).map(issue => ({ code: 'INVALID_CONTRACT', path: issue.path.map(key => typeof key === 'number' ? key : String(key)).slice(0, 20), message: issue.message.slice(0, 500) }));
  return [{ code: 'INVALID_CONTRACT', path: [], message: (error instanceof Error ? error.message : '工件操作失败').slice(0, 500) }];
}
