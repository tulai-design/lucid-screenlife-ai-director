import React, { useEffect, useRef, useState } from 'react';
import {
  RiAddLine,
  RiArrowLeftLine,
  RiDownloadLine,
  RiFolderMusicLine,
  RiHeadphoneLine,
  RiHeartFill,
  RiHeartLine,
  RiInformationLine,
  RiPauseFill,
  RiPlayFill,
  RiRefreshLine,
  RiRepeat2Line,
  RiRepeatOneLine,
  RiSearchLine,
  RiShareForwardLine,
  RiShuffleLine,
  RiSkipBackFill,
  RiSkipForwardFill,
  RiSubtractLine,
  RiVolumeMuteLine,
  RiVolumeUpLine,
  RiCloseLine,
  RiFireFill,
} from '@remixicon/react';
import { formatMusicTime, musicPlayer, MusicPlayerSnapshot } from '../../utils/musicPlayer';
import { QQPenguinIcon } from '../icons/QQIcons';
import { XpUserAvatar } from '../icons/XpIcons';

interface QQMusicProps {
  username?: string;
  userAvatarUrl?: string;
  libraryOpen: boolean;
  onToggleLibrary: (open: boolean) => void;
  onMinimize: () => void;
  onClose: () => void;
}

const CHART_CATEGORIES = [
  {
    title: 'QQ音乐排行榜',
    items: ['新歌', '总榜', '华语', '日韩', '欧美', 'MV'],
  },
  {
    title: '全球榜',
    items: ['Billboard', '英国榜', '韩国MNET', 'KTV榜'],
  },
  {
    title: 'QQ音乐特色榜',
    items: ['舞曲', '经典', '对唱', '影视', '心情', '粤语', '动漫', '新声代'],
  },
];

const RADIO_CHANNELS = [
  { id: 'rad-2010', title: '2010 经典华语', desc: '周杰伦 / 许嵩 / 林俊杰', trackId: 'tr-shanhuhai' },
  { id: 'rad-duet', title: 'KTV 热门对唱', desc: '屋顶 / 小酒窝 / 珊瑚海', trackId: 'tr-wuding' },
  { id: 'rad-campus', title: '青葱校园回忆', desc: '素颜 / 今天你要嫁给我', trackId: 'tr-suyan' },
  { id: 'rad-night', title: '午夜古风电台', desc: '烟花易冷 / 明天以后', trackId: 'tr-yanhuayileng' },
];

export const QQMusic: React.FC<QQMusicProps> = ({
  username = 'Administrator',
  userAvatarUrl,
  libraryOpen,
  onToggleLibrary,
  onMinimize,
  onClose,
}) => {
  const [snap, setSnap] = useState<MusicPlayerSnapshot>(() => musicPlayer.getSnapshot());
  const [leftTab, setLeftTab] = useState<'playlist' | 'mine' | 'radio'>('playlist');
  const [libMainTab, setLibMainTab] = useState<'mine' | 'library' | 'local'>('library');
  const [libSubTab, setLibSubTab] = useState<'推荐' | '排行榜' | '歌手' | '专辑' | '淘歌' | '绿钻' | '搜索'>('排行榜');
  const [activeChart, setActiveChart] = useState('对唱');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    musicPlayer.getSnapshot().library.map((t) => t.id)
  );
  const [showAbout, setShowAbout] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return musicPlayer.subscribe(() => {
      setSnap(musicPlayer.getSnapshot());
    });
  }, []);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2200);
  };

  const currentTrack =
    snap.playlist.find((t) => t.id === snap.currentTrackId) ||
    snap.library.find((t) => t.id === snap.currentTrackId) ||
    snap.library[0];

  const progressPct = snap.duration > 0 ? Math.min(100, (snap.currentTime / snap.duration) * 100) : 0;

  const filteredPlaylist = searchQuery.trim()
    ? snap.playlist.filter(
        (t) =>
          t.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          t.artist.toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : snap.playlist;

  const favoriteTracks = snap.library.filter((t) => snap.favoriteIds.includes(t.id));

  const chartTracks = (() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [...snap.library];
    if (activeChart === '经典') list = [...list].reverse();
    else if (activeChart === '新歌' || activeChart === '新声代') {
      list = [list[8], list[9], list[0], list[7], list[1], list[2], list[3], list[4], list[5], list[6]].filter(Boolean);
    }
    if (q) {
      list = list.filter(
        (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
      );
    }
    return list;
  })();

  const allSelected = chartTracks.length > 0 && chartTracks.every((t) => selectedIds.includes(t.id));

  const handleSeekBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    musicPlayer.seek(ratio * snap.duration);
  };

  const handleImportLocalFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    Array.from(files).forEach((f) => musicPlayer.addLocalAudioFile(f));
    setLeftTab('playlist');
    flashToast(`已导入 ${files.length} 首本地音乐并开始播放`);
    e.target.value = '';
  };

  const playModeTitle =
    snap.playMode === 'list' ? '列表循环' : snap.playMode === 'single' ? '单曲循环' : '随机播放';

  return (
    <div className={`qqmusic-shell ${snap.skin === 'blue' ? 'skin-blue' : ''}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleImportLocalFiles}
      />

      {/* ==================== LEFT PLAYER DOCK (282px) ==================== */}
      <div className="qqm-left-dock">
        <div className="qqm-top-chrome">
          {/* Draggable QQMusic Title Bar */}
          <div className="qqm-titlebar" data-window-drag="true">
            <div className="qqm-title-left">
              <img className="qqm-logo-ico" src="/qqmusic/QQmusic.png" alt="QQ音乐" draggable={false} />
              <span>QQ音乐</span>
              <span className="qqm-title-user">- {username}</span>
              <span className="qqm-lv-badge" title="QQ音乐绿钻 LV0">
                <img
                  src="/qqmusic/GreenDiam_off.png"
                  alt=""
                  draggable={false}
                  style={{ width: 11, height: 11, objectFit: 'contain' }}
                />
                LV0
              </span>
            </div>
            <div className="qqm-sysbtns">
              <button
                type="button"
                className="qqm-sysbtn"
                title="关于 QQ音乐"
                onClick={() => setShowAbout(true)}
              >
                <RiInformationLine size={13} />
              </button>
              <button
                type="button"
                className="qqm-sysbtn"
                title="最小化"
                onClick={onMinimize}
              >
                <RiSubtractLine size={14} />
              </button>
              <button
                type="button"
                className="qqm-sysbtn close"
                title="关闭"
                onClick={() => {
                  musicPlayer.pause();
                  onClose();
                }}
              >
                <RiCloseLine size={14} />
              </button>
            </div>
          </div>

          {/* Album Cover + Song Title + Scrubber + Transport */}
          <div className="qqm-hero">
            <div
              className="qqm-album-box"
              style={{ background: currentTrack.coverGradient }}
              title={`${currentTrack.title} - ${currentTrack.album}`}
            >
              <div className="qqm-album-art-title">{currentTrack.title}</div>
              <div className="qqm-album-art-sub">{currentTrack.artist.split('/')[0].trim()}</div>
              {currentTrack.hq && <div className="qqm-album-hq-ribbon">HQ</div>}
            </div>

            <div className="qqm-hero-right">
              <div className="qqm-song-head">
                <div className="qqm-song-title" title={`${currentTrack.title} - ${currentTrack.artist}`}>
                  {currentTrack.title} - {currentTrack.artist.split('/')[0].trim()}
                </div>
                <div className="qqm-mini-tools">
                  <button
                    type="button"
                    className="qqm-icon-tiny"
                    title="导入本地音乐 (MP3/WAV)"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <RiFolderMusicLine size={13} />
                  </button>
                  <button
                    type="button"
                    className="qqm-icon-tiny"
                    title="分享到QQ空间"
                    onClick={() => flashToast(`已复制《${currentTrack.title}》点歌链接`)}
                  >
                    <RiShareForwardLine size={13} />
                  </button>
                </div>
              </div>

              {/* Scrubber + Elapsed Time */}
              <div className="qqm-progress-row">
                <div className="qqm-progress-track" onClick={handleSeekBarClick} title="点击跳转播放进度">
                  <div className="qqm-progress-fill" style={{ width: `${progressPct}%` }}>
                    <span className="qqm-progress-thumb" />
                  </div>
                </div>
                <span className="qqm-time-text">{formatMusicTime(snap.currentTime)}</span>
              </div>

              {/* Prev / Play-Pause / Next + Volume + PlayMode + Skin */}
              <div className="qqm-controls-row">
                <div className="qqm-transport">
                  <button
                    type="button"
                    className="qqm-ctrl-btn"
                    title="上一首"
                    onClick={() => musicPlayer.prev()}
                  >
                    <RiSkipBackFill size={16} />
                  </button>
                  <button
                    type="button"
                    data-director-id="qqmusic.play"
                    className="qqm-ctrl-btn play-main"
                    title={snap.isPlaying ? '暂停' : '播放'}
                    onClick={() => musicPlayer.togglePlay()}
                  >
                    {snap.isPlaying ? <RiPauseFill size={18} /> : <RiPlayFill size={18} style={{ marginLeft: 1 }} />}
                  </button>
                  <button
                    type="button"
                    className="qqm-ctrl-btn"
                    title="下一首"
                    onClick={() => musicPlayer.next()}
                  >
                    <RiSkipForwardFill size={16} />
                  </button>
                </div>

                <div className="qqm-right-ctrls">
                  <div className="qqm-vol-wrap">
                    <button
                      type="button"
                      className="qqm-icon-tiny"
                      title={snap.muted ? '取消静音' : '静音'}
                      onClick={() => musicPlayer.toggleMute()}
                    >
                      {snap.muted || snap.volume === 0 ? <RiVolumeMuteLine size={14} /> : <RiVolumeUpLine size={14} />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={snap.muted ? 0 : Math.round(snap.volume * 100)}
                      onChange={(e) => musicPlayer.setVolume(Number(e.target.value) / 100)}
                      className="qqm-vol-slider"
                      title={`音量 ${Math.round(snap.volume * 100)}%`}
                    />
                  </div>
                  <button
                    type="button"
                    className="qqm-icon-tiny"
                    title={`播放模式：${playModeTitle}`}
                    onClick={() => musicPlayer.cyclePlayMode()}
                  >
                    {snap.playMode === 'single' ? (
                      <RiRepeatOneLine size={14} />
                    ) : snap.playMode === 'shuffle' ? (
                      <RiShuffleLine size={14} />
                    ) : (
                      <RiRepeat2Line size={14} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="qqm-skin-swatch"
                    title={snap.skin === 'green' ? '切换到经典 2010 天空蓝皮肤' : '切换到 2011 清新绿皮肤'}
                    onClick={() => musicPlayer.toggleSkin()}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Search Input + 歌词 / 乐库 Buttons */}
        <div className="qqm-search-bar-row">
          <div className="qqm-search-box">
            <input
              type="text"
              placeholder="搜索列表内或网络上的音乐"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <RiSearchLine size={13} color="#6b8558" />
          </div>
          <button
            type="button"
            data-director-id="qqmusic.lyrics-toggle"
            className={`qqm-pill-btn ${snap.showDesktopLyrics ? 'active' : ''}`}
            title="开启/关闭桌面歌词"
            onClick={() => musicPlayer.toggleDesktopLyrics()}
          >
            歌词
          </button>
          <button
            type="button"
            data-director-id="qqmusic.library-toggle"
            className={`qqm-pill-btn ${libraryOpen ? 'active' : ''}`}
            title="展开/收起乐库"
            onClick={() => onToggleLibrary(!libraryOpen)}
          >
            乐库
          </button>
        </div>

        {/* Left Playlist Tabs */}
        <div className="qqm-list-tabs">
          <button
            type="button"
            className={`qqm-list-tab ${leftTab === 'playlist' ? 'active' : ''}`}
            onClick={() => setLeftTab('playlist')}
          >
            试听列表
          </button>
          <button
            type="button"
            className={`qqm-list-tab ${leftTab === 'mine' ? 'active' : ''}`}
            onClick={() => setLeftTab('mine')}
          >
            我的音乐
          </button>
          <button
            type="button"
            className={`qqm-list-tab ${leftTab === 'radio' ? 'active' : ''}`}
            onClick={() => setLeftTab('radio')}
          >
            随便听听
          </button>
        </div>

        {/* Left Playlist Body */}
        <div className="qqm-playlist-body">
          {leftTab === 'playlist' && (
            <>
              {filteredPlaylist.map((tr, idx) => {
                const isActive = tr.id === snap.currentTrackId;
                const liked = snap.favoriteIds.includes(tr.id);
                return (
                  <div
                    key={tr.id}
                    className={`qqm-track-row ${isActive ? 'active' : ''}`}
                    onDoubleClick={() => musicPlayer.playTrack(tr.id, false)}
                    onClick={() => {
                      if (!isActive) musicPlayer.playTrack(tr.id, false);
                      else musicPlayer.togglePlay();
                    }}
                  >
                    <button
                      type="button"
                      className={`qqm-heart-btn ${liked ? 'liked' : ''}`}
                      title={liked ? '取消喜欢' : '添加到我喜欢'}
                      onClick={(e) => {
                        e.stopPropagation();
                        musicPlayer.toggleFavorite(tr.id);
                      }}
                    >
                      {liked ? <RiHeartFill size={13} /> : <RiHeartLine size={13} />}
                    </button>
                    <span className="qqm-track-idx">{idx + 1}</span>
                    <div className="qqm-track-meta">
                      <div className="qqm-track-name">{tr.title}</div>
                      {isActive && <div className="qqm-track-artist">{tr.artist}</div>}
                    </div>
                    {tr.hq && <span className="qqm-hq-tag">HQ</span>}
                    <span className="qqm-track-dur">{formatMusicTime(tr.duration)}</span>
                  </div>
                );
              })}
              {filteredPlaylist.length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', color: '#888' }}>未找到匹配歌曲</div>
              )}
            </>
          )}

          {leftTab === 'mine' && (
            <div>
              <div
                style={{
                  padding: '8px 10px',
                  background: '#f5f9f0',
                  borderBottom: '1px solid #e2ecd7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontWeight: 700, color: '#396b14' }}>
                  我喜欢的歌曲 ({favoriteTracks.length})
                </span>
                <button
                  type="button"
                  className="qqm-silver-btn"
                  style={{ height: 21, padding: '0 7px' }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  + 本地歌曲
                </button>
              </div>
              {favoriteTracks.map((tr, idx) => (
                <div
                  key={tr.id}
                  className={`qqm-track-row ${tr.id === snap.currentTrackId ? 'active' : ''}`}
                  onClick={() => musicPlayer.playTrack(tr.id)}
                >
                  <RiHeartFill size={13} color="#e84b56" />
                  <span className="qqm-track-idx">{idx + 1}</span>
                  <div className="qqm-track-meta">
                    <div className="qqm-track-name">{tr.title}</div>
                    <div className="qqm-track-artist">{tr.artist}</div>
                  </div>
                  <span className="qqm-track-dur">{formatMusicTime(tr.duration)}</span>
                </div>
              ))}
            </div>
          )}

          {leftTab === 'radio' && (
            <div className="qqm-radio-grid">
              {RADIO_CHANNELS.map((ch) => (
                <div
                  key={ch.id}
                  className="qqm-radio-card"
                  onClick={() => {
                    musicPlayer.playTrack(ch.trackId);
                    flashToast(`正在收听电台：${ch.title}`);
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#2f6510', marginBottom: 4 }}>{ch.title}</div>
                  <div style={{ fontSize: 10, color: '#6b7d60' }}>{ch.desc}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Nostalgic Bottom Online Listener Counter Bar */}
        <div className="qqm-left-footer">
          <span>当前 6426962 人与您一起聆听QQ音乐</span>
          <button type="button" className="qqm-footer-link" onClick={() => setShowAbout(true)}>
            关于
          </button>
        </div>
      </div>

      {/* ==================== RIGHT COLLAPSIBLE 乐库 PANEL (564px) ==================== */}
      {libraryOpen && (
        <div className="qqm-right-panel">
          {/* Green Top Navigation Header */}
          <div className="qqm-lib-topbar" data-window-drag="true">
            <div className="qqm-lib-nav-group">
              <button
                type="button"
                className="qqm-lib-arrow-btn"
                title="后退"
                onClick={() => setActiveChart('对唱')}
              >
                <RiArrowLeftLine size={14} />
              </button>
              <button
                type="button"
                className="qqm-lib-arrow-btn"
                title="刷新乐库"
                onClick={() => flashToast('已刷新 QQ音乐 排行榜')}
              >
                <RiRefreshLine size={14} />
              </button>
              <button
                type="button"
                className={`qqm-lib-main-tab ${libMainTab === 'mine' ? 'active' : ''}`}
                onClick={() => setLibMainTab('mine')}
              >
                我的音乐
              </button>
              <button
                type="button"
                className={`qqm-lib-main-tab ${libMainTab === 'library' ? 'active' : ''}`}
                onClick={() => setLibMainTab('library')}
              >
                乐库
              </button>
              <button
                type="button"
                className={`qqm-lib-main-tab ${libMainTab === 'local' ? 'active' : ''}`}
                onClick={() => setLibMainTab('local')}
              >
                本地管理
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
              <div style={{ width: 22, height: 22, borderRadius: 2, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.7)' }}>
                <XpUserAvatar size={22} src={userAvatarUrl} />
              </div>
              <span className="qqm-lv-badge">
                <img src="/qqmusic/GreenDiam_off.png" alt="" style={{ width: 10, height: 10 }} />
                LV0
              </span>
            </div>
          </div>

          {/* Charcoal Sub-Navigation Bar */}
          <div className="qqm-lib-subnav">
            {(['推荐', '排行榜', '歌手', '专辑', '淘歌', '绿钻', '搜索'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`qqm-lib-subtab ${libSubTab === tab ? 'active' : ''}`}
                onClick={() => {
                  setLibMainTab('library');
                  setLibSubTab(tab);
                }}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Main Library Content */}
          {libMainTab === 'local' ? (
            <div style={{ flex: 1, padding: 26, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: '#445' }}>
              <RiFolderMusicLine size={44} color="#68ad2e" />
              <div style={{ fontSize: 14, fontWeight: 700 }}>本地歌曲扫描与导入</div>
              <div style={{ fontSize: 12, color: '#6b7785', textAlign: 'center', maxWidth: 320 }}>
                选择您电脑上的 MP3 / WAV / OGG 音频文件，直接加入试听列表并使用 QQ音乐 播放。
              </div>
              <button
                type="button"
                className="qqm-silver-btn"
                style={{ height: 28, padding: '0 18px', fontWeight: 700 }}
                onClick={() => fileInputRef.current?.click()}
              >
                选择本地音乐文件...
              </button>
            </div>
          ) : (
            <div className="qqm-lib-body">
              {/* Left Chart Sidebar */}
              <div className="qqm-chart-sidebar">
                {CHART_CATEGORIES.map((cat) => (
                  <div key={cat.title}>
                    <div className="qqm-chart-cat-title">{cat.title}</div>
                    <div className="qqm-chart-cat-grid">
                      {cat.items.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={`qqm-chart-link ${activeChart === item ? 'active' : ''}`}
                          onClick={() => setActiveChart(item)}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Right Ranking Table */}
              <div className="qqm-chart-main">
                {/* Purple-Blue Banner matching screenshot */}
                <div className="qqm-banner">
                  <QQPenguinIcon size={44} />
                  <div>
                    <div className="qqm-banner-title">热门{activeChart}排行榜</div>
                    <div className="qqm-banner-sub">QQ音乐 2010-2011 华语金曲权威榜单 · 每日更新</div>
                  </div>
                </div>

                {/* Action Toolbar */}
                <div className="qqm-table-toolbar">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'var(--w7-cur-pointer)', color: '#333' }}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? chartTracks.map((t) => t.id) : [])
                      }
                    />
                    <span>全选</span>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="qqm-silver-btn"
                      onClick={() => {
                        const targets = chartTracks.filter((t) => selectedIds.includes(t.id));
                        if (!targets.length) return;
                        targets.forEach((t) => musicPlayer.addToPlaylist(t.id));
                        musicPlayer.playTrack(targets[0].id);
                      }}
                    >
                      播放
                    </button>
                    <button
                      type="button"
                      className="qqm-silver-btn"
                      onClick={() => {
                        const targets = chartTracks.filter((t) => selectedIds.includes(t.id));
                        targets.forEach((t) => musicPlayer.addToPlaylist(t.id));
                        flashToast(`已将 ${targets.length} 首歌曲加入试听列表`);
                      }}
                    >
                      添加
                    </button>
                    <button
                      type="button"
                      className="qqm-silver-btn"
                      onClick={() => {
                        const targets = chartTracks.filter((t) => selectedIds.includes(t.id));
                        targets.forEach((t) => {
                          if (!snap.favoriteIds.includes(t.id)) musicPlayer.toggleFavorite(t.id);
                        });
                        flashToast(`已收藏 ${targets.length} 首歌曲到我喜欢`);
                      }}
                    >
                      收藏
                    </button>
                    <button
                      type="button"
                      className="qqm-silver-btn"
                      onClick={() => flashToast('离线高速下载需要开通 QQ音乐绿钻服务')}
                    >
                      下载
                    </button>
                  </div>
                </div>

                {/* Scrollable Song Ranking Rows */}
                <div className="qqm-rank-list">
                  {chartTracks.map((tr, i) => {
                    const checked = selectedIds.includes(tr.id);
                    const isCurrent = tr.id === snap.currentTrackId;
                    return (
                      <div key={tr.id} className={`qqm-rank-row ${isCurrent ? 'playing' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, tr.id]
                                : prev.filter((id) => id !== tr.id)
                            );
                          }}
                        />
                        <span className="qqm-rank-num">{i + 1}</span>
                        <div
                          className="qqm-rank-song"
                          onClick={() => musicPlayer.playTrack(tr.id)}
                          title={`点击播放：${tr.title} - ${tr.artist}`}
                        >
                          <span>{tr.title}</span>
                          {tr.hasMv && <span className="qqm-mv-badge">MV</span>}
                        </div>
                        <div className="qqm-rank-artist" title={tr.artist}>
                          {tr.artist.split('/')[0].trim()}
                          {tr.hotArtist && (
                            <RiFireFill
                              size={11}
                              color="#f2741f"
                              style={{ verticalAlign: '-1px', marginLeft: 3 }}
                            />
                          )}
                        </div>
                        <div className="qqm-rank-actions">
                          <button
                            type="button"
                            className="qqm-row-act-btn"
                            title="试听"
                            onClick={() => musicPlayer.playTrack(tr.id)}
                          >
                            <RiHeadphoneLine size={14} />
                          </button>
                          <button
                            type="button"
                            className="qqm-row-act-btn"
                            title="添加到试听列表"
                            onClick={() => {
                              musicPlayer.addToPlaylist(tr.id);
                              flashToast(`已添加《${tr.title}》到试听列表`);
                            }}
                          >
                            <RiAddLine size={15} />
                          </button>
                          <button
                            type="button"
                            className="qqm-row-act-btn"
                            title="下载"
                            onClick={() => flashToast(`《${tr.title}》已加入离线试听缓存`)}
                          >
                            <RiDownloadLine size={13} />
                          </button>
                          <button
                            type="button"
                            className="qqm-row-act-btn"
                            title="点歌分享"
                            onClick={() => flashToast(`已分享《${tr.title}》`)}
                          >
                            <RiShareForwardLine size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subtle Toast Feedback */}
      {toastMsg && (
        <div
          style={{
            position: 'absolute',
            bottom: 34,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(28, 42, 18, 0.88)',
            color: '#fff',
            padding: '5px 14px',
            borderRadius: 14,
            fontSize: 11,
            zIndex: 35,
            boxShadow: '0 3px 10px rgba(0,0,0,0.35)',
            pointerEvents: 'none',
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* Authentic 关于QQ音乐 Dialog (1:1 matching uploaded screenshot!) */}
      {showAbout && (
        <div className="qqm-about-backdrop" onMouseDown={() => setShowAbout(false)}>
          <div className="qqm-about-dialog" onMouseDown={(e) => e.stopPropagation()}>
            <div className="qqm-about-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <img src="/qqmusic/QQmusic.png" alt="" style={{ width: 14, height: 14 }} />
                <span>关于QQ音乐</span>
              </span>
              <button type="button" className="qqm-sysbtn close" onClick={() => setShowAbout(false)}>
                <RiCloseLine size={14} />
              </button>
            </div>
            <div className="qqm-about-banner">
              <img src="/qqmusic/QQmusic.png" alt="QQ音乐" style={{ width: 42, height: 42 }} />
              <div>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#9df059', letterSpacing: 1 }}>
                  QQ音乐
                </div>
                <div style={{ fontSize: 10, letterSpacing: 2, opacity: 0.9 }}>MUSIC.QQ.COM</div>
              </div>
            </div>
            <div className="qqm-about-body">
              <div style={{ fontWeight: 700 }}>QQMusic2011 正式版(2386)</div>
              <div>腾讯公司 版权所有</div>
              <div>Copyright© 2011 Tencent. All Rights Reserved.</div>
              <div style={{ color: '#1b6dc1', textDecoration: 'underline', marginTop: 2 }}>
                http://music.qq.com
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                <button
                  type="button"
                  className="qqm-silver-btn"
                  style={{ minWidth: 68, height: 24 }}
                  onClick={() => setShowAbout(false)}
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
