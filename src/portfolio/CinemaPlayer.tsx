import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type SyntheticEvent,
} from 'react';
import {
  ArrowLeft,
  ExternalLink,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { PublishedEpisode, PublishedWork } from './publication';
import { ReplayPlayer } from './ReplayPlayer';
import { formatClock, type WatchProgress } from './storage';

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

interface CinemaPlayerProps {
  work: PublishedWork;
  episode: PublishedEpisode;
  progressMap: WatchProgress[];
  onClose: () => void;
  onSelectEpisode: (episode: PublishedEpisode) => void;
  onSaveProgress: (work: PublishedWork, episode: PublishedEpisode, position: number, duration: number) => void;
}

export function CinemaPlayer({
  work,
  episode,
  progressMap,
  onClose,
  onSelectEpisode,
  onSaveProgress,
}: CinemaPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const lastSaveRef = useRef(0);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Video state
  const [playing, setPlaying] = useState(true);
  const [buffering, setBuffering] = useState(Boolean(episode.videoUrl));
  const [failed, setFailed] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [hoverTime, setHoverTime] = useState<{ time: number; pct: number } | null>(null);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);

  // Interactive simulator iframe state
  const [replayNonce, setReplayNonce] = useState(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const episodeIndex = useMemo(
    () => Math.max(0, work.episodes.findIndex((item) => item.id === episode.id)),
    [work.episodes, episode.id]
  );
  const previousEpisode = work.episodes[episodeIndex - 1];
  const nextEpisode = work.episodes[episodeIndex + 1];
  const isVideo = Boolean(episode.videoUrl);

  const savedForEpisode = useMemo(
    () =>
      progressMap.find(
        (row) =>
          row.workId === work.id &&
          row.episodeId === episode.id &&
          row.version === episode.updatedAt
      ),
    [progressMap, work.id, episode.id, episode.updatedAt]
  );

  // Reset per-episode playback UI state
  useEffect(() => {
    setFailed(false);
    setBuffering(Boolean(episode.videoUrl));
    setCurrentTime(savedForEpisode?.position ?? 0);
    setDuration(savedForEpisode?.duration ?? 0);
    setBufferedEnd(0);
    setUpNextCountdown(null);
    setIframeLoaded(false);
    setReplayNonce(0);
    setControlsVisible(true);
  }, [episode.id, episode.updatedAt, episode.videoUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock body scroll while theater is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (isVideo && playing && !drawerOpen && upNextCountdown === null) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3000);
    }
  }, [isVideo, playing, drawerOpen, upNextCountdown]);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, [revealControls]);

  const flushProgress = useCallback(
    (force = false) => {
      const video = videoRef.current;
      if (!video || !isVideo) return;
      const now = performance.now();
      if (!force && now - lastSaveRef.current < 1800) return;
      lastSaveRef.current = now;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        onSaveProgress(work, episode, video.currentTime, video.duration);
      }
    },
    [episode, isVideo, onSaveProgress, work]
  );

  // Save on pagehide / unmount
  useEffect(() => {
    const onPageHide = () => flushProgress(true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flushProgress(true);
    };
  }, [flushProgress]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setUpNextCountdown(null);
    if (video.paused || video.ended) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const next = Math.max(0, Math.min(video.duration, video.currentTime + delta));
    video.currentTime = next;
    setCurrentTime(next);
    revealControls();
  }, [revealControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const cycleRate = useCallback(() => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    if (videoRef.current) videoRef.current.playbackRate = nextRate;
  }, [playbackRate]);

  // Auto-advance countdown for next episode
  useEffect(() => {
    if (upNextCountdown === null || !nextEpisode) return;
    if (upNextCountdown <= 0) {
      setUpNextCountdown(null);
      onSelectEpisode(nextEpisode);
      return;
    }
    const timer = window.setTimeout(() => {
      setUpNextCountdown((cur) => (cur !== null ? cur - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextCountdown, nextEpisode, onSelectEpisode]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        if (drawerOpen) {
          setDrawerOpen(false);
        } else if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else {
          flushProgress(true);
          onClose();
        }
        return;
      }

      if (event.key.toLowerCase() === 'e' && work.episodes.length > 1) {
        event.preventDefault();
        setDrawerOpen((open) => !open);
        return;
      }

      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        toggleFullscreen();
        return;
      }

      if (!isVideo) return;

      if (event.key === ' ' || event.key.toLowerCase() === 'k') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        seekBy(-10);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        seekBy(10);
      } else if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        toggleMute();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const video = videoRef.current;
        if (video) {
          const nextVol = Math.min(1, video.volume + 0.1);
          video.volume = nextVol;
          video.muted = false;
          setVolume(nextVol);
          setMuted(false);
        }
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        const video = videoRef.current;
        if (video) {
          const nextVol = Math.max(0, video.volume - 0.1);
          video.volume = nextVol;
          setVolume(nextVol);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, flushProgress, isVideo, onClose, seekBy, toggleFullscreen, toggleMute, togglePlay, work.episodes.length]);

  const handleLoadedMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    setDuration(video.duration);
    video.playbackRate = playbackRate;
    if (savedForEpisode && savedForEpisode.position > 1 && savedForEpisode.position < video.duration - 1) {
      video.currentTime = savedForEpisode.position;
      setCurrentTime(savedForEpisode.position);
    }
    setBuffering(false);
  };

  const handleTimeUpdate = (event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    setCurrentTime(video.currentTime);
    if (video.buffered.length > 0) {
      setBufferedEnd(video.buffered.end(video.buffered.length - 1));
    }
    flushProgress(false);
  };

  const handleScrub = (event: ReactMouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const targetTime = ratio * duration;
    video.currentTime = targetTime;
    setCurrentTime(targetTime);
    setUpNextCountdown(null);
  };

  const handleScrubHover = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setHoverTime({ time: ratio * duration, pct: ratio * 100 });
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className={`cinema-theater ${controlsVisible || !isVideo ? 'is-chrome-visible' : 'is-chrome-hidden'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`正在播放《${work.title}》第 ${episode.number} 集`}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
    >
      {/* Top floating glass bar */}
      <header className="cinema-theater-top">
        <div className="cinema-theater-left">
          <button
            type="button"
            className="cinema-glass-icon-btn"
            onClick={() => {
              flushProgress(true);
              onClose();
            }}
            aria-label="退出影院播放"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="cinema-theater-title">
            <span className="cinema-theater-series">{work.title}</span>
            <h1>
              第 {episode.number} 集
              {episode.title && episode.title !== work.title ? ` · ${episode.title}` : ''}
            </h1>
          </div>
        </div>

        <div className="cinema-theater-right">
          {!isVideo && episode.replayUrl && (
            <>
              {!episode.replayId && <button
                type="button"
                className="cinema-glass-pill-btn"
                onClick={() => {
                  setIframeLoaded(false);
                  setReplayNonce((n) => n + 1);
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>重新播放</span>
              </button>}
              <a
                className="cinema-glass-pill-btn"
                href={episode.replayUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>独立窗口</span>
              </a>
            </>
          )}
          {work.episodes.length > 1 && (
            <button
              type="button"
              className={`cinema-glass-pill-btn ${drawerOpen ? 'is-active' : ''}`}
              onClick={() => setDrawerOpen((open) => !open)}
              aria-expanded={drawerOpen}
            >
              <ListVideo size={16} aria-hidden="true" />
              <span>选集 ({work.episodes.length})</span>
            </button>
          )}
          <button
            type="button"
            className="cinema-glass-icon-btn"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? '退出全屏' : '全屏播放'}
          >
            {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </header>

      {/* Main theater viewport */}
      <div className="cinema-theater-stage">
        {isVideo ? (
          <div
            className="cinema-video-shell"
            onClick={togglePlay}
            onDoubleClick={toggleFullscreen}
          >
            <video
              key={`${episode.id}:${episode.updatedAt}`}
              ref={videoRef}
              src={episode.videoUrl}
              poster={episode.coverUrl}
              playsInline
              autoPlay
              preload="auto"
              onLoadedMetadata={handleLoadedMetadata}
              onTimeUpdate={handleTimeUpdate}
              onPlay={() => {
                setPlaying(true);
                setBuffering(false);
              }}
              onPause={() => {
                setPlaying(false);
                flushProgress(true);
              }}
              onWaiting={() => setBuffering(true)}
              onCanPlay={() => setBuffering(false)}
              onEnded={() => {
                setPlaying(false);
                flushProgress(true);
                if (nextEpisode) setUpNextCountdown(5);
              }}
              onError={() => {
                setBuffering(false);
                setFailed(true);
              }}
            />

            {buffering && !failed && (
              <div className="cinema-theater-spinner" aria-label="正在缓冲">
                <span />
              </div>
            )}

            {!playing && !buffering && !failed && upNextCountdown === null && (
              <div className="cinema-center-play" aria-hidden="true">
                <Play size={34} fill="currentColor" />
              </div>
            )}

            {failed && (
              <div
                className="cinema-theater-error"
                role="alert"
                onClick={(event) => event.stopPropagation()}
              >
                <p>暂时无法读取本集成片</p>
                <button
                  type="button"
                  className="cinema-btn-primary"
                  onClick={() => {
                    setFailed(false);
                    setBuffering(true);
                    videoRef.current?.load();
                  }}
                >
                  重试加载
                </button>
              </div>
            )}

            {upNextCountdown !== null && nextEpisode && (
              <div
                className="cinema-upnext-card"
                onClick={(event) => event.stopPropagation()}
              >
                <span className="cinema-upnext-kicker">
                  即将播放下一集 · {upNextCountdown}s
                </span>
                <div className="cinema-upnext-preview">
                  <img src={nextEpisode.coverUrl} alt="" />
                  <div>
                    <strong>
                      第 {nextEpisode.number} 集 · {nextEpisode.title}
                    </strong>
                    {nextEpisode.description && <p>{nextEpisode.description}</p>}
                  </div>
                </div>
                <div className="cinema-upnext-actions">
                  <button
                    type="button"
                    className="cinema-btn-primary"
                    onClick={() => {
                      setUpNextCountdown(null);
                      onSelectEpisode(nextEpisode);
                    }}
                  >
                    <Play size={15} fill="currentColor" aria-hidden="true" />
                    <span>立即播放</span>
                  </button>
                  <button
                    type="button"
                    className="cinema-btn-glass"
                    onClick={() => setUpNextCountdown(null)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : episode.replayId ? (
          <ReplayPlayer key={episode.replayId} id={episode.replayId} coverUrl={episode.coverUrl} />
        ) : episode.replayUrl ? (
          <div className="cinema-simulator-shell">
            {!iframeLoaded && (
              <div className="cinema-simulator-loading">
                <img src={episode.coverUrl} alt="" className="cinema-simulator-poster" />
                <div className="cinema-simulator-scrim">
                  <div className="cinema-theater-spinner" aria-hidden="true">
                    <span />
                  </div>
                  <p>正在启动屏幕电影舞台…</p>
                </div>
              </div>
            )}
            <iframe
              key={`${episode.id}:${replayNonce}`}
              src={episode.replayUrl}
              title={`${work.title} 第 ${episode.number} 集`}
              className={`cinema-simulator-iframe ${iframeLoaded ? 'is-ready' : ''}`}
              allow="autoplay; fullscreen"
              onLoad={() => setIframeLoaded(true)}
            />
          </div>
        ) : (
          <div className="cinema-theater-error">
            <p>本集暂无可播放片源</p>
          </div>
        )}
      </div>

      {/* Bottom floating glass transport controls (for MP4 video episodes) */}
      {isVideo && (
        <footer
          className="cinema-theater-bottom"
          onClick={(event) => event.stopPropagation()}
        >
          <div
            className="cinema-scrub-track"
            role="slider"
            tabIndex={0}
            aria-label="播放进度"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleScrub}
            onMouseMove={handleScrubHover}
            onMouseLeave={() => setHoverTime(null)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                seekBy(-5);
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                seekBy(5);
              }
            }}
          >
            <div className="cinema-scrub-rail">
              <div className="cinema-scrub-buffered" style={{ width: `${bufferedPct}%` }} />
              <div className="cinema-scrub-fill" style={{ width: `${progressPct}%` }} />
              <div className="cinema-scrub-thumb" style={{ left: `${progressPct}%` }} />
            </div>
            {hoverTime && (
              <span
                className="cinema-scrub-tooltip"
                style={{ left: `${Math.max(4, Math.min(96, hoverTime.pct))}%` }}
              >
                {formatClock(hoverTime.time)}
              </span>
            )}
          </div>

          <div className="cinema-transport-bar">
            <div className="cinema-transport-group">
              <button
                type="button"
                className="cinema-transport-play"
                onClick={togglePlay}
                aria-label={playing ? '暂停' : '播放'}
              >
                {playing ? (
                  <Pause size={18} fill="currentColor" />
                ) : (
                  <Play size={18} fill="currentColor" />
                )}
              </button>

              <button
                type="button"
                className="cinema-transport-btn"
                onClick={() => seekBy(-10)}
                aria-label="后退 10 秒"
              >
                <RotateCcw size={17} />
              </button>

              <button
                type="button"
                className="cinema-transport-btn"
                onClick={() => seekBy(10)}
                aria-label="快进 10 秒"
              >
                <RotateCw size={17} />
              </button>

              {previousEpisode && (
                <button
                  type="button"
                  className="cinema-transport-btn"
                  onClick={() => {
                    flushProgress(true);
                    onSelectEpisode(previousEpisode);
                  }}
                  aria-label="上一集"
                >
                  <SkipBack size={17} />
                </button>
              )}

              {nextEpisode && (
                <button
                  type="button"
                  className="cinema-transport-btn"
                  onClick={() => {
                    flushProgress(true);
                    onSelectEpisode(nextEpisode);
                  }}
                  aria-label="下一集"
                >
                  <SkipForward size={17} />
                </button>
              )}

              <div className="cinema-volume-control">
                <button
                  type="button"
                  className="cinema-transport-btn"
                  onClick={toggleMute}
                  aria-label={muted || volume === 0 ? '取消静音' : '静音'}
                >
                  {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  aria-label="音量"
                  onChange={(event) => {
                    const nextVol = Number(event.target.value);
                    setVolume(nextVol);
                    setMuted(nextVol === 0);
                    if (videoRef.current) {
                      videoRef.current.volume = nextVol;
                      videoRef.current.muted = nextVol === 0;
                    }
                  }}
                />
              </div>

              <span className="cinema-time-readout">
                {formatClock(currentTime)} <span>/</span> {formatClock(duration)}
              </span>
            </div>

            <div className="cinema-transport-group">
              <button
                type="button"
                className="cinema-rate-btn"
                onClick={cycleRate}
                aria-label={`切换倍速，当前 ${playbackRate} 倍`}
              >
                {playbackRate === 1 ? '倍速' : `${playbackRate}×`}
              </button>
              {work.episodes.length > 1 && (
                <button
                  type="button"
                  className="cinema-transport-btn"
                  onClick={() => setDrawerOpen((open) => !open)}
                  aria-label="打开选集列表"
                >
                  <ListVideo size={18} />
                </button>
              )}
              <button
                type="button"
                className="cinema-transport-btn"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? '退出全屏' : '全屏'}
              >
                {isFullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Slide-over glass episode selector drawer inside player */}
      {drawerOpen && (
        <aside
          className="cinema-episode-drawer"
          aria-label="剧集选择"
          onClick={(event) => event.stopPropagation()}
        >
          <header className="cinema-drawer-header">
            <div>
              <h2>选集</h2>
              <span>
                {work.title} · 共 {work.episodes.length} 集
              </span>
            </div>
            <button
              type="button"
              className="cinema-glass-icon-btn"
              onClick={() => setDrawerOpen(false)}
              aria-label="关闭选集抽屉"
            >
              <X size={18} />
            </button>
          </header>

          <div className="cinema-drawer-list">
            {work.episodes.map((item) => {
              const isCurrent = item.id === episode.id;
              const prog = progressMap.find(
                (row) =>
                  row.workId === work.id &&
                  row.episodeId === item.id &&
                  row.version === item.updatedAt
              );
              const pct = prog ? Math.min(100, (prog.position / prog.duration) * 100) : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`cinema-drawer-episode ${isCurrent ? 'is-current' : ''}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => {
                    flushProgress(true);
                    onSelectEpisode(item);
                    setDrawerOpen(false);
                  }}
                >
                  <div className="cinema-drawer-thumb">
                    <img src={item.coverUrl} alt="" loading="lazy" />
                    <span className="cinema-drawer-badge">
                      {isCurrent ? '播放中' : `E${String(item.number).padStart(2, '0')}`}
                    </span>
                    {prog && (
                      <div className="cinema-card-bar">
                        <span style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="cinema-drawer-info">
                    <strong>
                      第 {item.number} 集 · {item.title}
                    </strong>
                    {item.description && <p>{item.description}</p>}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}
