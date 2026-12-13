import React, { useEffect, useRef, useState } from 'react';
import { musicPlayer, MusicPlayerSnapshot } from '../../utils/musicPlayer';

interface QQMusicLyricsProps {
  visible: boolean;
}

const OFFICIAL_LYRIC_COLORS = [
  {
    name: '经典金蓝',
    unsung: 'linear-gradient(180deg, #cdeeff 0%, #66c1fa 48%, #1e6fd6 100%)',
    sung: 'linear-gradient(180deg, #fffcb3 0%, #ffdf30 50%, #f09c00 100%)',
  },
  {
    name: '深邃蓝',
    unsung: 'linear-gradient(180deg, #ffffff 0%, #c8e5ff 55%, #79b8f5 100%)',
    sung: 'linear-gradient(180deg, #68e0ff 0%, #1fa2ff 55%, #0058cc 100%)',
  },
  {
    name: '可爱粉',
    unsung: 'linear-gradient(180deg, #fff6fb 0%, #ffd0e7 55%, #f29bc6 100%)',
    sung: 'linear-gradient(180deg, #ff99d6 0%, #ff45a8 55%, #cc1470 100%)',
  },
  {
    name: '清新绿',
    unsung: 'linear-gradient(180deg, #f3ffea 0%, #c5f5a6 55%, #7ad651 100%)',
    sung: 'linear-gradient(180deg, #d7ff78 0%, #6ce02b 55%, #2e9900 100%)',
  },
  {
    name: '高雅灰',
    unsung: 'linear-gradient(180deg, #ffffff 0%, #d8dee6 55%, #9ca7b5 100%)',
    sung: 'linear-gradient(180deg, #fff6b8 0%, #ffd24d 55%, #d68b00 100%)',
  },
];

export const QQMusicLyrics: React.FC<QQMusicLyricsProps> = ({ visible }) => {
  const [snap, setSnap] = useState<MusicPlayerSnapshot>(() => musicPlayer.getSnapshot());
  const [hovered, setHovered] = useState(false);
  const [karaokeOn, setKaraokeOn] = useState(true);
  const [colorIdx, setColorIdx] = useState(0);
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
      const nx = Math.max(220, Math.min(window.innerWidth - 220, st.origX + (ev.clientX - st.startX)));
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

  const palette = OFFICIAL_LYRIC_COLORS[colorIdx % OFFICIAL_LYRIC_COLORS.length];
  const sweepPercent = karaokeOn ? Math.max(0, Math.min(100, snap.karaokeProgress * 100)) : 100;

  return (
    <div
      data-director-id="qqmusic.desktop-lyrics"
      className={`qqm-desktop-lyrics ${hovered ? 'hovered' : ''} ${snap.lyricsLocked ? 'locked' : ''}`}
      style={
        {
          left: pos.x,
          top: pos.y,
          transform: 'translateX(-50%)',
          '--qqm-lyr-unsung': palette.unsung,
          '--qqm-lyr-sung': palette.sung,
        } as React.CSSProperties
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDown={handleMouseDown}
    >
      {/* Official 425x29 Toolbar_BG.png + Toolbar_Ctrl.png + Toolbar_Btn.png from Lyric/DesktopLyric/config.xml */}
      <div className="qqm2010-dl-bar">
        <div className="qqm2010-dl-bg-l" />
        <div className="qqm2010-dl-bg-m" />
        <div className="qqm2010-dl-bg-r" />

        <img
          src="/qqmusic/skin2010/Common/Logo.png"
          alt="QQ音乐"
          draggable={false}
          style={{ position: 'absolute', left: 6, top: 5, width: 16, height: 16, zIndex: 2 }}
        />

        {!snap.lyricsLocked ? (
          <>
            {/* Prev (left=28, w=21, x=-34) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="上一首"
              style={{ left: 28, width: 21, backgroundPositionX: -34 }}
              onClick={() => musicPlayer.prev()}
            />
            {/* Play/Pause (left=51, w=21, play x=-55 / pause x=-315) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title={snap.isPlaying ? '暂停' : '播放'}
              style={{ left: 51, width: 21, backgroundPositionX: snap.isPlaying ? -315 : -55 }}
              onClick={() => musicPlayer.togglePlay()}
            />
            {/* Next (left=74, w=21, x=-76) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="下一首"
              style={{ left: 74, width: 21, backgroundPositionX: -76 }}
              onClick={() => musicPlayer.next()}
            />

            <div className="qqm2010-dl-sep" style={{ left: 97 }} />

            {/* Zoomout A- (left=108, w=21, x=-97) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="缩小歌词"
              style={{ left: 108, width: 21, backgroundPositionX: -97 }}
              onClick={() => musicPlayer.stepLyricsFontSize(-3)}
            />
            {/* Zoomin A+ (left=131, w=21, x=-118) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="放大歌词"
              style={{ left: 131, width: 21, backgroundPositionX: -118 }}
              onClick={() => musicPlayer.stepLyricsFontSize(3)}
            />
            {/* KaLaOK toggle (left=155, w=23, x=-139) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title={karaokeOn ? '关闭卡拉OK效果' : '开启卡拉OK效果'}
              style={{ left: 155, width: 23, backgroundPositionX: -139 }}
              onClick={() => setKaraokeOn((v) => !v)}
            />
            {/* Color Palette (left=180, w=22, x=-162) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title={`切换歌词配色（当前：${palette.name}）`}
              style={{ left: 180, width: 22, backgroundPositionX: -162 }}
              onClick={() => setColorIdx((i) => (i + 1) % OFFICIAL_LYRIC_COLORS.length)}
            />
            {/* Lyric -0.5s (left=204, w=21, x=-184) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="歌词后退0.5秒"
              style={{ left: 204, width: 21, backgroundPositionX: -184 }}
              onClick={() => musicPlayer.seek(Math.max(0, snap.currentTime - 0.5))}
            />
            {/* Lyric +0.5s (left=225, w=21, x=-205) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="歌词前进0.5秒"
              style={{ left: 225, width: 21, backgroundPositionX: -205 }}
              onClick={() => musicPlayer.seek(snap.currentTime + 0.5)}
            />
            {/* Config (left=249, w=23, x=-226) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="自定义桌面歌词配色"
              style={{ left: 249, width: 23, backgroundPositionX: -226 }}
              onClick={() => setColorIdx((i) => (i + 1) % OFFICIAL_LYRIC_COLORS.length)}
            />

            <div className="qqm2010-dl-sep" style={{ left: 275 }} />

            {/* SearchLyric (left=279, w=65, Toolbar_Btn.png) */}
            <button
              type="button"
              className="qqm2010-dl-search"
              title="搜索歌词"
              onClick={() => musicPlayer.seek(8)}
            />

            <div className="qqm2010-dl-sep" style={{ left: 346 }} />

            {/* Lock (left=351, w=22, x=-249) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="锁定桌面歌词"
              style={{ left: 351, width: 22, backgroundPositionX: -249 }}
              onClick={() => musicPlayer.setLyricsLocked(true)}
            />
            {/* Return LyricPane (left=375, w=22, x=-271) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="切换歌词配色"
              style={{ left: 375, width: 22, backgroundPositionX: -271 }}
              onClick={() => setColorIdx((i) => (i + 1) % OFFICIAL_LYRIC_COLORS.length)}
            />
            {/* Close (left=399, w=22, x=-293) */}
            <button
              type="button"
              className="qqm2010-dl-btn"
              title="关闭桌面歌词"
              style={{ left: 399, width: 22, backgroundPositionX: -293 }}
              onClick={() => musicPlayer.toggleDesktopLyrics(false)}
            />
          </>
        ) : (
          <button
            type="button"
            onClick={() => musicPlayer.setLyricsLocked(false)}
            style={{
              position: 'absolute',
              left: 34,
              top: 4,
              height: 21,
              padding: '0 10px',
              border: '1px solid rgba(255,255,255,0.4)',
              borderRadius: 3,
              background: 'rgba(20, 62, 118, 0.72)',
              color: '#fff',
              fontSize: 11,
              cursor: 'var(--w7-cur-pointer)',
              zIndex: 2,
            }}
          >
            点击解锁桌面歌词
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
      {snap.nextLineText && <div className="qqm-karaoke-next">{snap.nextLineText}</div>}
    </div>
  );
};
