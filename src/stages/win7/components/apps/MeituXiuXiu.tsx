import React, { useMemo, useRef, useState } from 'react';
import { AppId } from '../../types/os';

interface MeituXiuXiuProps {
  initialPhotoUrl?: string;
  initialPhotoName?: string;
  initialTab?: string;
  initialBrightness?: number;
  onSetWallpaper?: (url: string) => void;
  onOpenApp?: (appId: AppId, payload?: Record<string, any>) => void;
  onMinimize: () => void;
  onClose: () => void;
}

type MainTab = '欢迎页' | '美化' | '美容' | '饰品' | '文字' | '边框' | '场景' | '拼图';
type BeautifyLeftTab = '基础' | '高级' | '调色';
type EffectCategory = '热门' | '基础' | 'LOMO' | '影楼' | '时尚' | '艺术' | '渐变';

interface PlacedSticker {
  id: string;
  src: string;
  x: number;
  y: number;
  size: number;
}

interface PlacedText {
  id: string;
  text: string;
  color: string;
  fontSize: number;
  x: number;
  y: number;
}

interface EditSnapshot {
  filterId: string;
  brightness: number;
  contrast: number;
  saturation: number;
  sharpness: number;
  hue: number;
  softFocus: number;
  rotateDeg: number;
  flipH: boolean;
  frameId: string;
  sceneId: string;
}

const DEMO_PHOTOS = [
  { id: 'd1', name: '示例图片_01.jpg', dim: '332 × 500', url: '/meitu/xiuxiu/demos/demo_1.jpg' },
  { id: 'd2', name: '示例图片_02.jpg', dim: '450 × 600', url: '/meitu/xiuxiu/demos/demo_2.jpg' },
  { id: 'd3', name: '示例图片_03.jpg', dim: '500 × 375', url: '/meitu/xiuxiu/demos/demo_3.jpg' },
  { id: 'd4', name: '秋日街景_crop.jpg', dim: '640 × 480', url: '/meitu/xiuxiu/demos/demo_4.jpg' },
];

const OFFICIAL_STICKERS = [
  { id: 's1', cat: '可爱心', label: 'Sweet 16', src: '/meitu/xiuxiu/stickers/st_feizhuliu_1.png' },
  { id: 's2', cat: '可爱心', label: '非主流贴纸', src: '/meitu/xiuxiu/stickers/st_feizhuliu_2.png' },
  { id: 's3', cat: '炫彩水印', label: '梦幻徽章', src: '/meitu/xiuxiu/stickers/st_feizhuliu_3.png' },
  { id: 's4', cat: '炫彩水印', label: '个性涂鸦', src: '/meitu/xiuxiu/stickers/st_feizhuliu_4.png' },
  { id: 's5', cat: '卡通形象', label: '恶搞表情', src: '/meitu/xiuxiu/stickers/st_egao_5.png' },
  { id: 's6', cat: '卡通形象', label: '搞怪贴图', src: '/meitu/xiuxiu/stickers/st_egao_6.png' },
  { id: 's7', cat: '会话气泡', label: '心情印章', src: '/meitu/xiuxiu/stickers/st_egao_7.png' },
  { id: 's8', cat: '配饰', label: '俏皮配饰', src: '/meitu/xiuxiu/stickers/st_egao_8.png' },
  { id: 's9', cat: '缤纷节日', label: '节日徽章', src: '/meitu/xiuxiu/stickers/st_jieri_9.png' },
  { id: 's10', cat: '缤纷节日', label: '彩饰贴纸', src: '/meitu/xiuxiu/stickers/st_jieri_10.png' },
];

interface EffectDef {
  id: string;
  cat: EffectCategory;
  name: string;
  css: string;
}

const EFFECTS_LIST: EffectDef[] = [
  { id: 'none', cat: '热门', name: '原图', css: '' },
  { id: 'abao', cat: '热门', name: '阿宝色', css: 'contrast(1.12) saturate(0.84) brightness(1.09) hue-rotate(-14deg) sepia(0.14)' },
  { id: 'yinglou', cat: '热门', name: '影楼风格', css: 'brightness(1.09) contrast(1.08) saturate(1.22) sepia(0.08)' },
  { id: 'lomo1', cat: '热门', name: '经典LOMO', css: 'contrast(1.32) saturate(1.38) brightness(0.95) sepia(0.16)' },
  { id: 'fugu', cat: '热门', name: '复古流年', css: 'sepia(0.54) contrast(1.08) brightness(1.02)' },
  { id: 'fennen', cat: '热门', name: '粉嫩系', css: 'brightness(1.13) saturate(1.18) hue-rotate(-8deg)' },
  { id: 'rxi', cat: '热门', name: '日系甜美', css: 'brightness(1.12) contrast(0.94) saturate(0.92) sepia(0.08)' },
  { id: 'heibai', cat: '热门', name: '经典黑白', css: 'grayscale(1) contrast(1.18)' },

  { id: 'b_clear', cat: '基础', name: '自动曝光', css: 'brightness(1.08) contrast(1.14) saturate(1.08)' },
  { id: 'b_soft', cat: '基础', name: '柔光镜', css: 'brightness(1.1) contrast(0.96) saturate(1.06)' },
  { id: 'b_warm', cat: '基础', name: '暖色调', css: 'sepia(0.24) saturate(1.28) brightness(1.06)' },
  { id: 'b_cool', cat: '基础', name: '冷色调', css: 'contrast(1.06) saturate(0.92) hue-rotate(16deg) brightness(1.04)' },

  { id: 'l_dianying', cat: 'LOMO', name: '电影胶片', css: 'contrast(1.26) saturate(1.2) sepia(0.22) brightness(0.96)' },
  { id: 'l_heijiao', cat: 'LOMO', name: '哥特风', css: 'contrast(1.38) saturate(0.6) brightness(0.88)' },
  { id: 'l_huaijiu', cat: 'LOMO', name: '老照片', css: 'sepia(0.75) contrast(1.15) brightness(0.94)' },
  { id: 'l_qingse', cat: 'LOMO', name: '青涩记忆', css: 'contrast(1.14) hue-rotate(24deg) saturate(0.88) brightness(1.03)' },

  { id: 's_ziran', cat: '影楼', name: '自然亮白', css: 'brightness(1.12) contrast(1.04) saturate(1.06)' },
  { id: 's_langman', cat: '影楼', name: '浪漫紫罗兰', css: 'brightness(1.06) saturate(1.16) hue-rotate(-24deg)' },
  { id: 's_hanguo', cat: '影楼', name: '韩系阿宝', css: 'brightness(1.1) contrast(1.08) saturate(0.86) sepia(0.12)' },
  { id: 's_weimei', cat: '影楼', name: '唯美暖阳', css: 'brightness(1.09) sepia(0.28) saturate(1.24)' },

  { id: 'f_bingling', cat: '时尚', name: '冰灵冷蓝', css: 'contrast(1.08) saturate(0.9) hue-rotate(20deg) brightness(1.07)' },
  { id: 'f_chengguang', cat: '时尚', name: '晨光微露', css: 'brightness(1.14) sepia(0.18) contrast(1.05)' },
  { id: 'f_hongchun', cat: '时尚', name: '艳丽浓郁', css: 'contrast(1.18) saturate(1.52)' },
  { id: 'f_danya', cat: '时尚', name: '淡雅脱俗', css: 'brightness(1.07) saturate(0.72) contrast(0.98)' },

  { id: 'a_sumiao', cat: '艺术', name: '素描手绘', css: 'grayscale(1) contrast(1.75) brightness(1.18)' },
  { id: 'a_youhua', cat: '艺术', name: '油画质感', css: 'contrast(1.36) saturate(1.48) brightness(1.02)' },
  { id: 'a_fandiao', cat: '艺术', name: '底片反色', css: 'invert(0.88) contrast(1.1)' },
  { id: 'a_fudiao', cat: '艺术', name: '复古浮雕', css: 'grayscale(0.7) contrast(1.55) sepia(0.25)' },

  { id: 'g_sunset', cat: '渐变', name: '落日渐变', css: 'sepia(0.38) saturate(1.42) contrast(1.08)' },
  { id: 'g_ocean', cat: '渐变', name: '海风蓝调', css: 'hue-rotate(14deg) saturate(1.18) brightness(1.05)' },
  { id: 'g_sakura', cat: '渐变', name: '樱花粉韵', css: 'hue-rotate(-16deg) brightness(1.1) saturate(1.22)' },
  { id: 'g_forest', cat: '渐变', name: '森林微风', css: 'hue-rotate(30deg) saturate(1.12) contrast(1.06)' },
];

const FRAMES = [
  { id: 'none', cat: '简单边框', name: '无边框', cls: '' },
  { id: 'polaroid', cat: '简单边框', name: '拍立得白边', cls: 'xx3-frame-polaroid' },
  { id: 'simple-blue', cat: '简单边框', name: '经典蓝边', cls: 'xx3-frame-blue' },
  { id: 'film', cat: '轻松边框', name: '复古胶片', cls: 'xx3-frame-film' },
  { id: 'pink', cat: '炫彩边框', name: '粉红甜心', cls: 'xx3-frame-pink' },
  { id: 'vignette', cat: '撕边边框', name: '怀旧暗角', cls: 'xx3-frame-vignette' },
];

const SCENES = [
  { id: 'none', name: '原始场景' },
  { id: 'magazine', name: '时尚杂志封面' },
  { id: 'billboard', name: '时代广场大屏' },
  { id: 'stamp', name: '复古纪念邮票' },
  { id: 'notebook', name: '青春手账本' },
];

const MEIRONG_TOOLS = [
  { key: 'znmr', label: '智能美容', h: 39, action: { brightness: 108, contrast: 104, softFocus: 1.0, saturation: 106 } },
  { key: 'mp', label: '磨皮', h: 50, action: { softFocus: 1.3, brightness: 105 } },
  { key: 'pfmb', label: '皮肤美白', h: 50, action: { brightness: 114, contrast: 102, saturation: 96 } },
  { key: 'qdqb', label: '祛痘祛斑', h: 50, action: { softFocus: 0.8, contrast: 104 } },
  { key: 'slss', label: '瘦脸瘦身', h: 50, action: { contrast: 105 } },
  { key: 'xchyq', label: '消除黑眼圈', h: 50, action: { brightness: 109 } },
  { key: 'yjfd', label: '眼睛放大', h: 50, action: { contrast: 108, sharpness: 25 } },
  { key: 'yjbs', label: '眼睛变色', h: 50, action: { saturation: 116 } },
  { key: 'xchy', label: '消除红眼', h: 50, action: { saturation: 95 } },
  { key: 'jmg', label: '睫毛膏', h: 50, action: { contrast: 112 } },
  { key: 'shb', label: '腮红笔', h: 50, action: { saturation: 118, brightness: 104 } },
  { key: 'cc', label: '唇彩', h: 50, action: { saturation: 124 } },
  { key: 'rf', label: '染发', h: 50, action: { hue: 12, saturation: 115 } },
];

const PEN_TOOLS = [
  { key: 'tuya', label: '涂鸦笔', icon: 'ico_pen_tuya.png' },
  { key: 'xcb', label: '消除笔', icon: 'ico_pen_xcb.png' },
  { key: 'ktb', label: '抠图笔', icon: 'ico_pen_ktb.png' },
  { key: 'jbmsk', label: '局部马赛克', icon: 'ico_pen_jbmsk.png' },
  { key: 'jbcs', label: '局部彩色笔', icon: 'ico_pen_jbcs.png' },
  { key: 'jbbs', label: '局部变色笔', icon: 'ico_pen_jbbs.png' },
  { key: 'bjxh', label: '背景虚化', icon: 'ico_pen_bjxh.png' },
  { key: 'magic', label: '魔幻笔', icon: 'ico_pen_magic.png' },
];

const WELCOME_APPS_P1 = [
  { name: 'MM请进，男生勿点', img: 'icon/514966aa8a928570.png' },
  { name: '百变大美妞', img: 'icon/51aeb07187fa5697.jpg' },
  { name: '夜用型自拍神器', img: 'icon/51d0ea33b1f01634.jpg' },
  { name: '萌萌小怪兽', img: 'icon/518c5f09886c8509.png' },
  { name: '美图秀秀网页版', img: 'icon/4fded9da5661d989.png' },
  { name: '美颜相机安卓版', img: 'icon/51c29a91c42b3104.png' },
  { name: '美图GIF', img: 'icon/4fdee87f7f591459.png' },
  { name: '美图秀秀iPad版', img: 'icon/515502adadf09694.png' },
];

const WELCOME_APPS_P2 = [
  { name: '美图看看Android版', img: 'icon/5049cd3f9b2a7235.png' },
  { name: '口袋购物', img: 'icon/5100d36d473b8518.png' },
];

export const MeituXiuXiu: React.FC<MeituXiuXiuProps> = ({
  initialPhotoUrl,
  initialPhotoName,
  initialTab,
  initialBrightness,
  onSetWallpaper,
  onOpenApp,
  onMinimize,
  onClose,
}) => {
  const startTab: MainTab =
    initialTab && ['欢迎页', '美化', '美容', '饰品', '文字', '边框', '场景', '拼图'].includes(initialTab)
      ? (initialTab as MainTab)
      : initialPhotoUrl
        ? '美化'
        : '欢迎页';

  const [skin, setSkin] = useState<'blue' | 'red'>('blue');
  const [tab, setTab] = useState<MainTab>(startTab);
  const [welcomeSubTab, setWelcomeSubTab] = useState<1 | 2 | 3>(1);
  const [welcomeSideOpen, setWelcomeSideOpen] = useState(true);
  const [welcomeSideTab, setWelcomeSideTab] = useState<'function' | 'apps'>('apps');
  const [welcomeAppPage, setWelcomeAppPage] = useState<1 | 2>(1);

  const [beautifyLeftTab, setBeautifyLeftTab] = useState<BeautifyLeftTab>('基础');
  const [effectCat, setEffectCat] = useState<EffectCategory>('热门');
  const [stickerCat, setStickerCat] = useState<string>('全部');
  const [borderCat, setBorderCat] = useState<string>('全部');
  const [puzzleMode, setPuzzleMode] = useState<'zypt' | 'mbpt' | 'hbpt' | 'tppj'>('zypt');
  const [activePen, setActivePen] = useState<string | null>(null);

  const [photoUrl, setPhotoUrl] = useState<string>(initialPhotoUrl || DEMO_PHOTOS[0].url);
  const [photoName, setPhotoName] = useState<string>(initialPhotoName || DEMO_PHOTOS[0].name);
  const [filterId, setFilterId] = useState('none');
  const [frameId, setFrameId] = useState('none');
  const [sceneId, setSceneId] = useState('none');
  const [brightness, setBrightness] = useState(initialBrightness ?? 100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [sharpness, setSharpness] = useState(0);
  const [hue, setHue] = useState(0);
  const [softFocus, setSoftFocus] = useState(0);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [showExifTip, setShowExifTip] = useState(false);

  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [texts, setTexts] = useState<PlacedText[]>([]);
  const [draftText, setDraftText] = useState('╮(╯▽╰)╭ 2010青春记忆');
  const [draftColor, setDraftColor] = useState('#ff4d94');
  const [draftFontSize, setDraftFontSize] = useState(22);

  const [history, setHistory] = useState<EditSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditSnapshot[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const S = `/meitu/xiuxiu/skins/${skin}`;
  const W = '/meitu/xiuxiu/welcome';

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 2200);
  };

  const currentSnap = (): EditSnapshot => ({
    filterId,
    brightness,
    contrast,
    saturation,
    sharpness,
    hue,
    softFocus,
    rotateDeg,
    flipH,
    frameId,
    sceneId,
  });

  const applySnap = (snap: EditSnapshot) => {
    setFilterId(snap.filterId);
    setBrightness(snap.brightness);
    setContrast(snap.contrast);
    setSaturation(snap.saturation);
    setSharpness(snap.sharpness);
    setHue(snap.hue);
    setSoftFocus(snap.softFocus);
    setRotateDeg(snap.rotateDeg);
    setFlipH(snap.flipH);
    setFrameId(snap.frameId);
    setSceneId(snap.sceneId);
  };

  const pushHistory = () => {
    setHistory((h) => [...h.slice(-19), currentSnap()]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [...r, currentSnap()]);
    setHistory((h) => h.slice(0, -1));
    applySnap(prev);
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((h) => [...h, currentSnap()]);
    setRedoStack((r) => r.slice(0, -1));
    applySnap(next);
  };

  const resetAllEdits = () => {
    pushHistory();
    setFilterId('none');
    setFrameId('none');
    setSceneId('none');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setSharpness(0);
    setHue(0);
    setSoftFocus(0);
    setRotateDeg(0);
    setFlipH(false);
    setZoom(100);
    setStickers([]);
    setTexts([]);
    flash('已还原为原图');
  };

  const activeEffect = useMemo(
    () => EFFECTS_LIST.find((f) => f.id === filterId) || EFFECTS_LIST[0],
    [filterId]
  );

  const computedFilter = useMemo(() => {
    if (compareOriginal) return 'none';
    const parts: string[] = [];
    if (activeEffect.css) parts.push(activeEffect.css);
    if (brightness !== 100) parts.push(`brightness(${brightness / 100})`);
    if (contrast !== 100 || sharpness > 0) {
      parts.push(`contrast(${(contrast + sharpness * 0.4) / 100})`);
    }
    if (saturation !== 100) parts.push(`saturate(${saturation / 100})`);
    if (hue !== 0) parts.push(`hue-rotate(${hue}deg)`);
    if (softFocus > 0) parts.push(`blur(${(softFocus * 0.5).toFixed(2)}px)`);
    return parts.join(' ') || 'none';
  }, [compareOriginal, activeEffect.css, brightness, contrast, sharpness, saturation, hue, softFocus]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUrl(URL.createObjectURL(file));
    setPhotoName(file.name);
    setTab('美化');
    resetAllEdits();
    flash(`已打开图片：${file.name}`);
  };

  const handleSaveExport = () => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const rad = ((rotateDeg % 360) * Math.PI) / 180;
      const swap = Math.abs(rotateDeg) % 180 === 90;
      canvas.width = swap ? img.naturalHeight : img.naturalWidth;
      canvas.height = swap ? img.naturalWidth : img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.filter = computedFilter;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      if (flipH) ctx.scale(-1, 1);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();
      texts.forEach((t) => {
        ctx.save();
        ctx.font = `bold ${Math.round((t.fontSize / 400) * canvas.width)}px "Microsoft YaHei", SimSun, sans-serif`;
        ctx.fillStyle = t.color;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 4;
        ctx.fillText(t.text, (t.x / 100) * canvas.width, (t.y / 100) * canvas.height);
        ctx.restore();
      });
      try {
        const a = document.createElement('a');
        a.download = `美图秀秀_${photoName.replace(/\.[^.]+$/, '')}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
        flash('已成功保存为 PNG 图片');
      } catch {
        flash('已保存效果图（演示模式）');
      }
    };
    img.onerror = () => flash('已保存效果图（演示模式）');
    img.src = photoUrl;
  };

  const startDragOverlay = (
    e: React.MouseEvent,
    kind: 'sticker' | 'text',
    id: string
  ) => {
    e.stopPropagation();
    const box = (e.currentTarget.parentElement as HTMLElement)?.getBoundingClientRect();
    if (!box) return;
    const onMove = (ev: MouseEvent) => {
      const nx = Math.max(6, Math.min(94, ((ev.clientX - box.left) / box.width) * 100));
      const ny = Math.max(6, Math.min(94, ((ev.clientY - box.top) / box.height) * 100));
      if (kind === 'sticker') {
        setStickers((prev) => prev.map((s) => (s.id === id ? { ...s, x: nx, y: ny } : s)));
      } else {
        setTexts((prev) => prev.map((t) => (t.id === id ? { ...t, x: nx, y: ny } : t)));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const catEffects = useMemo(
    () => EFFECTS_LIST.filter((e) => e.cat === effectCat),
    [effectCat]
  );

  const visibleStickers = useMemo(
    () =>
      stickerCat === '全部'
        ? OFFICIAL_STICKERS
        : OFFICIAL_STICKERS.filter((s) => s.cat === stickerCat),
    [stickerCat]
  );

  const visibleFrames = useMemo(
    () =>
      borderCat === '全部'
        ? FRAMES
        : FRAMES.filter((f) => f.id === 'none' || f.cat === borderCat),
    [borderCat]
  );

  const activeFrameCls = FRAMES.find((f) => f.id === frameId)?.cls || '';

  return (
    <div
      className={`xx3-window xx3-skin-${skin}`}
      style={
        {
          '--xx-skin': `url("${S}/skin_frame_topviewmiddle.png")`,
        } as React.CSSProperties
      }
    >
      {/* Official 3px outer frame borders (skin_frame_left/right/bottom.png) */}
      <div className="xx3-border-l" style={{ backgroundImage: `url(${S}/skin_frame_left.png)` }} />
      <div className="xx3-border-r" style={{ backgroundImage: `url(${S}/skin_frame_right.png)` }} />
      <div className="xx3-border-b" style={{ backgroundImage: `url(${S}/skin_frame_bottom.png)` }} />

      {/* ==================== TOPVIEW.dat (1024x59 Official Header Chrome) ==================== */}
      <header className="xx3-topview" data-window-drag="true">
        <div
          className="xx3-topbg-l"
          style={{ backgroundImage: `url(${S}/skin_frame_topviewleft.png)` }}
        />
        <div
          className="xx3-topbg-m"
          style={{ backgroundImage: `url(${S}/skin_frame_topviewmiddle.png)` }}
        />
        <div
          className="xx3-topbg-r"
          style={{ backgroundImage: `url(${S}/skin_frame_topviewright.png)` }}
        />

        {/* Row 1 (y=2..24): Logo + Version Image + Right Login/Skin/Menu/SysBtns */}
        <div className="xx3-top-row1">
          <div className="xx3-brand">
            <img src={`${S}/ico_topview_logo.png`} alt="" width={16} height={16} draggable={false} />
            <img src={`${S}/skin_version_simple.png`} alt="美图秀秀 3.9.6" width={100} height={16} draggable={false} />
          </div>

          <div className="xx3-top-utils" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="xx3-util-btn"
              title="切换官方皮肤（经典蓝 / 炫酷粉）"
              onClick={() => {
                const next = skin === 'blue' ? 'red' : 'blue';
                setSkin(next);
                flash(`已切换官方皮肤：${next === 'blue' ? '经典蓝' : '炫酷粉红'}`);
              }}
            >
              <img src={`${S}/ico_fore_mthb.png`} alt="" width={16} height={16} draggable={false} />
              <span>{skin === 'blue' ? '换粉肤' : '换蓝肤'}</span>
            </button>
            <button
              type="button"
              className="xx3-util-icon"
              title="通过QQ号码登录"
              onClick={() => flash('已关联当前 QQ 帐号（周明）')}
            >
              <img src={`${S}/ico_fore_qq.png`} alt="" width={16} height={16} draggable={false} />
            </button>
            <button
              type="button"
              className="xx3-util-icon"
              title="通过新浪微博帐号登录"
              onClick={() => flash('新浪微博授权需要联网')}
            >
              <img src={`${S}/ico_fore_sina.png`} alt="" width={16} height={16} draggable={false} />
            </button>
            <img src={`${S}/bg_topview_dotted.png`} alt="" width={3} height={14} draggable={false} />
            <button
              type="button"
              className="xx3-util-icon"
              title="提意见"
              onClick={() => flash('感谢您使用美图秀秀 3.9.6')}
            >
              <img src={`${S}/ico_fore_suggestion.png`} alt="" width={16} height={16} draggable={false} />
            </button>
            <button
              type="button"
              className="xx3-util-icon"
              title="菜单"
              onClick={() => setTab('欢迎页')}
            >
              <img src={`${S}/ico_fore_menu.png`} alt="" width={16} height={16} draggable={false} />
            </button>
            <img src={`${S}/bg_topview_dotted.png`} alt="" width={3} height={14} draggable={false} />
            <button
              type="button"
              className="xx3-sys-btn xx3-sys-min"
              title="最小化"
              onClick={onMinimize}
            />
            <button
              type="button"
              className="xx3-sys-btn xx3-sys-max"
              title="还原"
              onClick={() => setZoom(100)}
            />
            <button
              type="button"
              className="xx3-sys-btn xx3-sys-close"
              title="关闭"
              onClick={onClose}
            />
          </div>
        </div>

        {/* Row 2 (y=30..59): Exact TOPVIEW.dat Tabs + 打开 / 新建 / 保存与分享 */}
        <div className="xx3-top-row2">
          <div className="xx3-tabs" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`xx3-tab xx3-tab-home ${tab === '欢迎页' ? 'active' : ''}`}
              title="欢迎首页"
              onClick={() => setTab('欢迎页')}
            >
              <img src={`${S}/ico_fore_homepage.png`} alt="首页" width={16} height={16} draggable={false} />
            </button>
            {(['美化', '美容', '饰品', '文字', '边框', '场景', '拼图'] as MainTab[]).map((t) => (
              <button
                key={t}
                type="button"
                data-director-id="xiuxiu.tab"
                data-director-subid={`xiuxiu.tab:${t}`}
                className={`xx3-tab ${tab === t ? 'active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
            <button
              type="button"
              className="xx3-tab xx3-tab-more"
              onClick={() => {
                if (onOpenApp) onOpenApp('meitu-kankan');
                else flash('更多功能：美图看看 / 美图拍拍 / 闪图制作');
              }}
            >
              <span>更多功能</span>
              <img src={`${S}/ico_tab_more.png`} alt="" width={10} height={10} draggable={false} />
            </button>
          </div>

          <div className="xx3-top-actions" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="xx3-top-btn"
              title="打开一张图"
              onClick={() => fileInputRef.current?.click()}
            >
              <img src={`${S}/ico_fore_open.png`} alt="" width={16} height={16} draggable={false} />
              <span>打开</span>
            </button>
            <button
              type="button"
              className="xx3-top-btn"
              title="新建画布"
              onClick={() => {
                setPhotoUrl(DEMO_PHOTOS[(DEMO_PHOTOS.findIndex((d) => d.url === photoUrl) + 1) % DEMO_PHOTOS.length].url);
                setTab('美化');
                flash('已切换示例图片画布');
              }}
            >
              <img src={`${S}/ico_fore_new.png`} alt="" width={16} height={16} draggable={false} />
              <span>新建</span>
            </button>
            <img src={`${S}/bg_topview_virtualdotted.png`} alt="" width={5} height={14} draggable={false} />
            <button
              type="button"
              data-director-id="xiuxiu.set-wallpaper"
              className="xx3-top-btn"
              title="设为桌面壁纸"
              onClick={() => {
                onSetWallpaper?.(photoUrl);
                flash('已设为 Windows 7 桌面壁纸');
              }}
            >
              <span>设为壁纸</span>
            </button>
            <button
              type="button"
              data-director-id="xiuxiu.save"
              className="xx3-top-btn xx3-top-save"
              title="保存与分享"
              onClick={handleSaveExport}
            >
              <img src={`${S}/ico_fore_save.png`} alt="" width={16} height={16} draggable={false} />
              <span>保存与分享</span>
            </button>
          </div>
        </div>
      </header>

      {/* ==================== BODY: OFFICIAL WELCOME PAGE OR 3-COLUMN EDITOR ==================== */}
      {tab === '欢迎页' ? (
        <div className="xx3-welcome-wrap">
          <div className="xx3-welcome-main">
            {welcomeSubTab === 1 && (
              <div className="xx3-wel-home">
                <div className="xx3-wel-logo">
                  <img src={`${W}/images/logo.png`} alt="欢迎使用 美图秀秀" draggable={false} />
                </div>
                <div className="xx3-wel-cards">
                  <button
                    type="button"
                    className="xx3-wel-btn xx3-wel-meihua"
                    title="美化图片"
                    onClick={() => setTab('美化')}
                  />
                  <button
                    type="button"
                    className="xx3-wel-btn xx3-wel-meirong"
                    title="人像美容"
                    onClick={() => setTab('美容')}
                  />
                  <button
                    type="button"
                    className="xx3-wel-btn xx3-wel-pintu"
                    title="拼图"
                    onClick={() => setTab('拼图')}
                  />
                  <button
                    type="button"
                    className="xx3-wel-btn xx3-wel-pichuli"
                    title="批量处理 / 打开本地图片"
                    onClick={() => fileInputRef.current?.click()}
                  />
                  <img
                    src={`${W}/images/pichuli_tip.png`}
                    alt=""
                    className="xx3-wel-tip"
                    draggable={false}
                  />
                </div>
              </div>
            )}

            {welcomeSubTab === 2 && (
              <div className="xx3-wel-help">
                <div className="xx3-wel-help-grid">
                  {[
                    { img: '1.jpg', title: '“磨皮祛痘”打造光洁肌肤', target: '美容' as MainTab },
                    { img: '2.jpg', title: '“瘦脸瘦身”给你上镜小脸', target: '美容' as MainTab },
                    { img: '3.jpg', title: '“消除黑眼圈”让眼睛更有神', target: '美容' as MainTab },
                    { img: '4.jpg', title: '“自动抠图”让抠图零障碍', target: '场景' as MainTab },
                    { img: '5.jpg', title: '“自由拼图”拼出多种创意', target: '拼图' as MainTab },
                    { img: '6.jpg', title: '“添加饰品”让图片更出彩', target: '饰品' as MainTab },
                  ].map((item) => (
                    <button
                      key={item.img}
                      type="button"
                      className="xx3-wel-help-card"
                      title={item.title}
                      onClick={() => setTab(item.target)}
                    >
                      <img src={`${W}/images/help/${item.img}`} alt={item.title} draggable={false} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {welcomeSubTab === 3 && (
              <div className="xx3-wel-follow">
                <img src={`${W}/images/bg_follow.png`} alt="关注美图秀秀" draggable={false} />
              </div>
            )}

            {/* Official Bottom Pill Nav (welcome/images/bg_nav.png + bg_nav_tag.png) */}
            <div className="xx3-wel-nav">
              {[
                { id: 1 as const, label: '欢迎首页' },
                { id: 2 as const, label: '新手帮助' },
                { id: 3 as const, label: '关注我们' },
              ].map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={welcomeSubTab === n.id ? 'current' : ''}
                  onClick={() => setWelcomeSubTab(n.id)}
                >
                  {n.label}
                </button>
              ))}
            </div>

            {/* Collapsible Right Drawer Toggle Tab (welcome/images/sprite.png) */}
            <button
              type="button"
              className={welcomeSideOpen ? 'xx3-wel-slide-off' : 'xx3-wel-slide-on'}
              title={welcomeSideOpen ? '收起右侧推荐' : '展开右侧推荐'}
              onClick={() => setWelcomeSideOpen((v) => !v)}
            />
          </div>

          {/* Official 250px Right Sidebar (right_index.html) */}
          {welcomeSideOpen && (
            <aside className="xx3-welcome-side">
              <div className="xx3-wside-tabs">
                <button
                  type="button"
                  className={welcomeSideTab === 'function' ? 'current' : ''}
                  onClick={() => setWelcomeSideTab('function')}
                >
                  推荐功能
                </button>
                <button
                  type="button"
                  className={welcomeSideTab === 'apps' ? 'current' : ''}
                  onClick={() => setWelcomeSideTab('apps')}
                >
                  猜你喜欢
                </button>
              </div>

              {welcomeSideTab === 'function' ? (
                <div className="xx3-wside-funcs">
                  <div className="xx3-wside-sec">最新</div>
                  <button type="button" onClick={() => setTab('场景')}>
                    <img src={`${W}/images/new/new1.jpg`} alt="优化抠图" width={181} height={72} />
                  </button>
                  <button type="button" onClick={() => setTab('美化')}>
                    <img src={`${W}/images/new/new2.jpg`} alt="魔幻笔" width={181} height={72} />
                  </button>
                  <button type="button" onClick={() => setTab('文字')}>
                    <img src={`${W}/images/new/new3.gif`} alt="文字特效" width={181} height={72} />
                  </button>
                  <div className="xx3-wside-sec" style={{ marginTop: 10 }}>最热</div>
                  <button type="button" onClick={() => setTab('美容')}>
                    <img src={`${W}/images/new/hot1.jpg`} alt="皮肤美白" width={181} height={72} />
                  </button>
                  <button type="button" onClick={() => setTab('美容')}>
                    <img src={`${W}/images/new/hot2.jpg`} alt="瘦脸瘦身" width={181} height={72} />
                  </button>
                  <button type="button" onClick={() => setTab('美化')}>
                    <img src={`${W}/images/new/hot3.jpg`} alt="消除笔" width={181} height={72} />
                  </button>
                </div>
              ) : (
                <div className="xx3-wside-apps">
                  <div className="xx3-wside-appgrid">
                    {(welcomeAppPage === 1 ? WELCOME_APPS_P1 : WELCOME_APPS_P2).map((app) => (
                      <button
                        key={app.name}
                        type="button"
                        className="xx3-wside-app"
                        onClick={() => {
                          if (app.name.includes('美图看看') && onOpenApp) {
                            onOpenApp('meitu-kankan');
                          } else {
                            flash(`正在查看：${app.name}`);
                          }
                        }}
                      >
                        <img src={`${W}/${app.img}`} alt={app.name} width={62} height={62} draggable={false} />
                        <span>{app.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="xx3-wside-pages">
                    <button
                      type="button"
                      className={welcomeAppPage === 1 ? 'current' : ''}
                      onClick={() => setWelcomeAppPage(1)}
                    >
                      1
                    </button>
                    <button
                      type="button"
                      className={welcomeAppPage === 2 ? 'current' : ''}
                      onClick={() => setWelcomeAppPage(2)}
                    >
                      2
                    </button>
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      ) : (
        /* ==================== 3-COLUMN EDITOR WORKSPACE ==================== */
        <div className="xx3-editor-body">
          {/* ---------- LEFT PANEL (156px, exact DLGLEFT*.dat) ---------- */}
          <aside className="xx3-left-pane">
            {tab === '美化' && (
              <div className="xx3-left-beautify">
                {/* 3 Official Left Sub-Tabs (48x31 btn_left_tab_a/b/c.png) */}
                <div className="xx3-left-subtabs">
                  {(['基础', '高级', '调色'] as BeautifyLeftTab[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`xx3-left-subtab ${beautifyLeftTab === st ? 'active' : ''}`}
                      onClick={() => setBeautifyLeftTab(st)}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {/* Sliders section per DLGLEFTBEAUTIFICATION.dat */}
                <div className="xx3-left-sliders">
                  <button
                    type="button"
                    className="xx3-left-undo"
                    title="复位参数"
                    onClick={() => {
                      pushHistory();
                      setBrightness(100);
                      setContrast(100);
                      setSaturation(100);
                      setSharpness(0);
                      setHue(0);
                      setSoftFocus(0);
                    }}
                  />
                  {beautifyLeftTab === '基础' && (
                    <>
                      <div className="xx3-slider-row">
                        <label>亮度 <span>{brightness - 100}</span></label>
                        <input type="range" min={50} max={150} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label>对比度 <span>{contrast - 100}</span></label>
                        <input type="range" min={50} max={160} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label>色彩饱和度 <span>{saturation - 100}</span></label>
                        <input type="range" min={0} max={200} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label>清晰度 <span>{sharpness}</span></label>
                        <input type="range" min={0} max={100} value={sharpness} onChange={(e) => setSharpness(Number(e.target.value))} />
                      </div>
                    </>
                  )}
                  {beautifyLeftTab === '高级' && (
                    <>
                      <div className="xx3-slider-row">
                        <label>智能补光 <span>{brightness - 100}</span></label>
                        <input type="range" min={80} max={140} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label>柔焦虚化 <span>{Math.round(softFocus * 10)}</span></label>
                        <input type="range" min={0} max={4} step={0.2} value={softFocus} onChange={(e) => setSoftFocus(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label>锐化增强 <span>{sharpness}</span></label>
                        <input type="range" min={0} max={100} value={sharpness} onChange={(e) => setSharpness(Number(e.target.value))} />
                      </div>
                    </>
                  )}
                  {beautifyLeftTab === '调色' && (
                    <>
                      <div className="xx3-slider-row">
                        <label>色相 <span>{hue}°</span></label>
                        <input type="range" min={-90} max={90} value={hue} onChange={(e) => setHue(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label className="xx3-duo"><span>青</span><span>红</span></label>
                        <input type="range" min={-45} max={45} value={hue} onChange={(e) => setHue(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label className="xx3-duo"><span>紫</span><span>绿</span></label>
                        <input type="range" min={60} max={160} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} />
                      </div>
                      <div className="xx3-slider-row">
                        <label className="xx3-duo"><span>黄</span><span>蓝</span></label>
                        <input type="range" min={70} max={140} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
                      </div>
                    </>
                  )}

                  {/* Official 124x33 一键美化 Button (btn_left_general_a/b/c.png + ico_fore_onekeybeauty.png) */}
                  <button
                    type="button"
                    data-director-id="xiuxiu.onekey"
                    className="xx3-onekey-btn"
                    onClick={() => {
                      pushHistory();
                      setBrightness(109);
                      setContrast(112);
                      setSaturation(118);
                      setSharpness(18);
                      flash('已应用「一键美化」智能优化');
                    }}
                  >
                    <img src={`${S}/ico_fore_onekeybeauty.png`} alt="" width={16} height={16} draggable={false} />
                    <span>一键美化</span>
                  </button>
                </div>

                {/* Official 各种画笔 2x4 Grid of 71x71 White Square Cards (btn_left_newpen_a/b/c.png) */}
                <div className="xx3-pen-section">
                  <div className="xx3-pen-title">各种画笔</div>
                  <div className="xx3-pen-grid">
                    {PEN_TOOLS.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        className={`xx3-pen-card ${activePen === p.key ? 'active' : ''}`}
                        onClick={() => {
                          setActivePen(activePen === p.key ? null : p.key);
                          if (p.key === 'bjxh') {
                            pushHistory();
                            setSoftFocus((s) => (s > 0 ? 0 : 1.4));
                          }
                          flash(`已选择「${p.label}」`);
                        }}
                      >
                        <img src={`${S}/${p.icon}`} alt="" width={32} height={32} draggable={false} />
                        <span>{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === '美容' && (
              <div className="xx3-left-meirong">
                {MEIRONG_TOOLS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className="xx3-meirong-card"
                    style={{
                      height: m.h,
                      backgroundImage: `url(${S}/btn_meirong_${m.key}_a.png)`,
                    }}
                    title={m.label}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundImage = `url(${S}/btn_meirong_${m.key}_b.png)`;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundImage = `url(${S}/btn_meirong_${m.key}_a.png)`;
                    }}
                    onClick={() => {
                      pushHistory();
                      if (m.action.brightness) setBrightness(m.action.brightness);
                      if (m.action.contrast) setContrast(m.action.contrast);
                      if (m.action.saturation) setSaturation(m.action.saturation);
                      if (m.action.softFocus !== undefined) setSoftFocus(m.action.softFocus);
                      if (m.action.sharpness !== undefined) setSharpness(m.action.sharpness);
                      if (m.action.hue !== undefined) setHue(m.action.hue);
                      flash(`已应用美容效果：${m.label}`);
                    }}
                  />
                ))}
              </div>
            )}

            {tab === '饰品' && (
              <div className="xx3-left-menu-list">
                {[
                  { label: '全部', icon: 'ico_fore_othersp.png' },
                  { label: '可爱心', icon: 'ico_fore_lovelyheart.png' },
                  { label: '会话气泡', icon: 'ico_fore_session.png' },
                  { label: '卡通形象', icon: 'ico_fore_cartoonhead.png' },
                  { label: '配饰', icon: 'ico_fore_acc.png' },
                  { label: '炫彩水印', icon: 'ico_fore_shuiyin.png' },
                  { label: '缤纷节日', icon: 'ico_fore_holiday.png' },
                ].map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    className={`xx3-menu-row ${stickerCat === c.label ? 'active' : ''}`}
                    onClick={() => setStickerCat(c.label)}
                  >
                    <img src={`${S}/${c.icon}`} alt="" width={16} height={16} draggable={false} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === '文字' && (
              <div className="xx3-left-word">
                <button
                  type="button"
                  className="xx3-word-add-btn"
                  onClick={() => {
                    if (!draftText.trim()) return;
                    setTexts((prev) => [
                      ...prev,
                      {
                        id: `txt-${Date.now()}`,
                        text: draftText.trim(),
                        color: draftColor,
                        fontSize: draftFontSize,
                        x: 50,
                        y: 78,
                      },
                    ]);
                    flash('已添加静态文字，可在画布拖动位置');
                  }}
                >
                  输入文字
                </button>
                <div className="xx3-word-box">
                  <label>文字内容：</label>
                  <input
                    type="text"
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                  />
                  <label>字号：{draftFontSize}px</label>
                  <input
                    type="range"
                    min={14}
                    max={44}
                    value={draftFontSize}
                    onChange={(e) => setDraftFontSize(Number(e.target.value))}
                  />
                  <label>文字颜色：</label>
                  <div className="xx3-color-dots">
                    {['#ff4d94', '#ffffff', '#ffdd22', '#26a9ff', '#55e06d', '#222222'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={draftColor === c ? 'active' : ''}
                        style={{ background: c }}
                        onClick={() => setDraftColor(c)}
                      />
                    ))}
                  </div>
                </div>
                {[
                  { label: '文字模板', icon: 'ico_fore_wordtemplate.png' },
                  { label: '漫画文字', icon: 'ico_fore_cartoon.png' },
                  { label: '用户自定义', icon: 'ico_fore_custom.png' },
                ].map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    className="xx3-menu-row"
                    onClick={() => {
                      setDraftText(
                        m.label === '漫画文字'
                          ? '★ 哇塞！太美啦 ★'
                          : m.label === '文字模板'
                            ? '2010 · 致我们终将逝去的青春'
                            : '╰☆╮ 非主流记忆 ╰☆╮'
                      );
                    }}
                  >
                    <img src={`${S}/${m.icon}`} alt="" width={16} height={16} draggable={false} />
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === '边框' && (
              <div className="xx3-left-menu-list">
                {[
                  { label: '全部', icon: 'ico_fore_borderjd.png' },
                  { label: '简单边框', icon: 'ico_fore_borderjd.png' },
                  { label: '轻松边框', icon: 'ico_fore_borderqs.png' },
                  { label: '文字边框', icon: 'ico_fore_wordbk.png' },
                  { label: '撕边边框', icon: 'ico_fore_bordersb.png' },
                  { label: '炫彩边框', icon: 'ico_fore_borderxc.png' },
                  { label: '纹理边框', icon: 'ico_fore_borderwl.png' },
                  { label: '动画边框', icon: 'ico_fore_borderdh.png' },
                ].map((b) => (
                  <button
                    key={b.label}
                    type="button"
                    className={`xx3-menu-row ${borderCat === b.label ? 'active' : ''}`}
                    onClick={() => setBorderCat(b.label)}
                  >
                    <img src={`${S}/${b.icon}`} alt="" width={16} height={16} draggable={false} />
                    <span>{b.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === '场景' && (
              <div className="xx3-left-menu-list">
                {[
                  { label: '静态场景', icon: 'ico_fore_borderqs.png' },
                  { label: '动画场景', icon: 'ico_fore_cartoonsence.png' },
                  { label: '抠图换背景', icon: 'ico_fore_borderxc.png' },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    className="xx3-menu-row"
                    onClick={() => flash(`当前分类：${s.label}`)}
                  >
                    <img src={`${S}/${s.icon}`} alt="" width={16} height={16} draggable={false} />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === '拼图' && (
              <div className="xx3-left-puzzle">
                {(
                  [
                    { key: 'zypt', label: '自由拼图' },
                    { key: 'mbpt', label: '模板拼图' },
                    { key: 'hbpt', label: '海报拼图' },
                    { key: 'tppj', label: '图片拼接' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={`xx3-puzzle-card ${puzzleMode === p.key ? 'active' : ''}`}
                    style={{
                      backgroundImage: `url(${S}/btn_${p.key}_menu_${puzzleMode === p.key ? 'c' : 'a'}.png)`,
                    }}
                    title={p.label}
                    onClick={() => {
                      setPuzzleMode(p.key);
                      flash(`已切换拼图模式：${p.label}`);
                    }}
                  />
                ))}
              </div>
            )}

            {/* Official Bottom Help Button (btn_left_help_a/b/c.png + ico_fore_help.png) */}
            <button
              type="button"
              className="xx3-left-help"
              onClick={() => {
                setTab('欢迎页');
                setWelcomeSubTab(2);
              }}
            >
              <img src={`${S}/ico_fore_help.png`} alt="" width={16} height={16} draggable={false} />
              <span>{tab}教程</span>
            </button>
          </aside>

          {/* ---------- CENTER MAINVIEW (exact MAINVIEW.dat) ---------- */}
          <main className="xx3-mainview">
            {/* Top MainView Bar (height 36px, exact MAINVIEW.dat controls) */}
            <div className="xx3-mv-topbar">
              <div className="xx3-mv-zoom">
                <button
                  type="button"
                  className="xx3-zoomout-btn"
                  title="缩小"
                  onClick={() => setZoom((z) => Math.max(40, z - 15))}
                />
                <input
                  type="range"
                  className="xx3-zoom-slider"
                  min={40}
                  max={200}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
                <button
                  type="button"
                  data-director-id="xiuxiu.zoomin"
                  className="xx3-zoomin-btn"
                  title="放大"
                  onClick={() => setZoom((z) => Math.min(200, z + 15))}
                />
                <button
                  type="button"
                  className="xx3-mv-btn"
                  title={zoom === 100 ? '1:1原大' : '适应窗口'}
                  onClick={() => setZoom(zoom === 100 ? 130 : 100)}
                >
                  <img
                    src={`${S}/${zoom === 100 ? 'btn_main_1to1_a.png' : 'btn_main_suit_a.png'}`}
                    alt=""
                    width={16}
                    height={16}
                    draggable={false}
                  />
                  <span>{zoom === 100 ? '原大' : '适应'}</span>
                </button>
              </div>

              <div className="xx3-mv-actions">
                <button
                  type="button"
                  className="xx3-mv-btn"
                  disabled={!history.length}
                  onClick={handleUndo}
                >
                  <img
                    src={`${S}/${history.length ? 'btn_main_undo_a.png' : 'btn_main_undo_d.png'}`}
                    alt=""
                    width={16}
                    height={16}
                    draggable={false}
                  />
                  <span>撤销</span>
                </button>
                <button
                  type="button"
                  className="xx3-mv-btn"
                  disabled={!redoStack.length}
                  onClick={handleRedo}
                >
                  <img
                    src={`${S}/${redoStack.length ? 'btn_main_redo_a.png' : 'btn_main_redo_d.png'}`}
                    alt=""
                    width={16}
                    height={16}
                    draggable={false}
                  />
                  <span>重做</span>
                </button>
                <button type="button" className="xx3-mv-btn" onClick={resetAllEdits}>
                  <img src={`${S}/btn_main_origin_a.png`} alt="" width={16} height={16} draggable={false} />
                  <span>原图</span>
                </button>
                <img src={`${S}/ico_fore_dottedline.png`} alt="" width={10} height={23} draggable={false} />
                <button
                  type="button"
                  className="xx3-mv-btn"
                  onClick={() => {
                    pushHistory();
                    setRotateDeg((d) => (d + 90) % 360);
                  }}
                >
                  <img src={`${S}/btn_main_rotate_a.png`} alt="" width={16} height={16} draggable={false} />
                  <span>旋转</span>
                </button>
                <button
                  type="button"
                  className="xx3-mv-btn"
                  onClick={() => {
                    pushHistory();
                    setFlipH((f) => !f);
                    flash('已水平镜像翻转图片');
                  }}
                >
                  <img src={`${S}/btn_main_cut_a.png`} alt="" width={16} height={16} draggable={false} />
                  <span>翻转</span>
                </button>
                <button
                  type="button"
                  className="xx3-mv-btn"
                  onClick={() => flash(`当前画布尺寸：${photoName} (${zoom}%)`)}
                >
                  <img src={`${S}/btn_main_size_a.png`} alt="" width={16} height={16} draggable={false} />
                  <span>尺寸</span>
                </button>
              </div>
            </div>

            {/* Canvas Stage */}
            <div className="xx3-canvas-stage">
              {tab === '拼图' ? (
                <div className={`xx3-collage xx3-collage-${puzzleMode}`}>
                  {[photoUrl, DEMO_PHOTOS[1].url, DEMO_PHOTOS[2].url, DEMO_PHOTOS[3].url].map(
                    (u, i) => (
                      <div key={i} className="xx3-collage-slot">
                        <img
                          src={u}
                          alt=""
                          style={{ filter: computedFilter }}
                          draggable={false}
                        />
                      </div>
                    )
                  )}
                </div>
              ) : (
                <div
                  data-director-id="xiuxiu.canvas"
                  className={`xx3-photo-box ${activeFrameCls} ${sceneId !== 'none' ? `xx3-scene-${sceneId}` : ''}`}
                  style={{ transform: `scale(${zoom / 100})` }}
                >
                  <img
                    src={photoUrl}
                    alt={photoName}
                    className="xx3-photo-img"
                    draggable={false}
                    style={{
                      filter: computedFilter,
                      transition: 'filter 680ms ease',
                      transform: `rotate(${rotateDeg}deg) scaleX(${flipH ? -1 : 1})`,
                    }}
                  />

                  {sceneId === 'magazine' && (
                    <div className="xx3-scene-mag-title">VOGUE · 2010 AUTUMN</div>
                  )}
                  {sceneId === 'stamp' && (
                    <div className="xx3-scene-stamp-mark">中国邮政 80分</div>
                  )}

                  {stickers.map((s) => (
                    <div
                      key={s.id}
                      className="xx3-overlay-sticker"
                      style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size }}
                      onMouseDown={(e) => startDragOverlay(e, 'sticker', s.id)}
                      onDoubleClick={() => setStickers((prev) => prev.filter((x) => x.id !== s.id))}
                      title="拖动移动位置，双击删除"
                    >
                      <img src={s.src} alt="" draggable={false} />
                    </div>
                  ))}

                  {texts.map((t) => (
                    <div
                      key={t.id}
                      className="xx3-overlay-text"
                      style={{ left: `${t.x}%`, top: `${t.y}%`, color: t.color, fontSize: t.fontSize }}
                      onMouseDown={(e) => startDragOverlay(e, 'text', t.id)}
                      onDoubleClick={() => setTexts((prev) => prev.filter((x) => x.id !== t.id))}
                      title="拖动移动位置，双击删除"
                    >
                      {t.text}
                    </div>
                  ))}

                  {compareOriginal && <div className="xx3-compare-tag">原图对比中</div>}
                </div>
              )}

              {showExifTip && (
                <div className="xx3-exif-pop">
                  <div><b>图片名称：</b>{photoName}</div>
                  <div><b>当前特效：</b>{activeEffect.name}</div>
                  <div><b>缩放比例：</b>{zoom}%</div>
                  <div><b>饰品 / 文字：</b>{stickers.length} 个贴纸 / {texts.length} 条文字</div>
                </div>
              )}
            </div>

            {/* Bottom MainView Bar (exact MAINVIEW.dat y=611 controls) */}
            <div className="xx3-mv-bottombar">
              <div className="xx3-mv-info">
                <span>{photoName}</span>
                <span className="xx3-mv-dim">特效：{activeEffect.name}</span>
              </div>
              <div className="xx3-mv-bot-right">
                <button
                  type="button"
                  className="xx3-exif-btn"
                  title="图片信息"
                  onClick={() => setShowExifTip((v) => !v)}
                />
                <img src={`${S}/ico_fore_dottedline.png`} alt="" width={10} height={23} draggable={false} />
                <button
                  type="button"
                  className="xx3-mv-btn"
                  onMouseDown={() => setCompareOriginal(true)}
                  onMouseUp={() => setCompareOriginal(false)}
                  onMouseLeave={() => setCompareOriginal(false)}
                >
                  <img src={`${S}/btn_main_contrast_a.png`} alt="" width={16} height={16} draggable={false} />
                  <span>对比</span>
                </button>
                <button
                  type="button"
                  className="xx3-mv-btn"
                  onClick={() =>
                    onOpenApp
                      ? onOpenApp('meitu-kankan')
                      : flash('当前已为实时效果预览模式')
                  }
                >
                  <img src={`${S}/btn_main_preview_a.png`} alt="" width={16} height={16} draggable={false} />
                  <span>预览</span>
                </button>
              </div>
            </div>
          </main>

          {/* ---------- RIGHT PANEL (215px, exact DLGRIGHTBEAUTIFICATION.dat) ---------- */}
          <aside className="xx3-right-pane">
            {tab === '美化' ? (
              <>
                <div
                  className="xx3-right-header"
                  style={{ backgroundImage: `url(${S}/bg_listtop_title.png)` }}
                >
                  <span>特效展示 &gt; {effectCat}特效</span>
                  <img src={`${S}/btn_right_dropdown_a.png`} alt="" width={16} height={16} draggable={false} />
                </div>
                <div className="xx3-right-split">
                  {/* Exact 39x31 Vertical Category Strip (btn_right_tab_a/b/c.png) */}
                  <div className="xx3-right-vtabs">
                    {(['热门', '基础', 'LOMO', '影楼', '时尚', '艺术', '渐变'] as EffectCategory[]).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`xx3-right-vtab ${effectCat === cat ? 'active' : ''}`}
                          onClick={() => setEffectCat(cat)}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>

                  {/* 2-Column 72x72 Live Filtered Thumbnail Grid (bg_listitem_normal/hover.png) */}
                  <div className="xx3-right-grid">
                    {catEffects.map((ef) => (
                      <button
                        key={ef.id}
                        type="button"
                        className={`xx3-effect-tile ${filterId === ef.id ? 'active' : ''}`}
                        onClick={() => {
                          pushHistory();
                          setFilterId(ef.id);
                        }}
                      >
                        <div className="xx3-effect-thumb">
                          <img
                            src={photoUrl}
                            alt={ef.name}
                            style={{ filter: ef.css || 'none' }}
                            draggable={false}
                          />
                        </div>
                        <span className="xx3-effect-name">{ef.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div
                  className="xx3-right-header"
                  style={{ backgroundImage: `url(${S}/bg_listtop_title.png)` }}
                >
                  <span>
                    {tab === '饰品'
                      ? `饰品素材 > ${stickerCat}`
                      : tab === '边框'
                        ? `边框素材 > ${borderCat}`
                        : tab === '场景'
                          ? '场景模板素材'
                          : tab === '拼图'
                            ? '拼图样式预览'
                            : '常用示例与素材'}
                  </span>
                </div>

                {/* Official btn_tab_sucai.png Sub-Bar */}
                <div
                  className="xx3-sucai-tabs"
                  style={{ backgroundImage: `url(${S}/btn_tab_sucai.png)` }}
                >
                  <span className="active">本地素材</span>
                  <span>示例图片</span>
                </div>

                <div className="xx3-right-scroll">
                  {tab === '饰品' && (
                    <div className="xx3-right-grid xx3-right-grid-wide">
                      {visibleStickers.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          className="xx3-effect-tile"
                          onClick={() => {
                            setStickers((prev) => [
                              ...prev,
                              {
                                id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
                                src: st.src,
                                x: 35 + Math.random() * 30,
                                y: 25 + Math.random() * 40,
                                size: 86,
                              },
                            ]);
                          }}
                        >
                          <div className="xx3-effect-thumb xx3-thumb-checker">
                            <img src={st.src} alt={st.label} draggable={false} />
                          </div>
                          <span className="xx3-effect-name">{st.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {tab === '边框' && (
                    <div className="xx3-right-grid xx3-right-grid-wide">
                      {visibleFrames.map((fr) => (
                        <button
                          key={fr.id}
                          type="button"
                          className={`xx3-effect-tile ${frameId === fr.id ? 'active' : ''}`}
                          onClick={() => {
                            pushHistory();
                            setFrameId(fr.id);
                          }}
                        >
                          <div className={`xx3-effect-thumb ${fr.cls}`}>
                            <img src={photoUrl} alt={fr.name} draggable={false} />
                          </div>
                          <span className="xx3-effect-name">{fr.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {tab === '场景' && (
                    <div className="xx3-right-grid xx3-right-grid-wide">
                      {SCENES.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          className={`xx3-effect-tile ${sceneId === sc.id ? 'active' : ''}`}
                          onClick={() => {
                            pushHistory();
                            setSceneId(sc.id);
                          }}
                        >
                          <div className={`xx3-effect-thumb xx3-scene-mini-${sc.id}`}>
                            <img src={photoUrl} alt={sc.name} draggable={false} />
                          </div>
                          <span className="xx3-effect-name">{sc.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {(tab === '美容' || tab === '文字' || tab === '拼图') && (
                    <div className="xx3-right-grid xx3-right-grid-wide">
                      {DEMO_PHOTOS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          className={`xx3-effect-tile ${photoUrl === d.url ? 'active' : ''}`}
                          onClick={() => {
                            setPhotoUrl(d.url);
                            setPhotoName(d.name);
                          }}
                        >
                          <div className="xx3-effect-thumb">
                            <img src={d.url} alt={d.name} draggable={false} />
                          </div>
                          <span className="xx3-effect-name">{d.name.replace('.jpg', '')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* ==================== BOTTOM BAR (34px, skin_frame_bottomview* + BottomButton.ini) ==================== */}
      <footer className="xx3-bottomview">
        <div
          className="xx3-botbg-l"
          style={{ backgroundImage: `url(${S}/skin_frame_bottomviewleft.png)` }}
        />
        <div
          className="xx3-botbg-m"
          style={{ backgroundImage: `url(${S}/skin_frame_bottomviewmiddle.png)` }}
        />
        <div
          className="xx3-botbg-r"
          style={{ backgroundImage: `url(${S}/skin_frame_bottomviewright.png)` }}
        />

        <div className="xx3-bot-left">
          <button
            type="button"
            className="xx3-bot-link"
            onClick={() => onOpenApp && onOpenApp('meitu-kankan')}
          >
            <img src="/meitu/xiuxiu/ui/kankan.png" alt="" width={16} height={16} draggable={false} />
            <span>美图看看</span>
          </button>
          <span className="xx3-bot-sep">|</span>
          <span className="xx3-bot-label">示例切换：</span>
          {DEMO_PHOTOS.map((d, i) => (
            <button
              key={d.id}
              type="button"
              className={`xx3-bot-sample ${photoUrl === d.url ? 'active' : ''}`}
              onClick={() => {
                setPhotoUrl(d.url);
                setPhotoName(d.name);
                if (tab === '欢迎页') setTab('美化');
              }}
            >
              示例{i + 1}
            </button>
          ))}
        </div>

        {/* Exact BottomButton.ini Right Share Buttons */}
        <div className="xx3-bot-right">
          <button
            type="button"
            className="xx3-bot-link"
            onClick={() => flash('已准备分享到腾讯微博')}
          >
            <img src={`${S}/ico_fore_weibo.png`} alt="" width={16} height={16} draggable={false} />
            <span>发到微博</span>
          </button>
          <button
            type="button"
            className="xx3-bot-link"
            onClick={() => flash('已准备分享到新浪微博')}
          >
            <img src={`${S}/ico_fore_sina.png`} alt="" width={16} height={16} draggable={false} />
            <span>发到微博</span>
          </button>
          <button
            type="button"
            className="xx3-bot-link"
            onClick={() => flash('已准备上传至人人网相册')}
          >
            <img src={`${S}/skin_head_renren.png`} alt="" width={16} height={16} draggable={false} />
            <span>发到相册</span>
          </button>
        </div>
      </footer>

      {toast && <div className="xx3-toast">{toast}</div>}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleUpload}
      />
    </div>
  );
};
