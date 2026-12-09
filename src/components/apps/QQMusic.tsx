import React, { useEffect, useRef, useState } from 'react';
import { formatMusicTime, musicPlayer, MusicPlayerSnapshot } from '../../utils/musicPlayer';
import {
  getCustomMetingApiUrl,
  MetingSongMeta,
  searchMetingSongs,
  setCustomMetingApiUrl,
} from '../../utils/metingApi';

interface QQMusicProps {
  username?: string;
  userAvatarUrl?: string;
  libraryOpen: boolean;
  onToggleLibrary: (open: boolean) => void;
  onMinimize: () => void;
  onClose: () => void;
}

interface ShadingOption {
  id: string;
  name: string;
  tint: 'default' | 'green' | 'gold' | 'pink';
  swatch: string;
  left?: string;
  right?: string;
}

const OFFICIAL_SHADINGS: ShadingOption[] = [
  {
    id: 'shading2',
    name: '乐之海洋',
    tint: 'default',
    swatch: '#6eadf4',
    left: '/qqmusic/skin2010/Player/Shading/2_left.png',
    right: '/qqmusic/skin2010/Player/Shading/2_right.png',
  },
  {
    id: 'shading5',
    name: '竹子清新绿',
    tint: 'green',
    swatch: '#6cb12e',
    right: '/qqmusic/skin2010/Player/Shading/5.png',
  },
  {
    id: 'shading3',
    name: '多彩音符',
    tint: 'default',
    swatch: '#46a8e8',
    left: '/qqmusic/skin2010/Player/Shading/3_left.png',
    right: '/qqmusic/skin2010/Player/Shading/3_right.png',
  },
  {
    id: 'shading4',
    name: '暖金文字',
    tint: 'gold',
    swatch: '#d9a441',
    right: '/qqmusic/skin2010/Player/Shading/4.png',
  },
  {
    id: 'shading6',
    name: '红花粉韵',
    tint: 'pink',
    swatch: '#e06d9f',
    right: '/qqmusic/skin2010/Player/Shading/6.png',
  },
  {
    id: 'shading1',
    name: '简约天蓝',
    tint: 'default',
    swatch: '#84bcf5',
    right: '/qqmusic/skin2010/Player/Shading/1.png',
  },
];

const RADIO_CHANNELS = [
  { id: 'rad-1', title: '2010 华语热歌', desc: '周杰伦 / 许嵩 / 林俊杰', trackId: 'tr-shanhuhai' },
  { id: 'rad-2', title: 'KTV 经典对唱', desc: '屋顶 / 珊瑚海 / 小酒窝', trackId: 'tr-wuding' },
  { id: 'rad-3', title: '校园怀旧民谣', desc: '素颜 / 今天你要嫁给我', trackId: 'tr-suyan' },
  { id: 'rad-4', title: '中国风精选', desc: '烟花易冷 / 明天以后', trackId: 'tr-yanhuayileng' },
];

/** Renders official Player/Timer.png 11x11 pixel sprite digits (MM:SS) */
const OfficialSpriteTimer: React.FC<{ seconds: number }> = ({ seconds }) => {
  const str = formatMusicTime(seconds);
  return (
    <div className="qqm2010-timer" title={str}>
      {str.split('').map((ch, idx) => {
        const spriteIdx = ch === ':' ? 11 : ch === '-' ? 10 : Number(ch);
        return (
          <span
            key={idx}
            className="qqm2010-timer-glyph"
            style={{ backgroundPosition: `${-spriteIdx * 12}px 0` }}
          />
        );
      })}
    </div>
  );
};

export const QQMusic: React.FC<QQMusicProps> = ({
  username = 'Administrator',
  libraryOpen,
  onToggleLibrary,
  onMinimize,
  onClose,
}) => {
  const [snap, setSnap] = useState<MusicPlayerSnapshot>(() => musicPlayer.getSnapshot());
  const [shadingId, setShadingId] = useState<string>('shading2');
  const [showSkinMenu, setShowSkinMenu] = useState(false);
  const [showMainMenu, setShowMainMenu] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [leftTab, setLeftTab] = useState<'playlist' | 'fav' | 'radio'>('playlist');
  const [selectedRowId, setSelectedRowId] = useState<string>('tr-shanhuhai');
  const [topSearch, setTopSearch] = useState('');
  const [showListSearch, setShowListSearch] = useState(false);
  const [listSearch, setListSearch] = useState('');
  const [portalMainTab, setPortalMainTab] = useState<'library' | 'local'>('library');
  const [portalSubTab, setPortalSubTab] = useState<'推荐' | '排行榜' | '歌手' | '分类' | '淘歌' | '绿钻' | '搜索'>('排行榜');
  const [activeChart, setActiveChart] = useState('热门对唱');
  const [dontShowNext, setDontShowNext] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineResults, setOnlineResults] = useState<MetingSongMeta[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineSearchedOnce, setOnlineSearchedOnce] = useState(false);
  const [customApiInput, setCustomApiInput] = useState(() => getCustomMetingApiUrl());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runOnlineSearch = async (rawKw?: string) => {
    const kw = (rawKw ?? onlineQuery ?? topSearch).trim();
    if (!kw) return;
    setOnlineQuery(kw);
    setPortalMainTab('library');
    setPortalSubTab('搜索');
    if (!libraryOpen) onToggleLibrary(true);
    setOnlineLoading(true);
    setOnlineSearchedOnce(true);
    try {
      const items = await searchMetingSongs(kw, 'netease');
      setOnlineResults(items);
      if (items.length === 0) {
        flashToast('未搜索到在线结果，可稍后重试或更换 Meting 接口');
      }
    } catch {
      setOnlineResults([]);
      flashToast('在线搜索暂时不可用');
    } finally {
      setOnlineLoading(false);
    }
  };

  useEffect(() => {
    return musicPlayer.subscribe(() => {
      setSnap(musicPlayer.getSnapshot());
    });
  }, []);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2000);
  };

  const activeShading = OFFICIAL_SHADINGS.find((s) => s.id === shadingId) || OFFICIAL_SHADINGS[0];
  const currentTrack =
    snap.playlist.find((t) => t.id === snap.currentTrackId) ||
    snap.library.find((t) => t.id === snap.currentTrackId) ||
    snap.library[0];

  const progressRatio = snap.duration > 0 ? Math.max(0, Math.min(1, snap.currentTime / snap.duration)) : 0;
  const thumbLeftPx = Math.round(progressRatio * (214 - 16));
  const volRatio = snap.muted ? 0 : snap.volume;
  const volThumbLeftPx = Math.round(volRatio * (60 - 12));

  // Volume icon sprite slice matching Player/config.xml (0=muted, 22=low, 44=mid, 66=high)
  const muteSpriteX =
    snap.muted || snap.volume <= 0.01 ? 0 : snap.volume < 0.35 ? -22 : snap.volume < 0.72 ? -44 : -66;

  // Play mode sprite Y in List/Buttons.png (list=-162, single=-216, shuffle=-270)
  const modeBaseY = snap.playMode === 'single' ? -216 : snap.playMode === 'shuffle' ? -270 : -162;
  const modeTitle =
    snap.playMode === 'single' ? '单曲循环' : snap.playMode === 'shuffle' ? '随机播放' : '列表循环';

  const effectiveQuery = (showListSearch ? listSearch : topSearch).trim().toLowerCase();
  const visiblePlaylist = effectiveQuery
    ? snap.playlist.filter(
        (t) => t.title.toLowerCase().includes(effectiveQuery) || t.artist.toLowerCase().includes(effectiveQuery)
      )
    : snap.playlist;

  const favoriteTracks = snap.library.filter((t) => snap.favoriteIds.includes(t.id));

  const chartTracks = (() => {
    const byId = (ids: string[]) =>
      ids.map((id) => snap.library.find((t) => t.id === id)).filter((t): t is NonNullable<typeof t> => Boolean(t));

    let list = [...snap.library];
    if (activeChart === '热门对唱') {
      list = byId([
        'tr-wuding',
        'tr-shanhuhai',
        'tr-xiaojiuwo',
        'tr-jintianniyaojiageiwo',
        'tr-suyan',
        'tr-ruguodangshi',
        'tr-yibuxiaoxin',
        'tr-mingtianyihou',
        'tr-aihenmei',
        'tr-xinneiyishouge',
        'tr-lianai',
      ]);
    } else if (activeChart === '新歌速递') {
      list = byId([
        'tr-zhejiushiai',
        'tr-yanhuayileng',
        'tr-suyan',
        'tr-bufenshou',
        'tr-yibuxiaoxin',
        'tr-ruguodangshi',
        'tr-tianxia',
        'tr-ribuluo',
        'tr-xiaojiuwo',
        'tr-duanqiaocanxue',
      ]);
    } else if (activeChart === '经典华语') {
      list = byId([
        'tr-tonghua',
        'tr-fushishanxia',
        'tr-ningxia',
        'tr-weiyi',
        'tr-jiangnan',
        'tr-yujian',
        'tr-ouluola',
        'tr-shinian',
        'tr-danche',
        'tr-yongqi',
        'tr-yiqiannianyihou',
        'tr-dachengxiaoai',
        'tr-wenrou',
      ]);
    } else if (activeChart === 'KTV热唱') {
      list = byId([
        'tr-wuding',
        'tr-tonghua',
        'tr-superstar',
        'tr-ribuluo',
        'tr-daodai',
        'tr-juejiang',
        'tr-yinxingdechibang',
        'tr-tianxia',
        'tr-yongqi',
        'tr-shinian',
        'tr-ouluola',
        'tr-xiaojiuwo',
      ]);
    } else if (activeChart === '影视金曲') {
      list = byId([
        'tr-yibuxiaoxin',
        'tr-mingtianyihou',
        'tr-tianxia',
        'tr-yujian',
        'tr-tonghua',
        'tr-yinxingdechibang',
        'tr-daodai',
        'tr-zhejiushiai',
        'tr-wuding',
      ]);
    }
    if (topSearch.trim()) {
      const q = topSearch.trim().toLowerCase();
      list = list.filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q));
    }
    return list;
  })();

  const startSliderDrag = (
    e: React.MouseEvent<HTMLDivElement>,
    onRatio: (ratio: number) => void
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const updateFromClientX = (clientX: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onRatio(ratio);
    };
    updateFromClientX(e.clientX);

    const onMove = (ev: MouseEvent) => {
      ev.preventDefault();
      updateFromClientX(ev.clientX);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSeekMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    startSliderDrag(e, (ratio) => {
      musicPlayer.seek(ratio * snap.duration);
    });
  };

  const handleVolumeMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    startSliderDrag(e, (ratio) => {
      musicPlayer.setVolume(ratio);
    });
  };

  const handleImportLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    Array.from(files).forEach((f) => musicPlayer.addLocalAudioFile(f));
    setLeftTab('playlist');
    flashToast(`已导入 ${files.length} 首本地歌曲`);
    e.target.value = '';
  };

  const handleSortPlaylist = () => {
    flashToast('已按歌曲名排序播放列表');
  };

  return (
    <div
      className={`qqm2010-root tint-${activeShading.tint}`}
      onMouseDown={() => {
        setShowSkinMenu(false);
        setShowMainMenu(false);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleImportLocal}
      />

      {/* ==================== LEFT MAINCONTAINER (300 x 519, Official XML) ==================== */}
      <div className="qqm2010-win-frame qqm2010-main">
        {/* Official Common/Window.png 9-Slice Frame */}
        <div className="qqm2010-chrome-layer">
          <div className="qqm2010-bg-tl" />
          <div className="qqm2010-bg-tm" />
          <div className="qqm2010-bg-tr" />
          <div className="qqm2010-bg-l" />
          <div className="qqm2010-bg-r" />
          <div className="qqm2010-bg-bl" />
          <div className="qqm2010-bg-bm" />
          <div className="qqm2010-bg-br" />
        </div>

        {/* Titlebar Drag Region */}
        <div className="qqm2010-title-drag" data-window-drag="true" />

        {/* Official MainTitle (left=3, top=3) */}
        <div className="qqm2010-maintitle">
          <img
            src="/qqmusic/skin2010/Common/Logo.png"
            alt=""
            draggable={false}
            style={{ position: 'absolute', left: 2, top: 1, width: 16, height: 16 }}
          />
          <img
            src="/qqmusic/skin2010/MainTitle/Logo.png"
            alt="QQ音乐"
            draggable={false}
            style={{ position: 'absolute', left: 20, top: 0, width: 48, height: 18 }}
          />
          <span style={{ position: 'absolute', left: 71, top: 3, color: '#FFFFFF', fontSize: 12 }}>-</span>
          <span
            style={{
              position: 'absolute',
              left: 81,
              top: 3,
              width: 96,
              color: '#FFFFFF',
              fontSize: 12,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              textShadow: '0 1px 1px rgba(0,0,0,0.28)',
            }}
          >
            {username}
          </span>
        </div>

        {/* Official Common/Common.png Top-Right System Buttons */}
        <button
          type="button"
          className="qqm2010-sysbtn qqm2010-btn-menu"
          title="QQ音乐主菜单"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            setShowSkinMenu(false);
            setShowMainMenu((v) => !v);
          }}
        />
        <button
          type="button"
          className="qqm2010-sysbtn qqm2010-btn-min"
          title="最小化"
          onClick={onMinimize}
        />
        <button
          type="button"
          className="qqm2010-sysbtn qqm2010-btn-mini"
          title={libraryOpen ? '收起乐库进入精简模式' : '展开乐库'}
          onClick={() => onToggleLibrary(!libraryOpen)}
        />
        <button
          type="button"
          className="qqm2010-sysbtn qqm2010-btn-close"
          title="关闭"
          onClick={() => {
            musicPlayer.pause();
            onClose();
          }}
        />

        {/* Official MainMenu Dropdown */}
        {showMainMenu && (
          <div
            className="xp-context-menu"
            style={{ position: 'absolute', left: 158, top: 21, minWidth: 132, zIndex: 35 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div
              className="xp-context-item"
              onClick={() => {
                setShowMainMenu(false);
                fileInputRef.current?.click();
              }}
            >
              添加本地歌曲...
            </div>
            <div
              className="xp-context-item"
              onClick={() => {
                setShowMainMenu(false);
                setShowSkinMenu(true);
              }}
            >
              更换皮肤外观...
            </div>
            <div
              className="xp-context-item"
              onClick={() => {
                setShowMainMenu(false);
                musicPlayer.toggleDesktopLyrics();
              }}
            >
              {snap.showDesktopLyrics ? '隐藏桌面歌词' : '显示桌面歌词'}
            </div>
            <div className="xp-context-sep" />
            <div
              className="xp-context-item"
              onClick={() => {
                setShowMainMenu(false);
                setShowAbout(true);
              }}
            >
              关于 QQ音乐...
            </div>
            <div
              className="xp-context-item"
              onClick={() => {
                setShowMainMenu(false);
                musicPlayer.pause();
                onClose();
              }}
            >
              退出 QQ音乐
            </div>
          </div>
        )}

        {/* ==================== PLAYER (left=2, top=25, 296x103, Official Player/config.xml) ==================== */}
        <div className="qqm2010-player">
          <div className="qqm2010-player-bg" />
          {activeShading.left && (
            <img
              src={activeShading.left}
              alt=""
              draggable={false}
              className="qqm2010-player-shading"
              style={{ width: 296, height: 103 }}
            />
          )}
          {activeShading.right && (
            <img
              src={activeShading.right}
              alt=""
              draggable={false}
              className="qqm2010-player-shading"
              style={{ width: 296, height: 103 }}
            />
          )}

          {/* Album Cover + Official Vertical Flipped Reflection */}
          <div className="qqm2010-album-wrap" onClick={() => musicPlayer.togglePlay()} title="点击播放/暂停">
            <div className="qqm2010-album-border" />
            <div className="qqm2010-album-art" style={{ background: currentTrack.coverGradient }}>
              {currentTrack.coverImage ? (
                <img
                  src={currentTrack.coverImage}
                  alt={currentTrack.title}
                  draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <>
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,0.75)', padding: '0 2px' }}>
                    {currentTrack.title}
                  </span>
                  <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.9)', marginTop: 2, textShadow: '0 1px 2px rgba(0,0,0,0.75)' }}>
                    {currentTrack.artist.split('/')[0].trim()}
                  </span>
                </>
              )}
            </div>
            <div
              className="qqm2010-album-reflection"
              style={
                currentTrack.coverImage
                  ? {
                      backgroundImage: `url(${currentTrack.coverImage})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : { background: currentTrack.coverGradient }
              }
            />
          </div>

          {/* Official Search Bar (Search_BG.png + Search_Btn.png) */}
          <div className="qqm2010-search-left" />
          <div className="qqm2010-search-mid" />
          <div className="qqm2010-search-right" />
          <input
            type="text"
            className="qqm2010-search-input"
            placeholder="搜索歌曲、歌手、专辑"
            value={topSearch}
            onChange={(e) => setTopSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (topSearch.trim()) {
                  void runOnlineSearch(topSearch);
                } else if (!libraryOpen) {
                  onToggleLibrary(true);
                }
              }
            }}
          />
          <button
            type="button"
            className="qqm2010-search-btn"
            title="在线搜索歌曲"
            onClick={() => {
              if (topSearch.trim()) {
                void runOnlineSearch(topSearch);
              } else if (!libraryOpen) {
                onToggleLibrary(true);
              }
            }}
          />

          {/* Song Title + Official Pixel Timer.png */}
          <div className="qqm2010-scroll-title" title={`${currentTrack.title} - ${currentTrack.artist}`}>
            {snap.isBuffering ? '缓冲中... ' : ''}
            {currentTrack.title} - {currentTrack.artist.split('/')[0].trim()}
          </div>
          <OfficialSpriteTimer seconds={snap.currentTime} />

          {/* Official Floating Musical Notes Animation above Thumb */}
          {snap.isPlaying && (
            <div
              className="qqm2010-progress-notes"
              style={{ left: Math.max(76, Math.min(248, 82 + thumbLeftPx - 15)) }}
            />
          )}

          {/* Official Progress Slider (Progress_BG.png + 18-Frame Progress_Thumb.png) */}
          <div className="qqm2010-progress-slider" onMouseDown={handleSeekMouseDown} title="拖动或点击调整播放进度">
            <div className="qqm2010-progress-back" />
            <div className="qqm2010-progress-buf" />
            <div className="qqm2010-progress-fore" style={{ width: `${progressRatio * 100}%` }} />
            <div
              className={`qqm2010-progress-thumb ${snap.isPlaying ? 'playing' : ''}`}
              style={{ left: thumbLeftPx }}
            />
          </div>

          {/* Official ControlBar.png & All Control Buttons */}
          <div className="qqm2010-controlbar-bg" />

          <button
            type="button"
            className="qqm2010-ctrl qqm2010-ctrl-prev"
            title="上一首"
            onClick={() => musicPlayer.prev()}
          />
          <button
            type="button"
            data-director-id="qqmusic.play"
            className={`qqm2010-ctrl ${snap.isPlaying ? 'qqm2010-ctrl-pause' : 'qqm2010-ctrl-play'}`}
            title={snap.isPlaying ? '暂停' : '播放'}
            onClick={() => musicPlayer.togglePlay()}
          />
          <button
            type="button"
            className="qqm2010-ctrl qqm2010-ctrl-next"
            title="下一首"
            onClick={() => musicPlayer.next()}
          />

          {/* Official Mute Button (VolumeIcon_*.png) */}
          <button
            type="button"
            className="qqm2010-ctrl-mute"
            title={snap.muted ? '取消静音' : '静音'}
            style={{ backgroundPosition: `${muteSpriteX}px 0` }}
            onClick={() => musicPlayer.toggleMute()}
          />

          {/* Official Volume Slider (Volume.png) — smooth continuous drag */}
          <div
            className="qqm2010-vol-slider"
            onMouseDown={handleVolumeMouseDown}
            title={`音量 ${Math.round(volRatio * 100)}%（可左右拖动）`}
          >
            <div className="qqm2010-vol-inner">
              <div className="qqm2010-vol-back" />
              <div className="qqm2010-vol-fore" style={{ width: `${volRatio * 100}%` }} />
              <div className="qqm2010-vol-thumb" style={{ left: volThumbLeftPx }} />
            </div>
          </div>

          {/* Official Skin Switcher (Face.png + FaceIcon.png) */}
          <button
            type="button"
            className="qqm2010-ctrl-face"
            title="更换外观"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              setShowMainMenu(false);
              setShowSkinMenu((v) => !v);
            }}
          >
            <img src="/qqmusic/skin2010/Player/FaceIcon.png" alt="换肤" draggable={false} />
          </button>

          {/* Official Button40.png: 歌词 / 乐库 / » */}
          <button
            type="button"
            data-director-id="qqmusic.lyrics-toggle"
            className={`qqm2010-btn40 qqm2010-btn-lyric ${snap.showDesktopLyrics ? 'checked' : ''}`}
            title="开启/关闭桌面歌词"
            onClick={() => musicPlayer.toggleDesktopLyrics()}
          />
          <button
            type="button"
            data-director-id="qqmusic.library-toggle"
            className={`qqm2010-btn40 qqm2010-btn-portal ${libraryOpen ? 'checked' : ''}`}
            title="展开/收起QQ音乐乐库"
            onClick={() => onToggleLibrary(!libraryOpen)}
          />
          <button
            type="button"
            className="qqm2010-btn40 qqm2010-btn-drop"
            title="更多选项"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setShowMainMenu((v) => !v)}
          />
        </div>

        {/* Official Skin / Shading Selector Popover */}
        {showSkinMenu && (
          <div className="qqm2010-skin-popover" onMouseDown={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#2b5582', marginBottom: 6 }}>
              更换皮肤底纹 (QQ音乐2010)
            </div>
            <div className="qqm2010-skin-grid">
              {OFFICIAL_SHADINGS.map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  className={`qqm2010-skin-chip ${shadingId === sh.id ? 'active' : ''}`}
                  onClick={() => {
                    setShadingId(sh.id);
                    setShowSkinMenu(false);
                  }}
                >
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: sh.swatch, flexShrink: 0 }} />
                  <span>{sh.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ==================== LIST REGION (left=2, top=128, 296x386, Official List/config.xml) ==================== */}
        <div className="qqm2010-list-region">
          <div className="qqm2010-playlist-panel">
            <div className="qqm2010-pl-top" />

            {/* Official 3 Tabs using List/TabButton.png — dynamic 121px active + 87px + 87px (exact XML!) */}
            {(() => {
              const tab1Left = 1;
              const tab1W = leftTab === 'playlist' ? 121 : 87;
              const tab2Left = leftTab === 'playlist' ? 121 : 88;
              const tab2W = leftTab === 'fav' ? 121 : 87;
              const tab3Left = leftTab === 'radio' ? 175 : 208;
              const tab3W = leftTab === 'radio' ? 121 : 87;
              return (
                <>
                  <button
                    type="button"
                    className={`qqm2010-pl-tab ${leftTab === 'playlist' ? 'active' : 'inactive-mid'}`}
                    style={{ left: tab1Left, top: leftTab === 'playlist' ? 2 : 1, width: tab1W }}
                    onClick={() => setLeftTab('playlist')}
                  >
                    {leftTab === 'playlist' && (
                      <img
                        src="/qqmusic/skin2010/List/PlayingTab.png"
                        alt=""
                        draggable={false}
                        style={{ position: 'absolute', left: 5, top: 6, width: 16, height: 16 }}
                      />
                    )}
                    <span style={{ position: 'absolute', left: leftTab === 'playlist' ? 25 : 19, top: 8 }}>
                      播放列表
                    </span>
                  </button>
                  {leftTab === 'playlist' && (
                    <button
                      type="button"
                      className="qqm2010-sort-btn"
                      title="排序"
                      onClick={handleSortPlaylist}
                    />
                  )}
                  <button
                    type="button"
                    className={`qqm2010-pl-tab ${leftTab === 'fav' ? 'active' : 'inactive-mid'}`}
                    style={{ left: tab2Left, top: leftTab === 'fav' ? 2 : 1, width: tab2W }}
                    onClick={() => setLeftTab('fav')}
                  >
                    {leftTab === 'fav' && (
                      <img
                        src="/qqmusic/skin2010/List/PlayingTab.png"
                        alt=""
                        draggable={false}
                        style={{ position: 'absolute', left: 8, top: 6, width: 16, height: 16 }}
                      />
                    )}
                    <span style={{ position: 'absolute', left: leftTab === 'fav' ? 30 : 19, top: 8 }}>
                      我的收藏
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`qqm2010-pl-tab ${leftTab === 'radio' ? 'active' : 'inactive-end'}`}
                    style={{ left: tab3Left, top: leftTab === 'radio' ? 2 : 1, width: tab3W }}
                    onClick={() => setLeftTab('radio')}
                  >
                    {leftTab === 'radio' && (
                      <img
                        src="/qqmusic/skin2010/List/PlayingTab.png"
                        alt=""
                        draggable={false}
                        style={{ position: 'absolute', left: 8, top: 6, width: 16, height: 16 }}
                      />
                    )}
                    <span style={{ position: 'absolute', left: leftTab === 'radio' ? 30 : 19, top: 8 }}>
                      随便听听
                    </span>
                  </button>
                </>
              );
            })()}

            {/* Song List Area */}
            <div className="qqm2010-pl-scroll">
              {leftTab === 'playlist' &&
                visiblePlaylist.map((tr, idx) => {
                  const isPlayingRow = tr.id === snap.currentTrackId;
                  const isSelected = tr.id === selectedRowId;
                  const liked = snap.favoriteIds.includes(tr.id);
                  return (
                    <div
                      key={tr.id}
                      data-director-id={`qqmusic.track:${tr.id}`}
                      className={`qqm2010-pl-row ${isPlayingRow ? 'playing' : ''} ${isSelected && !isPlayingRow ? 'selected' : ''}`}
                      onClick={() => setSelectedRowId(tr.id)}
                      onDoubleClick={() => musicPlayer.playTrack(tr.id, false)}
                    >
                      <span style={{ width: 16, textAlign: 'center', flexShrink: 0, display: 'inline-flex', justifyContent: 'center' }}>
                        {isPlayingRow ? (
                          <img
                            src={snap.isPlaying ? '/qqmusic/skin2010/List/ListPlaying.png' : '/qqmusic/skin2010/List/ListPause.png'}
                            alt=""
                            style={{ width: 10, height: 10 }}
                          />
                        ) : (
                          <span style={{ color: '#7b8a99', fontFamily: 'Tahoma, sans-serif', fontSize: 11 }}>{idx + 1}</span>
                        )}
                      </span>
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {tr.title} - <span style={{ opacity: 0.78 }}>{tr.artist.split('/')[0].trim()}</span>
                      </span>
                      <img
                        src={liked ? '/qqmusic/skin2010/Common/Like_normal.png' : '/qqmusic/skin2010/List/ilike_icon.png'}
                        alt=""
                        title={liked ? '取消喜欢' : '喜欢'}
                        style={{ width: 14, height: 14, flexShrink: 0, opacity: liked ? 1 : 0.45 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          musicPlayer.toggleFavorite(tr.id);
                        }}
                      />
                      <span style={{ fontFamily: 'Tahoma, sans-serif', fontSize: 11, color: isPlayingRow ? '#53b712' : '#7b8a99', flexShrink: 0 }}>
                        {formatMusicTime(tr.duration)}
                      </span>
                    </div>
                  );
                })}

              {leftTab === 'fav' && (
                <>
                  {favoriteTracks.map((tr, idx) => {
                    const isPlayingRow = tr.id === snap.currentTrackId;
                    return (
                      <div
                        key={tr.id}
                        className={`qqm2010-pl-row ${isPlayingRow ? 'playing' : ''}`}
                        onDoubleClick={() => musicPlayer.playTrack(tr.id)}
                        onClick={() => musicPlayer.playTrack(tr.id)}
                      >
                        <span style={{ width: 16, textAlign: 'center', color: '#7b8a99', fontSize: 11 }}>{idx + 1}</span>
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tr.title} - {tr.artist.split('/')[0].trim()}
                        </span>
                        <img src="/qqmusic/skin2010/Common/Like_normal.png" alt="" style={{ width: 14, height: 14 }} />
                        <span style={{ fontFamily: 'Tahoma, sans-serif', fontSize: 11, color: '#7b8a99' }}>
                          {formatMusicTime(tr.duration)}
                        </span>
                      </div>
                    );
                  })}
                </>
              )}

              {leftTab === 'radio' && (
                <div style={{ padding: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {RADIO_CHANNELS.map((ch) => (
                    <div
                      key={ch.id}
                      onClick={() => {
                        musicPlayer.playTrack(ch.trackId);
                        flashToast(`正在收听：${ch.title}`);
                      }}
                      style={{
                        border: '1px solid #c5daf0',
                        borderRadius: 3,
                        background: 'linear-gradient(180deg, #f9fcff 0%, #e7f2fc 100%)',
                        padding: '10px 6px',
                        textAlign: 'center',
                        cursor: 'var(--w7-cur-pointer)',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#1b5899', marginBottom: 3 }}>{ch.title}</div>
                      <div style={{ fontSize: 11, color: '#6b8299' }}>{ch.desc}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Official Inline SearchBar (List/SearchBar/bg.png) */}
            {showListSearch && (
              <div className="qqm2010-list-searchbar">
                <input
                  type="text"
                  autoFocus
                  placeholder="查找列表歌曲..."
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 11, color: '#2b4059' }}
                />
                <button
                  type="button"
                  title="关闭查找"
                  onClick={() => {
                    setShowListSearch(false);
                    setListSearch('');
                  }}
                  style={{
                    width: 13,
                    height: 13,
                    border: 'none',
                    background: "url('/qqmusic/skin2010/Common/close.png') 0 0 no-repeat",
                    cursor: 'var(--w7-cur-pointer)',
                  }}
                />
              </div>
            )}

            {/* Official PlayList Bottom Toolbar using List/Buttons.png */}
            <div className="qqm2010-pl-bottom">
              <button
                type="button"
                className="qqm2010-list-btn qqm2010-lbtn-add"
                title="添加本地音乐"
                onClick={() => fileInputRef.current?.click()}
              />
              <button
                type="button"
                className="qqm2010-list-btn qqm2010-lbtn-del"
                title="删除选中歌曲"
                onClick={() => {
                  musicPlayer.removeFromPlaylist(selectedRowId);
                  flashToast('已从播放列表移除');
                }}
              />
              <button
                type="button"
                className={`qqm2010-list-btn qqm2010-lbtn-find ${showListSearch ? 'active' : ''}`}
                title="查找列表内歌曲"
                onClick={() => setShowListSearch((v) => !v)}
              />
              <button
                type="button"
                className="qqm2010-list-btn qqm2010-lbtn-mode"
                title={`当前：${modeTitle}（点击切换）`}
                style={{ backgroundPosition: `0 ${modeBaseY}px` }}
                onClick={() => musicPlayer.cyclePlayMode()}
              />
            </div>
          </div>

          {/* Official Unpacked Banner Ad (Common/BannerAdv_Default.jpg) */}
          <div className="qqm2010-ad-box" title="QQ音乐2010 官方绿钻尊享">
            <img src="/qqmusic/skin2010/Common/BannerAdv_Default.jpg" alt="QQ音乐" draggable={false} />
          </div>

          {/* Official Bottom Online Counter + Size.png */}
          <div className="qqm2010-online-bar">
            <span>当前 6426962 人与您一起聆听QQ音乐</span>
            <span
              style={{ textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}
              onClick={() => setShowAbout(true)}
            >
              关于
            </span>
          </div>
          <div className="qqm2010-size-grip" />
        </div>
      </div>

      {/* ==================== RIGHT PORTAL (515 x 519, Official Portal/MiniPortal/config.xml) ==================== */}
      {libraryOpen && (
        <div className="qqm2010-win-frame qqm2010-portal">
          {/* Official Common/Window.png 9-Slice Frame (cleanly pre-sliced!) */}
          <div className="qqm2010-chrome-layer">
            <div className="qqm2010-bg-tl" />
            <div className="qqm2010-bg-tm" />
            <div className="qqm2010-bg-tr" />
            <div className="qqm2010-bg-l3" />
            <div className="qqm2010-bg-r3" />
            <div className="qqm2010-bg-bl" />
            <div className="qqm2010-bg-bm" />
            <div className="qqm2010-bg-br" />
          </div>
          <div className="qqm2010-portal-top2-l" />
          <div className="qqm2010-portal-top2" />
          <div className="qqm2010-portal-top2-r" />
          <div className="qqm2010-portal-frame-line" />

          {/* Portal Header Drag Zone */}
          <div className="qqm2010-title-drag" style={{ height: 33 }} data-window-drag="true" />

          {/* Official Browser_Btn.png: 后退 / 前进 / 刷新 */}
          <button
            type="button"
            className="qqm2010-pbtn qqm2010-pbtn-back"
            title="前一页"
            onClick={() => setActiveChart('热门对唱')}
          />
          <button
            type="button"
            className="qqm2010-pbtn qqm2010-pbtn-fwd"
            title="后一页"
            onClick={() => setActiveChart('经典华语')}
          />
          <button
            type="button"
            className="qqm2010-pbtn qqm2010-pbtn-ref"
            title="刷新"
            onClick={() => flashToast('已刷新 QQ音乐2010 乐库')}
          />

          {/* Official Portal/TabButton.png: 乐库 / 本地管理 */}
          <button
            type="button"
            className={`qqm2010-ptab ${portalMainTab === 'library' ? 'active' : ''}`}
            style={{ left: 120 }}
            onClick={() => setPortalMainTab('library')}
          >
            乐库
          </button>
          <button
            type="button"
            className={`qqm2010-ptab ${portalMainTab === 'local' ? 'active' : ''}`}
            style={{ left: 224 }}
            onClick={() => setPortalMainTab('local')}
          >
            本地管理
          </button>

          {/* Official Common_close.png (left=475, top=0, 34x19) */}
          <button
            type="button"
            className="qqm2010-portal-close"
            title="关闭乐库"
            onClick={() => onToggleLibrary(false)}
          />

          {/* DlgItem_HtmlView (left=3, top=35, width=509, height=462) */}
          <div className="qqm2010-portal-view">
            {portalMainTab === 'local' ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 20, color: '#2b4766' }}>
                <img src="/qqmusic/skin2010/Common/QQmusic.png" alt="" style={{ width: 38, height: 38 }} />
                <div style={{ fontSize: 14, fontWeight: 700 }}>本地歌曲与在线音源管理</div>
                <div style={{ fontSize: 11.5, color: '#5c7694', textAlign: 'center', maxWidth: 360 }}>
                  当前音源：{snap.audioSourceMode === 'meting' ? 'Meting 在线音源（真实人声 + 同步歌词）' : snap.audioSourceMode === 'local' ? '本地音频文件' : '内置电钢伴奏（离线回退）'}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    padding: '5px 16px',
                    border: '1px solid #7ca8d4',
                    borderRadius: 3,
                    background: 'linear-gradient(180deg, #ffffff 0%, #dcecfb 100%)',
                    color: '#1b4d82',
                    fontWeight: 700,
                    cursor: 'var(--w7-cur-pointer)',
                  }}
                >
                  添加本地音乐文件...
                </button>

                <div
                  style={{
                    width: '100%',
                    maxWidth: 420,
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: 3,
                    border: '1px solid #d1e2f2',
                    background: '#f5fafe',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#1e4e7e' }}>
                    自定义 Meting-API 接口（留空使用内置多节点容灾）
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      value={customApiInput}
                      onChange={(e) => setCustomApiInput(e.target.value)}
                      placeholder="https://api.injahow.cn/meting/"
                      style={{
                        flex: 1,
                        height: 24,
                        padding: '0 7px',
                        border: '1px solid #a6c4e0',
                        borderRadius: 2,
                        fontSize: 11,
                        color: '#223',
                        background: '#fff',
                        outline: 'none',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCustomMetingApiUrl(customApiInput);
                        musicPlayer.resetMetingFailures();
                        flashToast(customApiInput.trim() ? '已保存自定义 Meting-API 地址' : '已恢复默认 Meting-API 节点');
                      }}
                      style={{
                        height: 24,
                        padding: '0 10px',
                        border: '1px solid #7ca8d4',
                        borderRadius: 2,
                        background: 'linear-gradient(180deg, #ffffff 0%, #dcecfb 100%)',
                        color: '#1b4d82',
                        fontSize: 11,
                        cursor: 'var(--w7-cur-pointer)',
                      }}
                    >
                      保存
                    </button>
                  </div>
                </div>
              </div>
            ) : portalSubTab === '搜索' ? (
              <>
                <div className="qqm2010-portal-subtabs">
                  {(['推荐', '排行榜', '歌手', '分类', '淘歌', '绿钻', '搜索'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`qqm2010-portal-subtab ${portalSubTab === t ? 'active' : ''}`}
                      onClick={() => setPortalSubTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: '10px 12px 0' }}>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <input
                      type="text"
                      value={onlineQuery}
                      onChange={(e) => setOnlineQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void runOnlineSearch(onlineQuery);
                      }}
                      placeholder="输入歌名或歌手在线搜歌（Meting-API）..."
                      style={{
                        flex: 1,
                        height: 26,
                        padding: '0 9px',
                        border: '1px solid #8eb5da',
                        borderRadius: 2,
                        fontSize: 12,
                        color: '#22364d',
                        outline: 'none',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void runOnlineSearch(onlineQuery)}
                      disabled={onlineLoading}
                      style={{
                        height: 26,
                        padding: '0 14px',
                        border: '1px solid #4c95db',
                        borderRadius: 2,
                        background: 'linear-gradient(180deg, #68b4f6 0%, #3788d8 100%)',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'var(--w7-cur-pointer)',
                      }}
                    >
                      {onlineLoading ? '搜索中...' : '搜索'}
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8, fontSize: 11, color: '#58718c' }}>
                    <span>热搜：</span>
                    {['屋顶 周杰伦', '素颜 许嵩', '小酒窝 林俊杰', '断桥残雪', '今天你要嫁给我', '晴天'].map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => void runOnlineSearch(kw)}
                        style={{
                          border: '1px solid #cfe0f0',
                          background: '#f2f8fe',
                          color: '#235c96',
                          borderRadius: 2,
                          padding: '1px 7px',
                          fontSize: 11,
                          cursor: 'var(--w7-cur-pointer)',
                        }}
                      >
                        {kw}
                      </button>
                    ))}
                  </div>

                  <div style={{ flex: 1, overflowY: 'auto', borderTop: '1px solid #dbe6f0' }}>
                    {onlineLoading ? (
                      <div style={{ padding: 28, textAlign: 'center', color: '#5d7894', fontSize: 12 }}>
                        正在通过 Meting-API 搜索曲库...
                      </div>
                    ) : onlineResults.length === 0 ? (
                      <div style={{ padding: 28, textAlign: 'center', color: '#7890a8', fontSize: 12 }}>
                        {onlineSearchedOnce ? '暂无匹配结果，换个关键词试试' : '输入歌名或点击上方热搜即可在线试听真实歌曲'}
                      </div>
                    ) : (
                      onlineResults.map((item, idx) => {
                        const trackId = `meting-${item.server}-${item.id}`;
                        const isCur = snap.currentTrackId === trackId;
                        return (
                          <div
                            key={`${item.server}-${item.id}-${idx}`}
                            onDoubleClick={() => {
                              musicPlayer.playOnlineTrack(item, true);
                              flashToast(`正在缓冲播放《${item.title}》`);
                            }}
                            style={{
                              height: 30,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '0 6px',
                              borderBottom: '1px dotted #e3ecf4',
                              background: isCur ? '#f0f9e8' : idx % 2 === 1 ? '#f8fbfe' : '#fff',
                              color: isCur ? '#43960d' : '#2e3f52',
                              fontWeight: isCur ? 700 : 400,
                            }}
                          >
                            <span style={{ width: 18, textAlign: 'right', fontSize: 11, color: '#7a8ea3' }}>{idx + 1}</span>
                            <span
                              onClick={() => {
                                musicPlayer.playOnlineTrack(item, true);
                                flashToast(`正在缓冲播放《${item.title}》`);
                              }}
                              style={{ flex: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'var(--w7-cur-pointer)' }}
                            >
                              {item.title}
                            </span>
                            <span style={{ width: 110, fontSize: 11, color: '#6b7e91', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.artist}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                musicPlayer.playOnlineTrack(item, true);
                                flashToast(`正在缓冲播放《${item.title}》`);
                              }}
                              style={{
                                height: 20,
                                padding: '0 8px',
                                border: '1px solid #9dbce0',
                                borderRadius: 2,
                                background: 'linear-gradient(180deg, #ffffff 0%, #dfeefb 100%)',
                                color: '#1b4b7a',
                                fontSize: 11,
                                cursor: 'var(--w7-cur-pointer)',
                              }}
                            >
                              试听
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* 2010 Portal Top Sub-Tabs matching Preview_Large.bmp */}
                <div className="qqm2010-portal-subtabs">
                  {(['推荐', '排行榜', '歌手', '分类', '淘歌', '绿钻', '搜索'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`qqm2010-portal-subtab ${portalSubTab === t ? 'active' : ''}`}
                      onClick={() => setPortalSubTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {/* Portal Body */}
                <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
                  {/* Left Chart Nav */}
                  <div style={{ width: 96, background: '#f4f8fc', borderRight: '1px solid #d5e4f2', padding: '8px 6px' }}>
                    <div style={{ fontWeight: 700, color: '#235182', marginBottom: 6, paddingBottom: 4, borderBottom: '1px solid #d7e5f2' }}>
                      QQ音乐榜单
                    </div>
                    {['热门对唱', '新歌速递', '经典华语', '华语总榜', 'KTV热唱', '影视金曲'].map((c) => (
                      <div
                        key={c}
                        onClick={() => setActiveChart(c)}
                        style={{
                          padding: '5px 6px',
                          marginBottom: 2,
                          borderRadius: 2,
                          cursor: 'var(--w7-cur-pointer)',
                          background: activeChart === c ? '#3489db' : 'transparent',
                          color: activeChart === c ? '#ffffff' : '#35506d',
                          fontWeight: activeChart === c ? 700 : 400,
                        }}
                      >
                        {c}
                      </div>
                    ))}
                    <div style={{ marginTop: 14, padding: '6px', background: '#ebf4fd', border: '1px solid #cde1f5', borderRadius: 3, fontSize: 11, color: '#39618a' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700, marginBottom: 3 }}>
                        <img src="/qqmusic/skin2010/Common/GreenDiam.png" alt="" style={{ width: 14, height: 14 }} />
                        <span>绿钻特权</span>
                      </div>
                      <div style={{ lineHeight: 1.4 }}>10元/月畅享高品质试听与空间背景音乐</div>
                    </div>
                  </div>

                  {/* Right Chart Content */}
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, padding: '8px 10px 0' }}>
                    <div
                      style={{
                        height: 52,
                        borderRadius: 3,
                        background: 'linear-gradient(95deg, #1b4e8f 0%, #3180cf 58%, #5caef0 100%)',
                        padding: '0 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        color: '#fff',
                        flexShrink: 0,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 1 }}>
                          QQ音乐 2010 · {activeChart}榜
                        </div>
                        <div style={{ fontSize: 11, opacity: 0.9, marginTop: 2 }}>
                          双击歌曲即可试听并同步显示卡拉OK桌面歌词
                        </div>
                      </div>
                      <img src="/qqmusic/skin2010/Common/QQmusic.png" alt="" style={{ width: 34, height: 34 }} />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 2px', borderBottom: '1px solid #dbe6f0' }}>
                      <span style={{ color: '#4d6580', fontSize: 11 }}>共 {chartTracks.length} 首热门金曲</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => {
                            chartTracks.forEach((t) => musicPlayer.addToPlaylist(t.id));
                            if (chartTracks[0]) musicPlayer.playTrack(chartTracks[0].id);
                          }}
                          style={{
                            height: 21,
                            padding: '0 10px',
                            border: '1px solid #9dbce0',
                            borderRadius: 2,
                            background: 'linear-gradient(180deg, #ffffff 0%, #dfeefb 100%)',
                            color: '#1b4b7a',
                            cursor: 'var(--w7-cur-pointer)',
                            fontSize: 11,
                          }}
                        >
                          全部播放
                        </button>
                      </div>
                    </div>

                    {/* Song Table */}
                    <div style={{ flex: 1, overflowY: 'auto' }}>
                      {chartTracks.map((tr, i) => {
                        const isCur = tr.id === snap.currentTrackId;
                        const liked = snap.favoriteIds.includes(tr.id);
                        return (
                          <div
                            key={tr.id}
                            onDoubleClick={() => musicPlayer.playTrack(tr.id)}
                            style={{
                              height: 28,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 7,
                              padding: '0 4px',
                              borderBottom: '1px dotted #e3ecf4',
                              background: isCur ? '#f0f9e8' : i % 2 === 1 ? '#f8fbfe' : '#ffffff',
                              color: isCur ? '#43960d' : '#2e3f52',
                              fontWeight: isCur ? 700 : 400,
                            }}
                          >
                            <span style={{ width: 18, textAlign: 'right', fontFamily: 'Tahoma, sans-serif', fontSize: 11, color: i < 3 ? '#d95400' : '#7a8ea3', fontWeight: i < 3 ? 700 : 400 }}>
                              {i + 1}
                            </span>
                            <span
                              onClick={() => musicPlayer.playTrack(tr.id)}
                              style={{ flex: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'var(--w7-cur-pointer)' }}
                            >
                              {tr.title}
                            </span>
                            <span style={{ width: 92, fontSize: 11, color: '#6b7e91', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {tr.artist.split('/')[0].trim()}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <img
                                src="/qqmusic/skin2010/Common/Download_normal.png"
                                alt="试听"
                                title="添加并播放"
                                style={{ width: 15, height: 15, cursor: 'var(--w7-cur-pointer)' }}
                                onClick={() => {
                                  musicPlayer.addToPlaylist(tr.id);
                                  flashToast(`已添加《${tr.title}》到播放列表`);
                                }}
                              />
                              <img
                                src={liked ? '/qqmusic/skin2010/Common/Like_normal.png' : '/qqmusic/skin2010/List/ilike_icon.png'}
                                alt="收藏"
                                title={liked ? '取消收藏' : '收藏'}
                                style={{ width: 15, height: 15, cursor: 'var(--w7-cur-pointer)', opacity: liked ? 1 : 0.5 }}
                                onClick={() => musicPlayer.toggleFavorite(tr.id)}
                              />
                              <img
                                src="/qqmusic/skin2010/Common/Share.png"
                                alt="分享"
                                title="点歌分享"
                                style={{ width: 14, height: 14, cursor: 'var(--w7-cur-pointer)' }}
                                onClick={() => flashToast(`已分享《${tr.title}》到QQ空间`)}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Official Bottom Bar (CheckBox.png + feedback_normal.png + 论坛) */}
          <div className="qqm2010-portal-footer-line" />
          <div className="qqm2010-portal-footer" />
          <div className="qqm2010-portal-footer-ui">
            <div
              style={{ position: 'absolute', left: 10, top: 3, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'var(--w7-cur-pointer)', color: '#294a61', fontSize: 11 }}
              onClick={() => setDontShowNext((v) => !v)}
            >
              <span
                className="qqm2010-chk-icon"
                style={{ backgroundPosition: dontShowNext ? '-60px 0' : '0 0' }}
              />
              <span>下次不再弹出</span>
            </div>
            <button
              type="button"
              className="qqm2010-feedback-btn"
              title="反馈"
              onClick={() => flashToast('感谢您的反馈！')}
            />
            <span
              style={{ position: 'absolute', left: 480, top: 5, fontSize: 11, color: '#294a61', textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}
              onClick={() => setShowAbout(true)}
            >
              论坛
            </span>
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toastMsg && (
        <div
          style={{
            position: 'absolute',
            left: 150,
            bottom: 32,
            transform: 'translateX(-50%)',
            background: 'rgba(18, 48, 86, 0.9)',
            color: '#fff',
            padding: '4px 12px',
            borderRadius: 12,
            fontSize: 11,
            zIndex: 45,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* Official 关于QQ音乐 Dialog */}
      {showAbout && (
        <div className="qqm2010-about-mask" onMouseDown={() => setShowAbout(false)}>
          <div className="qqm2010-about-win" onMouseDown={(e) => e.stopPropagation()}>
            <div
              style={{
                height: 26,
                background: 'linear-gradient(180deg, #5eb2f4 0%, #2f8be0 100%)',
                padding: '0 8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#fff',
                fontWeight: 700,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <img src="/qqmusic/skin2010/Common/Logo.png" alt="" style={{ width: 15, height: 15 }} />
                <span>关于QQ音乐</span>
              </span>
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                style={{
                  width: 34,
                  height: 19,
                  border: 'none',
                  background: "url('/qqmusic/skin2010/Common/Common_close.png') 0 0 no-repeat",
                  cursor: 'var(--w7-cur-pointer)',
                }}
              />
            </div>
            <div
              style={{
                height: 58,
                background: 'linear-gradient(180deg, #2796dc 0%, #1676b8 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                color: '#fff',
              }}
            >
              <img src="/qqmusic/skin2010/Common/QQmusic.png" alt="" style={{ width: 40, height: 40 }} />
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#9cf15b' }}>QQ音乐 2010</div>
                <div style={{ fontSize: 10, letterSpacing: 2, opacity: 0.9 }}>MUSIC.QQ.COM</div>
              </div>
            </div>
            <div style={{ padding: '12px 16px', fontSize: 12, color: '#223344', lineHeight: 1.75 }}>
              <div style={{ fontWeight: 700 }}>QQMusic 2010 SP1 (7.74.1770)</div>
              <div>腾讯公司 版权所有</div>
              <div>Copyright© 2010 Tencent. All Rights Reserved.</div>
              <div style={{ color: '#1b6dc1', textDecoration: 'underline' }}>http://music.qq.com</div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowAbout(false)}
                  style={{
                    width: 60,
                    height: 21,
                    border: 'none',
                    background: "url('/qqmusic/skin2010/Common/Button60.png') 0 0 no-repeat",
                    color: '#213345',
                    fontSize: 12,
                    cursor: 'var(--w7-cur-pointer)',
                  }}
                >
                  确定
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
