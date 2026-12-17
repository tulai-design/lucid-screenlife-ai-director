import React, { useEffect, useRef, useState } from 'react';

export interface QQPlayerCommand {
  nonce: number;
  action: 'load' | 'play' | 'pause' | 'stop' | 'seek' | 'mute' | 'playlist' | 'toolbox' | 'rate';
  src?: string;
  title?: string;
  timeSec?: number;
  muted?: boolean;
  volume?: number;
  loop?: boolean;
  open?: boolean;
  rate?: number;
}

interface PlaylistEntry {
  id: string;
  title: string;
  src?: string;
}

interface QQPlayerProps {
  initialSrc?: string;
  initialTitle?: string;
  initialAutoPlay?: boolean;
  initialLoop?: boolean;
  initialMuted?: boolean;
  initialVolume?: number;
  initialPlaylistOpen?: boolean;
  maximized?: boolean;
  command?: QQPlayerCommand | null;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

function formatHms(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const TOOLBOX_ITEMS = [
  { id: 'printscreen', label: '截屏', icon: '/qqplayer/black/tb_printscreen.png', tip: '已截取当前画面' },
  { id: 'thumb', label: '连拍截图', icon: '/qqplayer/black/tb_thumb.png', tip: '已生成故事板缩略图' },
  { id: 'gif', label: 'GIF截取', icon: '/qqplayer/black/tb_gif.png', tip: 'GIF 截取工具就绪' },
  { id: 'split', label: '视频截取', icon: '/qqplayer/black/tb_split.png', tip: '视频截取工具就绪' },
  { id: 'compress', label: '视频压缩', icon: '/qqplayer/black/tb_compress.png', tip: '视频压缩工具就绪' },
  { id: 'merge', label: '视频合并', icon: '/qqplayer/black/tb_merge.png', tip: '视频合并工具就绪' },
  { id: 'mobile', label: '转码', icon: '/qqplayer/black/tb_mobile.png', tip: '移动设备转码工具就绪' },
];

export const QQPlayer: React.FC<QQPlayerProps> = ({
  initialSrc,
  initialTitle,
  initialAutoPlay = true,
  initialLoop = false,
  initialMuted = false,
  initialVolume = 0.75,
  initialPlaylistOpen = false,
  maximized = false,
  command,
  onMinimize,
  onToggleMaximize,
  onClose,
}) => {
  const [src, setSrc] = useState<string | undefined>(initialSrc);
  const [title, setTitle] = useState<string>(initialTitle || '');
  const [playing, setPlaying] = useState(Boolean(initialSrc && initialAutoPlay));
  const [loop, setLoop] = useState(initialLoop);
  const [muted, setMuted] = useState(initialMuted);
  const [volume, setVolume] = useState(initialVolume);
  const [rate, setRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playlistOpen, setPlaylistOpen] = useState(initialPlaylistOpen);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [alwaysTop, setAlwaysTop] = useState(false);
  const [zoomMode, setZoomMode] = useState<'contain' | 'cover'>('contain');
  const [traceOn, setTraceOn] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistEntry[]>(() =>
    initialSrc ? [{ id: 'pl-0', title: initialTitle || '当前视频', src: initialSrc }] : []
  );
  const [activePlId, setActivePlId] = useState<string | null>(initialSrc ? 'pl-0' : null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastCmdNonceRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 1800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
    v.volume = Math.max(0, Math.min(1, volume));
    v.loop = loop;
    v.playbackRate = rate;
  }, [muted, volume, loop, rate, src]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !src) return;
    if (playing) v.play().catch(() => {});
    else v.pause();
  }, [playing, src]);

  const loadMedia = (nextSrc: string, nextTitle?: string, autoPlay = true) => {
    const label = nextTitle || '本地视频';
    setSrc(nextSrc);
    setTitle(label);
    setCurrentTime(0);
    setPlaying(autoPlay);
    setPlaylist((prev) => {
      const existing = prev.find((item) => item.src === nextSrc);
      if (existing) {
        setActivePlId(existing.id);
        return prev;
      }
      const id = `pl-${Date.now()}`;
      setActivePlId(id);
      return [...prev, { id, title: label, src: nextSrc }];
    });
  };

  useEffect(() => {
    if (!command || command.nonce === lastCmdNonceRef.current) return;
    lastCmdNonceRef.current = command.nonce;
    const v = videoRef.current;
    switch (command.action) {
      case 'load':
        if (command.src) loadMedia(command.src, command.title, true);
        if (command.muted !== undefined) setMuted(command.muted);
        if (command.volume !== undefined) setVolume(command.volume);
        if (command.loop !== undefined) setLoop(command.loop);
        break;
      case 'play':
        if (command.muted !== undefined) setMuted(command.muted);
        if (command.volume !== undefined) setVolume(command.volume);
        setPlaying(true);
        break;
      case 'pause':
        setPlaying(false);
        break;
      case 'stop':
        setPlaying(false);
        if (v) v.currentTime = 0;
        setCurrentTime(0);
        break;
      case 'seek':
        if (command.timeSec !== undefined) {
          if (v) v.currentTime = command.timeSec;
          setCurrentTime(command.timeSec);
        }
        break;
      case 'mute':
        setMuted(command.muted ?? !muted);
        break;
      case 'playlist':
        setPlaylistOpen(command.open ?? !playlistOpen);
        break;
      case 'toolbox':
        setToolboxOpen(command.open ?? !toolboxOpen);
        break;
      case 'rate':
        if (command.rate !== undefined) {
          const clamped = Math.max(0.5, Math.min(2.0, command.rate));
          setRate(clamped);
          flash(`播放速度 ${clamped.toFixed(1)}×`);
        }
        break;
    }
  }, [command, muted, playlistOpen, toolboxOpen]);

  const progressPct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
  const volPct = muted ? 0 : Math.max(0, Math.min(100, volume * 100));

  const muteBgUrl = muted || volume <= 0.01
    ? '/qqplayer/black/vol_muteoff.png'
    : volume < 0.34
      ? '/qqplayer/black/vol_muteon1.png'
      : volume < 0.67
        ? '/qqplayer/black/vol_muteon2.png'
        : '/qqplayer/black/vol_muteon3.png';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadMedia(url, file.name, true);
    e.target.value = '';
  };

  const handleStop = () => {
    setPlaying(false);
    if (videoRef.current) videoRef.current.currentTime = 0;
    setCurrentTime(0);
    setSrc(undefined);
    setTitle('');
    setDuration(0);
  };

  return (
    <div className="qp-root" onClick={() => toolboxOpen && setToolboxOpen(false)}>
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* ==================== CaptionPlayFrame (Height = 30px) ==================== */}
      <div className="qp-caption" data-window-drag="true" onDoubleClick={onToggleMaximize}>
        <div className="qp-caption-bg">
          <div className="qp-caption-bg-left" />
          <div className="qp-caption-bg-mid" />
          <div className="qp-caption-bg-right" />
        </div>
        <div className="qp-caption-content">
          <div className="qp-caption-left">
            <button
              type="button"
              className="qp-caption-logo"
              title="QQ 影音主菜单"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => flash('QQ 影音 3.1 · 炫黑时尚')}
            />
            <div className="qp-caption-text" />
          </div>

          <div className="qp-caption-title">{title}</div>

          <div className="qp-caption-right" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="qp-btn qp-sys-btn qp-btn-feedback"
              title="问题反馈"
              onClick={() => flash('QQ 影音官方论坛')}
            />
            <button
              type="button"
              className="qp-btn qp-sys-btn qp-btn-mainmenu"
              title="主菜单"
              onClick={() => setToolboxOpen((o) => !o)}
            />
            <button
              type="button"
              className="qp-btn qp-sys-btn qp-btn-sysmin"
              title="最小化"
              onClick={onMinimize}
            />
            <button
              type="button"
              className={`qp-btn qp-sys-btn ${maximized ? 'qp-btn-restore' : 'qp-btn-sysmax'}`}
              title={maximized ? '还原' : '最大化'}
              onClick={onToggleMaximize}
            />
            <button
              type="button"
              className="qp-btn qp-sys-btn qp-btn-sysclose"
              title="关闭"
              onClick={onClose}
            />
          </div>
        </div>
      </div>

      {/* ==================== Middle Body ==================== */}
      <div className="qp-body">
        <div className="qp-frame-left" />

        <div
          className="qp-view"
          data-director-id="qqplayer.screen"
          onClick={() => src && setPlaying((p) => !p)}
          onDoubleClick={() => src && onToggleMaximize()}
        >
          {/* Hover Floating Toolbar (FloatBtnBar 22px) */}
          {src && (
            <div className="qp-floatbar" onClick={(e) => e.stopPropagation()}>
              <div className="qp-floatbar-left">
                <button type="button" className="qp-btn qp-fb-btn qp-fb-fs" title="全屏模式" onClick={onToggleMaximize} />
                <button type="button" className="qp-btn qp-fb-btn qp-fb-normal" title="标准模式" onClick={() => setZoomMode('contain')} />
                <button type="button" className="qp-btn qp-fb-btn qp-fb-mini" title="迷你模式" onClick={() => flash('标准窗口模式')} />
                <button type="button" className="qp-btn qp-fb-btn qp-fb-zoom1" title="原始尺寸 1×" onClick={() => { setZoomMode('contain'); flash('画面比例 1×'); }} />
                <button type="button" className="qp-btn qp-fb-btn qp-fb-zoom2" title="铺满画面" onClick={() => { setZoomMode('cover'); flash('铺满裁切模式'); }} />
                <button
                  type="button"
                  className={`qp-btn qp-fb-btn ${alwaysTop ? 'qp-fb-top-hot' : 'qp-fb-top'}`}
                  title={alwaysTop ? '取消置顶' : '前端显示'}
                  onClick={() => { setAlwaysTop((v) => !v); flash(!alwaysTop ? '已开启总在最前' : '已取消总在最前'); }}
                />
                <button
                  type="button"
                  className="qp-btn qp-fb-btn qp-fb-blackedge"
                  title="去除黑边"
                  onClick={() => setZoomMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                />
              </div>
              {rate !== 1 && <span className="qp-floatbar-badge">{rate.toFixed(1)}×</span>}
            </div>
          )}

          {src ? (
            <video
              ref={videoRef}
              src={src}
              playsInline
              className="qp-video"
              style={{ objectFit: zoomMode }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onEnded={() => setPlaying(false)}
            />
          ) : (
            <div className="qp-idle-center" onClick={(e) => e.stopPropagation()}>
              <div className="qp-center-logo" />
              <div className="qp-center-open-group">
                <button
                  type="button"
                  data-director-id="qqplayer.open"
                  className="qp-btn qp-btn-center-open"
                  title="打开文件..."
                  onClick={() => fileInputRef.current?.click()}
                />
                <button
                  type="button"
                  className="qp-btn qp-btn-center-menu"
                  title="更多打开方式"
                  onClick={() => setPlaylistOpen((o) => !o)}
                />
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Right PlayListWindow (178px) */}
        {playlistOpen && (
          <div className="qp-playlist" data-director-id="qqplayer.playlist">
            <div className="qp-pl-splitter">
              <button
                type="button"
                className="qp-btn qp-pl-shrink-btn"
                title="收起播放列表"
                onClick={() => setPlaylistOpen(false)}
              />
            </div>
            <div className="qp-pl-main">
              <div className="qp-pl-header">
                <span className="qp-pl-title">播放列表</span>
                <div className="qp-pl-actions">
                  <button type="button" className="qp-btn qp-pl-btn qp-pl-mode" title="列表模式" onClick={() => flash('列表模式')} />
                  <button type="button" className="qp-btn qp-pl-btn qp-pl-add" title="添加文件" onClick={() => fileInputRef.current?.click()} />
                  <button
                    type="button"
                    className="qp-btn qp-pl-btn qp-pl-del"
                    title="移除选中"
                    onClick={() => {
                      if (!activePlId) return;
                      setPlaylist((prev) => prev.filter((item) => item.id !== activePlId));
                      setActivePlId(null);
                    }}
                  />
                  <button type="button" className="qp-btn qp-pl-btn qp-pl-more" title="更多" onClick={() => flash('顺序播放')} />
                </div>
              </div>
              <div className="qp-pl-list">
                {playlist.length === 0 ? (
                  <div className="qp-pl-empty">列表为空</div>
                ) : (
                  playlist.map((item, idx) => (
                    <div
                      key={item.id}
                      className={`qp-pl-item ${item.id === activePlId ? 'active' : ''}`}
                      title={item.title}
                      onDoubleClick={() => item.src && loadMedia(item.src, item.title, true)}
                      onClick={() => setActivePlId(item.id)}
                    >
                      {idx + 1}. {item.title}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        <div className="qp-frame-right" />
      </div>

      {/* ==================== Seek Bar Row (Height = 15px) ==================== */}
      <div className="qp-seek-row">
        <div className="qp-seek-frame-l" />
        <div className="qp-seek-inner">
          <button
            type="button"
            className="qp-btn qp-btn-speeddown"
            title="减速播放"
            onClick={() => {
              const next = Math.max(0.5, Number((rate - 0.25).toFixed(2)));
              setRate(next);
              flash(`播放速度 ${next.toFixed(2)}×`);
            }}
          />
          <div
            className="qp-seek-track"
            data-director-id="qqplayer.progress"
            onClick={(e) => {
              if (!videoRef.current || !duration) return;
              const box = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - box.left) / Math.max(1, box.width)));
              const next = ratio * duration;
              videoRef.current.currentTime = next;
              setCurrentTime(next);
            }}
          >
            <div className="qp-seek-fill" style={{ width: `${progressPct}%` }} />
            {src && <div className="qp-seek-knob" style={{ left: `${progressPct}%` }} />}
          </div>
          <button
            type="button"
            className="qp-btn qp-btn-speedup"
            title="加速播放"
            onClick={() => {
              const next = Math.min(2.0, Number((rate + 0.25).toFixed(2)));
              setRate(next);
              flash(`播放速度 ${next.toFixed(2)}×`);
            }}
          />
        </div>
        <div className="qp-seek-frame-r" />
      </div>

      {/* ==================== MainControlPanel (Height = 40px) ==================== */}
      <div className="qp-controls">
        <div className="qp-controls-bg">
          <div className="qp-controls-bg-left" />
          <div className="qp-controls-bg-mid" />
          <div className="qp-controls-bg-right" />
        </div>
        <div className="qp-controls-content">
          {/* Left of Center */}
          <div className="qp-ctrl-left">
            <button
              type="button"
              className="qp-btn qp-btn-trace"
              title={traceOn ? '无痕模式：关' : '无痕模式：开'}
              onClick={() => { setTraceOn((t) => !t); flash(traceOn ? '已开启无痕播放模式' : '已关闭无痕播放模式'); }}
            />
            <div className="qp-time" data-director-id="qqplayer.time">
              {src ? `${formatHms(currentTime)} / ${formatHms(duration)}` : ''}
            </div>
            <button
              type="button"
              data-director-id="qqplayer.stop"
              className="qp-btn qp-btn-stop"
              title="停止"
              disabled={!src}
              onClick={handleStop}
            />
          </div>

          {/* Center (129px = 32 + 65 + 32) */}
          <div className="qp-ctrl-center">
            <button
              type="button"
              className="qp-btn qp-btn-pre"
              title="上一个 / 快退"
              disabled={!src}
              onClick={() => {
                if (!videoRef.current) return;
                const next = Math.max(0, videoRef.current.currentTime - 5);
                videoRef.current.currentTime = next;
                setCurrentTime(next);
              }}
            />
            <button
              type="button"
              data-director-id="qqplayer.play"
              className={`qp-btn ${playing ? 'qp-btn-pause' : 'qp-btn-play'}`}
              title={playing ? '暂停' : '播放'}
              onClick={() => (src ? setPlaying((p) => !p) : fileInputRef.current?.click())}
            />
            <button
              type="button"
              className="qp-btn qp-btn-next"
              title="下一个 / 快进"
              disabled={!src}
              onClick={() => {
                if (!videoRef.current || !duration) return;
                const next = Math.min(duration, videoRef.current.currentTime + 5);
                videoRef.current.currentTime = next;
                setCurrentTime(next);
              }}
            />
          </div>

          {/* Right of Center */}
          <div className="qp-ctrl-right">
            <div className="qp-vol-group">
              <button
                type="button"
                className="qp-btn qp-btn-mute"
                style={{ backgroundImage: `url('${muteBgUrl}')` }}
                title={muted ? '取消静音' : '静音'}
                onClick={() => setMuted((m) => !m)}
              />
              <div
                className="qp-vol-slider"
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - box.left) / Math.max(1, box.width)));
                  setVolume(ratio);
                  setMuted(ratio <= 0.01);
                }}
              >
                <div className="qp-vol-fill" style={{ width: `${volPct}%` }} />
                <div className="qp-vol-knob" style={{ left: `${volPct}%` }} />
              </div>
            </div>

            <div className="qp-right-tools" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                data-director-id="qqplayer.toolbox-btn"
                className="qp-btn qp-tool-btn qp-btn-toolbox"
                title="影音工具箱"
                onClick={() => setToolboxOpen((o) => !o)}
              />
              <button
                type="button"
                className="qp-btn qp-tool-btn qp-btn-openfile"
                title="打开文件"
                onClick={() => fileInputRef.current?.click()}
              />
              <button
                type="button"
                className="qp-btn qp-tool-btn qp-btn-skin"
                title="换肤 / 调色"
                onClick={() => flash('当前皮肤：炫黑时尚')}
              />
              <button
                type="button"
                data-director-id="qqplayer.playlist-btn"
                className={`qp-btn qp-tool-btn ${playlistOpen ? 'qp-btn-playlisthot' : 'qp-btn-playlist'}`}
                title="播放列表"
                onClick={() => setPlaylistOpen((o) => !o)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ==================== Toolbox Popup ==================== */}
      {toolboxOpen && (
        <div className="qp-toolbox-pop" data-director-id="qqplayer.toolbox" onClick={(e) => e.stopPropagation()}>
          <div className="qp-toolbox-hdr">
            <span>影音工具箱</span>
          </div>
          <div className="qp-toolbox-grid">
            {TOOLBOX_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="qp-toolbox-item"
                onClick={() => {
                  setToolboxOpen(false);
                  flash(item.tip);
                }}
              >
                <span className="qp-tb-icon" style={{ backgroundImage: `url('${item.icon}')` }} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {toast && <div className="qp-toast">{toast}</div>}
    </div>
  );
};
