import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppId } from '../../types/os';

interface MeituKanKanInitialPhoto {
  url: string;
  name?: string;
  dimLabel?: string;
  sizeLabel?: string;
  date?: string;
  camera?: string;
  iso?: string;
  aperture?: string;
  baseBrightness?: number;
}

interface MeituKanKanProps {
  initialPhoto?: MeituKanKanInitialPhoto;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onMinimize: () => void;
  onClose: () => void;
}

interface GalleryPhoto {
  id: string;
  folder: 'mypic' | 'samples' | 'wallpapers';
  name: string;
  fmt: 'jpg' | 'png';
  url: string;
  sizeLabel: string;
  dimLabel: string;
  date: string;
  camera: string;
  iso: string;
  aperture: string;
  baseBrightness?: number;
}

const KK = '/meitu/kankan';

const INITIAL_GALLERY: GalleryPhoto[] = [
  {
    id: 'kk-1',
    folder: 'mypic',
    name: '示例图片_01.jpg',
    fmt: 'jpg',
    url: '/meitu/xiuxiu/demos/demo_1.jpg',
    sizeLabel: '95.3 KB',
    dimLabel: '332 × 500',
    date: '2010-10-28 15:42',
    camera: 'Canon PowerShot G11',
    iso: 'ISO 200',
    aperture: 'F2.8  1/160s',
  },
  {
    id: 'kk-2',
    folder: 'mypic',
    name: '示例图片_02.jpg',
    fmt: 'jpg',
    url: '/meitu/xiuxiu/demos/demo_2.jpg',
    sizeLabel: '87.0 KB',
    dimLabel: '450 × 600',
    date: '2010-10-29 11:18',
    camera: 'Sony DSC-W350',
    iso: 'ISO 100',
    aperture: 'F3.5  1/250s',
  },
  {
    id: 'kk-3',
    folder: 'mypic',
    name: '示例图片_03.jpg',
    fmt: 'jpg',
    url: '/meitu/xiuxiu/demos/demo_3.jpg',
    sizeLabel: '84.8 KB',
    dimLabel: '500 × 375',
    date: '2010-11-01 18:05',
    camera: 'Nikon D90',
    iso: 'ISO 400',
    aperture: 'F4.0  1/125s',
  },
  {
    id: 'kk-4',
    folder: 'samples',
    name: '秋日街景_crop.jpg',
    fmt: 'jpg',
    url: '/meitu/xiuxiu/demos/demo_4.jpg',
    sizeLabel: '114.5 KB',
    dimLabel: '640 × 480',
    date: '2010-11-03 09:20',
    camera: 'Nokia N97 mini',
    iso: 'ISO 160',
    aperture: 'F2.8  1/320s',
  },
  {
    id: 'kk-5',
    folder: 'wallpapers',
    name: 'Windows7_默认壁纸.jpg',
    fmt: 'jpg',
    url: '/win7/wallpapers/harmony.jpg',
    sizeLabel: '428.0 KB',
    dimLabel: '1920 × 1080',
    date: '2009-10-22 00:00',
    camera: 'Windows 7 Ultimate',
    iso: 'ISO 100',
    aperture: 'F5.6  1/500s',
  },
];

interface SpriteImgBtnProps {
  normal: string;
  hover?: string;
  pressed?: string;
  disabled?: boolean;
  disabledSrc?: string;
  width: number;
  height: number;
  title?: string;
  onClick?: () => void;
  className?: string;
  dataDirectorId?: string;
}

const SpriteImgBtn: React.FC<SpriteImgBtnProps> = ({
  normal,
  hover,
  pressed,
  disabled,
  disabledSrc,
  width,
  height,
  title,
  onClick,
  className,
  dataDirectorId,
}) => {
  const [st, setSt] = useState<'n' | 'h' | 'p'>('n');
  const src = disabled
    ? disabledSrc || normal
    : st === 'p'
      ? pressed || hover || normal
      : st === 'h'
        ? hover || normal
        : normal;

  return (
    <button
      type="button"
      data-director-id={dataDirectorId}
      className={`kk-sprite-btn ${className || ''}`}
      style={{ width, height }}
      title={title}
      disabled={disabled}
      onMouseEnter={() => !disabled && setSt('h')}
      onMouseLeave={() => setSt('n')}
      onMouseDown={() => !disabled && setSt('p')}
      onMouseUp={() => !disabled && setSt('h')}
      onClick={onClick}
    >
      <img src={src} alt={title || ''} width={width} height={height} draggable={false} />
    </button>
  );
};

export const MeituKanKan: React.FC<MeituKanKanProps> = ({
  initialPhoto,
  onOpenApp,
  onMinimize,
  onClose,
}) => {
  const [photos, setPhotos] = useState<GalleryPhoto[]>(() => {
    if (!initialPhoto?.url) return INITIAL_GALLERY;
    const custom: GalleryPhoto = {
      id: 'story-custom-0',
      folder: 'mypic',
      name: initialPhoto.name || 'IMG_0814.JPG',
      fmt: initialPhoto.url.toLowerCase().endsWith('.png') ? 'png' : 'jpg',
      url: initialPhoto.url,
      sizeLabel: initialPhoto.sizeLabel || '312.4 KB',
      dimLabel: initialPhoto.dimLabel || '960 × 720',
      date: initialPhoto.date || '2010-09-12 18:42',
      camera: initialPhoto.camera || 'Canon PowerShot G11',
      iso: initialPhoto.iso || 'ISO 400',
      aperture: initialPhoto.aperture || 'F2.8  1/60s',
      baseBrightness: initialPhoto.baseBrightness,
    };
    return [custom, ...INITIAL_GALLERY];
  });
  const [mode, setMode] = useState<'see' | 'browse'>('see');
  const [activeFolder, setActiveFolder] = useState<'all' | 'mypic' | 'samples' | 'wallpapers'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [fitMode, setFitMode] = useState<'fit' | 'actual'>('fit');
  const [rotateDeg, setRotateDeg] = useState(0);
  const [slideshow, setSlideshow] = useState(false);
  const [slideSec, setSlideSec] = useState(3);
  const [showExif, setShowExif] = useState(false);
  const [showAppendBar, setShowAppendBar] = useState(false);
  const [showMainMenu, setShowMainMenu] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showFilmstrip, setShowFilmstrip] = useState(true);
  const [thumbSize, setThumbSize] = useState(104);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visiblePhotos = useMemo(() => {
    return photos.filter((p) => {
      if (activeFolder !== 'all' && p.folder !== activeFolder) return false;
      if (searchQuery.trim() && !p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [photos, activeFolder, searchQuery]);

  const cur = visiblePhotos[idx] || visiblePhotos[0] || photos[0];

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 2200);
  };

  useEffect(() => {
    if (!slideshow || visiblePhotos.length <= 1) return;
    const t = window.setInterval(() => {
      setIdx((i) => (i + 1) % visiblePhotos.length);
      setRotateDeg(0);
      setZoom(100);
      setFitMode('fit');
    }, slideSec * 1000);
    return () => window.clearInterval(t);
  }, [slideshow, slideSec, visiblePhotos.length]);

  const goPrev = () => {
    if (!visiblePhotos.length) return;
    setIdx((i) => (i <= 0 ? visiblePhotos.length - 1 : i - 1));
    setRotateDeg(0);
    setZoom(100);
    setFitMode('fit');
  };

  const goNext = () => {
    if (!visiblePhotos.length) return;
    setIdx((i) => (i + 1) % visiblePhotos.length);
    setRotateDeg(0);
    setZoom(100);
    setFitMode('fit');
  };

  const handleAddLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    const added: GalleryPhoto[] = Array.from(files).map((f) => ({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      folder: 'mypic',
      name: f.name,
      fmt: f.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg',
      url: URL.createObjectURL(f),
      sizeLabel: `${Math.max(1, Math.round(f.size / 1024))} KB`,
      dimLabel: '本地图片',
      date: '2010-11-05 21:30',
      camera: '本地相册',
      iso: 'ISO 100',
      aperture: 'F2.8',
    }));
    setPhotos((prev) => [...prev, ...added]);
    setActiveFolder('all');
    setIdx(photos.length);
    setRotateDeg(0);
    setZoom(100);
    flash(`已加载 ${added.length} 张本地图片`);
  };

  const handleDeleteCurrent = () => {
    if (!cur || photos.length <= 1) {
      flash('至少保留一张示例图片');
      return;
    }
    const targetId = cur.id;
    setPhotos((prev) => prev.filter((p) => p.id !== targetId));
    setIdx((i) => Math.max(0, i - 1));
    flash(`已移除 ${cur.name}`);
  };

  const handleSendToXiuXiu = () => {
    if (!cur) return;
    onOpenApp('meitu-xiuxiu', {
      photoUrl: cur.url,
      photoName: cur.name,
      initialTab: '美化',
      initialBrightness: cur.baseBrightness ? Math.round(cur.baseBrightness * 100) : 100,
    });
  };

  const folderLabelMap: Record<typeof activeFolder, string> = {
    all: '我的电脑 \\ 我的文档 \\ 我的图片',
    mypic: '我的电脑 \\ 我的文档 \\ 我的图片 \\ 相机胶卷',
    samples: '我的电脑 \\ 我的文档 \\ 美图示例',
    wallpapers: '我的电脑 \\ C:\\Windows\\Web\\Wallpaper',
  };

  return (
    <div
      className="kk2-window"
      onClick={() => {
        if (showMainMenu) setShowMainMenu(false);
        if (showAppendBar) setShowAppendBar(false);
      }}
    >
      {/* Official 9-slice mainframe.png corners & edges */}
      <div className="kk2-frame-border kk2-frame-l" />
      <div className="kk2-frame-border kk2-frame-r" />
      <div className="kk2-frame-border kk2-frame-b" />

      {/* Caption Bar (30px, control/title_bg.png + MenuBar 24x24 sprites from skin.xml) */}
      <div className="kk2-titlebar" data-window-drag="true">
        <div className="kk2-title-left">
          <img
            src="/icons/apps2010/meitukankan.png"
            alt=""
            className="kk2-title-icon"
            draggable={false}
          />
          <span className="kk2-title-text">
            {mode === 'see' && cur
              ? `${cur.name} (${Math.min(idx + 1, visiblePhotos.length)}/${visiblePhotos.length}) - ${zoom}% - 美图看看`
              : `${folderLabelMap[activeFolder]} - 美图看看`}
          </span>
        </div>

        <div className="kk2-menubar" onMouseDown={(e) => e.stopPropagation()}>
          <SpriteImgBtn
            normal={`${KK}/control/win_feedback.png`}
            hover={`${KK}/control/win_feedback_hover.png`}
            width={24}
            height={24}
            title="意见反馈"
            onClick={() => flash('美图看看 2.0 正式版 - 感谢您的反馈')}
          />
          <SpriteImgBtn
            normal={`${KK}/control/win_fullscreen.png`}
            hover={`${KK}/control/win_fullscreen_hover.png`}
            width={24}
            height={24}
            title={slideshow ? '退出幻灯片' : '幻灯片全屏播放'}
            onClick={() => {
              setMode('see');
              setSlideshow((v) => !v);
            }}
          />
          <SpriteImgBtn
            normal={`${KK}/control/win_menu.png`}
            hover={`${KK}/control/win_menu_hover.png`}
            width={24}
            height={24}
            title="主菜单"
            onClick={() => {
              setShowMainMenu((v) => !v);
            }}
          />
          <SpriteImgBtn
            normal={`${KK}/control/win_skin.png`}
            hover={`${KK}/control/win_skin_hover.png`}
            width={24}
            height={24}
            title="当前皮肤：默认皮肤 2.0"
            onClick={() => flash('当前使用官方皮肤：默认皮肤 (Default2.0)')}
          />
          <img src={`${KK}/control/win_sep.png`} alt="" width={24} height={24} draggable={false} />
          <SpriteImgBtn
            normal={`${KK}/control/win_minimize.png`}
            hover={`${KK}/control/win_minimize_hover.png`}
            width={24}
            height={24}
            title="最小化"
            onClick={onMinimize}
          />
          <SpriteImgBtn
            normal={`${KK}/control/win_maximum.png`}
            hover={`${KK}/control/win_maximum_hover.png`}
            width={24}
            height={24}
            title={mode === 'see' ? '切换到管理视图' : '切换到看图视图'}
            onClick={() => setMode((m) => (m === 'see' ? 'browse' : 'see'))}
          />
          <SpriteImgBtn
            normal={`${KK}/control/win_close.png`}
            hover={`${KK}/control/win_close_hover.png`}
            pressed={`${KK}/control/win_close_hover.png`}
            width={24}
            height={24}
            title="关闭"
            onClick={onClose}
          />
        </div>

        {/* Official Menu Popup (#eaf0f3, border #8fa4b1, text #32556b) */}
        {showMainMenu && (
          <div className="kk2-popup-menu" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setShowMainMenu(false);
                fileInputRef.current?.click();
              }}
            >
              打开本地图片...
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMainMenu(false);
                setMode(mode === 'see' ? 'browse' : 'see');
              }}
            >
              {mode === 'see' ? '切换到图片管理模式' : '切换到看图模式'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMainMenu(false);
                setMode('see');
                setSlideshow((v) => !v);
              }}
            >
              {slideshow ? '停止幻灯片放映' : '幻灯片放映'}
            </button>
            <div className="kk2-popup-sep" />
            <button
              type="button"
              onClick={() => {
                setShowMainMenu(false);
                handleSendToXiuXiu();
              }}
            >
              用美图秀秀美化当前图片
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMainMenu(false);
                setShowExif((v) => !v);
              }}
            >
              {showExif ? '隐藏图片 EXIF 信息' : '查看图片 EXIF 信息'}
            </button>
            <div className="kk2-popup-sep" />
            <button
              type="button"
              onClick={() => {
                setShowMainMenu(false);
                setShowAbout(true);
              }}
            >
              关于美图看看...
            </button>
            <button type="button" onClick={onClose}>
              退出
            </button>
          </div>
        )}
      </div>

      {/* ==================== MODE 1: SEEVIEW (看图模式) ==================== */}
      {mode === 'see' ? (
        <div className="kk2-seeview">
          <div
            className="kk2-stage"
            onWheel={(e) => {
              e.preventDefault();
              setFitMode('actual');
              setZoom((z) => Math.max(25, Math.min(400, z + (e.deltaY < 0 ? 15 : -15))));
            }}
            onDoubleClick={() => {
              if (fitMode === 'fit') {
                setFitMode('actual');
                setZoom(100);
              } else {
                setFitMode('fit');
                setZoom(100);
              }
            }}
          >
            {/* Official 100x100 Left / Right Navigation Arrows (control/left.png & right.png) */}
            <div className="kk2-edge-nav kk2-edge-left">
              <SpriteImgBtn
                normal={`${KK}/control/left.png`}
                hover={`${KK}/control/left_hover.png`}
                width={72}
                height={72}
                title="上一张"
                onClick={goPrev}
              />
            </div>

            {cur && (
              <div className="kk2-img-wrap" data-director-id="kankan.canvas">
                <img
                  src={cur.url}
                  alt={cur.name}
                  draggable={false}
                  className={fitMode === 'fit' ? 'kk2-img kk2-img-fit' : 'kk2-img'}
                  style={{
                    transform: `scale(${zoom / 100}) rotate(${rotateDeg}deg)`,
                    filter: cur.baseBrightness ? `brightness(${cur.baseBrightness}) contrast(1.16)` : undefined,
                  }}
                />
              </div>
            )}

            <div className="kk2-edge-nav kk2-edge-right">
              <SpriteImgBtn
                normal={`${KK}/control/right.png`}
                hover={`${KK}/control/right_hover.png`}
                width={72}
                height={72}
                title="下一张"
                onClick={goNext}
              />
            </div>

            {/* Official EXIF Popup Box (control/camera.png) */}
            {showExif && cur && (
              <div className="kk2-exif-card" data-director-id="kankan.exif-panel">
                <div className="kk2-exif-hdr">
                  <img src={`${KK}/control/camera.png`} alt="" width={16} height={16} />
                  <span>图片属性与 EXIF 信息</span>
                  <SpriteImgBtn
                    normal={`${KK}/control/bx_close.png`}
                    hover={`${KK}/control/bx_close_hover.png`}
                    width={16}
                    height={16}
                    onClick={() => setShowExif(false)}
                  />
                </div>
                <div className="kk2-exif-body">
                  <div><b>文件名称：</b>{cur.name}</div>
                  <div><b>分辨率：</b>{cur.dimLabel}</div>
                  <div><b>文件大小：</b>{cur.sizeLabel}</div>
                  <div><b>拍摄设备：</b>{cur.camera}</div>
                  <div><b>曝光参数：</b>{cur.aperture} / {cur.iso}</div>
                  <div><b>拍摄日期：</b>{cur.date}</div>
                </div>
              </div>
            )}

            {/* Official Slideshow Bar (<Filmstrip> sprites) */}
            {slideshow && (
              <div className="kk2-film-bar">
                <SpriteImgBtn
                  normal={`${KK}/toolbar/filmpause.png`}
                  hover={`${KK}/toolbar/filmpause.hover.png`}
                  width={102}
                  height={32}
                  title="暂停幻灯片"
                  onClick={() => setSlideshow(false)}
                />
                <div className="kk2-spinner">
                  <SpriteImgBtn
                    normal={`${KK}/toolbar/spinner-.png`}
                    hover={`${KK}/toolbar/spinner-.hover.png`}
                    width={27}
                    height={32}
                    title="加快"
                    onClick={() => setSlideSec((s) => Math.max(1, s - 1))}
                  />
                  <div className="kk2-spinner-mid">{slideSec}秒</div>
                  <SpriteImgBtn
                    normal={`${KK}/toolbar/spinner+.png`}
                    hover={`${KK}/toolbar/spinner+.hover.png`}
                    width={26}
                    height={32}
                    title="放慢"
                    onClick={() => setSlideSec((s) => Math.min(10, s + 1))}
                  />
                </div>
                <SpriteImgBtn
                  normal={`${KK}/toolbar/filmexit.png`}
                  hover={`${KK}/toolbar/filmexit.hover.png`}
                  width={66}
                  height={32}
                  title="退出幻灯片"
                  onClick={() => setSlideshow(false)}
                />
              </div>
            )}

            {/* Official 614px Floating Info Strip + 614x38 Seamless White Pill Toolbar! */}
            <div className="kk2-float-dock" onClick={(e) => e.stopPropagation()}>
              {/* AppendToolBar popup (floatbarbg.png + floatbar_btnbg_left/mid/right.png + floatbar_Triangle.png) */}
              {showAppendBar && (
                <div className="kk2-append-popup">
                  <div className="kk2-append-inner">
                    {[
                      { label: '美图秀秀', icon: `${KK}/plugin/xiuxiu.png`, pos: 'left', act: handleSendToXiuXiu },
                      { label: '幻灯播放', icon: `${KK}/toolbar/mffilm.png`, pos: 'mid', act: () => setSlideshow((v) => !v) },
                      { label: '打开图片', icon: `${KK}/toolbar/edit.png`, pos: 'mid', act: () => fileInputRef.current?.click() },
                      { label: '发到微博', icon: `${KK}/toolbar/sina.png`, pos: 'mid', act: () => flash('已准备分享到新浪微博') },
                      { label: 'QQ空间', icon: `${KK}/toolbar/qzone.png`, pos: 'mid', act: () => flash('已准备上传至 QQ空间相册') },
                      { label: '发给好友', icon: `${KK}/toolbar/qq.png`, pos: 'mid', act: () => flash('已复制到剪贴板，可直接粘贴到 QQ 聊天框') },
                      { label: '隐藏缩略', icon: `${KK}/toolbar/option.png`, pos: 'right', act: () => setShowFilmstrip((v) => !v) },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className={`kk2-append-tile kk2-append-${item.pos}`}
                        onClick={() => {
                          setShowAppendBar(false);
                          item.act();
                        }}
                      >
                        <img src={item.icon} alt="" width={28} height={24} draggable={false} />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                  <img
                    src={`${KK}/control/floatbar_Triangle.png`}
                    alt=""
                    className="kk2-append-tri"
                    draggable={false}
                  />
                </div>
              )}

              {/* Exact 614x24 infobg.png info bar */}
              {cur && (
                <div className="kk2-infobar">
                  <span className="kk2-info-text">
                    {cur.name} &nbsp;|&nbsp; {cur.dimLabel} &nbsp;|&nbsp; {cur.sizeLabel} &nbsp;|&nbsp; {zoom}%
                  </span>
                  <SpriteImgBtn
                    normal={`${KK}/toolbar/view_exif.png`}
                    hover={`${KK}/toolbar/view_exif_hover.png`}
                    width={40}
                    height={16}
                    title="查看 EXIF 拍摄信息"
                    dataDirectorId="kankan.exif-btn"
                    onClick={() => setShowExif((v) => !v)}
                  />
                </div>
              )}

              {/* Exact 614x38 Seamless Official Floating Pill Bar (12 native PNG sprites!) */}
              <div className="kk2-pill-bar">
                <SpriteImgBtn
                  normal={`${KK}/toolbar/zoomin.png`}
                  hover={`${KK}/toolbar/zoomin.hover.png`}
                  width={55}
                  height={38}
                  title="放大"
                  dataDirectorId="kankan.zoomin"
                  onClick={() => {
                    setFitMode('actual');
                    setZoom((z) => Math.min(400, z + 20));
                  }}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/zoomout.png`}
                  hover={`${KK}/toolbar/zoomout.hover.png`}
                  width={36}
                  height={38}
                  title="缩小"
                  onClick={() => {
                    setFitMode('actual');
                    setZoom((z) => Math.max(25, z - 20));
                  }}
                />
                <SpriteImgBtn
                  normal={fitMode === 'fit' ? `${KK}/toolbar/see_trimsize.png` : `${KK}/toolbar/see_adaptwin.png`}
                  hover={
                    fitMode === 'fit'
                      ? `${KK}/toolbar/see_trimsize.hover.png`
                      : `${KK}/toolbar/see_adaptwin.hover.png`
                  }
                  width={36}
                  height={38}
                  title={fitMode === 'fit' ? '1:1 原始大小' : '适合窗口'}
                  onClick={() => {
                    setFitMode((m) => (m === 'fit' ? 'actual' : 'fit'));
                    setZoom(100);
                  }}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/see_back.png`}
                  hover={`${KK}/toolbar/see_back.hover.png`}
                  width={76}
                  height={38}
                  title="上一张"
                  onClick={goPrev}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/see_front.png`}
                  hover={`${KK}/toolbar/see_front.hover.png`}
                  width={76}
                  height={38}
                  title="下一张"
                  onClick={goNext}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/anticlockwise.png`}
                  hover={`${KK}/toolbar/anticlockwise.hover.png`}
                  disabledSrc={`${KK}/toolbar/anticlockwise.disable.png`}
                  width={36}
                  height={38}
                  title="向左旋转90°"
                  onClick={() => setRotateDeg((d) => (d - 90 + 360) % 360)}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/deasil.png`}
                  hover={`${KK}/toolbar/deasil.hover.png`}
                  disabledSrc={`${KK}/toolbar/deasil.disable.png`}
                  width={36}
                  height={38}
                  title="向右旋转90°"
                  onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/see_delete.png`}
                  hover={`${KK}/toolbar/see_delete.hover.png`}
                  width={36}
                  height={38}
                  title="删除"
                  onClick={handleDeleteCurrent}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/see_browse.png`}
                  hover={`${KK}/toolbar/see_browse.hover.png`}
                  width={68}
                  height={38}
                  title="切换到图片管理界面"
                  onClick={() => {
                    setSlideshow(false);
                    setMode('browse');
                  }}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/see_edit.png`}
                  hover={`${KK}/toolbar/see_edit_hover.png`}
                  width={68}
                  height={38}
                  title="用美图秀秀美化此图"
                  dataDirectorId="kankan.to-xiuxiu"
                  onClick={handleSendToXiuXiu}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/see_share.png`}
                  hover={`${KK}/toolbar/see_share_hover.png`}
                  width={36}
                  height={38}
                  title="分享图片"
                  onClick={() => flash('已复制图片链接，可分享到 QQ空间 / 新浪微博')}
                />
                <SpriteImgBtn
                  normal={`${KK}/toolbar/moremenu.png`}
                  hover={`${KK}/toolbar/moremenu.hover.png`}
                  width={55}
                  height={38}
                  title="更多功能"
                  onClick={() => setShowAppendBar((v) => !v)}
                />
              </div>
            </div>
          </div>

          {/* Collapsible Bottom Filmstrip (<ThumbImage Frame.Sel="#1C88CB" />) */}
          {showFilmstrip && (
            <div className="kk2-filmstrip">
              {visiblePhotos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  className={`kk2-thumb-item ${i === idx ? 'active' : ''}`}
                  onClick={() => {
                    setIdx(i);
                    setRotateDeg(0);
                    setZoom(100);
                    setFitMode('fit');
                  }}
                  title={p.name}
                >
                  <img src={p.url} alt={p.name} draggable={false} />
                </button>
              ))}
              <button
                type="button"
                className="kk2-thumb-item kk2-thumb-add"
                onClick={() => fileInputRef.current?.click()}
                title="添加本地图片"
              >
                <img src={`${KK}/plugin/add.png`} alt="" width={16} height={16} />
                <span>打开</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        /* ==================== MODE 2: BROWSE / MANAGE MODE (图片管理界面) ==================== */
        <div className="kk2-manage">
          {/* Standard ToolBar (viewdockbar_bg.png + ToolbarText #32556b) */}
          <div className="kk2-std-toolbar">
            {[
              { label: '幻灯', icon: `${KK}/toolbar/mffilm.png`, act: () => { setMode('see'); setSlideshow(true); } },
              { label: '美化', icon: `${KK}/plugin/xiuxiu.png`, act: handleSendToXiuXiu },
              { label: '编辑', icon: `${KK}/toolbar/edit.png`, act: handleSendToXiuXiu },
              { label: '拼图', icon: `${KK}/toolbar/pintu.png`, act: () => onOpenApp('meitu-xiuxiu', { photoUrl: cur?.url, photoName: cur?.name, initialTab: '拼图' }) },
              { label: '头像', icon: `${KK}/toolbar/head.png`, act: () => flash('已识别人脸区域，可前往美图秀秀裁剪头像') },
            ].map((b) => (
              <button key={b.label} type="button" className="kk2-tbar-btn" onClick={b.act}>
                <img src={b.icon} alt="" width={28} height={24} draggable={false} />
                <span>{b.label}</span>
              </button>
            ))}
            <img src={`${KK}/toolbar/separator.png`} alt="" className="kk2-tbar-sep" draggable={false} />
            {[
              { label: '新浪微博', icon: `${KK}/toolbar/sina.png` },
              { label: 'QQ空间', icon: `${KK}/toolbar/qzone.png` },
              { label: '人人网', icon: `${KK}/toolbar/renren.png` },
              { label: '腾讯微博', icon: `${KK}/toolbar/qtt.png` },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                className="kk2-tbar-btn"
                onClick={() => flash(`已准备将 ${cur?.name || '选中图片'} 分享至${b.label}`)}
              >
                <img src={b.icon} alt="" width={28} height={24} draggable={false} />
                <span>{b.label}</span>
              </button>
            ))}
            <img src={`${KK}/toolbar/separator.png`} alt="" className="kk2-tbar-sep" draggable={false} />
            <button
              type="button"
              className="kk2-tbar-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <img src={`${KK}/toolbar/folder.png`} alt="" width={16} height={16} draggable={false} />
              <span>导入图片</span>
            </button>
          </div>

          {/* Address & Rotate/Search Bar (adressleft/right/up.png, combo.png, edit.png, antclock/clock/del.png) */}
          <div className="kk2-addr-bar">
            <SpriteImgBtn
              normal={`${KK}/toolbar/adressleft.png`}
              hover={`${KK}/toolbar/adressleft_hover.png`}
              pressed={`${KK}/toolbar/adressleft_press.png`}
              disabledSrc={`${KK}/toolbar/adressleft_disable.png`}
              width={32}
              height={32}
              title="后退"
              onClick={() => setActiveFolder('all')}
            />
            <SpriteImgBtn
              normal={`${KK}/toolbar/adressright.png`}
              hover={`${KK}/toolbar/adressright_hover.png`}
              pressed={`${KK}/toolbar/adressright_press.png`}
              disabledSrc={`${KK}/toolbar/adressright_disable.png`}
              width={32}
              height={32}
              title="前进"
              onClick={() => setActiveFolder('mypic')}
            />
            <SpriteImgBtn
              normal={`${KK}/toolbar/adressup.png`}
              hover={`${KK}/toolbar/adressup_hover.png`}
              pressed={`${KK}/toolbar/adressup_press.png`}
              width={32}
              height={32}
              title="向上一层"
              onClick={() => setActiveFolder('all')}
            />
            <div className="kk2-addr-combo">
              <img src={`${KK}/toolbar/folder.png`} alt="" width={16} height={16} />
              <span className="kk2-addr-path">{folderLabelMap[activeFolder]}</span>
              <img src={`${KK}/control/combo_dropdown.png`} alt="" width={16} height={22} />
            </div>
            <img src={`${KK}/control/adress_sepline.png`} alt="" width={7} height={32} />
            <div className="kk2-search-box">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索图片..."
              />
              {searchQuery ? (
                <SpriteImgBtn
                  normal={`${KK}/toolbar/search_clear.png`}
                  hover={`${KK}/toolbar/search_clear_hover.png`}
                  width={22}
                  height={22}
                  title="清空"
                  onClick={() => setSearchQuery('')}
                />
              ) : (
                <img src={`${KK}/toolbar/search_ok.png`} alt="" width={22} height={22} />
              )}
            </div>
            <img src={`${KK}/control/adress_sepline.png`} alt="" width={7} height={32} />
            <SpriteImgBtn
              normal={`${KK}/toolbar/antclock.png`}
              hover={`${KK}/toolbar/antclock_hover.png`}
              pressed={`${KK}/toolbar/antclock_press.png`}
              width={32}
              height={32}
              title="向左旋转"
              onClick={() => setRotateDeg((d) => (d - 90 + 360) % 360)}
            />
            <SpriteImgBtn
              normal={`${KK}/toolbar/clock.png`}
              hover={`${KK}/toolbar/clock_hover.png`}
              pressed={`${KK}/toolbar/clock_press.png`}
              width={32}
              height={32}
              title="向右旋转"
              onClick={() => setRotateDeg((d) => (d + 90) % 360)}
            />
            <SpriteImgBtn
              normal={`${KK}/toolbar/del.png`}
              hover={`${KK}/toolbar/del_hover.png`}
              pressed={`${KK}/toolbar/del_press.png`}
              width={32}
              height={32}
              title="删除选中图片"
              onClick={handleDeleteCurrent}
            />
          </div>

          {/* Split Body: Left Official Folder Tree (treectrl/) + Right Thumbnail Grid (#f7f7f7) */}
          <div className="kk2-manage-body">
            <aside className="kk2-tree-pane">
              <div className="kk2-tree-header">
                <img src={`${KK}/control/pane_foler.png`} alt="" width={16} height={16} />
                <span>文件夹目录</span>
              </div>
              <div className="kk2-tree-list">
                {[
                  { id: 'all' as const, label: '全部图片库', icon: `${KK}/treectrl/tree_mycomputer.png`, indent: 0, count: photos.length },
                  { id: 'mypic' as const, label: '我的图片', icon: `${KK}/treectrl/tree_mypic.png`, indent: 14, count: photos.filter((p) => p.folder === 'mypic').length },
                  { id: 'samples' as const, label: '美图示例图库', icon: `${KK}/treectrl/tree_folder_open.png`, indent: 14, count: photos.filter((p) => p.folder === 'samples').length },
                  { id: 'wallpapers' as const, label: 'Windows 7 壁纸', icon: `${KK}/treectrl/tree_mydesk.png`, indent: 14, count: photos.filter((p) => p.folder === 'wallpapers').length },
                ].map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    className={`kk2-tree-node ${activeFolder === node.id ? 'selected' : ''}`}
                    style={{ paddingLeft: 10 + node.indent }}
                    onClick={() => {
                      setActiveFolder(node.id);
                      setIdx(0);
                    }}
                  >
                    <img
                      src={node.id === 'all' ? `${KK}/control/folder_unexpand.png` : `${KK}/control/folder_expand.png`}
                      alt=""
                      width={9}
                      height={9}
                    />
                    <img src={node.icon} alt="" width={16} height={16} />
                    <span className="kk2-tree-lbl">{node.label}</span>
                    <span className="kk2-tree-cnt">({node.count})</span>
                  </button>
                ))}
              </div>
            </aside>

            <div className="kk2-grid-pane">
              {visiblePhotos.map((p, i) => (
                <div
                  key={p.id}
                  className={`kk2-grid-card ${i === idx ? 'selected' : ''}`}
                  style={{ width: thumbSize + 24 }}
                  onClick={() => setIdx(i)}
                  onDoubleClick={() => {
                    setIdx(i);
                    setRotateDeg(0);
                    setZoom(100);
                    setFitMode('fit');
                    setMode('see');
                  }}
                >
                  <div
                    className="kk2-grid-thumb"
                    style={{ width: thumbSize, height: Math.round(thumbSize * 0.82) }}
                  >
                    <img src={p.url} alt={p.name} draggable={false} />
                    <img
                      src={`${KK}/fmt/${p.fmt}.png`}
                      alt=""
                      className="kk2-fmt-badge"
                      draggable={false}
                    />
                  </div>
                  <div className="kk2-grid-name" title={p.name}>
                    {p.name}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Official 23px Blue-Steel StatusBar (3-slice statusbar_l/m/r.png + slider sprites) */}
          <div className="kk2-statusbar">
            <div className="kk2-status-left">
              <span>
                共 {visiblePhotos.length} 张图片
                {cur ? `   |   ${cur.name}   ${cur.dimLabel}   ${cur.sizeLabel}` : ''}
              </span>
            </div>
            <div className="kk2-status-right">
              <SpriteImgBtn
                normal={`${KK}/toolbar/exif.png`}
                hover={`${KK}/toolbar/exif.hover.png`}
                width={40}
                height={16}
                title="查看 EXIF 信息"
                onClick={() => setShowExif((v) => !v)}
              />
              <SpriteImgBtn
                normal={`${KK}/plugin/reduce.png`}
                width={16}
                height={16}
                title="缩小缩略图"
                onClick={() => setThumbSize((s) => Math.max(64, s - 16))}
              />
              <input
                type="range"
                className="kk2-thumb-slider"
                min={64}
                max={140}
                value={thumbSize}
                onChange={(e) => setThumbSize(Number(e.target.value))}
              />
              <SpriteImgBtn
                normal={`${KK}/plugin/add.png`}
                width={16}
                height={16}
                title="放大缩略图"
                onClick={() => setThumbSize((s) => Math.min(140, s + 16))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Official About Dialog (setting/about.png) */}
      {showAbout && (
        <div className="kk2-about-mask" onClick={() => setShowAbout(false)}>
          <div className="kk2-about-box" onClick={(e) => e.stopPropagation()}>
            <div className="kk2-about-hdr">
              <span>关于美图看看</span>
              <SpriteImgBtn
                normal={`${KK}/control/bx_close.png`}
                hover={`${KK}/control/bx_close_hover.png`}
                width={18}
                height={18}
                onClick={() => setShowAbout(false)}
              />
            </div>
            <img src={`${KK}/setting/about.png`} alt="关于美图看看" className="kk2-about-img" draggable={false} />
            <div className="kk2-about-meta">
              <div>美图看看 2.0 正式版 (Default2.0)</div>
              <div>Copyright © 2008-2010 Meitu.com 厦门美图网科技有限公司</div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="kk2-toast">{toast}</div>}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleAddLocal}
      />
    </div>
  );
};
