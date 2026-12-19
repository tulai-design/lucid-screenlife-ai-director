import { ArrowRight, BookOpen, Monitor, Play, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PublishedEpisode, PublishedWork } from '../portfolio/publication';
import { simulatorPath, STAGES, type StageId } from './registry';
import './simulators.css';

interface Showcase {
  example: string;
  intro: string;
  backdrop: string;
  enter: string;
}

// Art direction belongs to the gallery. New stages can launch with just a listing.
const showcases: Partial<Record<StageId, Showcase>> = {
  win7: {
    example: 'autumn-camera-2010',
    intro: '回到 2010 年，给 QQ 好友发个窗口抖动，再打开 QQ 音乐听一首老歌。',
    backdrop: '/wallpapers/win7-default.webp',
    enter: '进入桌面',
  },
  galgame: {
    example: 'summer-sky',
    intro: '明天就要重新分班了。趁夏澄还坐在身边，要把那封改了八遍的信递给她吗？',
    backdrop: '/galgame/last-train/classroom.webp',
    enter: '开始故事',
  },
};

interface SimulatorListProps {
  unavailable: boolean;
  works: PublishedWork[];
  onPreview: (cover: string) => void;
  onPlay: (work: PublishedWork, episode: PublishedEpisode) => void;
}

export default function SimulatorList({ unavailable, works, onPreview, onPlay }: SimulatorListProps) {
  return (
    <section className="simulators" aria-labelledby="simulator-title">
      <h1 id="simulator-title">模拟器</h1>
      {unavailable && <p role="status">找不到这个舞台，请从下方选择。</p>}
      <ul aria-label="可体验的舞台">
        {STAGES.map(stage => {
          const showcase = showcases[stage.id];
          const example = works.find(work => work.id === showcase?.example);
          const backdrop = showcase?.backdrop ?? stage.cover;
          const Icon = stage.id === 'galgame' ? BookOpen : stage.id === 'iphone' ? Smartphone : Monitor;
          return (
            <li
              key={stage.id}
              className="simulator-scene"
              data-stage={stage.id}
              onPointerEnter={event => { if (event.pointerType === 'mouse') onPreview(backdrop); }}
              onFocus={() => onPreview(backdrop)}
            >
              <div className="simulator-art" aria-hidden="true">
                <img className="simulator-backdrop" src={backdrop} alt="" />
                {stage.id === 'win7' && (
                  <div className="simulator-monitor">
                    <img src={stage.cover} alt="" width="1280" height="800" />
                  </div>
                )}
                {stage.id === 'galgame' && (
                  <img className="simulator-actor" src="/galgame/last-train/smile.webp" alt="" />
                )}
              </div>
              <div className="simulator-info">
                <span className="simulator-category"><Icon size={16} aria-hidden="true" />{stage.category}</span>
                <h2>{stage.name}</h2>
                <p>{showcase?.intro ?? stage.description}</p>
                <div className="simulator-actions">
                  <Button asChild variant="ghost">
                    <a className="simulator-enter" href={simulatorPath(stage.id)} aria-label={`进入 ${stage.name} 舞台`}>
                      {showcase?.enter ?? '进入舞台'}<ArrowRight size={17} aria-hidden="true" />
                    </a>
                  </Button>
                  {example?.episodes[0] && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="simulator-play"
                      onClick={() => onPlay(example, example.episodes[0])}
                      aria-label={`播放示例《${example.title}》`}
                      title={`《${example.title}》`}
                    >
                      <Play size={15} fill="currentColor" aria-hidden="true" />播放示例
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
