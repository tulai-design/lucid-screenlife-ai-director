import type { StudioChatSummary, StudioEpisode, ProjectAsset, ProjectSummary } from './projectStore';
import { database } from './workspaceDatabase';
import { FEATURED_EXAMPLES } from '../portfolio/works';
import { bundledAssetType } from '../director/projectAssets';
import { resolveStoryAssetUrl, type StoryProjectManifest } from '../director/storyLoader';
import type { CoverCrop } from '../portfolio/publicationArtwork';

export const landscapes = [
  ['dawn', '朝霞'], ['tide', '潮汐'], ['violet', '暮色'], ['daybreak', '晴空'], ['ember', '落日'], ['mist', '远山'],
].map(([id, name]) => ({ ref: `landscape:${id}`, name, url: `/brand/landscapes/${id}.webp` }));

export function defaultLandscape(id: string, offset = 0) {
  let seed = 2166136261;
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return landscapes[(((seed ^ (seed >>> 16)) >>> 0) + offset) % landscapes.length];
}

export function formatUpdated(timestamp: number) {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚更新';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

export function projectEpisode({ id, number, title, updatedAt, script, manuscriptApprovalId, selectedManuscriptId, publicationArtwork }: StudioEpisode) {
  const status = script.trim() ? '已有剧本' : manuscriptApprovalId ? '原稿已定稿' : selectedManuscriptId ? '已选原稿' : '暂无剧本';
  return { id, number, title, updatedAt, status, cover: publicationArtwork?.cover };
}

type Episode = ReturnType<typeof projectEpisode>;

// Only the library needs cross-project episode information. Don't retain scripts or chat bodies here.
export async function readGalleryEpisodes() {
  const db = await database();
  const request = db.transaction('episodes').objectStore('episodes').openCursor();
  const groups = new Map<string, Episode[]>();
  return new Promise<typeof groups>((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const row = request.result;
      if (!row) return resolve(groups);
      const episode: StudioEpisode = row.value;
      const group = groups.get(episode.projectId) ?? [];
      group.push(projectEpisode(episode));
      groups.set(episode.projectId, group);
      row.continue();
    };
  });
}

type ChatActivity = Pick<StudioChatSummary, 'id' | 'updatedAt' | 'episodeId'>;
export function latestProjectChats(chats: ChatActivity[]) {
  const recent = new Map<string, ChatActivity>();
  for (const chat of chats) {
    if ((recent.get(chat.episodeId)?.updatedAt ?? -1) >= chat.updatedAt) continue;
    recent.set(chat.episodeId, chat);
  }
  return recent;
}

type Activity = Pick<Episode, 'id' | 'number' | 'updatedAt'>;
function activity(episode: Activity, recent: Map<string, ChatActivity>) {
  return Math.max(episode.updatedAt, recent.get(episode.id)?.updatedAt ?? 0);
}
export function byLastEdit<T extends Activity>(episodes: T[], recent: Map<string, ChatActivity>) {
  return [...episodes].sort((a, b) => activity(b, recent) - activity(a, recent) || b.number - a.number);
}

export function galleryEntry(project: ProjectSummary, episodes: Episode[], recent: Map<string, ChatActivity>, sample?: StoryProjectManifest) {
  const ordered = byLastEdit(episodes, recent);
  const episode = ordered[0];
  const example = sample && FEATURED_EXAMPLES.find(entry => entry.id === project.id);
  const original = sample && project.title === sample.title;
  return {
    ...project, sample, episode,
    title: original ? example?.title ?? project.title.split('（')[0] : project.title,
    description: project.description || example?.description || sample?.description || '',
    poster: example?.coverUrl, genre: example?.genre ?? sample?.tags?.slice(0, 2).join(' · '),
    cover: ordered.find(item => item.cover)?.cover,
    chatId: episode ? recent.get(episode.id)?.id : undefined,
    updatedAt: Math.max(project.updatedAt, episode ? activity(episode, recent) : 0),
  };
}
export type GalleryEntry = ReturnType<typeof galleryEntry>;
export interface GalleryPicture { file?: Blob; url?: string; crop?: CoverCrop }

export function galleryPicture(entry: GalleryEntry, assets: ProjectAsset[], choice = entry.libraryCover): GalleryPicture {
  const images = assets.filter(asset => asset.type.startsWith('image/'));
  const findFile = (ref: string) => images.find(asset => `asset:${asset.id}` === ref)?.file;
  if (choice) {
    const preset = landscapes.find(image => image.ref === choice);
    if (preset) return preset;
    const file = findFile(choice);
    if (file) return { file };
  }
  if (entry.cover) {
    const { ref, crop } = entry.cover;
    const file = findFile(ref);
    if (file) return { file, crop };
    if (entry.sample?.assets?.includes(ref) && bundledAssetType(ref)?.startsWith('image/')) {
      return { url: resolveStoryAssetUrl(ref, entry.sample.baseUrl), crop };
    }
  }
  if (entry.poster) return { url: entry.poster };
  // A background usually reads better at thumbnail size than an avatar or expression sheet.
  const rank = (asset: ProjectAsset) => /封面|海报|poster|cover/i.test(asset.name) ? 2
    : /背景|场景|background|scene|(?:^|[-_])bg[.\-_]/i.test(asset.name) ? 1 : 0;
  const candidate = images.filter(asset => !/头像|表情|立绘|avatar|portrait|sprite|icon/i.test(asset.name))
    .sort((a, b) => rank(b) - rank(a) || b.file.size - a.file.size)[0];
  return candidate ? { file: candidate.file } : defaultLandscape(entry.id);
}
