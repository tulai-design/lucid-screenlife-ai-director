import { simulatorPath, BUNDLED_STORY_STAGE, stageBinding } from '../stages/registry.ts';
import { REPLAY_PATH, type PublishedWork } from './publication.ts';
import { galgame } from '../stages/galgame/manifest.ts';

const SUMMER_REPLAY = 'summer-sky';
export const BUNDLED_REPLAYS = new Map([[SUMMER_REPLAY, {
  src: `/stories/${SUMMER_REPLAY}/story.jsonl`, stageBinding: stageBinding(galgame.id), framing: galgame.fixedFraming,
}]]);

// Public works are explicit. Studio drafts and the engineering fixture are separate from this list.
export const FEATURED_EXAMPLES: PublishedWork[] = [
  {
    id: 'autumn-camera-2010', title: '相机卡里的最后一张', genre: '青春悬疑',
    description: '大学宿舍里，陈默打开学姐寄来的相机卡，发现一张拍摄于自己离开青岛三周后的欠曝照片。',
    coverUrl: '/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg',
  },
  {
    id: 'seven-day-warranty-2010', title: '七天包换', genre: '桌面怪谈',
    description: '周明在电脑城买下一台二手笔记本。网络断开后，前机主的 QQ 还在收消息。',
    coverUrl: '/stories/seven-day-warranty-2010/assets/door-402.svg',
  },
  {
    id: SUMMER_REPLAY, title: '夏末晴空', genre: '校园青春',
    description: '分班前一天，夏澄擦掉了同桌之间的三八线。我把一封只有七个字的信推了过去。',
    coverUrl: '/galgame/last-train/classroom.webp',
  },
].map(work => {
  const replay = BUNDLED_REPLAYS.get(work.id);
  const updatedAt = work.id === SUMMER_REPLAY ? Date.UTC(2026, 11, 15) : 0;
  return { ...work, updatedAt, episodes: [{
    id: '1', number: 1, title: work.title, description: work.description, coverUrl: work.coverUrl, updatedAt,
    ...(replay ? {
      stageBinding: replay.stageBinding, replayId: work.id, replayUrl: `${REPLAY_PATH}/${work.id}`,
    } : { replayUrl: `${simulatorPath(BUNDLED_STORY_STAGE.id)}?${new URLSearchParams({ story: work.id, autoplay: '1', hud: '0' })}` }),
  }] };
});
