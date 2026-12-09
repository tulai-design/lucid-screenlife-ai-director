import React, { useEffect, useRef, useState } from 'react';
import {
  RiCloseLine,
  RiLockLine,
  RiLockUnlockLine,
  RiPauseFill,
  RiPlayFill,
  RiSkipBackFill,
  RiSkipForwardFill,
} from '@remixicon/react';
import { musicPlayer, MusicPlayerSnapshot } from '../../utils/musicPlayer';

interface QQMusicLyricsProps {
  visible: boolean;
}

export const QQMusicLyrics: React.FC<QQMusicLyricsProps> = ({ visible }) => {
  const [snap, setSnap] = useState<MusicPlayerSnapshot>(() => musicPlayer.getSnapshot());
  const [hovered, setHovered] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    return { x: Math.round(w / 2), y: Math.max(120, h - 146) };
  });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    return musicPlayer.subscribe(() => {
      setSnap(musicPlayer.getSnapshot());
    });
  }, []);

  if (!visible || !snap.showDesktopLyrics) return null;

  const handleMouseDown = (e: React.MouseEvent) => {
    if (snap.lyricsLocked) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };

    const onMove = (ev: MouseEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const nx = Math.max(120, Math.min(window.innerWidth - 120, st.origX + (ev.clientX - st.startX)));
      const ny = Math.max(24, Math.min(window.innerHeight - 90, st.origY + (ev.clientY - st.startY)));
      setPos({ x: nx, y: ny });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const sweepPercent = Math.max(0, Math.min(100, snap.karaokeProgress * 100));

  return (
    <div
      data-director-id="qqmusic.desktop-lyrics"
      className={`qqm-desktop-lyrics ${hovered ? 'hovered' : ''} ${snap.lyricsLocked ? 'locked' : ''}`}
      style={{
        left: pos.x,
        top: pos.y,
        transform: 'translateX(-50%)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDown={handleMouseDown}
    >
      {/* Hover Control Toolbar */}
      <div className="qqm-lyrics-toolbar">
        {!snap.lyricsLocked ? (
          <>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title="上一首"
              onClick={() => musicPlayer.prev()}
            >
              <RiSkipBackFill size={13} />
            </button>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title={snap.isPlaying ? '暂停' : '播放'}
              onClick={() => musicPlayer.togglePlay()}
            >
              {snap.isPlaying ? <RiPauseFill size={14} /> : <RiPlayFill size={14} />}
            </button>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title="下一首"
              onClick={() => musicPlayer.next()}
            >
              <RiSkipForwardFill size={13} />
            </button>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title="缩小字号"
              onClick={() => musicPlayer.stepLyricsFontSize(-3)}
            >
              A-
            </button>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title="放大字号"
              onClick={() => musicPlayer.stepLyricsFontSize(3)}
            >
              A+
            </button>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title="锁定桌面歌词"
              onClick={() => musicPlayer.setLyricsLocked(true)}
            >
              <RiLockLine size={12} />
            </button>
            <button
              type="button"
              className="qqm-lyrics-tbtn"
              title="关闭桌面歌词"
              onClick={() => musicPlayer.toggleDesktopLyrics(false)}
            >
              <RiCloseLine size={13} />
            </button>
          </>
        ) : (
          <button
            type="button"
            className="qqm-lyrics-tbtn"
            title="解锁桌面歌词"
            onClick={() => musicPlayer.setLyricsLocked(false)}
          >
            <RiLockUnlockLine size={12} />
            <span style={{ marginLeft: 3 }}>解锁歌词</span>
          </button>
        )}
      </div>

      {/* Main Karaoke-Sweep Line */}
      <div className="qqm-karaoke-line" style={{ fontSize: snap.lyricsFontSize }}>
        <span className="qqm-karaoke-base">{snap.currentLineText}</span>
        <span className="qqm-karaoke-fill" style={{ width: `${sweepPercent}%` }}>
          {snap.currentLineText}
        </span>
      </div>

      {/* Next Lyric Preview Line */}
      {snap.nextLineText && (
        <div className="qqm-karaoke-next">{snap.nextLineText}</div>
      )}
    </div>
  );
};
