import { simulatorPath, BUNDLED_STORY_STAGE, stageBinding } from '../stages/registry.ts';
import { REPLAY_PATH, type PublishedWork } from './publication.ts';
import { galgame } from '../stages/galgame/manifest.ts';

const SUMMER_REPLAY = 'summer-sky';
const LOOP_REPLAY = 'loop-17-confession';
const GALGAME_REPLAY_IDS = new Set([SUMMER_REPLAY, LOOP_REPLAY]);

export const BUNDLED_REPLAYS = new Map([
  [SUMMER_REPLAY, {
    src: `/stories/${SUMMER_REPLAY}/story.jsonl`, stageBinding: stageBinding(galgame.id), framing: galgame.fixedFraming,
  }],
  [LOOP_REPLAY, {
    src: `/stories/${LOOP_REPLAY}/story.jsonl`, stageBinding: stageBinding(galgame.id), framing: galgame.fixedFraming,
  }],
]);

// Public works are explicit: 2 Win7 Screenlife stories + 2 Galgame visual novel stories.
export const FEATURED_EXAMPLES: PublishedWork[] = [
  {
    id: 'autumn-camera-2010', title: '相机卡里的最后一张', genre: '青春纯爱',
    coverPosition: '83% 40%',
    description: '大学宿舍里，陈默打开学姐寄来的旧相机卡，用美图秀秀提亮暗部，看见她藏了整个秋天的告白。',
  },
  {
    id: 'seven-day-warranty-2010', title: '七天包换', genre: '微恐悬疑',
    coverPosition: '74% 32%',
    description: '周明在电脑城买下一台二手笔记本。扯断网线后的死寂里，前机主的 QQ 还在发来 402 门外的照片。',
  },
  {
    id: SUMMER_REPLAY, title: '夏末晴空', genre: '校园纯爱',
    coverPosition: '91% 42%',
    description: '分班前一天，夏澄借走橡皮擦掉同桌之间的三八线。我把七个字的信推过去，换来她在雨夜车站掌心的回信。',
  },
  {
    id: LOOP_REPLAY, title: '循环第 17 次的告白', genre: '轻喜剧恋爱',
    coverPosition: '85% 32%',
    description: '天台三分钟时间循环：跳闸、广播串台、教导主任突袭。直到第 17 次二倍速喊出表白，才发现是她在偷偷倒带。',
  },
].map(work => {
  const replay = BUNDLED_REPLAYS.get(work.id);
  const coverUrl = `/stories/${work.id}/assets/cover.webp`;
  const titleImageUrl = `/stories/${work.id}/assets/title.webp`;
  const updatedAt = GALGAME_REPLAY_IDS.has(work.id) ? Date.UTC(2026, 11, 15) : 0;
  return { ...work, coverUrl, updatedAt, episodes: [{
    id: '1', number: 1, title: work.title, description: work.description, coverUrl, titleImageUrl, updatedAt,
    ...(replay ? {
      stageBinding: replay.stageBinding, replayId: work.id, replayUrl: `${REPLAY_PATH}/${work.id}`,
    } : { replayUrl: `${simulatorPath(BUNDLED_STORY_STAGE.id)}?${new URLSearchParams({ story: work.id, autoplay: '1', hud: '0' })}` }),
  }] };
});

export interface PublicCatalog {
  published: PublishedWork[];
  showExamples: boolean;
}

// Direct links and simulator examples still work when the owner hides the
// bundled titles. Only the visible list belongs in the gallery and sitemap.
export function catalogWorks({ published, showExamples }: PublicCatalog) {
  const ids = new Set(published.map(work => work.id));
  const examples = FEATURED_EXAMPLES.filter(example => !ids.has(example.id));
  const works = [...published, ...examples];
  const visible = (showExamples ? works : published).filter(work => work.episodes.length > 0);
  return { works, visible, examples: showExamples ? examples : [] };
}

export function workKind(work: PublishedWork, full = false) {
  if (work.episodes[0]?.stageBinding?.stageId === 'galgame') return '视觉小说';
  if (work.episodes.length > 1) return full ? '原创剧集' : '剧集';
  return full ? '屏幕电影' : '短片';
}
