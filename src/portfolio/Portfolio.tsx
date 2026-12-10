import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react';
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Clapperboard, Film, House, ListVideo, Monitor, Play, Search, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { STUDIO_NAME } from '../branding';
import { SIMULATOR_PATH, STUDIO_PATH } from '../director/stageApi';
import { PORTFOLIO_API, WORK_PATH, workHref, type PublishedEpisode, type PublishedWork } from './publication';
import { FEATURED_EXAMPLES } from './works';
import './portfolio.css';

const PROGRESS_KEY = 'screenlife:watch-progress';
interface WatchProgress { workId: string; episodeId: string; version: number; position: number; duration: number; updatedAt: number }

function readProgress(): WatchProgress[] {
  try {
    const entries: WatchProgress[] = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '[]');
    return Array.isArray(entries) ? entries.filter(entry => entry && typeof entry.workId === 'string' && typeof entry.episodeId === 'string' &&
      Number.isFinite(entry.position) && Number.isFinite(entry.duration)) : [];
  } catch { return []; }
}

function saveProgress(work: PublishedWork, episode: PublishedEpisode, player: HTMLVideoElement) {
  const { duration, currentTime } = player;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(currentTime)) return;
  const rows = readProgress().filter(row => row.workId !== work.id || row.episodeId !== episode.id);
  if (currentTime > 1 && currentTime < duration - 0.75) rows.unshift({
    workId: work.id, episodeId: episode.id, version: episode.updatedAt, position: currentTime, duration, updatedAt: Date.now(),
  });
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(rows.slice(0, 60))); } catch { /* Browsing and playback are available without local storage. */ }
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function WorkMeta({ work }: { work: PublishedWork }) {
  return <p className="portfolio-genre">{work.genre && <>{work.genre}<span /></>}{work.episodes.length} 集</p>;
}

function playbackHref(work: PublishedWork, episode: PublishedEpisode) {
  const href = workHref(work.id, episode.id);
  return episode.videoUrl ? `${href}&play=1#watch` : episode.replayUrl ?? href;
}

function PosterCard({ work, episode, progress }: { work: PublishedWork; episode?: PublishedEpisode; progress?: WatchProgress }) {
  const href = episode ? playbackHref(work, episode) : workHref(work.id);
  return <article className="portfolio-card">
    <a className="portfolio-card-link" href={href} aria-label={`查看《${work.title}》${episode ? `第 ${episode.number} 集` : ''}`}>
      <div className="portfolio-card-image">
        <img src={episode?.coverUrl ?? work.coverUrl} alt="" loading="lazy" />
        <span className="portfolio-image-play" aria-hidden="true"><Play size={16} fill="currentColor" /></span>
        {progress && <span className="portfolio-watch-progress"><span>看到 {clock(progress.position)}</span>
          <progress aria-label="观看进度" value={progress.position} max={progress.duration} /></span>}
      </div>
      <div className="portfolio-card-copy">
        {episode ? <p className="portfolio-genre">第 {episode.number} 集</p> : <WorkMeta work={work} />}
        <h3>{work.title}<ArrowUpRight size={16} aria-hidden="true" /></h3>
        {episode && episode.title !== work.title && <p>{episode.title}</p>}
      </div>
    </a>
  </article>;
}

function SearchWorks({ works }: { works: PublishedWork[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const results = works.filter(work => [work.title, work.description, work.genre, ...work.episodes.map(episode => episode.title)]
    .some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery(''); }}>
    <DialogTrigger asChild><button type="button" className="portfolio-search-button" aria-label="搜索作品"><Search size={22} /></button></DialogTrigger>
    <DialogContent className="portfolio-search-panel" overlayClassName="portfolio-search-overlay" showCloseButton={false} aria-describedby={undefined}>
      <header><DialogTitle>搜索作品</DialogTitle><button type="button" onClick={() => setOpen(false)} aria-label="关闭搜索"><X size={20} /></button></header>
      <input type="search" autoFocus aria-label="作品或剧集名称" placeholder="搜索作品或剧集" value={query} onChange={event => setQuery(event.target.value)} />
      {results.length ? <ul>{results.map(work => <li key={work.id}><a href={workHref(work.id)}>
        <img src={work.coverUrl} alt="" /><span><strong>{work.title}</strong><small>{work.episodes.length} 集{work.genre && ` · ${work.genre}`}</small></span>
        <ChevronRight size={15} aria-hidden="true" />
      </a></li>)}</ul> : <p role="status">没有找到相关作品。</p>}
    </DialogContent>
  </Dialog>;
}

function SiteNavigation({ works, detail }: { works: PublishedWork[]; detail: boolean }) {
  return <>
    <header className="portfolio-header">
      <a href="/" className="portfolio-brand"><Film size={21} aria-hidden="true" />{STUDIO_NAME}</a>
      <nav aria-label="屏叙导航">
        <a href="/#works">作品集</a><a href={SIMULATOR_PATH}>模拟器</a>
        <a href={STUDIO_PATH} className="portfolio-studio-link">导演台 <ArrowUpRight size={15} aria-hidden="true" /></a>
        {!detail && <div className="portfolio-desktop-search"><SearchWorks works={works} /></div>}
      </nav>
    </header>
    {!detail && <div className="portfolio-dock">
      <nav aria-label="快速导航">
        <a href="/" aria-current="page"><House size={18} aria-hidden="true" />发现</a>
        <a href="#works"><ListVideo size={19} aria-hidden="true" />片单</a>
        <a href={SIMULATOR_PATH}><Monitor size={18} aria-hidden="true" />模拟器</a>
        <a href={STUDIO_PATH}><Clapperboard size={18} aria-hidden="true" />导演台</a>
      </nav>
      <SearchWorks works={works} />
    </div>}
  </>;
}

function Feature({ works }: { works: PublishedWork[] }) {
  const [selected, setSelected] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | undefined>(undefined);
  const picks = works.slice(0, 5);
  const work = picks[selected] ?? picks[0];
  if (!work) return null;
  const current = picks.indexOf(work);
  const move = (direction: number) => setSelected((current + direction + picks.length) % picks.length);
  const first = work.episodes[0];
  return <section className="portfolio-feature" aria-labelledby="portfolio-feature-title" data-work={work.id}
    onTouchStart={event => {
      const touch = event.touches[0];
      touchStart.current = touch && { x: touch.clientX, y: touch.clientY };
    }} onTouchEnd={event => {
      const start = touchStart.current;
      touchStart.current = undefined;
      const touch = event.changedTouches[0];
      if (!start || !touch || picks.length < 2) return;
      const distance = touch.clientX - start.x;
      if (Math.abs(distance) > 42 && Math.abs(distance) > Math.abs(touch.clientY - start.y) * 1.3) move(distance > 0 ? -1 : 1);
    }}>
    <img key={work.coverUrl} className="portfolio-feature-image" src={work.coverUrl} alt="" fetchPriority="high" />
    <div className="portfolio-feature-copy">
      <h1 id="portfolio-feature-title">{work.title}</h1>
      <WorkMeta work={work} />
      {work.description && <p className="portfolio-feature-description">{work.description}</p>}
      <div className="portfolio-feature-actions">
        {first && <a className="portfolio-watch" href={playbackHref(work, first)}><Play size={15} fill="currentColor" aria-hidden="true" /> 播放</a>}
        <a className="portfolio-secondary" href={workHref(work.id)}>查看剧集 <ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>
    </div>
    {picks.length > 1 && <div className="portfolio-hero-controls" aria-label="推荐作品">
      <button type="button" onClick={() => move(-1)} aria-label="上一部推荐"><ChevronLeft size={16} /></button>
      {picks.map(({ id, title }, index) => <button className="portfolio-feature-dot" type="button" key={id} aria-label={`推荐《${title}》`}
        aria-pressed={index === current} onClick={() => setSelected(index)}><span /></button>)}
      <button type="button" onClick={() => move(1)} aria-label="下一部推荐"><ChevronRight size={16} /></button>
    </div>}
  </section>;
}

function Player({ work, episode, previous, next, visible, player, autoPlay }: {
  work: PublishedWork; episode: PublishedEpisode; previous?: PublishedEpisode; next?: PublishedEpisode; visible: boolean;
  player: RefObject<HTMLVideoElement | null>; autoPlay: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const lastWrite = useRef(0);
  const video = episode.videoUrl;

  function remember(event: SyntheticEvent<HTMLVideoElement>, throttled = false) {
    if (throttled && performance.now() - lastWrite.current < 2000) return;
    lastWrite.current = performance.now();
    saveProgress(work, episode, event.currentTarget);
  }

  useEffect(() => {
    function leave() { if (player.current) saveProgress(work, episode, player.current); }
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [work, episode]);

  return <section className="portfolio-player" id="watch" hidden={!visible} aria-label={`第 ${episode.number} 集播放`}>
    {video && <>
      <video ref={player} src={video} poster={episode.coverUrl} controls playsInline preload="metadata" autoPlay={autoPlay}
        aria-label={episode.title} onError={() => setFailed(true)} onTimeUpdate={event => remember(event, true)} onPause={remember}
        onEnded={remember} onLoadedMetadata={event => {
          const saved = readProgress().find(row => row.workId === work.id && row.episodeId === episode.id && row.version === episode.updatedAt);
          if (saved && saved.position < event.currentTarget.duration) event.currentTarget.currentTime = saved.position;
        }} />
      {failed && <p role="alert">暂时无法读取这集成片。<button type="button" onClick={() => { setFailed(false); player.current?.load(); }}>重试</button></p>}
    </>}
    <div className="portfolio-player-caption">
      <div><p className="portfolio-genre">第 {episode.number} 集</p><h2>{episode.title}</h2>{episode.description && <p>{episode.description}</p>}</div>
      {(previous || next) && <nav aria-label="切换剧集">
        {previous && <a className="portfolio-secondary" href={playbackHref(work, previous)}><ChevronLeft size={15} /> 上一集</a>}
        {next && <a className="portfolio-secondary" href={playbackHref(work, next)}>下一集 <ChevronRight size={15} /></a>}
      </nav>}
    </div>
  </section>;
}

function WorkPage({ work }: { work: PublishedWork }) {
  const params = new URLSearchParams(location.search);
  const progress = readProgress().filter(row => row.workId === work.id && work.episodes.some(item => item.id === row.episodeId && item.updatedAt === row.version));
  const episodeId = params.get('episode') ?? progress[0]?.episodeId;
  const index = Math.max(0, work.episodes.findIndex(episode => episode.id === episodeId));
  const episode = work.episodes[index];
  const saved = progress.find(row => row.episodeId === episode?.id);
  const autoPlay = params.get('play') === '1';
  const [playing, setPlaying] = useState(autoPlay);
  const player = useRef<HTMLVideoElement>(null);
  const selectedCard = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const card = selectedCard.current;
    const lane = card?.parentElement;
    if (card && lane) lane.scrollLeft = card.offsetLeft - Math.max(0, (lane.clientWidth - card.offsetWidth) / 2);
  }, [episodeId]);

  function play() {
    setPlaying(true);
    void player.current?.play().catch(() => {});
    requestAnimationFrame(() => document.getElementById('watch')?.scrollIntoView({ block: 'start' }));
  }

  return <>
    <section className="portfolio-feature portfolio-work-banner" aria-labelledby="portfolio-work-title" data-work={work.id}>
      <a href="/" className="portfolio-back" aria-label="返回作品集"><ArrowLeft size={23} aria-hidden="true" /></a>
      <img className="portfolio-feature-image" src={work.coverUrl} alt="" fetchPriority="high" />
      <div className="portfolio-feature-copy"><h1 id="portfolio-work-title">{work.title}</h1><WorkMeta work={work} />
        {episode && <div className="portfolio-feature-actions">
          {episode.videoUrl
            ? <button className="portfolio-watch" type="button" onClick={play}><Play size={16} fill="currentColor" />{saved ? `继续观看 · ${clock(saved.position)}` : `播放第 ${episode.number} 集`}</button>
            : <a className="portfolio-watch" href={episode.replayUrl}><Play size={16} fill="currentColor" /> 在模拟器回放</a>}
          <a className="portfolio-secondary" href="#episodes"><ListVideo size={18} aria-hidden="true" /> 选集</a>
        </div>}
      </div>
    </section>
    {episode && <div className="portfolio-library portfolio-watch-section">
      {work.description && <p className="portfolio-work-synopsis">{work.description}</p>}
      {episode.videoUrl && <Player key={`${episode.id}:${episode.updatedAt}`} work={work} episode={episode} player={player} autoPlay={autoPlay}
        visible={playing} previous={work.episodes[index - 1]} next={work.episodes[index + 1]} />}
      <section className="portfolio-episodes" id="episodes" aria-labelledby="portfolio-episodes-title">
        <div className="portfolio-rail-heading"><h2 id="portfolio-episodes-title">剧集</h2><span>共 {work.episodes.length} 集</span></div>
        <nav className="portfolio-rail portfolio-episode-rail" aria-label="选择剧集">
          {work.episodes.map(item => {
            const watching = progress.find(row => row.episodeId === item.id);
            const current = item.id === episode.id;
            return <a key={item.id} href={playbackHref(work, item)} aria-current={current ? 'true' : undefined} ref={current ? selectedCard : undefined}>
              <div className="portfolio-episode-picture"><img src={item.coverUrl} alt="" loading="lazy" />
                <span className="portfolio-image-play" aria-hidden="true"><Play size={16} fill="currentColor" /></span>
                {watching && <span className="portfolio-watch-progress"><span>看到 {clock(watching.position)}</span>
                  <progress aria-label="观看进度" value={watching.position} max={watching.duration} /></span>}
              </div>
              <small>第 {item.number} 集</small><strong>{item.title}</strong>{item.description && <p>{item.description}</p>}
            </a>;
          })}
        </nav>
      </section>
    </div>}
  </>;
}

export default function Portfolio() {
  const [works, setWorks] = useState<PublishedWork[]>(FEATURED_EXAMPLES);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(false);
  const path = location.pathname.replace(/\/+$/, '');
  const workId = path.startsWith(`${WORK_PATH}/`) ? path.slice(WORK_PATH.length + 1) : undefined;
  const work = works.find(item => encodeURIComponent(item.id) === workId || item.id === workId);

  useEffect(() => {
    const abort = new AbortController();
    void fetch(PORTFOLIO_API, { signal: abort.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error();
      const live: PublishedWork[] = await response.json();
      if (!Array.isArray(live)) throw new Error();
      setWorks([...live, ...FEATURED_EXAMPLES.filter(item => !live.some(published => published.id === item.id))]);
    }).catch(() => { if (!abort.signal.aborted) setFailure(true); }).finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);

  useEffect(() => {
    document.title = work ? `${work.title} · ${STUDIO_NAME}` : `${STUDIO_NAME} · 屏幕故事作品集`;
    if (work && location.hash === '#watch') requestAnimationFrame(() => document.getElementById('watch')?.scrollIntoView());
  }, [work]);

  const featured = works.filter(item => item.episodes.length);
  const watching = readProgress().flatMap(progress => {
    const knownWork = works.find(item => item.id === progress.workId);
    const episode = knownWork?.episodes.find(item => item.id === progress.episodeId && item.updatedAt === progress.version);
    return knownWork && episode ? [{ work: knownWork, episode, progress }] : [];
  });

  return <main className="portfolio" data-view={workId ? 'work' : 'home'}>
    <SiteNavigation works={featured} detail={Boolean(workId)} />
    {workId ? (work ? <WorkPage key={work.id} work={work} /> : <section className="portfolio-library portfolio-page-status"><h1>{loading ? '正在读取作品…' : failure ? '暂时无法读取作品' : '这部作品不存在'}</h1>
      <a className="portfolio-secondary" href="/"><ArrowLeft size={15} /> 返回作品集</a></section>) : <>
      <Feature works={featured} />
      {watching.length > 0 && <section className="portfolio-library" aria-labelledby="portfolio-watching-title">
        <h2 id="portfolio-watching-title">继续观看</h2>
        <div className="portfolio-rail">{watching.map(({ work: item, episode, progress }) => <PosterCard key={`${item.id}:${episode.id}`} work={item} episode={episode} progress={progress} />)}</div>
      </section>}
      <section id="works" className="portfolio-library" aria-labelledby="portfolio-works-title">
        <h2 id="portfolio-works-title">全部作品</h2><div className="portfolio-rail">{featured.map(item => <PosterCard key={item.id} work={item} />)}</div>
      </section>
    </>}
  </main>;
}
