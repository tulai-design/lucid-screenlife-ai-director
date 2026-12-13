import { profileFor, type VoiceLine, type VoiceProfile, type VoiceSheet, type VoiceTake, type VoiceReviewSummary } from '../director/speech.ts';
import type { ProjectAsset, StudioEpisode } from './projectStore.ts';

function sameSettings(a?: Pick<VoiceTake, 'referenceId' | 'speed' | 'direction'>, b?: VoiceProfile) {
  return a?.referenceId === b?.referenceId && a?.speed === b?.speed && a?.direction === b?.direction;
}

function sameLine(a: Partial<VoiceLine>, b: VoiceLine) {
  return a.node === b.node && a.actor === b.actor && a.speaker === b.speaker && a.text === b.text;
}

export function takeMatches(take: VoiceTake, episodeId: string, line: VoiceLine, profile?: VoiceProfile) {
  return take.episodeId === episodeId && sameLine(take, line) && sameSettings(take, profile);
}

/** Free auditions are suggestions only. A human must choose the matching line before binding. */
export function canConfirmTake(take: VoiceTake, episodeId: string, line: VoiceLine, profile?: VoiceProfile) {
  if (take.node) return takeMatches(take, episodeId, line, profile);
  return (!take.episodeId || take.episodeId === episodeId) && take.text === line.text && (!profile || sameSettings(take, profile));
}

export function reviewDubbing(sheet: VoiceSheet, episode: Pick<StudioEpisode, 'id' | 'voiceApprovals'>, profiles: VoiceProfile[] | undefined, assets: ProjectAsset[]) {
  const files = new Map(assets.map(asset => [asset.id, asset]));
  const approvals = new Map(episode.voiceApprovals?.map(item => [item.node, item]));
  const takes = new Map<string, ProjectAsset[]>();
  const byText = new Map<string, string | null>();
  for (const line of sheet.lines) byText.set(line.text, byText.has(line.text) ? null : line.node);
  for (const asset of assets) {
    const take = asset.voiceTake;
    if (take?.episodeId !== episode.id) continue;
    const node = take.node ?? byText.get(take.text);
    if (!node) continue;
    const versions = takes.get(node) ?? [];
    versions.push(asset);
    takes.set(node, versions);
  }
  const rows = sheet.lines.map(line => {
    const profile = profileFor(profiles, line);
    const versions = (takes.get(line.node) ?? []).sort((a, b) => b.addedAt - a.addedAt);
    const current = line.assetId ? files.get(line.assetId) : undefined;
    const candidate = versions.find(item => item.id !== line.assetId && (!current || item.addedAt > current.addedAt) && canConfirmTake(item.voiceTake!, episode.id, line, profile));
    const approval = approvals.get(line.node);
    const approved = approval && approval.assetId === line.assetId;
    const status = !line.voice ? candidate ? '待试听' : '未配音'
      : !current && !line.url ? '文件缺失'
      : approved ? !sameLine(approval, line) ? '台词已改' : !sameSettings(approval.profile, profile) ? '音色已改' : '已确认'
      : current?.voiceTake && !canConfirmTake(current.voiceTake, episode.id, line, profile) ? '录音不符' : '待核对';
    return { ...line, profile, versions, current, candidate, status };
  });
  const stale = rows.filter(row => ['文件缺失', '台词已改', '音色已改', '录音不符'].includes(row.status) || row.status === '待核对' && row.current?.voiceTake);
  const confirmed = rows.filter(row => row.status === '已确认').length;
  const missing = rows.filter(row => !row.voice).length;
  const unverified = rows.filter(row => row.status === '待核对').length;
  const batch = rows.filter(row => row.profile && !row.candidate && (!row.voice || stale.includes(row) && row.status !== '待核对'));
  const blocker = stale.length ? `第 ${stale[0].line} 行${stale[0].status}，请在群聊配音卡或配音工作台核对或移除录音（共 ${stale.length} 句）` : undefined;
  return { ...sheet, rows, batch, missing, unverified, confirmed, blocker, files };
}
export type DubbingReview = ReturnType<typeof reviewDubbing>;

export function voiceReviewSummary(review: DubbingReview): VoiceReviewSummary {
  const { rows, missing, confirmed } = review;
  const bound = rows.length - missing;
  return { total: rows.length, bound, confirmed, missing, pending: bound - confirmed,
    candidates: rows.filter(row => row.candidate).length,
    needsReview: rows.filter(row => row.voice && row.status !== '已确认').slice(0, 20)
      .map(({ node, line, status }) => ({ node, line, status })),
  };
}
