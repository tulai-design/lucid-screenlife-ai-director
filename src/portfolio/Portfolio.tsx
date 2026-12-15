import { Button } from '@/components/ui/button';
import LucidLogo, { LucidMark } from '../components/LucidLogo';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Compass,
  ExternalLink,
  Film,
  Heart,
  Info,
  Layers,
  ListVideo,
  Monitor,
  Play,
  Plus,
  Search,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  PRODUCT_NAME,
  PUBLISHER_NAME,
  PUBLISHER_URL,
  REPOSITORY_URL,
  SITE_DOMAIN,
  SUPPORT_PATH,
  TULAI_LOGO_DARK,
} from '../branding';
import { SIMULATOR_PATH, STUDIO_PATH } from '../director/stageApi';
import { demoStudioPath, studioDemoEnabled } from '../studio/demoConfig';
import {
  EXAMPLES_HEADER,
  PORTFOLIO_API,
  WORK_PATH,
  workHref,
  type PublishedEpisode,
  type PublishedWork,
} from './publication';
import { FEATURED_EXAMPLES } from './works';
import {
  formatClock,
  formatEpisodeCount,
  formatReleaseYear,
  readProgress,
  readWatchlist,
  saveWatchProgress,
  toggleWatchlistId,
  type WatchProgress,
} from './storage';
import { CinemaPlayer } from './CinemaPlayer';
import { DockLight } from './DockLight';
import { SearchModal } from './SearchModal';
import { STAGES } from '../stages/registry';
import SimulatorList from '../stages/SimulatorList';
import './portfolio.css';

type NavTab = 'home' | 'catalog' | 'watchlist' | 'history' | 'simulator';

interface RouteState {
  tab: NavTab;
  unavailable?: boolean;
  workId?: string;
  episodeId?: string;
  autoPlay: boolean;
}

function parseRoute(): RouteState {
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  const workId = path.startsWith(`${WORK_PATH}/`)
    ? decodeURIComponent(path.slice(WORK_PATH.length + 1))
    : undefined;
  if (path && path !== WORK_PATH && !workId) {
    return { tab: 'simulator', autoPlay: false, unavailable: path !== SIMULATOR_PATH };
  }
  const tab = workId ? window.history.state?.tab : params.get('tab');
  return {
    tab: tab === 'catalog' || tab === 'watchlist' || tab === 'history' || (workId && tab === 'simulator') ? tab : 'home',
    workId,
    episodeId: params.get('episode') ?? undefined,
    autoPlay: params.get('play') === '1',
  };
}

function tabHref(tab: NavTab) {
  if (tab === 'simulator') return SIMULATOR_PATH;
  return tab === 'home' ? '/' : `/?tab=${tab}`;
}

function buildRouteUrl(workId: string, episodeId?: string, play?: boolean): string {
  const base = workHref(workId, episodeId);
  if (!play) return base;
  return base.includes('?') ? `${base}&play=1` : `${base}?play=1`;
}

function ArtworkTitle({ text, imageUrl, font }: { text: string; imageUrl?: string; font?: import('./publicationArtwork').PublicationTitleFont }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  return imageUrl && failedUrl !== imageUrl
    ? <img className="cinema-title-artwork" src={imageUrl} alt={text} onError={() => setFailedUrl(imageUrl)} />
    : font ? <span className="publication-title-text" data-title-font={font}>{text}</span> : text;
}

function HorizontalRail({
  id,
  title,
  subtitle,
  action,
  className = '',
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ back: false, next: false });
  const headingId = `${id}-heading`;

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const sync = () => {
      const back = el.scrollLeft > 4;
      const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setEdges((prev) => (prev.back === back && prev.next === next ? prev : { back, next }));
    };
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener('scroll', sync, { passive: true });
    sync();
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', sync);
    };
  }, [children]);

  const shift = (dir: number) => {
    const el = railRef.current;
    if (!el || !el.firstElementChild) return;
    const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 16;
    const step = el.firstElementChild.getBoundingClientRect().width + gap;
    const cards = Math.max(1, Math.floor(el.clientWidth / step));
    el.scrollBy({
      left: dir * step * cards,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  };

  return (
    <section id={id} className={`cinema-section ${className}`} aria-labelledby={headingId}>
      <header className="cinema-section-header">
        <div className="cinema-section-heading">
          <h2 id={headingId}>
            <span>{title}</span>
            <ChevronRight size={19} className="cinema-heading-arrow" aria-hidden="true" />
          </h2>
          {subtitle && <span className="cinema-section-subtitle">{subtitle}</span>}
        </div>
        <div className="cinema-section-tools">
          {action}
          {(edges.back || edges.next) && (
            <div className="cinema-rail-arrows">
              <button
                type="button"
                disabled={!edges.back}
                onClick={() => shift(-1)}
                aria-label={`向左浏览${title}`}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                disabled={!edges.next}
                onClick={() => shift(1)}
                aria-label={`向右浏览${title}`}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="cinema-rail" ref={railRef}>
        {children}
      </div>
    </section>
  );
}

interface WatchEntry {
  work: PublishedWork;
  episode: PublishedEpisode;
  progress: WatchProgress;
}

function ResumeCard({
  entry,
  onPlay,
  onOpenDetail,
}: {
  entry: WatchEntry;
  onPlay: (work: PublishedWork, episode: PublishedEpisode) => void;
  onOpenDetail: (work: PublishedWork, episode: PublishedEpisode) => void;
}) {
  const { work, episode, progress } = entry;
  const pct = Math.min(100, (progress.position / progress.duration) * 100);
  return (
    <article className="cinema-resume-card">
      <button
        type="button"
        className="cinema-resume-media"
        onClick={() => onPlay(work, episode)}
        aria-label={`继续观看《${work.title}》第 ${episode.number} 集`}
      >
        <img src={episode.coverUrl} alt="" loading="lazy" />
        <span className="cinema-media-play" aria-hidden="true">
          <Play size={18} fill="currentColor" />
        </span>
        <div className="cinema-resume-overlay">
          <span className="cinema-resume-time">看到 {formatClock(progress.position)}</span>
          <div className="cinema-progress-bar" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>
      </button>
      <div className="cinema-resume-copy">
        <button
          type="button"
          className="cinema-resume-title"
          onClick={() => onOpenDetail(work, episode)}
        >
          {work.title}
        </button>
        <p>
          第 {episode.number} 集
          {episode.title && episode.title !== work.title ? ` · ${episode.title}` : ''}
        </p>
      </div>
    </article>
  );
}

function PosterCard({
  work,
  saved,
  onToggleWatchlist,
  onOpenDetail,
  onPlay,
}: {
  work: PublishedWork;
  saved: boolean;
  onToggleWatchlist: (workId: string) => void;
  onOpenDetail: (work: PublishedWork) => void;
  onPlay: (work: PublishedWork, episode: PublishedEpisode) => void;
}) {
  const firstEpisode = work.episodes[0];

  return (
    <article className="cinema-poster-card">
      <div className="cinema-poster-frame">
        <button
          type="button"
          className="cinema-poster-trigger"
          onClick={() => onOpenDetail(work)}
          aria-label={`查看《${work.title}》详情与选集`}
        >
          <img src={work.coverUrl} style={{ objectPosition: work.coverPosition }} alt="" loading="lazy" />
          <div className="cinema-poster-scrim" aria-hidden="true" />
          <div className="cinema-poster-content">
            <span className="cinema-brand-tag">
              <LucidMark className="cinema-brand-mark-mini" />
              {workKind(work)}
            </span>
            <h3>{work.title}</h3>
            <p className="cinema-poster-meta">
              {work.genre ? <span>{work.genre}</span> : null}
              <span>{formatEpisodeCount(work.episodes.length)}</span>
            </p>
          </div>
        </button>

        <div className="cinema-poster-quick">
          {firstEpisode && (
            <button
              type="button"
              className="cinema-poster-action is-play"
              onClick={() => onPlay(work, firstEpisode)}
              aria-label={`立即播放《${work.title}》`}
            >
              <Play size={14} fill="currentColor" />
            </button>
          )}
          <button
            type="button"
            className={`cinema-poster-action ${saved ? 'is-saved' : ''}`}
            onClick={() => onToggleWatchlist(work.id)}
            aria-label={saved ? `从我的片单移除《${work.title}》` : `加入我的片单《${work.title}》`}
            aria-pressed={saved}
          >
            {saved ? <Check size={14} /> : <Plus size={14} />}
          </button>
        </div>
      </div>
    </article>
  );
}

function HeroSpotlight({
  works,
  activeIndex,
  onChangeIndex,
  progressMap,
  watchlist,
  onToggleWatchlist,
  onPlay,
  onOpenDetail,
}: {
  works: PublishedWork[];
  activeIndex: number;
  onChangeIndex: (next: number) => void;
  progressMap: WatchProgress[];
  watchlist: string[];
  onToggleWatchlist: (workId: string) => void;
  onPlay: (work: PublishedWork, episode: PublishedEpisode) => void;
  onOpenDetail: (work: PublishedWork, episode?: PublishedEpisode) => void;
}) {
  const picks = works.slice(0, 6);
  const safeIdx = picks.length > 0 ? activeIndex % picks.length : 0;
  const heroWork = picks[safeIdx];
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [paused, setPaused] = useState(false);

  // Subtle auto-rotation on idle
  useEffect(() => {
    if (picks.length < 2 || paused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      onChangeIndex((safeIdx + 1) % picks.length);
    }, 7500);
    return () => window.clearInterval(timer);
  }, [picks.length, paused, safeIdx, onChangeIndex]);

  if (!heroWork) return null;

  const workProgress = progressMap.find(
    (row) =>
      row.workId === heroWork.id &&
      heroWork.episodes.some((ep) => ep.id === row.episodeId && ep.updatedAt === row.version)
  );
  const resumeEpisode =
    heroWork.episodes.find((ep) => ep.id === workProgress?.episodeId) ?? heroWork.episodes[0];
  const isSaved = watchlist.includes(heroWork.id);

  const sidePicks =
    picks.length > 1
      ? [picks[(safeIdx + 1) % picks.length], picks[(safeIdx + 2) % picks.length]].slice(
          0,
          Math.min(2, picks.length - 1)
        )
      : [];

  const move = (dir: number) => {
    if (picks.length < 2) return;
    onChangeIndex((safeIdx + dir + picks.length) % picks.length);
  };

  return (
    <section
      className="cinema-spotlight"
      aria-labelledby="cinema-spotlight-heading"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <header className="cinema-spotlight-bar">
        <h2 id="cinema-spotlight-heading">
          <span>精选推荐</span>
          <ChevronRight size={19} className="cinema-heading-arrow" aria-hidden="true" />
        </h2>
        {picks.length > 1 && (
          <div className="cinema-rail-arrows">
            <button type="button" onClick={() => move(-1)} aria-label="上一部推荐">
              <ChevronLeft size={16} />
            </button>
            <button type="button" onClick={() => move(1)} aria-label="下一部推荐">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </header>

      <div className="cinema-spotlight-grid" data-side-count={sidePicks.length}>
        {/* Primary Hero Feature Card */}
        <div
          className="cinema-hero-card"
          role="group"
          aria-roledescription="轮播"
          aria-label="精选作品"
          onTouchStart={(event) => {
            const touch = event.touches[0];
            if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            const touch = event.changedTouches[0];
            if (!start || !touch || picks.length < 2) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
              move(dx > 0 ? -1 : 1);
            }
          }}
        >
          <img
            key={heroWork.id}
            src={heroWork.coverUrl}
            style={{ objectPosition: heroWork.coverPosition }}
            alt=""
            className="cinema-hero-backdrop"
            fetchPriority="high"
          />
          <div className="cinema-hero-scrim" aria-hidden="true" />

          <div className="cinema-hero-copy" aria-live="polite">
            <div className="cinema-hero-kicker">
              <span className="cinema-brand-tag">
                <LucidMark className="cinema-brand-mark-mini" />
                {workKind(heroWork, true)}
              </span>
              <span className="cinema-quality-badge">
                {resumeEpisode?.videoUrl ? 'HD' : '浏览器回放'}
              </span>
            </div>

            <h1 className="cinema-hero-title">
              <button type="button" onClick={() => onOpenDetail(heroWork, resumeEpisode)}>
                <ArtworkTitle imageUrl={resumeEpisode?.titleImageUrl} font={resumeEpisode?.titleFont} text={resumeEpisode?.titleImageUrl ? resumeEpisode.title : heroWork.title} />
              </button>
            </h1>

            <div className="cinema-hero-meta">
              <span className="cinema-meta-year">{formatReleaseYear(heroWork.updatedAt)}</span>
              {heroWork.genre && <span>{heroWork.genre}</span>}
              <span>{formatEpisodeCount(heroWork.episodes.length)}</span>
            </div>

            {heroWork.description && (
              <p className="cinema-hero-synopsis">{heroWork.description}</p>
            )}

            <div className="cinema-hero-actions">
              {resumeEpisode && (
                <button
                  type="button"
                  className="cinema-btn-primary"
                  onClick={() => onPlay(heroWork, resumeEpisode)}
                >
                  <Play size={16} fill="currentColor" aria-hidden="true" />
                  <span>
                    {workProgress
                      ? `继续观看 · ${formatClock(workProgress.position)}`
                      : heroWork.episodes.length > 1
                        ? `播放第 ${resumeEpisode.number} 集`
                        : '立即播放'}
                  </span>
                </button>
              )}
              <button
                type="button"
                className="cinema-btn-glass"
                onClick={() => onOpenDetail(heroWork, resumeEpisode)}
              >
                <Info size={16} aria-hidden="true" />
                <span>{heroWork.episodes.length > 1 ? '选集与详情' : '作品详情'}</span>
              </button>
              <button
                type="button"
                className={`cinema-btn-circle ${isSaved ? 'is-saved' : ''}`}
                onClick={() => onToggleWatchlist(heroWork.id)}
                aria-label={isSaved ? '移出我的片单' : '加入我的片单'}
                aria-pressed={isSaved}
              >
                {isSaved ? <Check size={17} /> : <Plus size={17} />}
              </button>
            </div>
          </div>

          {picks.length > 1 && (
            <div className="cinema-hero-dots" role="tablist" aria-label="切换精选作品">
              {picks.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIdx}
                  aria-label={`切换到《${item.title}》`}
                  className={idx === safeIdx ? 'is-active' : undefined}
                  onClick={() => onChangeIndex(idx)}
                />
              ))}
            </div>
          )}
        </div>

        {/* 2 Vertical Side Preview Cards (Desktop Signature from Ref 2) */}
        {sidePicks.map((item) => {
          const first = item.episodes[0];
          return (
            <article key={item.id} className="cinema-side-card">
              <button
                type="button"
                className="cinema-side-trigger"
                onClick={() => onOpenDetail(item)}
                aria-label={`查看《${item.title}》`}
              >
                <img src={item.coverUrl} style={{ objectPosition: item.coverPosition }} alt="" loading="lazy" />
                <div className="cinema-side-scrim" aria-hidden="true" />
                <div className="cinema-side-copy">
                  <span className="cinema-brand-tag">
                    <LucidMark className="cinema-brand-mark-mini" />
                    {workKind(item)}
                  </span>
                  <h3>{item.title}</h3>
                  <p>
                    {item.genre ? `${item.genre} · ` : ''}
                    {formatEpisodeCount(item.episodes.length)}
                  </p>
                </div>
              </button>
              {first && (
                <button
                  type="button"
                  className="cinema-side-play"
                  onClick={() => onPlay(item, first)}
                  aria-label={`直接播放《${item.title}》`}
                >
                  <Play size={15} fill="currentColor" />
                </button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function workKind(work: PublishedWork, full = false) {
  if (work.episodes[0]?.stageBinding?.stageId === 'galgame') return '视觉小说';
  if (work.episodes.length > 1) return full ? '原创剧集' : '剧集';
  return full ? '屏幕电影' : '短片';
}

function WorkDetailView({
  work,
  initialEpisodeId,
  allWorks,
  progressMap,
  watchlist,
  onBack,
  onToggleWatchlist,
  onPlayEpisode,
  onOpenOtherWork,
}: {
  work: PublishedWork;
  initialEpisodeId?: string;
  allWorks: PublishedWork[];
  progressMap: WatchProgress[];
  watchlist: string[];
  onBack: () => void;
  onToggleWatchlist: (workId: string) => void;
  onPlayEpisode: (work: PublishedWork, episode: PublishedEpisode) => void;
  onOpenOtherWork: (work: PublishedWork) => void;
}) {
  const workProgress = useMemo(
    () =>
      progressMap.filter(
        (row) =>
          row.workId === work.id &&
          work.episodes.some((ep) => ep.id === row.episodeId && ep.updatedAt === row.version)
      ),
    [progressMap, work]
  );

  const [selectedEpId, setSelectedEpId] = useState<string>(
    () => initialEpisodeId ?? workProgress[0]?.episodeId ?? work.episodes[0]?.id ?? ''
  );
  const [copied, setCopied] = useState(false);
  const selectedRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (initialEpisodeId && work.episodes.some((ep) => ep.id === initialEpisodeId)) {
      setSelectedEpId(initialEpisodeId);
    } else if (!work.episodes.some((ep) => ep.id === selectedEpId)) {
      setSelectedEpId(workProgress[0]?.episodeId ?? work.episodes[0]?.id ?? '');
    }
  }, [initialEpisodeId, work, selectedEpId, workProgress]);

  useEffect(() => {
    const el = selectedRef.current;
    const lane = el?.parentElement;
    if (el && lane && lane.scrollWidth > lane.clientWidth) {
      lane.scrollLeft = Math.max(0, el.offsetLeft - (lane.clientWidth - el.offsetWidth) / 2);
    }
  }, [selectedEpId]);

  const activeEpisode =
    work.episodes.find((ep) => ep.id === selectedEpId) ?? work.episodes[0];
  const activeSaved = workProgress.find((row) => row.episodeId === activeEpisode?.id);
  const isSaved = watchlist.includes(work.id);
  const related = useMemo(
    () => allWorks.filter((item) => item.id !== work.id),
    [allWorks, work.id]
  );

  const handleShare = () => {
    const url = `${window.location.origin}${buildRouteUrl(work.id, activeEpisode?.id)}`;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="cinema-detail-view">
      {/* Full-Bleed Atmospheric Banner (Matching Ref 3) */}
      <section className="cinema-detail-hero" aria-labelledby="cinema-detail-title">
        <img
          src={activeEpisode?.coverUrl || work.coverUrl}
          style={{ objectPosition: work.coverPosition }}
          alt=""
          className="cinema-detail-backdrop"
          fetchPriority="high"
        />
        <div className="cinema-detail-scrim" aria-hidden="true" />

        <div className="cinema-detail-topbar">
          <button
            type="button"
            className="cinema-glass-icon-btn"
            onClick={onBack}
            aria-label="返回上一页"
          >
            <ChevronLeft size={22} />
          </button>
          <div className="cinema-detail-top-actions">
            <a href={SIMULATOR_PATH} className="cinema-glass-pill-btn">
              <Monitor size={14} aria-hidden="true" />
              <span>模拟器</span>
            </a>
            <a href={STUDIO_PATH} className="cinema-glass-pill-btn">
              <Clapperboard size={14} aria-hidden="true" />
              <span>导演台</span>
            </a>
          </div>
        </div>

        <div className="cinema-detail-hero-body">
          <div className="cinema-detail-kicker">
            <span className="cinema-brand-tag">
              <LucidMark className="cinema-brand-mark-mini" />
              {workKind(work, true)}
            </span>
            <span className="cinema-quality-badge">
              {activeEpisode?.videoUrl ? '视频' : '浏览器回放'}
            </span>
          </div>

          <h1 id="cinema-detail-title"><ArtworkTitle imageUrl={activeEpisode?.titleImageUrl} font={activeEpisode?.titleFont} text={activeEpisode?.titleImageUrl ? activeEpisode.title : work.title} /></h1>

          <div className="cinema-detail-meta">
            <span>{formatReleaseYear(work.updatedAt)}</span>
            {work.genre && <span>{work.genre}</span>}
            <span>{formatEpisodeCount(work.episodes.length)}</span>
          </div>

          {/* Primary Play Pill + Glass Capsule Group (Exact Ref 3 rhythm!) */}
          <div className="cinema-detail-actions">
            {activeEpisode && (
              <button
                type="button"
                className="cinema-btn-primary cinema-btn-lg"
                onClick={() => onPlayEpisode(work, activeEpisode)}
              >
                <Play size={18} fill="currentColor" aria-hidden="true" />
                <span>
                  {activeSaved
                    ? `继续观看 · 第 ${activeEpisode.number} 集 (${formatClock(activeSaved.position)})`
                    : work.episodes.length > 1
                      ? `播放第 ${activeEpisode.number} 集`
                      : '立即沉浸播放'}
                </span>
              </button>
            )}

            <div className="cinema-action-capsule">
              <button
                type="button"
                className={isSaved ? 'is-active' : undefined}
                onClick={() => onToggleWatchlist(work.id)}
                aria-label={isSaved ? '移出我的片单' : '加入我的片单'}
                aria-pressed={isSaved}
              >
                <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} />
              </button>
              <span className="cinema-capsule-divider" aria-hidden="true" />
              <button
                type="button"
                onClick={handleShare}
                aria-label="复制作品链接"
                title={copied ? '已复制链接' : '复制作品链接'}
              >
                {copied ? <Check size={18} /> : <Share2 size={17} />}
              </button>
            </div>

            {activeEpisode?.replayUrl && !activeEpisode.videoUrl && (
              <a
                href={activeEpisode.replayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="cinema-btn-glass"
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>新窗口回放</span>
              </a>
            )}
          </div>

          {work.description && <p className="cinema-detail-synopsis">{work.description}</p>}
        </div>
      </section>

      {/* Episode Selector Section (Matching Ref 3) */}
      <section className="cinema-episodes-section" id="episodes" aria-labelledby="cinema-ep-heading">
        <header className="cinema-episodes-header">
          <div className="cinema-episodes-title-group">
            <h2 id="cinema-ep-heading">第 1 季 · 选集列表</h2>
            <span className="cinema-episodes-count">共 {work.episodes.length} 集</span>
          </div>

          {work.episodes.length > 3 && (
            <div className="cinema-ep-pills" role="tablist" aria-label="快速选集">
              {work.episodes.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  role="tab"
                  aria-selected={ep.id === activeEpisode?.id}
                  className={ep.id === activeEpisode?.id ? 'is-active' : undefined}
                  onClick={() => setSelectedEpId(ep.id)}
                >
                  {ep.number}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="cinema-episodes-lane" role="list">
          {work.episodes.map((ep) => {
            const isSelected = ep.id === activeEpisode?.id;
            const prog = workProgress.find((row) => row.episodeId === ep.id);
            const pct = prog ? Math.min(100, (prog.position / prog.duration) * 100) : 0;
            return (
              <button
                key={ep.id}
                ref={isSelected ? selectedRef : undefined}
                type="button"
                role="listitem"
                className={`cinema-episode-card ${isSelected ? 'is-selected' : ''}`}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => {
                  setSelectedEpId(ep.id);
                  onPlayEpisode(work, ep);
                }}
              >
                <div className="cinema-episode-still">
                  <img src={ep.coverUrl} alt="" loading="lazy" />
                  <span className="cinema-media-play" aria-hidden="true">
                    <Play size={18} fill="currentColor" />
                  </span>
                  <span className="cinema-episode-tag">
                    {ep.videoUrl ? '视频' : '回放'}
                  </span>
                  {prog && (
                    <div className="cinema-resume-overlay">
                      <span className="cinema-resume-time">看到 {formatClock(prog.position)}</span>
                      <div className="cinema-progress-bar" aria-hidden="true">
                        <span style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>
                <div className="cinema-episode-copy">
                  <div className="cinema-episode-num">
                    <span>第 {ep.number} 集</span>
                    {isSelected && <span className="cinema-selected-dot">当前选中</span>}
                  </div>
                  <h3><ArtworkTitle text={ep.title} imageUrl={ep.titleImageUrl} font={ep.titleFont} /></h3>
                  {ep.description && <p>{ep.description}</p>}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Related Works Row */}
      {related.length > 0 && (
        <HorizontalRail id="related-works" title="更多推荐" className="cinema-related-row">
          {related.map((item) => (
            <PosterCard
              key={item.id}
              work={item}
              saved={watchlist.includes(item.id)}
              onToggleWatchlist={onToggleWatchlist}
              onOpenDetail={onOpenOtherWork}
              onPlay={onPlayEpisode}
            />
          ))}
        </HorizontalRail>
      )}
    </div>
  );
}

// Keep the previous tint until the incoming cover has loaded and faded in.
function CinemaAura({ cover }: { cover: string }) {
  const [backdrop, setBackdrop] = useState(cover);
  return (
    <div className="cinema-ambient-aura" aria-hidden="true" style={{ backgroundImage: `url(${JSON.stringify(backdrop)})` }}>
      {cover !== backdrop && (
        <img
          key={cover}
          src={cover}
          alt=""
          onLoad={event => event.currentTarget.classList.add('is-ready')}
          onAnimationEnd={() => setBackdrop(cover)}
        />
      )}
    </div>
  );
}

export default function Portfolio() {
  const [published, setPublished] = useState<PublishedWork[]>([]);
  const [showExamples, setShowExamples] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(false);

  const [route, setRoute] = useState<RouteState>(() => parseRoute());
  const activeTab = route.tab;
  const inSimulator = !route.workId && activeTab === 'simulator';
  const [stageCover, setStageCover] = useState<string>(STAGES[0]?.cover ?? '');
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [selectedGenre, setSelectedGenre] = useState<string>('全部');
  const mainRef = useRef<HTMLElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  const [progressMap, setProgressMap] = useState<WatchProgress[]>(() => readProgress());
  const [watchlist, setWatchlist] = useState<string[]>(() => readWatchlist());

  // Active immersive player state
  const [playingSession, setPlayingSession] = useState<{
    workId: string;
    episodeId: string;
  } | null>(null);

  // Fetch published works from API
  useEffect(() => {
    const abort = new AbortController();
    void fetch(PORTFOLIO_API, { signal: abort.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const live: PublishedWork[] = await response.json();
        if (!Array.isArray(live)) throw new Error();
        setPublished(live);
        setShowExamples(response.headers.get(EXAMPLES_HEADER) === 'visible');
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailure(true);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, []);

  // Browser back/forward sync
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const next = parseRoute();
      const top = event.state?.contentTop ?? 0;
      requestAnimationFrame(() => mainRef.current?.scrollTo({ top }));
      setRoute(next);
      if (!next.autoPlay) {
        setPlayingSession(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // With the document fixed, page scrolling keys need a target before the first click.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || playingSession) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((open) => !open);
      } else if (event.target === document.body && !searchOpen && !event.altKey && !event.metaKey && !event.ctrlKey
        && ['PageDown', 'PageUp', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) {
        mainRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playingSession, searchOpen]);

  // Simulator examples stay playable even when hidden from the cinema.
  const works = useMemo(() => [
    ...published,
    ...FEATURED_EXAMPLES.filter(example => !published.some(work => work.id === example.id)),
  ], [published]);
  const playableWorks = useMemo(
    () => (showExamples ? works : published).filter(item => item.episodes.length > 0),
    [showExamples, works, published]
  );

  const activeWork = useMemo(() => {
    if (!route.workId) return undefined;
    return works.find(
      (item) => item.id === route.workId || encodeURIComponent(item.id) === route.workId
    );
  }, [route.workId, works]);

  // Honor ?play=1 deep link once work is loaded
  useEffect(() => {
    if (!route.autoPlay || !activeWork) return;
    const ep =
      activeWork.episodes.find((item) => item.id === route.episodeId) ??
      activeWork.episodes[0];
    if (ep) {
      setPlayingSession({ workId: activeWork.id, episodeId: ep.id });
    }
  }, [route.autoPlay, route.episodeId, activeWork]);

  // Update document title
  useEffect(() => {
    document.title = activeWork
      ? `${activeWork.title} · ${PRODUCT_NAME}`
      : inSimulator ? `模拟器 · ${PRODUCT_NAME}` : `${PRODUCT_NAME} · 沉浸式屏幕剧集`;
  }, [activeWork, inSimulator]);

  const navigate = useCallback(({ workId, episodeId, autoPlay = false, tab = activeTab }: Partial<RouteState> = {}) => {
    const nextUrl = workId ? buildRouteUrl(workId, episodeId, autoPlay) : tabHref(tab);
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.replaceState({ ...window.history.state, contentTop: mainRef.current?.scrollTop ?? 0 }, '');
      window.history.pushState({ tab }, '', nextUrl);
    }
    setRoute({ tab, workId, episodeId, autoPlay });
    if (!autoPlay) {
      mainRef.current?.scrollTo({ top: 0 });
    }
  }, [activeTab]);

  function selectTab(tab: NavTab) {
    navigate({ tab });
  }

  function followTab(tab: NavTab) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selectTab(tab);
    };
  }

  const goHome = followTab('home');
  const openGallery = followTab('simulator');

  const handleOpenWork = useCallback(
    (work: PublishedWork, episode?: PublishedEpisode) => {
      setPlayingSession(null);
      navigate({ workId: work.id, episodeId: episode?.id });
    },
    [navigate]
  );

  const handlePlayEpisode = useCallback(
    (work: PublishedWork, episode: PublishedEpisode) => {
      setPlayingSession({ workId: work.id, episodeId: episode.id });
      navigate({ workId: work.id, episodeId: episode.id, autoPlay: true });
    },
    [navigate]
  );

  const handleClosePlayer = useCallback(() => {
    setPlayingSession(null);
    if (route.workId) {
      navigate(activeTab === 'simulator' ? {} : { workId: route.workId, episodeId: route.episodeId });
    }
  }, [navigate, activeTab, route.episodeId, route.workId]);

  const handleSaveProgress = useCallback(
    (work: PublishedWork, episode: PublishedEpisode, position: number, duration: number) => {
      const next = saveWatchProgress(work, episode, position, duration);
      setProgressMap(next);
    },
    []
  );

  const handleToggleWatchlist = useCallback((workId: string) => {
    setWatchlist(toggleWatchlistId(workId));
  }, []);

  const watchEntries: WatchEntry[] = useMemo(
    () =>
      progressMap.flatMap((progress) => {
        const w = playableWorks.find((item) => item.id === progress.workId);
        const ep = w?.episodes.find(
          (item) => item.id === progress.episodeId && item.updatedAt === progress.version
        );
        return w && ep ? [{ work: w, episode: ep, progress }] : [];
      }),
    [progressMap, playableWorks]
  );

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const item of playableWorks) {
      if (item.genre) set.add(item.genre);
    }
    return ['全部', ...Array.from(set)];
  }, [playableWorks]);

  const filteredCatalog = useMemo(() => {
    if (selectedGenre === '全部') return playableWorks;
    return playableWorks.filter((item) => item.genre === selectedGenre);
  }, [playableWorks, selectedGenre]);

  const savedWorks = useMemo(
    () => playableWorks.filter((item) => watchlist.includes(item.id)),
    [playableWorks, watchlist]
  );

  // Ambient glow image follows current work / spotlight
  const ambientCover = useMemo(() => {
    if (activeWork) return activeWork.coverUrl;
    if (inSimulator) return stageCover;
    const picks = playableWorks.slice(0, 6);
    return picks[spotlightIndex % Math.max(1, picks.length)]?.coverUrl ?? '';
  }, [activeWork, inSimulator, stageCover, playableWorks, spotlightIndex]);

  // Floating Spatial Bottom Mini-Player / Quick-Resume Dock target (Ref 2!)
  const dockTarget = useMemo(() => {
    if (watchEntries.length > 0) {
      const top = watchEntries[0];
      return {
        work: top.work,
        episode: top.episode,
        progress: top.progress,
      };
    }
    const targetWork =
      activeWork ?? playableWorks[spotlightIndex % Math.max(1, playableWorks.length)];
    const targetEp = targetWork?.episodes[0];
    return targetWork && targetEp ? { work: targetWork, episode: targetEp } : null;
  }, [watchEntries, activeWork, playableWorks, spotlightIndex]);

  const playerWork = playingSession
    ? works.find((item) => item.id === playingSession.workId)
    : undefined;
  const playerEpisode = playerWork?.episodes.find(
    (item) => item.id === playingSession?.episodeId
  );

  const dockEpIndex = dockTarget
    ? dockTarget.work.episodes.findIndex((e) => e.id === dockTarget.episode.id)
    : -1;
  const dockPrevEp =
    dockTarget && dockEpIndex > 0 ? dockTarget.work.episodes[dockEpIndex - 1] : undefined;
  const dockNextEp =
    dockTarget && dockEpIndex >= 0
      ? dockTarget.work.episodes[dockEpIndex + 1]
      : undefined;

  return (
    <div className="cinema-root" data-view={route.workId ? 'detail' : inSimulator ? 'simulator' : 'home'}>
      {/* Ambient cinematic color aura behind spatial glass shell */}
      {ambientCover && <CinemaAura cover={ambientCover} />}

      {/* Main Spatial Glass App Shell */}
      <div className="cinema-shell">
        {/* Desktop Sidebar Navigation (Ref 2) */}
        <aside className="cinema-sidebar" aria-label="主导航">
          <div className="cinema-sidebar-top">
            <LucidLogo className="cinema-logo" onClick={goHome} />

            <button
              type="button"
              className="cinema-sidebar-search"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={15} aria-hidden="true" />
              <span>搜索作品、剧集…</span>
              <kbd>⌘K</kbd>
            </button>
          </div>

          <nav className="cinema-nav-groups" aria-label="影院分区">
            <div className="cinema-nav-group">
              <span className="cinema-nav-label">探索</span>
              <button
                type="button"
                className={!route.workId && activeTab === 'home' ? 'is-active' : undefined}
                onClick={() => selectTab('home')}
              >
                <Compass size={17} aria-hidden="true" />
                <span>首页发现</span>
              </button>
              <button
                type="button"
                className={!route.workId && activeTab === 'catalog' ? 'is-active' : undefined}
                onClick={() => selectTab('catalog')}
              >
                <Layers size={17} aria-hidden="true" />
                <span>全部片库</span>
                <span className="cinema-nav-count">{playableWorks.length}</span>
              </button>
              <button
                type="button"
                className={!route.workId && activeTab === 'watchlist' ? 'is-active' : undefined}
                onClick={() => selectTab('watchlist')}
              >
                <Bookmark size={17} aria-hidden="true" />
                <span>我的片单</span>
                {savedWorks.length > 0 && (
                  <span className="cinema-nav-count">{savedWorks.length}</span>
                )}
              </button>
            </div>

            <div className="cinema-nav-group">
              <span className="cinema-nav-label">媒体库</span>
              <button
                type="button"
                className={!route.workId && activeTab === 'history' ? 'is-active' : undefined}
                onClick={() => selectTab('history')}
              >
                <Clock size={17} aria-hidden="true" />
                <span>继续观看</span>
                {watchEntries.length > 0 && (
                  <span className="cinema-nav-count">{watchEntries.length}</span>
                )}
              </button>
              <Button asChild variant="ghost">
                <a href={SIMULATOR_PATH} onClick={openGallery} className={inSimulator ? 'is-active' : undefined} aria-current={inSimulator ? 'page' : undefined}>
                  <Monitor size={17} aria-hidden="true" />
                  <span>模拟器</span>
                </a>
              </Button>
              <a href={STUDIO_PATH}>
                <Clapperboard size={17} aria-hidden="true" />
                <span>AI 导演台</span>
              </a>
            </div>
            <div className="cinema-nav-group">
              <span className="cinema-nav-label">开源社区</span>
              <Button asChild variant="ghost">
                <a href={SUPPORT_PATH}><Heart size={17} aria-hidden="true" /><span>支持与交流</span></a>
              </Button>
              <Button asChild variant="ghost">
                <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">
                  <Star size={17} aria-hidden="true" /><span>去 GitHub 点 Star</span>
                </a>
              </Button>
            </div>
          </nav>
        </aside>

        <main ref={mainRef} tabIndex={-1} className="cinema-main">
          {/* Mobile Floating Top Header (Home View) */}
          {!route.workId && (
            <header className="cinema-mobile-header">
              <LucidLogo className="cinema-logo" onClick={goHome} />
              <Button asChild variant="ghost" className="cinema-mobile-support">
                <a href={SUPPORT_PATH} aria-label="支持入戏与加入交流群"><Heart size={17} aria-hidden="true" /></a>
              </Button>
              <a href={STUDIO_PATH} className="cinema-mobile-studio">
                <Clapperboard size={15} aria-hidden="true" />
                <span>导演台</span>
              </a>
            </header>
          )}

          {route.workId ? (
            activeWork ? (
              <WorkDetailView
                key={activeWork.id}
                work={activeWork}
                initialEpisodeId={route.episodeId}
                allWorks={playableWorks}
                progressMap={progressMap}
                watchlist={watchlist}
                onBack={() => navigate()}
                onToggleWatchlist={handleToggleWatchlist}
                onPlayEpisode={handlePlayEpisode}
                onOpenOtherWork={handleOpenWork}
              />
            ) : (
              <section className="cinema-empty-state">
                <Film size={36} aria-hidden="true" />
                <h1>
                  {loading
                    ? '正在加载作品…'
                    : failure
                      ? '暂时无法读取作品列表'
                      : '未找到这部作品'}
                </h1>
                <button
                  type="button"
                  className="cinema-btn-glass"
                  onClick={() => selectTab('home')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>返回作品集首页</span>
                </button>
              </section>
            )
          ) : inSimulator ? (
            <SimulatorList
              unavailable={!!route.unavailable}
              onPreview={setStageCover}
              onPlay={handlePlayEpisode}
              works={works}
            />
          ) : !playableWorks.length ? (
            <section className="cinema-empty-state">
              <Film size={36} aria-hidden="true" />
              <h1>{loading ? '正在加载作品…' : failure ? '暂时无法读取作品列表' : '放映厅暂时没有作品'}</h1>
            </section>
          ) : activeTab === 'home' ? (
            <div className="cinema-home-stack">
              <HeroSpotlight
                works={playableWorks}
                activeIndex={spotlightIndex}
                onChangeIndex={setSpotlightIndex}
                progressMap={progressMap}
                watchlist={watchlist}
                onToggleWatchlist={handleToggleWatchlist}
                onPlay={handlePlayEpisode}
                onOpenDetail={handleOpenWork}
              />

              {watchEntries.length > 0 && (
                <HorizontalRail
                  id="continue-watching"
                  title="继续观看"
                  className="cinema-resume-section"
                >
                  {watchEntries.map((entry) => (
                    <ResumeCard
                      key={`${entry.work.id}:${entry.episode.id}`}
                      entry={entry}
                      onPlay={handlePlayEpisode}
                      onOpenDetail={handleOpenWork}
                    />
                  ))}
                </HorizontalRail>
              )}

              <HorizontalRail
                id="featured-catalog"
                title="精选片单"
                action={
                  genres.length > 2 ? (
                    <div className="cinema-genre-pills" role="tablist" aria-label="按题材筛选">
                      {genres.map((genre) => (
                        <button
                          key={genre}
                          type="button"
                          role="tab"
                          aria-selected={selectedGenre === genre}
                          className={selectedGenre === genre ? 'is-active' : undefined}
                          onClick={() => setSelectedGenre(genre)}
                        >
                          {genre}
                        </button>
                      ))}
                    </div>
                  ) : undefined
                }
                className="cinema-posters-section"
              >
                {filteredCatalog.map((item) => (
                  <PosterCard
                    key={item.id}
                    work={item}
                    saved={watchlist.includes(item.id)}
                    onToggleWatchlist={handleToggleWatchlist}
                    onOpenDetail={handleOpenWork}
                    onPlay={handlePlayEpisode}
                  />
                ))}
              </HorizontalRail>

              {savedWorks.length > 0 && (
                <HorizontalRail
                  id="home-watchlist"
                  title="我的片单"
                  className="cinema-posters-section"
                >
                  {savedWorks.map((item) => (
                    <PosterCard
                      key={item.id}
                      work={item}
                      saved
                      onToggleWatchlist={handleToggleWatchlist}
                      onOpenDetail={handleOpenWork}
                      onPlay={handlePlayEpisode}
                    />
                  ))}
                </HorizontalRail>
              )}
            </div>
          ) : activeTab === 'catalog' ? (
            <section className="cinema-collection-view">
              <header className="cinema-collection-header">
                <div>
                  <h1>全部片库</h1>
                  <p>收录 {playableWorks.length} 部屏幕剧集与互动短片，点击封面即可选集播放</p>
                </div>
                {genres.length > 2 && (
                  <div className="cinema-genre-pills" role="tablist" aria-label="按题材筛选">
                    {genres.map((genre) => (
                      <button
                        key={genre}
                        type="button"
                        role="tab"
                        aria-selected={selectedGenre === genre}
                        className={selectedGenre === genre ? 'is-active' : undefined}
                        onClick={() => setSelectedGenre(genre)}
                      >
                        {genre}
                      </button>
                    ))}
                  </div>
                )}
              </header>
              <div className="cinema-poster-grid">
                {filteredCatalog.map((item) => (
                  <PosterCard
                    key={item.id}
                    work={item}
                    saved={watchlist.includes(item.id)}
                    onToggleWatchlist={handleToggleWatchlist}
                    onOpenDetail={handleOpenWork}
                    onPlay={handlePlayEpisode}
                  />
                ))}
              </div>
            </section>
          ) : activeTab === 'watchlist' ? (
            <section className="cinema-collection-view">
              <header className="cinema-collection-header">
                <div>
                  <h1>我的片单</h1>
                  <p>
                    {savedWorks.length > 0
                      ? `已收藏 ${savedWorks.length} 部作品`
                      : '收藏喜欢的作品后，会在这里集中呈现'}
                  </p>
                </div>
              </header>
              {savedWorks.length > 0 ? (
                <div className="cinema-poster-grid">
                  {savedWorks.map((item) => (
                    <PosterCard
                      key={item.id}
                      work={item}
                      saved
                      onToggleWatchlist={handleToggleWatchlist}
                      onOpenDetail={handleOpenWork}
                      onPlay={handlePlayEpisode}
                    />
                  ))}
                </div>
              ) : (
                <div className="cinema-empty-card">
                  <Sparkles size={28} aria-hidden="true" />
                  <p>你的片单还是空的，点击海报上的 + 号即可加入收藏。</p>
                  <button
                    type="button"
                    className="cinema-btn-primary"
                    onClick={() => selectTab('home')}
                  >
                    去发现好片
                  </button>
                </div>
              )}
            </section>
          ) : (
            <section className="cinema-collection-view">
              <header className="cinema-collection-header">
                <div>
                  <h1>继续观看</h1>
                  <p>
                    {watchEntries.length > 0
                      ? `保留了 ${watchEntries.length} 条播放进度，随时续播`
                      : '播放过的视频剧集会自动记住观看位置'}
                  </p>
                </div>
              </header>
              {watchEntries.length > 0 ? (
                <div className="cinema-resume-grid">
                  {watchEntries.map((entry) => (
                    <ResumeCard
                      key={`${entry.work.id}:${entry.episode.id}`}
                      entry={entry}
                      onPlay={handlePlayEpisode}
                      onOpenDetail={handleOpenWork}
                    />
                  ))}
                </div>
              ) : (
                <div className="cinema-empty-card">
                  <Clock size={28} aria-hidden="true" />
                  <p>还没有播放记录，挑一部作品开始观看吧。</p>
                  <button
                    type="button"
                    className="cinema-btn-primary"
                    onClick={() => selectTab('home')}
                  >
                    浏览精选推荐
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Cinema Editorial Footer — Tulai Design Studio */}
          {!inSimulator && <footer className="cinema-footer" aria-label="网站页脚">
            <div className="cinema-footer-main">
              <div className="cinema-footer-brand">
                <LucidLogo className="cinema-footer-logo" onClick={goHome} />
                <p className="cinema-footer-tagline">沉浸式屏幕电影与互动剧集放映厅</p>
                <a
                  href={`https://${SITE_DOMAIN}`}
                  className="cinema-footer-domain"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {SITE_DOMAIN}
                </a>
              </div>

              <div className="cinema-footer-columns">
                <div className="cinema-footer-col">
                  <h3>放映厅</h3>
                  <button
                    type="button"
                    onClick={() => selectTab('home')}
                  >
                    首页发现
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('catalog')}
                  >
                    全部片库
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('watchlist')}
                  >
                    我的片单
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('history')}
                  >
                    继续观看
                  </button>
                </div>

                <div className="cinema-footer-col">
                  <h3>创作工具</h3>
                  <a href={SIMULATOR_PATH} onClick={openGallery}>模拟器</a>
                  <a href={STUDIO_PATH}>AI 导演台</a>
                  {studioDemoEnabled && <Button asChild variant="link"><a href={demoStudioPath}>免登录体验导演台</a></Button>}
                  <a href={PUBLISHER_URL} target="_blank" rel="noopener noreferrer">
                    {PUBLISHER_NAME}
                  </a>
                </div>
                <div className="cinema-footer-col">
                  <h3>开源社区</h3>
                  <Button asChild variant="link"><a href={SUPPORT_PATH}>支持与交流</a></Button>
                  <Button asChild variant="link"><a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer">GitHub Star</a></Button>
                  <Button asChild variant="link"><a href={`${REPOSITORY_URL}/issues`} target="_blank" rel="noopener noreferrer">反馈问题</a></Button>
                </div>
              </div>
            </div>

            <div className="cinema-footer-bottom">
              <a
                href={PUBLISHER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="cinema-tulai-credit"
                aria-label={`${PUBLISHER_NAME}出品`}
              >
                <img src={TULAI_LOGO_DARK} alt={PUBLISHER_NAME} />
                <span>{PUBLISHER_NAME}出品</span>
              </a>
              <p className="cinema-footer-copy">
                © {new Date().getFullYear()} {PUBLISHER_NAME} · {SITE_DOMAIN}
              </p>
            </div>
          </footer>}
        </main>
      </div>

      {/* Desktop Floating Spatial Mini-Player / Quick-Resume Dock (Ref 2 Signature!) */}
      {dockTarget && !playingSession && !inSimulator && (
        <aside className="cinema-floating-dock" aria-label="快速播放控制条">
          <DockLight key={dockTarget.work.id} />
          <button
            type="button"
            className="cinema-dock-info"
            onClick={() => handleOpenWork(dockTarget.work, dockTarget.episode)}
          >
            <img src={dockTarget.episode.coverUrl} alt="" />
            <div>
              <strong>{dockTarget.work.title}</strong>
              <span>
                第 {dockTarget.episode.number} 集
                {dockTarget.episode.title !== dockTarget.work.title
                  ? ` · ${dockTarget.episode.title}`
                  : ''}
              </span>
            </div>
          </button>

          <div className="cinema-dock-controls">
            <button
              type="button"
              className="cinema-dock-btn"
              disabled={!dockPrevEp}
              onClick={() => dockPrevEp && handlePlayEpisode(dockTarget.work, dockPrevEp)}
              aria-label="上一集"
            >
              <SkipBack size={16} />
            </button>
            <button
              type="button"
              className="cinema-dock-play"
              onClick={() => handlePlayEpisode(dockTarget.work, dockTarget.episode)}
              aria-label={`播放《${dockTarget.work.title}》第 ${dockTarget.episode.number} 集`}
            >
              <Play size={16} fill="currentColor" />
            </button>
            <button
              type="button"
              className="cinema-dock-btn"
              disabled={!dockNextEp}
              onClick={() => dockNextEp && handlePlayEpisode(dockTarget.work, dockNextEp)}
              aria-label="下一集"
            >
              <SkipForward size={16} />
            </button>
          </div>

          <div className="cinema-dock-right">
            <span className="cinema-dock-status">
              {dockTarget.progress
                ? `${formatClock(dockTarget.progress.position)} / ${formatClock(dockTarget.progress.duration)}`
                : formatEpisodeCount(dockTarget.work.episodes.length)}
            </span>
            <button
              type="button"
              className="cinema-dock-btn"
              onClick={() => handleOpenWork(dockTarget.work, dockTarget.episode)}
              aria-label="查看选集列表"
              title="选集"
            >
              <ListVideo size={17} />
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Floating Liquid Glass Bottom Bar + Circular Search Button (Ref 1 Signature!) */}
      {!route.workId && !playingSession && (
        <div className="cinema-mobile-dock" role="navigation" aria-label="底部导航">
          <nav className="cinema-mobile-pill">
            <DockLight />
            <button
              type="button"
              className={activeTab === 'home' ? 'is-active' : undefined}
              onClick={() => selectTab('home')}
            >
              <Compass size={20} aria-hidden="true" />
              <span>发现</span>
            </button>
            <button
              type="button"
              className={activeTab === 'catalog' ? 'is-active' : undefined}
              onClick={() => selectTab('catalog')}
            >
              <Layers size={20} aria-hidden="true" />
              <span>片库</span>
            </button>
            <button
              type="button"
              className={activeTab === 'watchlist' ? 'is-active' : undefined}
              onClick={() => selectTab('watchlist')}
            >
              <Bookmark size={20} aria-hidden="true" />
              <span>片单</span>
            </button>
            <Button asChild variant="ghost">
              <a href={SIMULATOR_PATH} onClick={openGallery} className={inSimulator ? 'is-active' : undefined} aria-current={inSimulator ? 'page' : undefined}>
                <Monitor size={20} aria-hidden="true" />
                <span>模拟器</span>
              </a>
            </Button>
          </nav>

          <button
            type="button"
            className="cinema-mobile-search"
            onClick={() => setSearchOpen(true)}
            aria-label="搜索作品与剧集"
          >
            <Search size={22} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Spotlight Search Modal */}
      <SearchModal
        open={searchOpen}
        onClose={closeSearch}
        works={playableWorks}
        onOpenWork={handleOpenWork}
        onPlayWork={handlePlayEpisode}
      />

      {/* Fullscreen-Capable Immersive Theater Player */}
      {playerWork && playerEpisode && (
        <CinemaPlayer
          work={playerWork}
          episode={playerEpisode}
          progressMap={progressMap}
          onClose={handleClosePlayer}
          onSelectEpisode={(nextEp) => handlePlayEpisode(playerWork, nextEp)}
          onSaveProgress={handleSaveProgress}
        />
      )}
    </div>
  );
}
