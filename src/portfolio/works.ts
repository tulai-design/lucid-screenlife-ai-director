import { simulatorPath, BUNDLED_STORY_STAGE } from '../stages/registry.ts';
import type { PublishedWork } from './publication';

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
    id: 'secondhand-laptop-2010', title: '1400 块的二手本', genre: '推理悬疑',
    description: '一台 1400 元的笔记本，一封躺在桌面上的卖家留字。线索散落在窗口、文件和聊天记录里。',
    coverUrl: '/posters/secondhand-laptop-2010.webp',
  },
].map(work => ({ ...work, updatedAt: 0, episodes: [{
  id: '1', number: 1, title: work.title, description: work.description, coverUrl: work.coverUrl, updatedAt: 0,
  replayUrl: `${simulatorPath(BUNDLED_STORY_STAGE.id)}?${new URLSearchParams({ story: work.id, autoplay: '1', hud: '0' })}`,
}] }));
