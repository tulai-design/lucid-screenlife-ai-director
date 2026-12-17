import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_THUNDER5_CONFIG,
  Thunder5Dialogs,
  type Thunder5Config,
  type Thunder5DialogState,
} from './Thunder5Dialogs';

export interface XunleiTaskItem {
  id: string;
  name: string;
  size: string;
  progress: number;
  speed: string;
  status: 'downloading' | 'paused' | 'stalled' | 'done' | 'error';
  eta?: string;
}

export const INITIAL_XUNLEI_TASKS: XunleiTaskItem[] = [
  {
    id: 'xl-cf',
    name: 'CrossFire_V0.5.6_Official.exe',
    size: '612.4 MB',
    progress: 74.2,
    speed: '386 KB/s',
    status: 'downloading',
    eta: '00:07:12',
  },
  {
    id: 'xl-jay',
    name: '周杰伦 - 跨时代 (2010)[FLAC].rar',
    size: '348.0 MB',
    progress: 100,
    speed: '0 KB/s',
    status: 'done',
    eta: '已完成',
  },
];

type CategoryId =
  | 'all'
  | 'downloading'
  | 'completed'
  | 'cat-software'
  | 'cat-game'
  | 'cat-music'
  | 'cat-movie'
  | 'cat-text'
  | 'cat-pic'
  | 'trash';

type DetailTabId = 'info' | 'url' | 'log' | 'files';
type TopMenuId = 'file' | 'edit' | 'view' | 'tools' | 'help';
type MainPageTabId = 'downloads' | 'search' | 'kankan' | 'game' | 'offline' | 'flow';

interface MainPageTab {
  id: MainPageTabId;
  label: string;
}

interface MenuEntry {
  type?: 'sep';
  label?: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

interface Thunder5Props {
  initialTab?: 'downloading' | 'completed' | 'trash';
  tasks: XunleiTaskItem[];
  maximized?: boolean;
  onMinimize?: () => void;
  onToggleMaximize?: () => void;
  onClose?: () => void;
  onAddTask?: (nameOrUrl: string, options?: { paused?: boolean }) => void;
  onTogglePause: (id: string) => void;
  onRemoveTask: (id: string) => void;
  onRenameTask?: (id: string, newName: string) => void;
}

const STATUS_META: Record<XunleiTaskItem['status'], { text: string; spriteIdx: number; color: string }> = {
  done: { text: '已完成', spriteIdx: 0, color: '#1d7e3a' },
  downloading: { text: '正在下载', spriteIdx: 1, color: '#175ea8' },
  paused: { text: '已暂停', spriteIdx: 2, color: '#61748a' },
  error: { text: '下载失败', spriteIdx: 3, color: '#b82b27' },
  stalled: { text: '连接资源中 (无速度)', spriteIdx: 5, color: '#b45f06' },
};

const TOP_MENUS: { id: TopMenuId; label: string }[] = [
  { id: 'file', label: '文件(F)' },
  { id: 'edit', label: '编辑(E)' },
  { id: 'view', label: '查看(V)' },
  { id: 'tools', label: '工具(T)' },
  { id: 'help', label: '帮助(H)' },
];

const GOUGOU_CATS = ['全部', '影视', 'MP3', '软件', '游戏'];

const COMPLETED_SUBCATS: { id: CategoryId; label: string; icon: string; exts: RegExp }[] = [
  { id: 'cat-software', label: '软件', icon: 'software.png', exts: /\.(exe|msi|zip|rar|7z|iso)$/i },
  { id: 'cat-game', label: '游戏', icon: 'Game.png', exts: /(crossfire|cf|dnf|wow|game)/i },
  { id: 'cat-music', label: '音乐', icon: 'music.png', exts: /\.(mp3|flac|wma|ape|wav)|周杰伦/i },
  { id: 'cat-movie', label: '影视', icon: 'movie.png', exts: /\.(rmvb|mkv|mp4|avi|wmv|flv)$/i },
  { id: 'cat-text', label: '文档', icon: 'text.png', exts: /\.(txt|doc|docx|pdf|chm|xls)$/i },
  { id: 'cat-pic', label: '图片', icon: 'pic.png', exts: /\.(jpg|jpeg|png|gif|bmp|psd)$/i },
];

const GOUGOU_CATALOG = [
  { name: '盗梦空间.Inception.2010.BD1280高清中英双字.rmvb', cat: '影视', size: '1.62 GB', hot: '98%' },
  { name: '阿凡达.Avatar.2009.加长版.720p.mkv', cat: '影视', size: '4.35 GB', hot: '99%' },
  { name: '叶问2：宗师传奇.2010.HDTV.rmvb', cat: '影视', size: '1.14 GB', hot: '95%' },
  { name: '唐山大地震.2010.DVDScr国语中字.rmvb', cat: '影视', size: '684.2 MB', hot: '92%' },
  { name: '周杰伦 - 烟花易冷 (跨时代).mp3', cat: 'MP3', size: '9.8 MB', hot: '99%' },
  { name: '林俊杰 - 她说 (2010新专辑)[320K].rar', cat: 'MP3', size: '112.4 MB', hot: '96%' },
  { name: 'Adobe_Photoshop_CS4_Extended_精简中文版.rar', cat: '软件', size: '86.5 MB', hot: '97%' },
  { name: 'WinRAR_3.93_简体中文烈火版.exe', cat: '软件', size: '1.4 MB', hot: '99%' },
  { name: 'CrossFire_穿越火线_V0.5.8_官方完整客户端.exe', cat: '游戏', size: '628.0 MB', hot: '98%' },
  { name: 'DNF_地下城与勇士_Act9_客户端.exe', cat: '游戏', size: '1.48 GB', hot: '97%' },
  { name: '魔兽世界_巫妖王之怒_3.2.2_完整补丁.rar', cat: '游戏', size: '2.16 GB', hot: '94%' },
  { name: '龙之谷_DragonNest_公测客户端.exe', cat: '游戏', size: '1.22 GB', hot: '93%' },
];

const KANKAN_ITEMS = [
  { title: '盗梦空间', sub: '2010 · 科幻/悬疑', file: '盗梦空间.BD1280高清中英双字.rmvb', bg: 'linear-gradient(135deg, #1b3b6f, #0d1f3c)' },
  { title: '阿凡达', sub: '2009 · 动作/科幻', file: '阿凡达.Avatar.720p.mkv', bg: 'linear-gradient(135deg, #0d6e8a, #092c40)' },
  { title: '叶问 2', sub: '2010 · 功夫/传记', file: '叶问2.宗师传奇.HDTV.rmvb', bg: 'linear-gradient(135deg, #7c3f18, #361907)' },
  { title: '唐山大地震', sub: '2010 · 剧情/灾难', file: '唐山大地震.DVD国语中字.rmvb', bg: 'linear-gradient(135deg, #5c5346, #28241e)' },
  { title: '让子弹飞', sub: '2010 · 喜剧/动作', file: '让子弹飞.TC抢先版.rmvb', bg: 'linear-gradient(135deg, #8f241e, #3f0e0b)' },
  { title: '新三国演义', sub: '2010 · 历史/全95集', file: '新三国演义_EP01-10.rar', bg: 'linear-gradient(135deg, #4f5d2f, #222913)' },
];

const GAME_ITEMS = [
  { title: '穿越火线 CF', sub: '射击 · 三亿鼠标枪战梦', file: 'CrossFire_V0.5.8_Official.exe', bg: 'linear-gradient(135deg, #9c5214, #3d1d06)' },
  { title: '地下城与勇士', sub: '格斗 · 阿拉德大陆', file: 'DNF_Act9_Official.exe', bg: 'linear-gradient(135deg, #5e2469, #240c29)' },
  { title: '魔兽世界 WLK', sub: 'MMORPG · 巫妖王之怒', file: 'WoW_3.2.2_CN_Client.rar', bg: 'linear-gradient(135deg, #1a588a, #0b243b)' },
  { title: '龙之谷', sub: '3D动作 · 2010公测', file: 'DragonNest_Setup_2010.exe', bg: 'linear-gradient(135deg, #2d7a4f, #113320)' },
  { title: 'QQ 飞车', sub: '竞速 · 极速漂移', file: 'QQSpeed_Beta22.exe', bg: 'linear-gradient(135deg, #b8293d, #4a0e17)' },
  { title: '弹弹堂 2.0', sub: '网页 · 休闲竞技', file: 'DDTank_MiniClient.exe', bg: 'linear-gradient(135deg, #c97a16, #593306)' },
];

function parseSpeedKB(speed: string): number {
  const m = speed.match(/([\d.]+)\s*(KB|MB|B)/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val)) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'MB') return val * 1024;
  if (unit === 'B') return val / 1024;
  return val;
}

function formatTotalSpeed(kb: number): string {
  if (kb <= 0) return '0.0 KB/s';
  if (kb >= 1024) return `${(kb / 1024).toFixed(2)} MB/s`;
  return `${kb.toFixed(1)} KB/s`;
}

function formatPct(p: number): string {
  const clamped = Math.max(0, Math.min(100, p));
  return clamped % 1 === 0 ? `${clamped.toFixed(0)}%` : `${clamped.toFixed(1)}%`;
}

export const Thunder5: React.FC<Thunder5Props> = ({
  initialTab = 'downloading',
  tasks,
  maximized = false,
  onMinimize,
  onToggleMaximize,
  onClose,
  onAddTask,
  onTogglePause,
  onRemoveTask,
  onRenameTask,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [config, setConfig] = useState<Thunder5Config>(DEFAULT_THUNDER5_CONFIG);
  const [category, setCategory] = useState<CategoryId>(initialTab);
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>(tasks[0] ? [tasks[0].id] : []);
  const [detailTab, setDetailTab] = useState<DetailTabId>('info');
  const [showDetailPanel, setShowDetailPanel] = useState(true);
  const [showToolbox, setShowToolbox] = useState(true);
  const [gougouCat, setGougouCat] = useState('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [localFilter, setLocalFilter] = useState('');
  const [trash, setTrash] = useState<XunleiTaskItem[]>([]);
  const [user, setUser] = useState<{ name: string; vip: boolean } | null>(null);
  const [openMenu, setOpenMenu] = useState<TopMenuId | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; entries: MenuEntry[] } | null>(null);
  const [dialog, setDialog] = useState<Thunder5DialogState | null>(null);
  const [pageTabs, setPageTabs] = useState<MainPageTab[]>([{ id: 'downloads', label: '我的下载' }]);
  const [activePageTab, setActivePageTab] = useState<MainPageTabId>('downloads');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Dismiss menus on outside click
  useEffect(() => {
    if (!openMenu && !ctxMenu) return;
    const onDown = () => {
      setOpenMenu(null);
      setCtxMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [openMenu, ctxMenu]);

  const openOrFocusTab = (id: MainPageTabId, label: string) => {
    setPageTabs((prev) => (prev.some((t) => t.id === id) ? prev : [...prev, { id, label }]));
    setActivePageTab(id);
  };

  const closePageTab = (id: MainPageTabId) => {
    if (id === 'downloads') return;
    setPageTabs((prev) => prev.filter((t) => t.id !== id));
    if (activePageTab === id) setActivePageTab('downloads');
  };

  const visibleTasks = useMemo(() => {
    let base: XunleiTaskItem[];
    if (category === 'trash') {
      base = trash;
    } else if (category === 'all') {
      base = tasks;
    } else if (category === 'downloading') {
      base = tasks.filter((t) => t.status !== 'done');
    } else if (category === 'completed') {
      base = tasks.filter((t) => t.status === 'done');
    } else {
      const sub = COMPLETED_SUBCATS.find((c) => c.id === category);
      base = sub ? tasks.filter((t) => t.status === 'done' && sub.exts.test(t.name)) : tasks;
    }
    const q = localFilter.trim().toLowerCase();
    return q ? base.filter((t) => t.name.toLowerCase().includes(q)) : base;
  }, [category, tasks, trash, localFilter]);

  const activeCount = useMemo(() => tasks.filter((t) => t.status !== 'done').length, [tasks]);
  const doneCount = useMemo(() => tasks.filter((t) => t.status === 'done').length, [tasks]);

  const totalDownKB = useMemo(() => {
    const raw = tasks.reduce(
      (acc, t) => (t.status === 'downloading' ? acc + parseSpeedKB(t.speed) : acc),
      0,
    );
    return config.downloadMode === 'limit' ? Math.min(raw, config.maxDownKB) : raw;
  }, [tasks, config.downloadMode, config.maxDownKB]);

  const selectedId = selectedIds[0] ?? null;
  const selected = useMemo(
    () => visibleTasks.find((t) => t.id === selectedId) ?? visibleTasks[0] ?? null,
    [visibleTasks, selectedId],
  );

  const inTrash = category === 'trash';
  const canStart = !inTrash && !!selected && (selected.status === 'paused' || selected.status === 'error' || selected.status === 'stalled');
  const canPause = !inTrash && !!selected && selected.status === 'downloading';
  const canDelete = !!selected;
  const canOpen = !inTrash && !!selected && selected.status === 'done';

  const handleDeleteTask = (task: XunleiTaskItem, permanent = false) => {
    if (inTrash || permanent) {
      if (inTrash) {
        setTrash((prev) => prev.filter((t) => t.id !== task.id));
      } else {
        onRemoveTask(task.id);
      }
      showToast(`已彻底删除任务：${task.name}`);
    } else {
      setTrash((prev) => [task, ...prev.filter((t) => t.id !== task.id)]);
      onRemoveTask(task.id);
      showToast(`已将「${task.name}」移至垃圾箱。`);
    }
    setSelectedIds((prev) => prev.filter((id) => id !== task.id));
  };

  const handleRestoreTask = (task: XunleiTaskItem) => {
    setTrash((prev) => prev.filter((t) => t.id !== task.id));
    onAddTask?.(task.name, { paused: task.status === 'paused' });
    showToast(`已还原任务：${task.name}`);
  };

  const handleRestoreAll = () => {
    if (trash.length === 0) return;
    trash.forEach((t) => onAddTask?.(t.name, { paused: t.status === 'paused' }));
    setTrash([]);
    showToast('已全部还原垃圾箱中的任务。');
  };

  const handleEmptyTrash = () => {
    if (trash.length === 0) return;
    setTrash([]);
    showToast('垃圾箱已清空。');
  };

  const handleAddAndSwitch = (nameOrUrl: string, options?: { paused?: boolean }) => {
    onAddTask?.(nameOrUrl, options);
    setCategory('downloading');
    setActivePageTab('downloads');
  };

  const handleCopyUrl = (task: XunleiTaskItem) => {
    const url = `http://down.sandai.net/thunder5/mirror/${encodeURIComponent(task.name)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast('已复制网址到剪贴板。');
  };

  const getTopMenuEntries = (id: TopMenuId): MenuEntry[] => {
    if (id === 'file') {
      return [
        { label: '新建任务(N)...', shortcut: 'Ctrl+N', onClick: () => setDialog({ type: 'new-task', mode: 'normal' }) },
        { label: '新建BT任务(B)...', onClick: () => setDialog({ type: 'new-task', mode: 'bt' }) },
        { label: '批量任务...', onClick: () => setDialog({ type: 'new-task', mode: 'batch' }) },
        { label: '新建磁力链接任务...', onClick: () => setDialog({ type: 'new-task', mode: 'magnet' }) },
        { type: 'sep' },
        { label: '开始任务(S)', disabled: !canStart, onClick: () => selected && onTogglePause(selected.id) },
        { label: '暂停任务(P)', disabled: !canPause, onClick: () => selected && onTogglePause(selected.id) },
        { label: '删除任务(T)', shortcut: 'Del', disabled: !canDelete, onClick: () => selected && handleDeleteTask(selected, false) },
        { label: '彻底删除(含文件)', disabled: !canDelete, onClick: () => selected && handleDeleteTask(selected, true) },
        { type: 'sep' },
        { label: '导入下载列表(I)...', onClick: () => showToast('未选择 .lst 下载列表文件。') },
        { label: '导出下载列表(E)...', onClick: () => showToast(`已导出 ${tasks.length} 条任务到 download_list.lst。`) },
        { type: 'sep' },
        { label: '退出(X)', onClick: () => onClose?.() },
      ];
    }
    if (id === 'edit') {
      return [
        { label: '全选(A)', shortcut: 'Ctrl+A', onClick: () => setSelectedIds(visibleTasks.map((t) => t.id)) },
        {
          label: '反选(I)',
          onClick: () =>
            setSelectedIds((prev) => visibleTasks.filter((t) => !prev.includes(t.id)).map((t) => t.id)),
        },
        { type: 'sep' },
        { label: '复制网址到剪贴板(C)', disabled: !selected, onClick: () => selected && handleCopyUrl(selected) },
        { label: '浏览引用页(B)', disabled: !selected, onClick: () => selected && showToast(`引用页：http://www.gougou.com/search?search=${selected.name}`) },
        { label: '重命名(R)...', disabled: !selected || inTrash, onClick: () => selected && setDialog({ type: 'rename', taskId: selected.id }) },
        { type: 'sep' },
        { label: '属性(P)...', disabled: !selected || inTrash, onClick: () => selected && setDialog({ type: 'props', taskId: selected.id }) },
        { label: '清空垃圾箱(R)', disabled: trash.length === 0, onClick: handleEmptyTrash },
      ];
    }
    if (id === 'view') {
      return [
        {
          label: '高速下载模式',
          checked: config.downloadMode === 'fast',
          onClick: () => setConfig((c) => ({ ...c, downloadMode: 'fast' })),
        },
        {
          label: '自定义限速...',
          checked: config.downloadMode === 'limit',
          onClick: () => setDialog({ type: 'speed-limit' }),
        },
        { type: 'sep' },
        {
          label: '下载完成后关机(S)',
          checked: config.shutdownAfterDone,
          onClick: () => setConfig((c) => ({ ...c, shutdownAfterDone: !c.shutdownAfterDone })),
        },
        {
          label: '显示悬浮窗',
          checked: config.showFloatWindow,
          onClick: () => setConfig((c) => ({ ...c, showFloatWindow: !c.showFloatWindow })),
        },
        { type: 'sep' },
        {
          label: '显示任务详情栏',
          checked: showDetailPanel,
          onClick: () => setShowDetailPanel((v) => !v),
        },
        {
          label: '显示迅雷工具箱',
          checked: showToolbox,
          onClick: () => setShowToolbox((v) => !v),
        },
        { type: 'sep' },
        { label: '更换皮肤(K)...', onClick: () => setDialog({ type: 'skin' }) },
        {
          label: '开机自动启动(R)',
          checked: config.autoStart,
          onClick: () => setConfig((c) => ({ ...c, autoStart: !c.autoStart })),
        },
      ];
    }
    if (id === 'tools') {
      return [
        { label: '配置(O)...', onClick: () => setDialog({ type: 'config', section: 'normal' }) },
        { label: '计划任务管理...', onClick: () => setDialog({ type: 'scheme' }) },
        { type: 'sep' },
        { label: '查看 MD5...', onClick: () => setDialog({ type: 'md5', taskId: selected?.id }) },
        { label: '下载环境安全检查...', onClick: () => setDialog({ type: 'safe-check' }) },
        { label: '流量监控', onClick: () => openOrFocusTab('flow', '流量监控') },
        { type: 'sep' },
        { label: '代理设置(C)...', onClick: () => setDialog({ type: 'config', section: 'proxy' }) },
        { label: '浏览器支持...', onClick: () => setDialog({ type: 'config', section: 'monitor' }) },
      ];
    }
    return [
      { label: '会员特权(P)...', onClick: () => setDialog({ type: 'vip', tab: 'speed' }) },
      { label: '离线下载空间', onClick: () => openOrFocusTab('offline', '离线下载') },
      { type: 'sep' },
      {
        label: '关于浏览器支持',
        onClick: () =>
          setDialog({
            type: 'info',
            title: '关于浏览器支持',
            icon: 'hint',
            message: '迅雷 5.9 支持 IE、360 浏览器、世界之窗等主流浏览器右键「使用迅雷下载」接管。',
          }),
      },
      {
        label: '关于磁力链接',
        onClick: () =>
          setDialog({
            type: 'info',
            title: '关于磁力链接',
            icon: 'tip',
            message: '磁力链接（Magnet URI）无需下载 .torrent 种子文件即可通过 DHT 网络直接定位并下载资源。',
          }),
      },
      {
        label: '检查更新',
        onClick: () =>
          setDialog({
            type: 'info',
            title: '检查更新',
            icon: 'info',
            message: '当前版本 5.9.13.1128 已是最新经典版，无需升级。',
          }),
      },
      { type: 'sep' },
      { label: '关于迅雷(A)...', onClick: () => setDialog({ type: 'about' }) },
    ];
  };

  const openContextMenuAt = (e: React.MouseEvent, entries: MenuEntry[]) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(e.clientX - rect.left, Math.max(8, rect.width - 190));
    const y = Math.min(e.clientY - rect.top, Math.max(8, rect.height - 260));
    setOpenMenu(null);
    setCtxMenu({ x, y, entries });
  };

  const openTaskContextMenu = (e: React.MouseEvent, task: XunleiTaskItem) => {
    if (!selectedIds.includes(task.id)) setSelectedIds([task.id]);
    const entries: MenuEntry[] = inTrash
      ? [
          { label: '还原任务(E)', onClick: () => handleRestoreTask(task) },
          { label: '彻底删除(D)', onClick: () => handleDeleteTask(task, true) },
          { type: 'sep' },
          { label: '全部还原', onClick: handleRestoreAll },
          { label: '清空垃圾箱', onClick: handleEmptyTrash },
        ]
      : [
          {
            label: task.status === 'downloading' ? '暂停(P)' : '开始(S)',
            disabled: task.status === 'done',
            onClick: () => onTogglePause(task.id),
          },
          {
            label: '打开(O)',
            disabled: task.status !== 'done',
            onClick: () => showToast(`正在打开：${config.defaultSaveDir}${task.name}`),
          },
          { label: '打开文件夹(F)', onClick: () => showToast(`已定位目录：${config.defaultSaveDir}`) },
          { type: 'sep' },
          { label: '复制网址到剪贴板(C)', onClick: () => handleCopyUrl(task) },
          { label: '重命名(R)...', onClick: () => setDialog({ type: 'rename', taskId: task.id }) },
          { label: '查看 MD5...', onClick: () => setDialog({ type: 'md5', taskId: task.id }) },
          { label: '删除任务(T)', onClick: () => handleDeleteTask(task, false) },
          { type: 'sep' },
          { label: '高速通道加速 (VIP)', onClick: () => setDialog({ type: 'vip', tab: 'speed' }) },
          { label: '加入离线下载', onClick: () => openOrFocusTab('offline', '离线下载') },
          { type: 'sep' },
          { label: '属性(P)...', onClick: () => setDialog({ type: 'props', taskId: task.id }) },
        ];
    openContextMenuAt(e, entries);
  };

  const renderMenuList = (entries: MenuEntry[]) =>
    entries.map((item, idx) =>
      item.type === 'sep' ? (
        <div key={`sep-${idx}`} className="t5-dropdown-sep" />
      ) : (
        <button
          key={`${item.label}-${idx}`}
          type="button"
          className="t5-dropdown-item"
          disabled={item.disabled}
          onClick={() => {
            setOpenMenu(null);
            setCtxMenu(null);
            item.onClick?.();
          }}
        >
          <span>
            {item.checked && <span className="t5-dropdown-check">✓</span>}
            {item.label}
          </span>
          {item.shortcut && <span className="t5-dropdown-key">{item.shortcut}</span>}
        </button>
      ),
    );

  // Build 28-cell deterministic block map for selected task
  const blockCells = useMemo(() => {
    if (!selected) return [];
    const total = 28;
    const filled = Math.round((Math.max(0, Math.min(100, selected.progress)) / 100) * total);
    const cells: number[] = [];
    for (let i = 0; i < total; i++) {
      if (i < filled) cells.push((i + selected.id.length) % 3 === 0 ? 0 : 1);
      else cells.push(5);
    }
    return cells;
  }, [selected]);

  const searchResults = useMemo(() => {
    const q = submittedSearch.trim().toLowerCase();
    return GOUGOU_CATALOG.filter((item) => {
      const catOk = gougouCat === '全部' || item.cat === gougouCat;
      const qOk = !q || item.name.toLowerCase().includes(q) || item.cat.includes(q);
      return catOk && qOk;
    });
  }, [submittedSearch, gougouCat]);

  return (
    <div className="t5-root" ref={rootRef}>
      {/* 1. Top Titlebar (23px, official thunderframe top slices) */}
      <div className="t5-titlebar">
        <div className="t5-frame-tl" data-window-drag="true" />
        <div className="t5-frame-tm">
          <div className="t5-menubar" onMouseDown={(e) => e.stopPropagation()}>
            {TOP_MENUS.map((m) => (
              <div key={m.id} className="t5-menu-wrap">
                <button
                  type="button"
                  data-director-id={`xunlei.menu.${m.id}`}
                  className={`t5-menu-item ${openMenu === m.id ? 'open' : ''}`}
                  onClick={() => setOpenMenu((cur) => (cur === m.id ? null : m.id))}
                  onMouseEnter={() => {
                    if (openMenu && openMenu !== m.id) setOpenMenu(m.id);
                  }}
                >
                  {m.label}
                </button>
                {openMenu === m.id && (
                  <div className="t5-dropdown" role="menu">
                    {renderMenuList(getTopMenuEntries(m.id))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="t5-title-drag" data-window-drag="true" />
        </div>
        <div className="t5-frame-tr" data-window-drag="true" />

        <div className="t5-sysbtns">
          <button type="button" className="t5-sysbtn t5-sysbtn-min" title="最小化" onClick={onMinimize} />
          <button
            type="button"
            className={`t5-sysbtn ${maximized ? 't5-sysbtn-restore' : 't5-sysbtn-max'}`}
            title={maximized ? '还原' : '最大化'}
            onClick={onToggleMaximize}
          />
          <button type="button" className="t5-sysbtn t5-sysbtn-close" title="关闭" onClick={onClose} />
        </div>
      </div>

      {/* 2. Middle Frame Shell */}
      <div className="t5-middle-shell">
        <div className="t5-frame-l" />
        <div className="t5-client">
          {/* 3. Banner & Gougou Search */}
          <div className="t5-banner">
            <div className="t5-banner-brand" />
            <div className="t5-gougou">
              <div className="t5-gougou-cats">
                {GOUGOU_CATS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`t5-gougou-cat ${gougouCat === cat ? 'active' : ''}`}
                    onClick={() => setGougouCat(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <form
                className="t5-gougou-box"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSubmittedSearch(searchQuery);
                  openOrFocusTab('search', `狗狗搜索${searchQuery.trim() ? `: ${searchQuery.trim().slice(0, 6)}` : ''}`);
                }}
              >
                <div className="t5-gougou-logo" title="狗狗搜索" />
                <div className="t5-gougou-input-wrap">
                  <input
                    type="text"
                    className="t5-gougou-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`搜索${gougouCat === '全部' ? '影视、音乐、软件、游戏' : gougouCat}...`}
                  />
                </div>
                <button type="submit" className="t5-gougou-btn" title="狗狗搜索" aria-label="搜索" />
              </form>
            </div>
          </div>

          {/* 4. Main Toolbar */}
          <div className="t5-toolbar">
            {inTrash && activePageTab === 'downloads' ? (
              <>
                <button
                  type="button"
                  className="t5-tb-btn"
                  disabled={!selected}
                  onClick={() => selected && handleRestoreTask(selected)}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '-270px 0' }} />
                  <span>还原</span>
                </button>
                <button
                  type="button"
                  className="t5-tb-btn"
                  disabled={!selected}
                  onClick={() => selected && handleDeleteTask(selected, true)}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '-90px 0' }} />
                  <span>彻底删除</span>
                </button>
                <button
                  type="button"
                  className="t5-tb-btn"
                  disabled={trash.length === 0}
                  onClick={handleEmptyTrash}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '-300px 0' }} />
                  <span>清空</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="t5-tb-btn"
                  data-director-id="xunlei.toolbar.new"
                  onClick={() => setDialog({ type: 'new-task', mode: 'normal' })}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '0 0' }} />
                  <span>新建</span>
                </button>
                <button
                  type="button"
                  className="t5-tb-btn"
                  data-director-id="xunlei.toolbar.start"
                  disabled={!canStart}
                  onClick={() => selected && onTogglePause(selected.id)}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '-30px 0' }} />
                  <span>开始</span>
                </button>
                <button
                  type="button"
                  className="t5-tb-btn"
                  data-director-id="xunlei.toolbar.pause"
                  disabled={!canPause}
                  onClick={() => selected && onTogglePause(selected.id)}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '-60px 0' }} />
                  <span>暂停</span>
                </button>
                <button
                  type="button"
                  className="t5-tb-btn"
                  data-director-id="xunlei.toolbar.delete"
                  disabled={!canDelete}
                  onClick={() => selected && handleDeleteTask(selected, false)}
                >
                  <span className="t5-tb-ico" style={{ backgroundPosition: '-90px 0' }} />
                  <span>删除</span>
                </button>
              </>
            )}

            <div className="t5-tb-sep" />

            <button
              type="button"
              className="t5-tb-btn"
              disabled={!canOpen}
              onClick={() => selected && showToast(`正在打开：${config.defaultSaveDir}${selected.name}`)}
            >
              <span className="t5-tb-ico" style={{ backgroundPosition: '-120px 0' }} />
              <span>打开</span>
            </button>
            <button
              type="button"
              className="t5-tb-btn"
              disabled={!selected || inTrash}
              onClick={() => showToast(`已定位目录：${config.defaultSaveDir}`)}
            >
              <span className="t5-tb-ico" style={{ backgroundPosition: '-150px 0' }} />
              <span>打开目录</span>
            </button>

            <div className="t5-tb-sep" />

            <button
              type="button"
              className="t5-tb-btn"
              data-director-id="xunlei.toolbar.config"
              onClick={() => setDialog({ type: 'config', section: 'normal' })}
            >
              <span className="t5-tb-ico" style={{ backgroundPosition: '-180px 0' }} />
              <span>配置</span>
            </button>
            <button
              type="button"
              className="t5-tb-btn"
              onClick={() => setDialog({ type: 'vip', tab: 'speed' })}
            >
              <span className="t5-tb-ico" style={{ backgroundPosition: '-210px 0' }} />
              <span>迅雷会员</span>
            </button>
            <button
              type="button"
              className="t5-tb-btn"
              onClick={() => openOrFocusTab('kankan', '迅雷看看')}
            >
              <span className="t5-tb-ico" style={{ backgroundPosition: '-240px 0' }} />
              <span>看看</span>
            </button>
            <button
              type="button"
              className="t5-tb-btn"
              onClick={() => openOrFocusTab('game', '迅雷游戏')}
            >
              <span className="t5-tb-ico t5-tb-ico-game" />
              <span>游戏</span>
            </button>
          </div>

          {/* 5. Main Split Workspace */}
          <div className="t5-workspace">
            {/* Left Category Sidebar */}
            <aside className="t5-sidebar">
              {/* Account Login Card */}
              <div
                className="t5-user-card"
                onClick={() => {
                  if (user) {
                    setDialog({ type: 'vip', tab: 'level' });
                  } else {
                    setDialog({ type: 'login' });
                  }
                }}
              >
                <img className="t5-user-avatar" src="/thunder5/ui/default_avatar.png" alt="" />
                <div className="t5-user-info">
                  <div className="t5-user-name">{user ? user.name : '登录迅雷账号'}</div>
                  <div className="t5-user-sub">
                    {user ? (
                      <>
                        <span className="t5-vip-pill">VIP2</span>
                        <span>等级 12</span>
                      </>
                    ) : (
                      <span>离线空间 · 加速升级</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Local Task Search */}
              <div className="t5-local-search">
                <img src="/thunder5/ui/task_search.png" alt="" width={13} height={13} />
                <input
                  type="text"
                  value={localFilter}
                  onChange={(e) => setLocalFilter(e.target.value)}
                  placeholder="筛选本地任务..."
                />
              </div>

              <div className="t5-sidebar-header">
                <div className="t5-my-download-title" aria-label="我的下载" />
              </div>
              <div className="t5-cat-list">
                <button
                  type="button"
                  className={`t5-cat-item ${category === 'all' && activePageTab === 'downloads' ? 'active' : ''}`}
                  onClick={() => {
                    setCategory('all');
                    setActivePageTab('downloads');
                  }}
                >
                  <span className="t5-cat-toggle spacer" />
                  <img className="t5-cat-ico" src="/thunder5/cat/AllTask.png" alt="" />
                  <span className="t5-cat-label">全部任务 ({tasks.length})</span>
                </button>
                <button
                  type="button"
                  className={`t5-cat-item ${category === 'downloading' && activePageTab === 'downloads' ? 'active' : ''}`}
                  onClick={() => {
                    setCategory('downloading');
                    setActivePageTab('downloads');
                  }}
                >
                  <span className="t5-cat-toggle spacer" />
                  <img className="t5-cat-ico" src="/thunder5/cat/DownloadingTask.png" alt="" />
                  <span className="t5-cat-label">正在下载 ({activeCount})</span>
                </button>
                <button
                  type="button"
                  className={`t5-cat-item ${category === 'completed' && activePageTab === 'downloads' ? 'active' : ''}`}
                  onClick={() => {
                    setCategory('completed');
                    setActivePageTab('downloads');
                  }}
                >
                  <span
                    className="t5-cat-toggle"
                    style={{
                      backgroundImage: `url('/thunder5/${completedExpanded ? 'collapse.png' : 'expand.png'}')`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCompletedExpanded((v) => !v);
                    }}
                  />
                  <img className="t5-cat-ico" src="/thunder5/cat/FinishTask.png" alt="" />
                  <span className="t5-cat-label">已完成 ({doneCount})</span>
                </button>
                {completedExpanded &&
                  COMPLETED_SUBCATS.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      className={`t5-cat-item child ${category === sub.id && activePageTab === 'downloads' ? 'active' : ''}`}
                      onClick={() => {
                        setCategory(sub.id);
                        setActivePageTab('downloads');
                      }}
                    >
                      <img className="t5-cat-ico" src={`/thunder5/cat/${sub.icon}`} alt="" />
                      <span className="t5-cat-label">{sub.label}</span>
                    </button>
                  ))}
                <button
                  type="button"
                  className={`t5-cat-item ${category === 'trash' && activePageTab === 'downloads' ? 'active' : ''}`}
                  onClick={() => {
                    setCategory('trash');
                    setActivePageTab('downloads');
                  }}
                  onContextMenu={(e) =>
                    openContextMenuAt(e, [
                      { label: '全部还原(E)', disabled: trash.length === 0, onClick: handleRestoreAll },
                      { label: '清空垃圾箱(D)', disabled: trash.length === 0, onClick: handleEmptyTrash },
                    ])
                  }
                >
                  <span className="t5-cat-toggle spacer" />
                  <img className="t5-cat-ico" src="/thunder5/cat/Rubbish.png" alt="" />
                  <span className="t5-cat-label">垃圾箱 ({trash.length})</span>
                </button>
              </div>

              {/* Official Thunder Toolbox */}
              {showToolbox && (
                <div className="t5-toolbox">
                  <div className="t5-toolbox-head">
                    <img src="/thunder5/ui/toolbox_title_text.png" alt="迅雷工具箱" width={53} height={16} />
                  </div>
                  <div className="t5-toolbox-grid">
                    <button type="button" className="t5-tbx-item" onClick={() => openOrFocusTab('offline', '离线下载')}>
                      <img src="/thunder5/tbx/offline.png" alt="" />
                      <span>离线下载</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => openOrFocusTab('kankan', '迅雷看看')}>
                      <img src="/thunder5/tbx/kankan.png" alt="" />
                      <span>迅雷看看</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => setDialog({ type: 'vip', tab: 'speed' })}>
                      <img src="/thunder5/tbx/speedup.png" alt="" />
                      <span>瞬间加速</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => setDialog({ type: 'md5', taskId: selected?.id })}>
                      <img src="/thunder5/tbx/md5.png" alt="" />
                      <span>MD5校验</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => setDialog({ type: 'safe-check' })}>
                      <img src="/thunder5/tbx/safe.png" alt="" />
                      <span>安全检查</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => setDialog({ type: 'scheme' })}>
                      <img src="/thunder5/tbx/softmgr.png" alt="" />
                      <span>计划任务</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => openOrFocusTab('game', '迅雷游戏')}>
                      <img src="/thunder5/tbx/game.png" alt="" />
                      <span>迅雷游戏</span>
                    </button>
                    <button type="button" className="t5-tbx-item" onClick={() => openOrFocusTab('flow', '流量监控')}>
                      <img src="/thunder5/tbx/flow.png" alt="" />
                      <span>流量监控</span>
                    </button>
                  </div>
                </div>
              )}
            </aside>

            {/* Right Column: Optional Multi-Tab Strip + Active View */}
            <div className="t5-right-col">
              {pageTabs.length > 1 && (
                <div className="t5-maintabs">
                  {pageTabs.map((tab) => (
                    <div
                      key={tab.id}
                      className={`t5-maintab ${activePageTab === tab.id ? 'active' : ''}`}
                      onClick={() => setActivePageTab(tab.id)}
                    >
                      <span>{tab.label}</span>
                      {tab.id !== 'downloads' && (
                        <span
                          className="t5-maintab-x"
                          onClick={(e) => {
                            e.stopPropagation();
                            closePageTab(tab.id);
                          }}
                        >
                          ×
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {activePageTab === 'downloads' ? (
                <>
                  <div className="t5-table-wrap">
                    <div className="t5-table-head">
                      <div className="t5-th t5-col-status">状态</div>
                      <div className="t5-th t5-col-name">文件名</div>
                      <div className="t5-th t5-col-size">大小</div>
                      <div className="t5-th t5-col-prog">进度</div>
                      <div className="t5-th t5-col-speed">速度</div>
                      <div className="t5-th t5-col-eta">剩余时间</div>
                    </div>
                    <div className="t5-table-body" data-director-id="xunlei.list">
                      {visibleTasks.length === 0 ? (
                        <div className="t5-empty">
                          {inTrash ? '垃圾箱为空' : '当前分类没有下载任务'}
                        </div>
                      ) : (
                        visibleTasks.map((task, idx) => {
                          const meta = STATUS_META[task.status];
                          const isSel = selectedIds.includes(task.id) || (selectedIds.length === 0 && selected?.id === task.id);
                          const pct = Math.max(0, Math.min(100, task.progress));
                          return (
                            <div
                              key={task.id}
                              data-director-id="xunlei.task"
                              data-director-subid={`xunlei.task:${task.id}`}
                              className={`t5-row ${idx % 2 === 1 ? 'odd' : ''} ${isSel ? 'selected' : ''}`}
                              onClick={(e) => {
                                if (e.ctrlKey || e.metaKey) {
                                  setSelectedIds((prev) =>
                                    prev.includes(task.id) ? prev.filter((id) => id !== task.id) : [...prev, task.id],
                                  );
                                } else {
                                  setSelectedIds([task.id]);
                                }
                              }}
                              onContextMenu={(e) => openTaskContextMenu(e, task)}
                            >
                              <div className="t5-td t5-col-status" title={meta.text}>
                                <span
                                  className="t5-status-ico"
                                  style={{ backgroundPosition: `${-meta.spriteIdx * 15}px 0` }}
                                />
                              </div>
                              <div className="t5-td t5-col-name" title={task.name}>
                                <span className="t5-name-text">{task.name}</span>
                              </div>
                              <div className="t5-td t5-col-size">{task.size}</div>
                              <div className="t5-td t5-col-prog">
                                <div className="t5-prog-track">
                                  <div className="t5-prog-clip">
                                    {pct > 0 && (
                                      <div className="t5-prog-fill" style={{ width: `${pct}%`, minWidth: 8 }} />
                                    )}
                                  </div>
                                </div>
                                <span className="t5-prog-pct">{formatPct(pct)}</span>
                              </div>
                              <div
                                className="t5-td t5-col-speed"
                                style={task.status === 'stalled' ? { color: '#b45f06' } : undefined}
                              >
                                {task.status === 'done' ? '--' : task.speed}
                              </div>
                              <div className="t5-td t5-col-eta">
                                {task.status === 'done' ? task.eta || '已完成' : task.eta || '--'}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Bottom Task Info Panel */}
                  {showDetailPanel && (
                    <div className="t5-detail-panel">
                      <div className="t5-tabs">
                        {[
                          { id: 'info' as const, label: '详细信息' },
                          { id: 'url' as const, label: '原始地址' },
                          { id: 'log' as const, label: '下载日志' },
                          { id: 'files' as const, label: '文件列表' },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            className={`t5-tab ${detailTab === tab.id ? 'active' : ''}`}
                            onClick={() => setDetailTab(tab.id)}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <div className="t5-detail-body">
                        {!selected ? (
                          <div style={{ color: '#6b84a3', paddingTop: 18 }}>
                            请选择一个下载任务以查看详细信息。
                          </div>
                        ) : detailTab === 'info' ? (
                          <>
                            <div className="t5-detail-grid">
                              <div className="t5-detail-kv">
                                <span className="t5-detail-k">文件名：</span>
                                <span className="t5-detail-v" title={selected.name}>{selected.name}</span>
                              </div>
                              <div className="t5-detail-kv">
                                <span className="t5-detail-k">文件大小：</span>
                                <span className="t5-detail-v">{selected.size}</span>
                              </div>
                              <div className="t5-detail-kv">
                                <span className="t5-detail-k">任务状态：</span>
                                <span className="t5-detail-v" style={{ color: STATUS_META[selected.status].color, fontWeight: 700 }}>
                                  {STATUS_META[selected.status].text}
                                </span>
                              </div>
                              <div className="t5-detail-kv">
                                <span className="t5-detail-k">平均速度：</span>
                                <span className="t5-detail-v">{selected.speed}</span>
                              </div>
                              <div className="t5-detail-kv">
                                <span className="t5-detail-k">保存目录：</span>
                                <span className="t5-detail-v">{config.defaultSaveDir}</span>
                              </div>
                              <div className="t5-detail-kv">
                                <span className="t5-detail-k">连接资源：</span>
                                <span className="t5-detail-v">
                                  {selected.status === 'stalled'
                                    ? '0/0 (正在搜索候选资源...)'
                                    : selected.status === 'done'
                                      ? '校验完成 (SHA1 正常)'
                                      : selected.status === 'paused'
                                        ? '0/16 (已暂停)'
                                        : '18/42 (P2SP 加速中)'}
                                </span>
                              </div>
                            </div>
                            <div className="t5-blocks-row">
                              <span className="t5-detail-k">区块进度：</span>
                              <div className="t5-blocks-strip" aria-label="区块下载状态">
                                {blockCells.map((idx, i) => (
                                  <span
                                    key={i}
                                    className="t5-block-cell"
                                    style={{ backgroundPosition: `${-idx * 10}px 0` }}
                                  />
                                ))}
                              </div>
                              <span style={{ color: '#4b6e9b', fontSize: 11 }}>{formatPct(selected.progress)}</span>
                            </div>
                          </>
                        ) : detailTab === 'url' ? (
                          <div>
                            <div className="t5-detail-k">原始下载链接 (HTTP)：</div>
                            <div className="t5-url-box">
                              {`http://down.sandai.net/thunder5/mirror/${encodeURIComponent(selected.name)}`}
                            </div>
                            <div className="t5-detail-k" style={{ marginTop: 6 }}>迅雷专用链：</div>
                            <div className="t5-url-box">
                              {`thunder://QUFodHRwOi8vZG93bi5zYW5kYWkubmV0Ly${selected.id.replace(/[^a-zA-Z0-9]/g, '')}==`}
                            </div>
                          </div>
                        ) : detailTab === 'log' ? (
                          <div>
                            <div className="t5-log-line">[14:21:03] 开始创建任务：{selected.name} ({selected.size})</div>
                            <div className="t5-log-line">[14:21:04] 正在连接原始地址并查询迅雷 P2SP 资源服务器...</div>
                            {selected.status === 'stalled' ? (
                              <>
                                <div className="t5-log-line warn">[14:28:47] 原始服务器响应超时，当前速度 0 KB/s，等待可用候补节点...</div>
                                <div className="t5-log-line warn">[14:29:15] 进度停留在 {formatPct(selected.progress)}，已启用智能重试。</div>
                              </>
                            ) : selected.status === 'error' ? (
                              <div className="t5-log-line err">[14:25:12] 无法读取远程文件流，任务已中止 (错误码 404)。</div>
                            ) : selected.status === 'done' ? (
                              <div className="t5-log-line">[14:26:40] 所有数据块接收完毕，文件校验通过，任务已完成！</div>
                            ) : (
                              <div className="t5-log-line">[14:21:05] 成功接入 18 个高速 P2SP 候选节点，当前速度 {selected.speed}。</div>
                            )}
                          </div>
                        ) : (
                          <div className="t5-detail-kv" style={{ paddingTop: 4 }}>
                            <span className="t5-detail-v" style={{ flex: 1 }}>{selected.name}</span>
                            <span style={{ color: '#4b6e9b', width: 90, textAlign: 'right' }}>{selected.size}</span>
                            <span style={{ color: '#175ea8', width: 64, textAlign: 'right' }}>{formatPct(selected.progress)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : activePageTab === 'search' ? (
                <div className="t5-subpage">
                  <div className="t5-subpage-bar">
                    <span>
                      <strong>狗狗搜索</strong> — 分类：{gougouCat}
                      {submittedSearch.trim() ? ` · 关键词：“${submittedSearch.trim()}”` : ' · 2010 热门资源'}
                    </span>
                    <span>共找到 {searchResults.length} 条资源</span>
                  </div>
                  <div className="t5-subpage-scroll">
                    {searchResults.length === 0 ? (
                      <div className="t5-empty">未找到匹配的资源，请尝试其他关键词或切换「全部」分类。</div>
                    ) : (
                      searchResults.map((item) => (
                        <div key={item.name} className="t5-result-row">
                          <div style={{ minWidth: 0 }}>
                            <div className="t5-result-title">{item.name}</div>
                            <div className="t5-result-meta">
                              类型：{item.cat} · 大小：{item.size} · 有效率：{item.hot} · 安全检测通过
                            </div>
                          </div>
                          <button
                            type="button"
                            className="t5-mini-btn"
                            onClick={() => handleAddAndSwitch(item.name)}
                          >
                            迅雷下载
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : activePageTab === 'kankan' ? (
                <div className="t5-subpage">
                  <div className="t5-subpage-bar">
                    <span><strong>迅雷看看</strong> — 2010 高清影视点播与下载</span>
                    <span>支持边下边播</span>
                  </div>
                  <div className="t5-subpage-scroll">
                    <div className="t5-card-grid">
                      {KANKAN_ITEMS.map((m) => (
                        <div key={m.title} className="t5-media-card">
                          <div className="t5-media-poster" style={{ background: m.bg }}>{m.title}</div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#123e75' }}>{m.title}</div>
                          <div style={{ fontSize: 11, color: '#617c9c' }}>{m.sub}</div>
                          <button type="button" className="t5-mini-btn" onClick={() => handleAddAndSwitch(m.file)}>
                            立即下载
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activePageTab === 'game' ? (
                <div className="t5-subpage">
                  <div className="t5-subpage-bar">
                    <span><strong>迅雷游戏大厅</strong> — 热门客户端高速下载</span>
                    <span>官方认证无毒</span>
                  </div>
                  <div className="t5-subpage-scroll">
                    <div className="t5-card-grid">
                      {GAME_ITEMS.map((g) => (
                        <div key={g.title} className="t5-media-card">
                          <div className="t5-media-poster" style={{ background: g.bg }}>{g.title}</div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#123e75' }}>{g.title}</div>
                          <div style={{ fontSize: 11, color: '#617c9c' }}>{g.sub}</div>
                          <button type="button" className="t5-mini-btn" onClick={() => handleAddAndSwitch(g.file)}>
                            高速下载
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activePageTab === 'offline' ? (
                <div className="t5-subpage">
                  <div className="t5-subpage-bar">
                    <span><strong>迅雷离线下载</strong> — 云端极速代下空间</span>
                    <span>{user ? '已登录 · 空间 1.2 GB / 100 GB' : '未登录'}</span>
                  </div>
                  <div className="t5-subpage-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {!user ? (
                      <div style={{ textAlign: 'center', paddingTop: 40, color: '#3b5e8a', lineHeight: '24px' }}>
                        <div>离线下载为迅雷会员专属特权，冷门资源由服务器先代下再高速取回本地。</div>
                        <button
                          type="button"
                          className="t5-dlg-btn"
                          style={{ marginTop: 10 }}
                          onClick={() => setDialog({ type: 'login' })}
                        >
                          立即登录迅雷账号
                        </button>
                      </div>
                    ) : (
                      tasks.map((t) => (
                        <div key={t.id} className="t5-result-row">
                          <div>
                            <div className="t5-result-title">{t.name}</div>
                            <div className="t5-result-meta">{t.size} · 云端状态：已完成缓存 100%</div>
                          </div>
                          <button
                            type="button"
                            className="t5-mini-btn"
                            onClick={() => showToast(`已启用离线通道取回：${t.name}`)}
                          >
                            取回本地
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="t5-subpage">
                  <div className="t5-subpage-bar">
                    <span><strong>实时流量监控</strong> — 全局带宽占用</span>
                    <span>模式：{config.downloadMode === 'fast' ? '高速下载' : `限速 ${config.maxDownKB} KB/s`}</span>
                  </div>
                  <div className="t5-subpage-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                      <div className="t5-media-card">
                        <span style={{ fontSize: 11, color: '#5b789a' }}>当前下载速度</span>
                        <span style={{ fontSize: 18, fontWeight: 700, color: '#1462b8', fontFamily: 'Tahoma' }}>
                          {formatTotalSpeed(totalDownKB)}
                        </span>
                      </div>
                      <div className="t5-media-card">
                        <span style={{ fontSize: 11, color: '#5b789a' }}>当前上传速度</span>
                        <span style={{ fontSize: 18, fontWeight: 700, color: '#1d7e3a', fontFamily: 'Tahoma' }}>
                          {activeCount > 0 && totalDownKB > 0 ? '14.2 KB/s' : '0.0 KB/s'}
                        </span>
                      </div>
                      <div className="t5-media-card">
                        <span style={{ fontSize: 11, color: '#5b789a' }}>全局活跃连接</span>
                        <span style={{ fontSize: 18, fontWeight: 700, color: '#b45f06', fontFamily: 'Tahoma' }}>
                          {activeCount * 18} / {config.globalMaxConn}
                        </span>
                      </div>
                    </div>
                    <div style={{ background: '#0e1d30', border: '1px solid #4c74a6', height: 120, padding: '10px 8px', display: 'flex', alignItems: 'flex-end', gap: 4 }}>
                      {[28, 35, 42, 39, 55, 62, 58, 70, 68, 76, 82, 74, 69, 78, 84, 80, 72, 77, 85, 79].map((v, i) => (
                        <div
                          key={i}
                          style={{
                            flex: 1,
                            height: `${totalDownKB > 0 ? Math.max(8, Math.round((v / 100) * 95)) : 4}%`,
                            background: 'linear-gradient(180deg, #52c4ff 0%, #1d74d1 100%)',
                            borderRadius: '1px 1px 0 0',
                          }}
                        />
                      ))}
                    </div>
                    <div>
                      <button type="button" className="t5-dlg-btn" onClick={() => setDialog({ type: 'speed-limit' })}>
                        调整限速设置...
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="t5-frame-r" />
      </div>

      {/* 6. Bottom Status Bar */}
      <div className="t5-statusbar">
        <div className="t5-frame-bl" />
        <div className="t5-frame-bm">
          <div className="t5-sb-group">
            <span>迅雷 5.9</span>
            <span>任务总数: {tasks.length}</span>
            <span>正在下载: {activeCount}</span>
            <span>已完成: {doneCount}</span>
            {config.shutdownAfterDone && <span style={{ color: '#ffe58f' }}>[完成后关机]</span>}
          </div>
          <div className="t5-sb-group">
            <span>下载: {formatTotalSpeed(totalDownKB)}</span>
            <span>上传: {activeCount > 0 && totalDownKB > 0 ? '14.2 KB/s' : '0.0 KB/s'}</span>
            <button
              type="button"
              className="t5-sb-btn"
              onClick={() => setDialog({ type: 'speed-limit' })}
            >
              {config.downloadMode === 'fast' ? '高速下载' : `限速 ${config.maxDownKB}K`}
            </button>
          </div>
        </div>
        <div className="t5-frame-br" />
      </div>

      {/* Floating Speed Window */}
      {config.showFloatWindow && (
        <div
          className="t5-float-win"
          style={{ opacity: config.floatOpacity / 100 }}
          title="迅雷悬浮窗（点击打开流量监控）"
          onClick={() => openOrFocusTab('flow', '流量监控')}
        >
          <span className="t5-float-speed">{Math.round(totalDownKB)}K</span>
        </div>
      )}

      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <div
          className="t5-ctxmenu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {renderMenuList(ctxMenu.entries)}
        </div>
      )}

      {/* Toast */}
      {toast && <div className="t5-toast">{toast}</div>}

      {/* Official Sub-Dialogs */}
      {dialog && (
        <Thunder5Dialogs
          dialog={dialog}
          config={config}
          tasks={tasks}
          onClose={() => setDialog(null)}
          onSaveConfig={(next) => {
            setConfig(next);
            showToast('配置已保存。');
          }}
          onAddTask={handleAddAndSwitch}
          onRenameTask={(id, newName) => {
            onRenameTask?.(id, newName);
            showToast(`已重命名为：${newName}`);
          }}
          onLogin={(username) => {
            setUser({ name: username.split('@')[0], vip: true });
            showToast(`欢迎回来，${username.split('@')[0]}！`);
          }}
          onToast={showToast}
        />
      )}
    </div>
  );
};
