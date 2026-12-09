import React, { useRef, useState } from 'react';

interface MeituXiuXiuProps {
  initialPhotoUrl?: string;
  initialPhotoName?: string;
  onMinimize: () => void;
  onClose: () => void;
}

interface PlacedSticker {
  id: string;
  src: string;
  x: number; // %
  y: number; // %
  size: number;
}

interface PlacedText {
  id: string;
  text: string;
  color: string;
  x: number;
  y: number;
}

const DEMO_PHOTOS = [
  { id: 'd1', name: '示例图片_01.jpg', url: '/meitu/xiuxiu/demos/demo_1.jpg' },
  { id: 'd2', name: '示例图片_02.jpg', url: '/meitu/xiuxiu/demos/demo_2.jpg' },
  { id: 'd3', name: '示例图片_03.jpg', url: '/meitu/xiuxiu/demos/demo_3.jpg' },
  { id: 'd4', name: '唯美风景_04.jpg', url: '/meitu/xiuxiu/demos/demo_4.jpg' },
];

const OFFICIAL_STICKERS = [
  { id: 's1', label: 'Sweet 16', src: '/meitu/xiuxiu/stickers/st_feizhuliu_1.png' },
  { id: 's2', label: '非主流贴纸', src: '/meitu/xiuxiu/stickers/st_feizhuliu_2.png' },
  { id: 's3', label: '梦幻徽章', src: '/meitu/xiuxiu/stickers/st_feizhuliu_3.png' },
  { id: 's4', label: '个性涂鸦', src: '/meitu/xiuxiu/stickers/st_feizhuliu_4.png' },
  { id: 's5', label: '恶搞表情', src: '/meitu/xiuxiu/stickers/st_egao_5.png' },
  { id: 's6', label: '搞怪贴图', src: '/meitu/xiuxiu/stickers/st_egao_6.png' },
  { id: 's7', label: '酷炫徽章', src: '/meitu/xiuxiu/stickers/st_jieri_9.png' },
  { id: 's8', label: '节日彩饰', src: '/meitu/xiuxiu/stickers/st_jieri_10.png' },
];

const FILTERS_2010 = [
  { id: 'none', name: '原图', css: '' },
  { id: 'abao', name: '阿宝色', css: 'contrast(1.12) saturate(0.82) brightness(1.09) hue-rotate(-14deg) sepia(0.14)' },
  { id: 'studio', name: '影楼', css: 'brightness(1.08) contrast(1.08) saturate(1.22) sepia(0.08)' },
  { id: 'lomo', name: 'LOMO', css: 'contrast(1.32) saturate(1.38) brightness(0.95) sepia(0.16)' },
  { id: 'vintage', name: '复古流年', css: 'sepia(0.55) contrast(1.08) brightness(1.02)' },
  { id: 'pink', name: '粉嫩系', css: 'brightness(1.12) saturate(1.18) hue-rotate(-8deg)' },
  { id: 'gothic', name: '哥特风', css: 'contrast(1.35) saturate(0.62) brightness(0.88)' },
  { id: 'ice', name: '冰灵冷蓝', css: 'contrast(1.06) saturate(0.9) hue-rotate(18deg) brightness(1.06)' },
  { id: 'warm', name: '暖阳午后', css: 'sepia(0.28) saturate(1.3) brightness(1.08)' },
  { id: 'bw', name: '经典黑白', css: 'grayscale(1) contrast(1.18)' },
];

const FRAMES = [
  { id: 'none', name: '无边框', cls: '' },
  { id: 'polaroid', name: '拍立得相纸', cls: 'mtxx-frame-polaroid' },
  { id: 'film', name: '复古胶片框', cls: 'mtxx-frame-film' },
  { id: 'pink', name: '甜心粉红框', cls: 'mtxx-frame-pink' },
  { id: 'vignette', name: '非主流暗角', cls: 'mtxx-frame-vignette' },
];

type TabId = '美化' | '美容' | '饰品' | '文字' | '边框' | '拼图';

export const MeituXiuXiu: React.FC<MeituXiuXiuProps> = ({
  initialPhotoUrl,
  initialPhotoName,
  onMinimize,
  onClose,
}) => {
  const [skin, setSkin] = useState<'blue' | 'red'>('blue');
  const [tab, setTab] = useState<TabId>('美化');
  const [photoUrl, setPhotoUrl] = useState<string>(initialPhotoUrl || DEMO_PHOTOS[0].url);
  const [photoName, setPhotoName] = useState<string>(initialPhotoName || DEMO_PHOTOS[0].name);
  const [filterId, setFilterId] = useState('none');
  const [frameId, setFrameId] = useState('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [softFocus, setSoftFocus] = useState(0);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [texts, setTexts] = useState<PlacedText[]>([]);
  const [draftText, setDraftText] = useState('╮(╯▽╰)╭ 2010青春记忆');
  const [draftColor, setDraftColor] = useState('#ff4d94');
  const [collageMode, setCollageMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2200);
  };

  const activeFilter = FILTERS_2010.find((f) => f.id === filterId) || FILTERS_2010[0];
  const activeFrame = FRAMES.find((f) => f.id === frameId) || FRAMES[0];

  const computedFilterCss = compareOriginal
    ? 'none'
    : [
        activeFilter.css,
        brightness !== 100 ? `brightness(${brightness / 100})` : '',
        contrast !== 100 ? `contrast(${contrast / 100})` : '',
        saturation !== 100 ? `saturate(${saturation / 100})` : '',
        softFocus > 0 ? `blur(${softFocus * 0.25}px)` : '',
      ]
        .filter(Boolean)
        .join(' ') || 'none';

  const handleOpenLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhotoUrl(URL.createObjectURL(f));
    setPhotoName(f.name);
    setCollageMode(false);
    flash(`已打开图片：${f.name}`);
    e.target.value = '';
  };

  const resetAll = () => {
    setFilterId('none');
    setFrameId('none');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setSoftFocus(0);
    setRotateDeg(0);
    setFlipH(false);
    setStickers([]);
    setTexts([]);
    setCollageMode(false);
    flash('已还原至原图');
  };

  const applyOneClickBeauty = () => {
    setFilterId('pink');
    setBrightness(108);
    setContrast(104);
    setSaturation(108);
    setSoftFocus(1);
    flash('已应用「一键美颜」磨皮增白效果！');
  };

  const addSticker = (src: string) => {
    setStickers((prev) => [
      ...prev,
      {
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
        src,
        x: 24 + Math.floor(Math.random() * 48),
        y: 22 + Math.floor(Math.random() * 48),
        size: 76,
      },
    ]);
  };

  const addTextOverlay = () => {
    if (!draftText.trim()) return;
    setTexts((prev) => [
      ...prev,
      {
        id: `tx-${Date.now()}`,
        text: draftText.trim(),
        color: draftColor,
        x: 50,
        y: 82 - (prev.length % 3) * 14,
      },
    ]);
  };

  const handleExportPng = () => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 400;
      canvas.height = img.naturalHeight || 500;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.filter = computedFilterCss === 'none' ? 'none' : computedFilterCss;
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotateDeg * Math.PI) / 180);
      if (flipH) ctx.scale(-1, 1);
      ctx.drawImage(img, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
      ctx.restore();
      const link = document.createElement('a');
      link.download = `美图秀秀_${photoName.replace(/\.[^.]+$/, '')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      flash('图片已保存并导出为 PNG！');
    };
    img.src = photoUrl;
  };

  return (
    <div className={`mtxx-shell ${skin === 'red' ? 'skin-red' : ''}`}>
      <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleOpenLocal} />

      {/* ==================== HEADER ==================== */}
      <div className="mtxx-header">
        <div className="mtxx-topbar" data-window-drag="true">
          <div className="mtxx-brand">
            <img src="/icons/apps2010/meituxiuxiu.png" alt="" style={{ width: 18, height: 18 }} />
            <span>美图秀秀</span>
            <span style={{ fontWeight: 400, fontSize: 11, opacity: 0.85 }}>2010 经典版 - {photoName}</span>
          </div>

          <div className="mtxx-top-actions">
            <button type="button" className="mtxx-top-pill" onClick={() => fileInputRef.current?.click()}>
              打开图片
            </button>
            <button type="button" className="mtxx-top-pill save" onClick={handleExportPng}>
              保存与分享
            </button>
            <button
              type="button"
              className="mtxx-top-pill"
              onClick={() => setSkin((s) => (s === 'blue' ? 'red' : 'blue'))}
              title="切换经典蓝/炫酷红皮肤"
            >
              换肤
            </button>
            <button type="button" className="mtxx-sysbtn mtxx-sys-min" title="最小化" onClick={onMinimize} />
            <button type="button" className="mtxx-sysbtn mtxx-sys-close" title="关闭" onClick={onClose} />
          </div>
        </div>

        <div className="mtxx-tabs">
          {(['美化', '美容', '饰品', '文字', '边框', '拼图'] as TabId[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`mtxx-tab ${tab === t ? 'active' : ''}`}
              onClick={() => {
                setTab(t);
                if (t === '拼图') setCollageMode(true);
                else setCollageMode(false);
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* ==================== 3-COLUMN WORKSPACE ==================== */}
      <div className="mtxx-workspace">
        {/* Left Tools */}
        <div className="mtxx-left-tools">
          {tab === '美化' && (
            <>
              <div className="mtxx-tool-group-title">基础调整</div>
              <div className="mtxx-slider-row">
                <span>亮度：{brightness}%</span>
                <input type="range" min={50} max={150} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} />
              </div>
              <div className="mtxx-slider-row">
                <span>对比度：{contrast}%</span>
                <input type="range" min={50} max={160} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
              </div>
              <div className="mtxx-slider-row">
                <span>色彩饱和度：{saturation}%</span>
                <input type="range" min={0} max={200} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} />
              </div>
              <div className="mtxx-tool-group-title">旋转与翻转</div>
              <button type="button" className="mtxx-tool-btn" onClick={() => setRotateDeg((d) => (d + 90) % 360)}>
                顺时针旋转 90°
              </button>
              <button type="button" className="mtxx-tool-btn" onClick={() => setFlipH((v) => !v)}>
                水平镜像翻转
              </button>
              <div className="mtxx-tool-group-title">官方示例图</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                {DEMO_PHOTOS.map((d) => (
                  <img
                    key={d.id}
                    src={d.url}
                    alt={d.name}
                    title={d.name}
                    onClick={() => {
                      setPhotoUrl(d.url);
                      setPhotoName(d.name);
                      setCollageMode(false);
                    }}
                    style={{
                      width: '100%',
                      height: 44,
                      objectFit: 'cover',
                      borderRadius: 2,
                      cursor: 'var(--w7-cur-pointer)',
                      border: photoUrl === d.url ? '2px solid #1d73c4' : '1px solid #c5d2df',
                    }}
                  />
                ))}
              </div>
            </>
          )}

          {tab === '美容' && (
            <>
              <div className="mtxx-tool-group-title">人像美容神器</div>
              <button type="button" className="mtxx-tool-btn active" onClick={applyOneClickBeauty}>
                一键美颜 (推荐)
              </button>
              <div className="mtxx-slider-row">
                <span>磨皮柔焦：{softFocus}</span>
                <input type="range" min={0} max={6} value={softFocus} onChange={(e) => setSoftFocus(Number(e.target.value))} />
              </div>
              <button type="button" className="mtxx-tool-btn" onClick={() => { setBrightness(114); setSoftFocus(2); flash('已应用皮肤美白效果'); }}>
                一键美白提亮
              </button>
              <button type="button" className="mtxx-tool-btn" onClick={() => { setFilterId('pink'); setSaturation(118); flash('已添加甜美粉嫩腮红'); }}>
                自然红润腮红
              </button>
              <button type="button" className="mtxx-tool-btn" onClick={resetAll}>
                撤销全部美容
              </button>
            </>
          )}

          {tab === '饰品' && (
            <>
              <div className="mtxx-tool-group-title">官方非主流/恶搞贴纸</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {OFFICIAL_STICKERS.map((st) => (
                  <div
                    key={st.id}
                    onClick={() => addSticker(st.src)}
                    title={`点击添加到照片：${st.label}`}
                    style={{
                      background: '#fff',
                      border: '1px solid #cfdbe6',
                      borderRadius: 3,
                      padding: 4,
                      textAlign: 'center',
                      cursor: 'var(--w7-cur-pointer)',
                    }}
                  >
                    <img src={st.src} alt={st.label} style={{ width: 48, height: 48, objectFit: 'contain', display: 'block', margin: '0 auto' }} />
                    <div style={{ fontSize: 10, color: '#556', marginTop: 2 }}>{st.label}</div>
                  </div>
                ))}
              </div>
              {stickers.length > 0 && (
                <button type="button" className="mtxx-tool-btn" onClick={() => setStickers([])}>
                  清空全部贴纸
                </button>
              )}
            </>
          )}

          {tab === '文字' && (
            <>
              <div className="mtxx-tool-group-title">添加个性文字</div>
              <textarea
                rows={3}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                style={{ width: '100%', fontSize: 12, padding: 5, border: '1px solid #b9cadb', borderRadius: 3, resize: 'none', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                {['#ff4d94', '#ffffff', '#ffd93b', '#38d0ff', '#7cff4f'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDraftColor(c)}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      border: draftColor === c ? '2px solid #222' : '1px solid #999',
                      background: c,
                      cursor: 'var(--w7-cur-pointer)',
                    }}
                  />
                ))}
              </div>
              <button type="button" className="mtxx-tool-btn active" onClick={addTextOverlay}>
                添加到照片上
              </button>
              {texts.length > 0 && (
                <button type="button" className="mtxx-tool-btn" onClick={() => setTexts([])}>
                  清空文字
                </button>
              )}
            </>
          )}

          {tab === '边框' && (
            <>
              <div className="mtxx-tool-group-title">经典炫彩边框</div>
              {FRAMES.map((fr) => (
                <button
                  key={fr.id}
                  type="button"
                  className={`mtxx-tool-btn ${frameId === fr.id ? 'active' : ''}`}
                  onClick={() => setFrameId(fr.id)}
                >
                  {fr.name}
                </button>
              ))}
            </>
          )}

          {tab === '拼图' && (
            <>
              <div className="mtxx-tool-group-title">模板拼图</div>
              <button type="button" className={`mtxx-tool-btn ${collageMode ? 'active' : ''}`} onClick={() => setCollageMode(true)}>
                经典四宫格拼图
              </button>
              <button type="button" className={`mtxx-tool-btn ${!collageMode ? 'active' : ''}`} onClick={() => setCollageMode(false)}>
                返回单图编辑
              </button>
            </>
          )}
        </div>

        {/* Center Canvas Stage */}
        <div className="mtxx-stage-wrap">
          <div className="mtxx-stage-canvas-area">
            {collageMode ? (
              <div
                style={{
                  width: 390,
                  height: 390,
                  background: '#ffffff',
                  padding: 8,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gridTemplateRows: '1fr 1fr',
                  gap: 6,
                  boxShadow: '0 8px 26px rgba(0,0,0,0.55)',
                }}
              >
                {DEMO_PHOTOS.map((d) => (
                  <img
                    key={d.id}
                    src={d.url}
                    alt={d.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', filter: computedFilterCss }}
                  />
                ))}
              </div>
            ) : (
              <div
                className={`mtxx-photo-box ${activeFrame.cls}`}
                style={{ transform: `scale(${zoom / 100})` }}
              >
                <img
                  src={photoUrl}
                  alt={photoName}
                  draggable={false}
                  style={{
                    maxWidth: 420,
                    maxHeight: 380,
                    display: 'block',
                    filter: computedFilterCss,
                    transform: `rotate(${rotateDeg}deg) scaleX(${flipH ? -1 : 1})`,
                    transition: 'transform 0.2s ease',
                  }}
                />

                {/* Placed Stickers (click to remove) */}
                {!compareOriginal &&
                  stickers.map((st) => (
                    <img
                      key={st.id}
                      src={st.src}
                      alt=""
                      title="双击移除贴纸"
                      onDoubleClick={() => setStickers((p) => p.filter((x) => x.id !== st.id))}
                      style={{
                        position: 'absolute',
                        left: `${st.x}%`,
                        top: `${st.y}%`,
                        width: st.size,
                        transform: 'translate(-50%, -50%)',
                        cursor: 'var(--w7-cur-pointer)',
                      }}
                    />
                  ))}

                {/* Placed Texts */}
                {!compareOriginal &&
                  texts.map((tx) => (
                    <div
                      key={tx.id}
                      title="双击移除文字"
                      onDoubleClick={() => setTexts((p) => p.filter((x) => x.id !== tx.id))}
                      style={{
                        position: 'absolute',
                        left: `${tx.x}%`,
                        top: `${tx.y}%`,
                        transform: 'translate(-50%, -50%)',
                        color: tx.color,
                        fontSize: 20,
                        fontWeight: 900,
                        whiteSpace: 'nowrap',
                        textShadow: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 5px rgba(0,0,0,0.8)',
                        cursor: 'var(--w7-cur-pointer)',
                      }}
                    >
                      {tx.text}
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Bottom Stage Bar */}
          <div className="mtxx-stage-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="mtxx-mini-btn"
                onMouseDown={() => setCompareOriginal(true)}
                onMouseUp={() => setCompareOriginal(false)}
                onMouseLeave={() => setCompareOriginal(false)}
              >
                按住对比原图
              </button>
              <button type="button" className="mtxx-mini-btn" onClick={resetAll}>
                还原原图
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" className="mtxx-mini-btn" onClick={() => setZoom((z) => Math.max(50, z - 15))}>
                -
              </button>
              <span>{zoom}%</span>
              <button type="button" className="mtxx-mini-btn" onClick={() => setZoom((z) => Math.min(180, z + 15))}>
                +
              </button>
            </div>
          </div>
        </div>

        {/* Right Classic Filter Presets */}
        <div className="mtxx-right-filters">
          <div className="mtxx-tool-group-title" style={{ marginTop: 0 }}>
            2010 热门特效滤镜
          </div>
          <div className="mtxx-filter-grid">
            {FILTERS_2010.map((fl) => (
              <div
                key={fl.id}
                className={`mtxx-filter-card ${filterId === fl.id ? 'active' : ''}`}
                onClick={() => setFilterId(fl.id)}
              >
                <img
                  src={photoUrl}
                  alt={fl.name}
                  className="mtxx-filter-thumb"
                  style={{ filter: fl.css || 'none' }}
                />
                <div>{fl.name}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {toast && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 42,
            transform: 'translateX(-50%)',
            background: 'rgba(20, 26, 36, 0.9)',
            color: '#fff',
            padding: '5px 14px',
            borderRadius: 12,
            fontSize: 11,
            zIndex: 30,
            pointerEvents: 'none',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
};
