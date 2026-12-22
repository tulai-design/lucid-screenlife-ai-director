import { creativeBrief, sameBrief, type CreativeBrief } from '../director/creativeBrief.ts';
import { artifactRef, sameArtifact, type ArtifactRef } from '../director/artifactProtocol.ts';
import { DESIGN_LABELS, DESIGN_SECTIONS, designBlocks, designDecisionSchema, designDraftSchema,
  type DesignDecision, type DesignDraft, type DesignSection } from '../director/designPlan.ts';
import { ARTIFACT_STORES, currentArtifact, notifyArtifacts, prepareArtifact, readArtifact } from './artifactStore.ts';
import type { QueuedChatMessage } from './messageQueue.ts';
import type { StudioChat, StudioEpisode } from './projectStore.ts';
import { database, result, write } from './workspaceDatabase.ts';

type SheetRefs = Partial<Record<DesignSection, ArtifactRef>>;
const PLAN_FIELDS = [...DESIGN_SECTIONS, 'creativeIntent', 'doNotDo'] as const;
export type PlanField = typeof PLAN_FIELDS[number];
export const PLAN_LABELS = { ...DESIGN_LABELS, creativeIntent: '想保留的效果和原因', doNotDo: '不要做的事' };
export type PlanEdits = Partial<Record<PlanField, string>>;
interface PlanVersion { refs: SheetRefs; creativeBrief: CreativeBrief; changed: PlanField[]; continuationId?: string }
export interface DesignPlan extends Pick<QueuedChatMessage, 'model' | 'reasoningEffort'> {
  baseRevision: number;
  selectedManuscriptId?: string;
  approvalId?: string;
  manuscript?: ArtifactRef;
  request: string;
  creativeBrief: CreativeBrief;
  assets: ArtifactRef[];
  attachments: ArtifactRef[];
  anchors?: string[];
  sections: DesignDraft;
  versions: PlanVersion[];
  pending?: DesignSection[];
}
export function planFields(plan: DesignPlan): PlanEdits {
  return { ...plan.sections, creativeIntent: plan.creativeBrief.creativeIntent, doNotDo: plan.creativeBrief.doNotDo.join('\n') };
}
export interface DesignChange { revision: number; edits: PlanEdits; shoot: boolean; tulaiTerms?: QueuedChatMessage['tulaiTerms'] }
export interface DesignPick { planId: string; revision: number }
export class DesignConflict extends Error {
  constructor(readonly latest: DesignPlan, readonly conflicts: PlanField[]) {
    super(`${conflicts.map(key => PLAN_LABELS[key]).join('、')}已在另一处修改。请核对后再保存或开拍。`);
  }
}
function planFor(chat: StudioChat, id: string) {
  const plan = chat.messages.find(item => item.id === id)?.designPlan;
  if (!plan) throw Error('找不到这份拍摄方案');
  return plan;
}
function checkBase(plan: DesignPlan, episode: StudioEpisode) {
  if (episode.revision !== plan.baseRevision || episode.manuscriptApprovalId !== plan.approvalId || episode.selectedManuscriptId !== plan.selectedManuscriptId) {
    throw Error('本集剧本或定稿已变化。请根据最新内容重新整理方案。');
  }
}
export async function requireDesignPick(tx: IDBTransaction, chat: StudioChat, episode: StudioEpisode, pick: DesignPick | DesignDecision, runId: string) {
  const plan = planFor(chat, pick.planId);
  checkBase(plan, episode);
  const version = plan.versions[pick.revision - 1];
  if (!version || version.continuationId !== runId || !plan.manuscript) throw Error('找不到这次开拍选定的方案版本');
  const refs = Object.values(version.refs);
  if ('sheets' in pick) {
    if (!sameArtifact(plan.manuscript, pick.manuscript) || plan.request !== pick.request ||
        pick.attachments.length !== plan.attachments.length || plan.attachments.some((ref, index) => !sameArtifact(ref, pick.attachments[index])) ||
        !sameBrief(version.creativeBrief, pick.creativeBrief) || refs.length !== pick.sheets.length ||
        !refs.every(ref => pick.sheets.some(sheet => sameArtifact(sheet.ref, ref)))) throw Error('开拍清单与已选版本不符');
  }
  for (const ref of [...refs, ...plan.attachments]) await currentArtifact(tx, ref);
}
export async function loadDesignDecision(chat: StudioChat, pick: DesignPick): Promise<DesignDecision> {
  const plan = planFor(chat, pick.planId);
  const version = plan.versions[pick.revision - 1];
  if (!version || !plan.manuscript) throw Error('找不到这次开拍选定的方案版本');
  const scope = { projectId: chat.projectId, episodeId: chat.episodeId, actor: 'owner' as const };
  const sheets = await Promise.all(Object.values(version.refs).map(async ref => ({ ref, body: (await readArtifact(scope, ref)).body })));
  return designDecisionSchema.parse({ ...pick, chatId: chat.id, manuscript: plan.manuscript, request: plan.request, attachments: plan.attachments, creativeBrief: version.creativeBrief, sheets });
}

export async function saveDesignPlan(projectId: string, chatId: string, planId: string, change: DesignChange): Promise<StudioChat> {
  const db = await database();
  // Preparation can race another tab. Rebase disjoint edits against its committed manifest.
  for (let attempt = 0; attempt < 3; attempt++) {
    const chat = await result<StudioChat>(db.transaction('chats').objectStore('chats').get(chatId));
    if (chat?.projectId !== projectId) throw Error('方案已不属于当前项目');
    const plan = planFor(chat, planId);
    if (!Number.isSafeInteger(change.revision) || change.revision < 0 || change.revision > plan.versions.length) throw Error('方案基准版本无效');
    const last = plan.versions.at(-1);
    const sections = { ...plan.sections };
    const fields = planFields(plan);
    const intentions = change.edits.creativeIntent ?? plan.creativeBrief.creativeIntent;
    const exclusions = change.edits.doNotDo?.split('\n').map(item => item.trim()).filter(Boolean) ?? plan.creativeBrief.doNotDo;
    if (intentions.length > 4000 || exclusions.length > 60 || exclusions.some(item => item.length > 500)) {
      throw Error('创作意图最多 4,000 字。禁区最多 60 条，每条最多 500 字。');
    }
    const brief = creativeBrief({ creativeIntent: intentions, doNotDo: exclusions });
    const nextFields = { ...change.edits, creativeIntent: brief.creativeIntent, doNotDo: brief.doNotDo.join('\n') };
    const changed = PLAN_FIELDS.filter(key => key in change.edits && (nextFields[key]?.trim() || '') !== (fields[key] ?? ''));
    for (const key of DESIGN_SECTIONS) {
      if (!changed.includes(key)) continue;
      const text = change.edits[key]?.trim();
      if (text) sections[key] = text;
      else delete sections[key];
    }
    if (!designDraftSchema.safeParse(sections).success) throw Error('至少保留一项设计，每项最多 12,000 字');
    const concurrent = new Set(plan.versions.slice(change.revision).flatMap(version => version.changed));
    const conflicts = PLAN_FIELDS.filter(key => concurrent.has(key) && (change.shoot || changed.includes(key)) &&
      !(key in change.edits && !changed.includes(key)));
    if (conflicts.length) throw new DesignConflict(plan, conflicts);
    const scope = { projectId, episodeId: chat.episodeId, chatId, actor: 'owner' as const, runId: crypto.randomUUID(), taskId: planId };
    const source = plan.manuscript ? undefined : await prepareArtifact(scope, { kind: 'manuscript', shootingSource: true, idempotencyKey: 'source',
      summary: '拍摄方案原文', body: { title: '拍摄方案原文', markdown: plan.request, scenes: [] } });
    const manuscript = source ? artifactRef(source.payload) : plan.manuscript!;
    const prepared = source ? [source] : [];
    const refs: SheetRefs = {};
    const pending: DesignSection[] = [];
    for (const section of DESIGN_SECTIONS) {
      const markdown = sections[section];
      if (!markdown) continue;
      const ref = last?.refs[section];
      if (ref && !changed.includes(section)) {
        refs[section] = ref;
        if (plan.pending?.includes(section)) pending.push(section);
        continue;
      }
      const prior = ref && await readArtifact(scope, ref);
      const blocks = designBlocks(markdown, prior?.kind === 'design_sheet' ? prior.body.blocks : [], plan.assets, plan.anchors);
      if (blocks.some(block => block.pending)) pending.push(section);
      const sheet = await prepareArtifact(scope, { kind: 'design_sheet', summary: `${DESIGN_LABELS[section]} · 方案 v${plan.versions.length + 1}`,
        body: { planId, originChatId: chatId, manuscript, section, blocks }, idempotencyKey: section }, undefined, source ? [source.payload] : []);
      prepared.push(sheet);
      refs[section] = artifactRef(sheet.payload);
    }
    if (change.shoot && pending.length) throw Error(`${pending.map(key => DESIGN_LABELS[key]).join('、')}有待定位段落，请为每段指定不同的 Scene / Beat 标题`);
    const updated = await write(ARTIFACT_STORES, async tx => {
      const chats = tx.objectStore('chats');
      const current = await result<StudioChat>(chats.get(chatId));
      if (current?.projectId !== projectId || current.episodeId !== chat.episodeId) throw Error('会话或剧集已变更');
      const live = planFor(current, planId);
      if (live.versions.length !== plan.versions.length) return;
      checkBase(live, await result<StudioEpisode>(tx.objectStore('episodes').get(chat.episodeId)));
      const versions = [...live.versions];
      if (changed.length || !last) versions.push({ refs, creativeBrief: brief, changed });
      const version = versions.at(-1)!;
      if (last && !changed.length && (!change.shoot || version.continuationId)) return current;
      for (const item of prepared) await item.commit(tx);
      for (const ref of Object.values(refs)) await currentArtifact(tx, ref);
      let messageQueue = current.messageQueue;
      if (change.shoot) {
        const entry: QueuedChatMessage = { id: crypto.randomUUID(), version: 0, model: live.model, reasoningEffort: live.reasoningEffort, tulaiTerms: change.tulaiTerms,
          text: `按第 ${versions.length} 版拍摄方案开拍。`, sources: [], files: [], designPick: { planId, revision: versions.length } };
        versions[versions.length - 1] = { ...version, continuationId: entry.id };
        messageQueue = { ...messageQueue, items: [entry, ...messageQueue?.items ?? []], paused: undefined };
      }
      const designPlan = { ...live, manuscript, versions, sections, pending, creativeBrief: brief };
      const next = { ...current, messageQueue, updatedAt: Date.now(), messages: current.messages.map(item => item.id === planId ? { ...item, designPlan } : item) };
      await result(chats.put(next));
      return next;
    });
    if (updated) {
      notifyArtifacts(projectId);
      return updated;
    }
  }
  throw Error('方案正在另一处编辑，请重试');
}
