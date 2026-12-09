import React, { useEffect, useRef, useState } from 'react';
import { AppId } from '../../types/os';

interface MeituKanKanProps {
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onMinimize: () => void;
  onClose: () => void;
}

interface GalleryPhoto {
  id: string;
  name: string;
  url: string;
  sizeLabel: string;
  dimLabel: string;
  date: string;
  camera: string;
}

const INITIAL_GALLERY: GalleryPhoto[] = [
  {
    id: 'kk-1',
    name: '示例图片_01.jpg',
    url: '/meitu/xiuxiu/demos/demo_1.jpg',
    sizeLabel: '95.3 KB',
    dimLabel: '332 × 500',
    date: '2010-10-28 15:42',
    camera: 'Canon PowerShot G11',
  },
  {
    id: 'kk-2',
    name: '示例图片_02.jpg',
    url: '/meitu/xiuxiu/demos/demo_2.jpg',
    sizeLabel: '87.0 KB',
    dimLabel: '450 × 600',
    date: '2010-10-29 11:18',
    camera: 'Sony DSC-W350',
  },
  {
    id: 'kk-3',
    name: '示例图片_03.jpg',
    url: '/meitu/xiuxiu/demos/demo_3.jpg',
    sizeLabel: '84.8 KB',
    dimLabel: '500 × 375',
    date: '2010-11-01 18:05',
    camera: 'Nikon D90',
  },
  {
    id: 'kk-4',
    name: '秋日街景.jpg',
    url: '/meitu/xiuxiu/demos/demo_4.jpg',
    sizeLabel: '114.5 KB',
    dimLabel: '640 × 480',
    date: '2010-11-03 09:20',
    camera: 'Nokia N97 mini',
  },
  {
    id: 'kk-5',
    name: 'Windows7_默认壁纸.jpg',
    url: '/win7/wallpapers/harmony.jpg',
    sizeLabel: '428.0 KB',
    dimLabel: '1920 × 1080',
    date: '2009-10-22 00:00',
    camera: 'Windows 7 Ultimate',
  },
];

export const MeituKanKan: React.FC<MeituKanKanProps> = ({
  onOpenApp,
  onMinimize,
  onClose,
}) => {
  const [photos, setPhotos] = useState<GalleryPhoto[]>(INITIAL_GALLERY);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [slideshow, setSlideshow] = useState(false);
  const [showExif, setShowExif] = useState(false);
  const [hoveredBtn, setHoveredBtn] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cur = photos[idx] || photos[0];

  useEffect(() => {
    if (!slideshow || photos.length <= 1) return;
    const t = window.setInterval(() => {
      setIdx((i) => (i + 1) % photos.length);
      setRotateDeg(0);
      setZoom(100);
    }, 2400);
    return () => window.clearInterval(t);
  }, [slideshow, photos.length]);

  const goPrev = () => {
    setIdx((i) => (i <= 0 ? photos.length - 1 : i - 1));
    setRotateDeg(0);
    setZoom(100);
  };

  const goNext = () => {
    setIdx((i) => (i + 1) % photos.length);
    setRotateDeg(0);
    setZoom(100);
  };

  const handleAddLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    const added: GalleryPhoto[] = Array.from(files).map((f) => ({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
      name: f.name,
      url: URL.createObjectURL(f),
      sizeLabel: `${Math.max(1, Math.round(f.size / 1024))} KB`,
      dimLabel: '本地图片',
      date: '2010-11-05',
      camera: '本地相册',
    }));
    const nextIdx = photos.length;
    setPhotos((prev) => [...prev, ...added]);
    setIdx(nextIdx);
    e.target.value = '';
  };

  const handleDelete = () => {
    if (photos.length <= 1) return;
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
    setIdx((i) => Math.max(0, i - 1));
  };

  const tbButton = (
    id: string,
    title: string,
    width: number,
    normalImg: string,
    hoverImg: string,
    onClick: () => void
  ) => (
    <button
      key={id}
      type="button"
      className="mtkk-tb-btn"
      title={title}
      style={{
        width,
        backgroundImage: `url('/meitu/kankan/toolbar/${hoveredBtn === id ? hoverImg : normalImg}')`,
      }}
      onMouseEnter={() => setHoveredBtn(id)}
      onMouseLeave={() => setHoveredBtn((c) => (c === id ? null : c))}
      onClick={onClick}
    />
  );

  return (
    <div className="mtkk-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleAddLocal}
      />

      {/* ==================== OFFICIAL TITLE BAR ==================== */}
      <div className="mtkk-titlebar" data-window-drag="true">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <img src="/icons/apps2010/meitukankan.png" alt="" style={{ width: 17, height: 17, flexShrink: 0 }} />
          <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>美图看看</span>
          <span style={{ opacity: 0.9, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            - {cur.name} ({idx + 1}/{photos.length}) [{zoom}%]
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              height: 20,
              padding: '0 8px',
              borderRadius: 3,
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.16)',
              color: '#fff',
              fontSize: 11,
              cursor: 'var(--w7-cur-pointer)',
            }}
          >
            打开本地图片
          </button>
          <button type="button" className="mtxx-sysbtn mtxx-sys-min" title="最小化" onClick={onMinimize} />
          <button type="button" className="mtxx-sysbtn mtxx-sys-close" title="关闭" onClick={onClose} />
        </div>
      </div>

      {/* ==================== PHOTO VIEWER STAGE ==================== */}
      <div
        className={`mtkk-stage ${slideshow ? 'slideshow' : ''}`}
        onWheel={(e) => {
          e.preventDefault();
          setZoom((z) => Math.max(30, Math.min(300, z + (e.deltaY < 0 ? 15 : -15))));
        }}
      >
        <button type="button" className="mtkk-side-nav mtkk-side-prev" title="上一张" onClick={goPrev} />
        <button type="button" className="mtkk-side-nav mtkk-side-next" title="下一张" onClick={goNext} />

        <img
          src={cur.url}
          alt={cur.name}
          draggable={false}
          style={{
            maxWidth: '88%',
            maxHeight: '84%',
            objectFit: 'contain',
            transform: `scale(${zoom / 100}) rotate(${rotateDeg}deg)`,
            transition: 'transform 0.16s ease',
            boxShadow: '0 4px 18px rgba(0,0,0,0.28)',
          }}
        />

        {/* EXIF Info Card */}
        {showExif && (
          <div className="mtkk-exif-card">
            <div style={{ fontWeight: 700, borderBottom: '1px solid rgba(255,255,255,0.2)', paddingBottom: 4, marginBottom: 5 }}>
              图片 EXIF 详细信息
            </div>
            <div>文件名：{cur.name}</div>
            <div>分辨率：{cur.dimLabel}</div>
            <div>文件大小：{cur.sizeLabel}</div>
            <div>拍摄时间：{cur.date}</div>
            <div>设备型号：{cur.camera}</div>
          </div>
        )}

        {/* Official Floating Toolbar using unpacked KanKan/Skin/Default2.0/toolbar/*.png! */}
        <div className="mtkk-float-toolbar">
          {tbButton('zoomin', '放大', 48, 'zoomin.png', 'zoomin_hover.png', () =>
            setZoom((z) => Math.min(300, z + 20))
          )}
          {tbButton('zoomout', '缩小', 48, 'zoomout.png', 'zoomout_hover.png', () =>
            setZoom((z) => Math.max(30, z - 20))
          )}
          {tbButton('adapt', '适合窗口', 48, 'see_adaptwin.png', 'see_adaptwin_hover.png', () => {
            setZoom(100);
            setRotateDeg(0);
          })}
          {tbButton('prev', '上一张', 46, 'see_back.png', 'see_back_hover.png', goPrev)}
          {tbButton('next', '下一张', 46, 'see_front.png', 'see_front_hover.png', goNext)}
          {tbButton('rotl', '逆时针旋转', 46, 'anticlockwise.png', 'anticlockwise.hover.png', () =>
            setRotateDeg((d) => d - 90)
          )}
          {tbButton('rotr', '顺时针旋转', 46, 'deasil.png', 'deasil.hover.png', () =>
            setRotateDeg((d) => d + 90)
          )}
          {tbButton('film', slideshow ? '停止幻灯片' : '幻灯片播放', 50, 'mffilm.png', 'mffilm_hover.png', () =>
            setSlideshow((v) => !v)
          )}
          {tbButton('edit', '用美图秀秀美化此图', 68, 'see_edit.png', 'see_edit_hover.png', () =>
            onOpenApp('meitu-xiuxiu', { photoUrl: cur.url, photoName: cur.name })
          )}
          {tbButton('exif', '图片信息 (EXIF)', 46, 'view_exif.png', 'view_exif_hover.png', () =>
            setShowExif((v) => !v)
          )}
          {tbButton('del', '移除当前照片', 46, 'see_delete.png', 'see_delete_hover.png', handleDelete)}
        </div>
      </div>

      {/* ==================== BOTTOM FILMSTRIP ==================== */}
      <div className="mtkk-filmstrip">
        {photos.map((ph, i) => (
          <div
            key={ph.id}
            className={`mtkk-thumb-item ${i === idx ? 'active' : ''}`}
            title={ph.name}
            onClick={() => {
              setIdx(i);
              setZoom(100);
              setRotateDeg(0);
            }}
          >
            <img src={ph.url} alt={ph.name} draggable={false} />
          </div>
        ))}
      </div>
    </div>
  );
};
