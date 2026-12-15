import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Film, Play, Search, X } from 'lucide-react';
import type { PublishedEpisode, PublishedWork } from './publication';
import { formatEpisodeCount } from './storage';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  works: PublishedWork[];
  onOpenWork: (work: PublishedWork, episode?: PublishedEpisode) => void;
  onPlayWork: (work: PublishedWork, episode: PublishedEpisode) => void;
}

export function SearchModal({
  open,
  onClose,
  works,
  onOpenWork,
  onPlayWork,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const opener = document.activeElement;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'Tab') {
        const field = inputRef.current;
        const buttons = field?.closest('[role="dialog"]')?.querySelectorAll<HTMLButtonElement>('button:enabled');
        const last = buttons?.[buttons.length - 1];
        if (field && last && event.target === (event.shiftKey ? field : last)) {
          event.preventDefault();
          (event.shiftKey ? last : field).focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) {
      return works.map((work) => ({ work, matchedEpisode: undefined as PublishedEpisode | undefined }));
    }
    const results: Array<{ work: PublishedWork; matchedEpisode?: PublishedEpisode }> = [];
    for (const work of works) {
      const workMatch =
        work.title.toLocaleLowerCase().includes(needle) ||
        work.description.toLocaleLowerCase().includes(needle) ||
        (work.genre?.toLocaleLowerCase().includes(needle) ?? false);
      const episodeMatch = work.episodes.find(
        (ep) =>
          ep.title.toLocaleLowerCase().includes(needle) ||
          ep.description.toLocaleLowerCase().includes(needle) ||
          `第${ep.number}集`.includes(needle) ||
          `第 ${ep.number} 集`.includes(needle)
      );
      if (workMatch || episodeMatch) {
        results.push({ work, matchedEpisode: episodeMatch });
      }
    }
    return results;
  }, [query, works]);

  if (!open) return null;

  return (
    <div
      className="cinema-search-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="搜索作品与剧集"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cinema-search-dialog">
        <div className="cinema-search-input-row">
          <Search size={18} className="cinema-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索片名、题材或剧集…"
            aria-label="搜索片名、题材或剧集"
          />
          {query && (
            <button
              type="button"
              className="cinema-search-clear"
              onClick={() => { setQuery(''); inputRef.current?.focus(); }}
              aria-label="清空搜索"
            >
              <X size={15} />
            </button>
          )}
          <button
            type="button"
            className="cinema-search-close"
            onClick={onClose}
            aria-label="关闭搜索"
          >
            ESC
          </button>
        </div>

        <div className="cinema-search-body">
          <div className="cinema-search-section-label">
            {query.trim() ? `匹配结果 (${matches.length})` : '推荐片库'}
          </div>
          {matches.length > 0 ? (
            <ul className="cinema-search-list">
              {matches.map(({ work, matchedEpisode }) => {
                const targetEpisode = matchedEpisode ?? work.episodes[0];
                return (
                  <li key={work.id} className="cinema-search-item">
                    <button
                      type="button"
                      className="cinema-search-hit"
                      onClick={() => {
                        onClose();
                        onOpenWork(work, matchedEpisode);
                      }}
                    >
                      <div className="cinema-search-thumb">
                        <img src={matchedEpisode?.coverUrl ?? work.coverUrl} alt="" />
                      </div>
                      <div className="cinema-search-meta">
                        <strong>{work.title}</strong>
                        <span>
                          {work.genre ? `${work.genre} · ` : ''}
                          {formatEpisodeCount(work.episodes.length)}
                          {matchedEpisode && matchedEpisode.title !== work.title
                            ? ` · 命中第 ${matchedEpisode.number} 集「${matchedEpisode.title}」`
                            : ''}
                        </span>
                      </div>
                      <ChevronRight size={16} className="cinema-search-chevron" aria-hidden="true" />
                    </button>
                    {targetEpisode && (
                      <button
                        type="button"
                        className="cinema-search-quickplay"
                        aria-label={`立即播放《${work.title}》第 ${targetEpisode.number} 集`}
                        onClick={() => {
                          onClose();
                          onPlayWork(work, targetEpisode);
                        }}
                      >
                        <Play size={14} fill="currentColor" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="cinema-search-empty" role="status">
              <Film size={28} aria-hidden="true" />
              <p>没有找到与「{query.trim()}」相关的作品或剧集</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
