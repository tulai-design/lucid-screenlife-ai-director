import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { SIMULATOR_PATH, type StageProps } from '../registry';
import { win7 } from './manifest';
import './styles/fonts.css';
import './styles/win7-aero.css';
import './styles/qq2010.css';
import './styles/qqmusic.css';
import './styles/safe360.css';
import './styles/meitu.css';
import './styles/qqplayer.css';
import './styles/thunder5.css';
import './styles/web2010.css';
import './director/director.css';
import {
  AeroColorId,
  AppId,
  BalloonNotification,
  BsodConfig,
  DeletedFile,
  DesktopIconItem,
  ScreensaverId,
  SystemDialogRequest,
  SystemPhase,
  WallpaperId,
  WindowInstance,
} from './types/os';
import {
  QQ2010SkinId,
  QQCallState,
  QQFontStyle,
  QQFriend,
  QQGroup,
  QQMessage,
  QQStatus,
  QQUserProfile,
} from './types/qq';
import {
  DEFAULT_USER_PROFILE,
  formatTimeNow,
  generateGroupReply,
  generateNostalgicReply,
  INITIAL_MESSAGES,
  INITIAL_QQ_FRIENDS,
  INITIAL_QQ_GROUPS,
} from './data/qqData';
import { soundEngine } from './utils/sound';
import { cursorActivity } from './utils/cursorActivity';
import { BootScreen, TurnOffDialog } from './components/xp/BootScreen';
import { Desktop, IconHydrateState } from './components/xp/Desktop';
import { Taskbar, QQTrayUnreadItem } from './components/xp/Taskbar';
import { StartMenu } from './components/xp/StartMenu';
import { renderAppIcon, SnapZone, XpWindow } from './components/xp/XpWindow';
import { RunDialog } from './components/xp/RunDialog';
import { ScreensaverOverlay } from './components/xp/ScreensaverOverlay';
import { Win7MessageBox } from './components/xp/Win7MessageBox';
import { Win7Bsod } from './components/xp/Win7Bsod';
import { MyComputer } from './components/apps/MyComputer';
import { IE6, type IeTabCommand } from './components/apps/IE6';
import { createInitialVfs, type VfsNode } from './data/vfs';
import { Notepad } from './components/apps/Notepad';
import { Minesweeper } from './components/apps/Minesweeper';
import { Calculator } from './components/apps/Calculator';
import { CmdPrompt, type CmdRunCommand } from './components/apps/CmdPrompt';
import { RecycleBin } from './components/apps/RecycleBin';
import { AERO_COLORS, DisplayProps, WALLPAPER_STYLES } from './components/apps/DisplayProps';
import { SoundDialog } from './components/apps/SoundDialog';
import { ScreenSaverDialog } from './components/apps/ScreenSaverDialog';
import { MousePropsDialog } from './components/apps/MousePropsDialog';
import {
  CameraStage,
  INITIAL_CAMERA_STATE,
  INITIAL_CURSOR_STATE,
  INITIAL_IME_STATE,
  INITIAL_SUBTITLE_STATE,
} from './director/CameraStage';
import { SogouStatusBar } from './components/xp/SogouIme';
import { cameraWithFade, DirectorEngine } from './director/DirectorEngine';
import { parseDirectorScript } from './director/parser';
import { SAMPLE_STORIES } from './director/sampleStories';
import { loadStoryProject } from '../../director/storyLoader';
import { startStageCheckFrame } from '../../director/stageCheckFrame';
import {
  INITIAL_STAGE_PROGRESS,
  STAGE_READY,
  STUDIO_PATH,
  type DirectorStageApi,
  type DirectorStatus,
  type StageProgress,
} from '../../director/stageApi';
import {
  CameraState,
  DirectorBridge,
  DirectorIePage,
  GhostCursorState,
  SogouImeState,
  SubtitleState,
} from './director/types';
import { TaskManager, type CustomTaskProcess } from './components/apps/TaskManager';
import { QQPlayer, type QQPlayerCommand } from './components/apps/QQPlayer';
import { Thunder5, INITIAL_XUNLEI_TASKS, type XunleiTaskItem } from './components/apps/Thunder5';
import { QQMusic } from './components/apps/QQMusic';
import { QQMusicLyrics } from './components/apps/QQMusicLyrics';
import { Safe360 } from './components/apps/Safe360';
import { SoftMgr360 } from './components/apps/SoftMgr360';
import { MeituXiuXiu } from './components/apps/MeituXiuXiu';
import { MeituKanKan } from './components/apps/MeituKanKan';
import { musicPlayer } from './utils/musicPlayer';
import { QQLogin, SavedQQAccount } from './components/qq/QQLogin';
import { QQMainPanel } from './components/qq/QQMainPanel';
import { QQChatWindow } from './components/qq/QQChatWindow';
import { groupPresence, groupRoster } from './director/groupRoster';
import { QQFindDialog } from './components/qq/QQFindDialog';
import {
  QQAboutDialog,
  QQMsgBoxDialog,
  QQMsgMgrDialog,
  QQProfileDialog,
  QQSettingsDialog,
} from './components/qq/QQInternalDialogs';

const getDesktopRowsPerCol = () => {
  if (typeof window === 'undefined') return 8;
  return Math.max(1, Math.floor((window.innerHeight - 52) / 88));
};

const arrangeIconsColumnFirst = (list: DesktopIconItem[]): DesktopIconItem[] => {
  const rowsPerCol = getDesktopRowsPerCol();
  return list.map((ic, idx) => ({
    ...ic,
    col: Math.floor(idx / rowsPerCol),
    row: idx % rowsPerCol,
  }));
};

const INITIAL_DESKTOP_ICONS: DesktopIconItem[] = [
  { id: 'ic-computer', label: '计算机', icon: 'my-computer', appId: 'my-computer', col: 0, row: 0 },
  { id: 'ic-docs', label: 'Administrator', icon: 'my-documents', appId: 'my-computer', payload: { initialPath: 'Administrator 的文档' }, col: 0, row: 1 },
  { id: 'ic-recycle', label: '回收站', icon: 'recycle-bin', appId: 'recycle-bin', col: 0, row: 2 },
  { id: 'ic-ie', label: 'Internet Explorer', icon: 'ie6', appId: 'ie6', col: 0, row: 3 },
  { id: 'ic-qq', label: 'QQ2010', icon: 'qq', appId: 'qq-login', col: 0, row: 4 },
  { id: 'ic-qqmusic', label: 'QQ音乐', icon: 'qq-music', appId: 'qq-music', col: 0, row: 5 },
  { id: 'ic-notepad', label: '记事本', icon: 'notepad', appId: 'notepad', col: 0, row: 6 },
  { id: 'ic-calc', label: '计算器', icon: 'calculator', appId: 'calculator', col: 0, row: 7 },
  { id: 'ic-mine', label: '扫雷', icon: 'minesweeper', appId: 'minesweeper', col: 1, row: 0 },
  // 360安全卫士 7.3 & 自动附带的 360软件管家 2.7 (clickable 1:1 recreations!)
  { id: 'ic-360safe', label: '360安全卫士', icon: '360safe', appId: '360-safe', col: 1, row: 1 },
  { id: 'ic-360softmgr', label: '360软件管家', icon: '360softmgr', appId: '360-softmgr', col: 1, row: 2 },
  // 美图秀秀 & 美图看看 (clickable 1:1 recreations!)
  { id: 'ic-meitu-xx', label: '美图秀秀', icon: 'meitu-xiuxiu', appId: 'meitu-xiuxiu', col: 1, row: 3 },
  { id: 'ic-meitu-kk', label: '美图看看', icon: 'meitu-kankan', appId: 'meitu-kankan', col: 1, row: 4 },
  // 2010 Popular Chinese PC Software
  { id: 'ic-360sd', label: '360杀毒', icon: '360sd', placeholder: true, col: 1, row: 5 },
  { id: 'ic-xunlei', label: '迅雷5', icon: 'xunlei', appId: 'xunlei', col: 1, row: 6 },
  { id: 'ic-pptv', label: 'PPTV网络电视', icon: 'pptv', placeholder: true, col: 1, row: 7 },
  { id: 'ic-qqplayer', label: 'QQ影音', icon: 'qq-player', appId: 'qq-player', col: 2, row: 0 },
  { id: 'ic-ps', label: 'Photoshop CS4', icon: 'ps', placeholder: true, col: 2, row: 1 },
  { id: 'ic-sogou', label: '搜狗高速浏览器', icon: 'sogou-browser', placeholder: true, col: 2, row: 2 },
  { id: 'ic-cf', label: '穿越火线', icon: 'cf', placeholder: true, col: 2, row: 3 },
];

const INITIAL_DELETED: DeletedFile[] = [
  { id: 'del-1', name: 'QQ2008_Setup.exe', originalLocation: 'D:\\Downloads', size: '24.6 MB', deletedDate: '2010-08-07 20:15', type: '应用程序' },
  { id: 'del-2', name: '暑假作业计划.txt', originalLocation: 'C:\\Users\\Administrator\\Desktop', size: '2 KB', deletedDate: '2010-08-08 09:40', type: '文本文档' },
];

const OUTFITS = [
  'blue-street',
  'qq-star',
  'emo-prince',
  'sweet-pink',
  'cyber-gamer',
  'olympic-2008',
  'coder-cool',
  'blue-rose',
  'angel-crown',
];

export default function Win7Stage({ mode: stageUse }: StageProps) {
  const stageMode = stageUse !== 'simulator';
  const checkMode = stageUse === 'check' && window.parent !== window;
  const replayMode = stageUse === 'replay';
  const [phase, setPhase] = useState<SystemPhase>(stageMode ? 'desktop' : 'boot');
  const [wallpaper, setWallpaper] = useState<WallpaperId>('win7-default');
  const [aeroColor, setAeroColor] = useState<AeroColorId>('sky');
  const [aeroTransparent, setAeroTransparent] = useState(true);
  const [screensaver, setScreensaver] = useState<ScreensaverId>('mystify');
  const [screensaverWaitMin, setScreensaverWaitMin] = useState(3);
  const [screensaverText, setScreensaverText] = useState('Windows 7');
  const [activeScreensaver, setActiveScreensaver] = useState<Exclude<ScreensaverId, 'none'> | null>(null);
  const [snapPreview, setSnapPreview] = useState<SnapZone>(null);
  const [altTabOpen, setAltTabOpen] = useState(false);
  const [altTabIdx, setAltTabIdx] = useState(0);
  const [desktopIcons, setDesktopIcons] = useState<DesktopIconItem[]>(() =>
    arrangeIconsColumnFirst(INITIAL_DESKTOP_ICONS)
  );
  const [deletedFiles, setDeletedFiles] = useState<DeletedFile[]>(INITIAL_DELETED);

  const [windows, setWindows] = useState<WindowInstance[]>([]);
  const [activeWinId, setActiveWinId] = useState<string | null>(null);
  const zCounterRef = useRef(100);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [turnOffDialogOpen, setTurnOffDialogOpen] = useState(false);
  const [systemDialog, setSystemDialog] = useState<SystemDialogRequest | null>(null);
  const [bsodConfig, setBsodConfig] = useState<BsodConfig | null>(null);
  const [osUsername, setOsUsername] = useState('Administrator');
  const [osUserAvatarUrl, setOsUserAvatarUrl] = useState<string | undefined>(undefined);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string | null>(null);
  const [clockTimeOverride, setClockTimeOverride] = useState<string | null>(null);
  const clockTimeRef = useRef<string | null>(null);
  // A scripted minute is fixed. Appending wall-clock seconds can put a reply before its question.
  const formatStoryTimeNow = () => clockTimeRef.current?.trim() || formatTimeNow();
  const [clockDateOverride, setClockDateOverride] = useState<string | null>(null);
  const [bootSubPhasePref, setBootSubPhasePref] = useState<'bios' | 'video'>('bios');
  const [bootNonce, setBootNonce] = useState(0);
  const [aeroPeeking, setAeroPeeking] = useState(false);
  const [hydratingDesktop, setHydratingDesktop] = useState(false);
  const [trayHydrated, setTrayHydrated] = useState(true);
  const [qqScrollLockMap, setQqScrollLockMap] = useState<Record<string, boolean>>({});
  const [qqScrollBottomSignalMap, setQqScrollBottomSignalMap] = useState<Record<string, number>>({});
  const [ieCustomPages, setIeCustomPages] = useState<Record<string, DirectorIePage>>({});
  const [ieTabCommand, setIeTabCommand] = useState<IeTabCommand | null>(null);
  const ieCmdNonceRef = useRef(1);
  const [vfsState, setVfsState] = useState(() => createInitialVfs());
  const [qqCallMap, setQqCallMap] = useState<Record<string, QQCallState | null>>({});
  const [qqPlayerCommand, setQqPlayerCommand] = useState<QQPlayerCommand | null>(null);
  const qqPlayerCmdNonceRef = useRef(1);
  const [xunleiTasks, setXunleiTasks] = useState<XunleiTaskItem[]>(INITIAL_XUNLEI_TASKS);
  const [cmdCommand, setCmdCommand] = useState<CmdRunCommand | null>(null);
  const cmdCmdNonceRef = useRef(1);
  const [customProcesses, setCustomProcesses] = useState<CustomTaskProcess[]>([]);
  const [taskMgrProcsSignal, setTaskMgrProcsSignal] = useState(0);
  const [networkConnected, setNetworkConnected] = useState(true);
  const [iconHydration, setIconHydration] = useState<Record<string, IconHydrateState> | null>(null);

  const phaseRef = useRef(phase);
  const prevPhaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    if (phase !== 'desktop') {
      musicPlayer.pause();
    }
  }, [phase]);
  const pendingLaunchesRef = useRef<Set<string>>(new Set());
  const aeroPeekTimerRef = useRef<number | null>(null);
  const desktopIconsRef = useRef(desktopIcons);
  desktopIconsRef.current = desktopIcons;

  const showSystemDialog = useCallback((dialog: Omit<SystemDialogRequest, 'id'>) => {
    setSystemDialog({ ...dialog, id: `dlg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` });
  }, []);

  const triggerBsod = useCallback((cfg?: BsodConfig) => {
    setSystemDialog(null);
    setActiveScreensaver(null);
    setStartMenuOpen(false);
    setBsodConfig(cfg || {});
  }, []);

  // ==================== JSONL DIRECTOR & CINEMATOGRAPHY ENGINE ====================
  const [cameraState, setCameraState] = useState<CameraState>(INITIAL_CAMERA_STATE);
  const [ghostCursor, setGhostCursor] = useState<GhostCursorState>(INITIAL_CURSOR_STATE);
  const [subtitleState, setSubtitleState] = useState<SubtitleState>(INITIAL_SUBTITLE_STATE);
  const [imeState, setImeState] = useState<SogouImeState>(INITIAL_IME_STATE);
  const [directorStatus, setDirectorStatus] = useState<DirectorStatus>('idle');
  const [directorHudVisible] = useState(() => !stageMode && new URLSearchParams(window.location.search).get('hud') !== '0');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef(cameraState);
  cameraRef.current = cameraState;
  const cursorRef = useRef(ghostCursor);
  cursorRef.current = ghostCursor;
  const directorBridgeRef = useRef<DirectorBridge | null>(null);
  const [balloon, setBalloon] = useState<BalloonNotification | null>(null);

  // QQ 2010 State
  const [qqLoggedIn, setQqLoggedIn] = useState(false);
  const [qqAutoStart, setQqAutoStart] = useState(false); // Disabled by default; configurable via QQ Settings or os.config
  const [qqAutoLogin, setQqAutoLogin] = useState(false); // Disabled by default; configurable via QQ Settings / Login / os.config
  const [qqLoginMode, setQqLoginMode] = useState<'mini' | 'std'>('mini');
  const [qqLoginInitialAcct, setQqLoginInitialAcct] = useState<string>(DEFAULT_USER_PROFILE.qqNumber);
  const [qqLoginInitialPwd, setQqLoginInitialPwd] = useState<string>('20100808');
  const [qqSavedAccounts, setQqSavedAccounts] = useState<SavedQQAccount[]>([
    { qqNumber: '88482010', password: '20100808' },
    { qqNumber: '520131488', password: '20100808' },
    { qqNumber: '314237862', password: '20100808' },
  ]);
  const [qqSkinId, setQqSkinId] = useState<QQ2010SkinId>('color_1'); // Default QQ 2010 classic sky-blue (#1EA9E0)
  const [qqProfile, setQqProfile] = useState<QQUserProfile>(DEFAULT_USER_PROFILE);
  const [friends, setFriends] = useState<QQFriend[]>(INITIAL_QQ_FRIENDS);
  const [groupList, setGroups] = useState<QQGroup[]>(INITIAL_QQ_GROUPS);
  const groups = useMemo(() => groupPresence(groupList, qqProfile, friends), [groupList, qqProfile, friends]);
  const [messagesMap, setMessagesMap] = useState<Record<string, QQMessage[]>>(INITIAL_MESSAGES);
  const [recentIds, setRecentIds] = useState<string[]>(['f-2', 'f-3', 'g-1']);
  const [typingMap, setTypingMap] = useState<Record<string, boolean>>({});
  const [nudgingWinId, setNudgingWinId] = useState<string | null>(null);
  const ambientSentRef = useRef(false);
  const qqProfileRef = useRef<QQUserProfile>(qqProfile);
  qqProfileRef.current = qqProfile;
  const friendsRef = useRef<QQFriend[]>(friends);
  friendsRef.current = friends;

  const nextZ = () => {
    zCounterRef.current += 1;
    return zCounterRef.current;
  };

  const showBalloon = useCallback((title: string, message: string, icon: 'info' | 'qq' | 'warning' = 'info') => {
    const id = `b-${Date.now()}`;
    setBalloon({ id, title, message, icon });
    soundEngine.playXpBalloon();
    setTimeout(() => {
      setBalloon((cur) => (cur?.id === id ? null : cur));
    }, 6500);
  }, []);

  const computeMinimizeDelta = useCallback((win: WindowInstance): { dx: number; dy: number } => {
    const winCx = win.maximized ? window.innerWidth / 2 : win.x + win.width / 2;
    const winCy = win.maximized ? (window.innerHeight - 40) / 2 : win.y + win.height / 2;
    const tile = document.querySelector<HTMLElement>(`[data-win-tile-id="${win.id}"]`);
    if (tile) {
      const rect = tile.getBoundingClientRect();
      return {
        dx: rect.left + rect.width / 2 - winCx,
        dy: rect.top + rect.height / 2 - winCy,
      };
    }
    return { dx: -winCx * 0.25, dy: window.innerHeight - 20 - winCy };
  }, []);

  const focusWindow = useCallback(
    (id: string) => {
      const z = nextZ();
      let wasMinimized = false;
      setWindows((prev) =>
        prev.map((w) => {
          if (w.id !== id) return w;
          if (w.minimized) {
            wasMinimized = true;
            return {
              ...w,
              zIndex: z,
              minimized: false,
              flashing: false,
              animState: 'restoring',
              animDelta: computeMinimizeDelta(w),
            };
          }
          return { ...w, zIndex: z, flashing: false };
        })
      );
      setActiveWinId(id);
      if (wasMinimized) {
        window.setTimeout(() => {
          setWindows((prev) =>
            prev.map((w) => (w.id === id && w.animState === 'restoring' ? { ...w, animState: 'idle' } : w))
          );
        }, 265);
      }
    },
    [computeMinimizeDelta]
  );

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, animState: 'closing' } : w))
    );
    setActiveWinId((cur) => (cur === id ? null : cur));
    window.setTimeout(() => {
      setWindows((prev) => prev.filter((w) => w.id !== id));
    }, 215);
  }, []);

  const minimizeWindow = useCallback(
    (id: string) => {
      setWindows((prev) =>
        prev.map((w) => {
          if (w.id !== id) return w;
          return {
            ...w,
            animState: 'minimizing',
            animDelta: computeMinimizeDelta(w),
          };
        })
      );
      setActiveWinId((cur) => (cur === id ? null : cur));
      window.setTimeout(() => {
        setWindows((prev) =>
          prev.map((w) =>
            w.id === id && w.animState === 'minimizing'
              ? { ...w, minimized: true, animState: 'idle' }
              : w
          )
        );
      }, 265);
    },
    [computeMinimizeDelta]
  );

  const toggleMaximize = useCallback((id: string) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, maximized: !w.maximized, animBounds: true } : w))
    );
    window.setTimeout(() => {
      setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, animBounds: false } : w)));
    }, 220);
  }, []);

  const updateWindowRect = useCallback(
    (id: string, rect: { x: number; y: number; width: number; height: number }) => {
      setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, ...rect } : w)));
    },
    []
  );

  const handleAeroPeekChange = useCallback((peeking: boolean) => {
    if (aeroPeekTimerRef.current) {
      window.clearTimeout(aeroPeekTimerRef.current);
      aeroPeekTimerRef.current = null;
    }
    if (peeking) {
      aeroPeekTimerRef.current = window.setTimeout(() => setAeroPeeking(true), 220);
    } else {
      setAeroPeeking(false);
    }
  }, []);

  // Realistic 2010 HDD staggered desktop icon & taskbar hydration when entering desktop from login
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (phase === 'desktop' && (prev === 'welcome' || prev === 'boot')) {
      const iconsList = desktopIconsRef.current;
      const timers: number[] = [];

      setHydratingDesktop(true);
      setTrayHydrated(false);
      cursorActivity.trigger('working', 1650);

      const initMap: Record<string, IconHydrateState> = {};
      iconsList.forEach((ic) => {
        initMap[ic.id] = 'hidden';
      });
      setIconHydration(initMap);

      // Batch 1 (320ms): 计算机 & Administrator
      timers.push(
        window.setTimeout(() => {
          setIconHydration((cur) => {
            if (!cur) return cur;
            const next = { ...cur };
            iconsList.slice(0, 2).forEach((ic) => {
              next[ic.id] = 'ready';
            });
            return next;
          });
        }, 320)
      );

      // Batch 2 (650ms placeholder -> 820ms real icon): 回收站 & QQ2010
      timers.push(
        window.setTimeout(() => {
          setIconHydration((cur) => {
            if (!cur) return cur;
            const next = { ...cur };
            iconsList.slice(2, 4).forEach((ic) => {
              next[ic.id] = 'placeholder';
            });
            return next;
          });
        }, 650)
      );
      timers.push(
        window.setTimeout(() => {
          setIconHydration((cur) => {
            if (!cur) return cur;
            const next = { ...cur };
            iconsList.slice(2, 4).forEach((ic) => {
              next[ic.id] = 'ready';
            });
            return next;
          });
        }, 830)
      );

      // Batch 3 (1040ms placeholder -> 1200ms real icon): IE & 扫雷 & remaining icons
      timers.push(
        window.setTimeout(() => {
          setIconHydration((cur) => {
            if (!cur) return cur;
            const next = { ...cur };
            iconsList.slice(4).forEach((ic) => {
              next[ic.id] = 'placeholder';
            });
            return next;
          });
        }, 1040)
      );
      timers.push(
        window.setTimeout(() => {
          setIconHydration((cur) => {
            if (!cur) return cur;
            const next = { ...cur };
            iconsList.slice(4).forEach((ic) => {
              next[ic.id] = 'ready';
            });
            return next;
          });
        }, 1210)
      );

      // Tray icons hydrate at 1360ms
      timers.push(window.setTimeout(() => setTrayHydrated(true), 1360));

      // Finish desktop hydration at 1700ms
      timers.push(
        window.setTimeout(() => {
          setIconHydration(null);
          setHydratingDesktop(false);
        }, 1700)
      );

      return () => {
        timers.forEach((t) => window.clearTimeout(t));
      };
    }
  }, [phase]);

  const openApp = useCallback(
    (appId: AppId, payload?: Record<string, any>) => {
      setStartMenuOpen(false);

      if (appId === 'qq-login' && qqLoggedIn) {
        const existingMain = windows.find((w) => w.appId === 'qq-main');
        if (existingMain) {
          focusWindow(existingMain.id);
          return;
        }
        appId = 'qq-main';
      }

      const singletons: AppId[] = [
        'qq-login',
        'qq-main',
        'qq-find',
        'qq-msgbox',
        'qq-settings',
        'qq-about',
        'qq-music',
        '360-safe',
        '360-softmgr',
        'meitu-kankan',
        'qq-player',
        'xunlei',
        'task-manager',
        'display-props',
        'sound-props',
        'screensaver-props',
        'mouse-props',
        'run-dialog',
        'recycle-bin',
        'calculator',
        'minesweeper',
      ];
      if (singletons.includes(appId)) {
        const existing = windows.find((w) => w.appId === appId);
        if (existing) {
          focusWindow(existing.id);
          return;
        }
      }

      if (appId === 'qq-msgmgr') {
        const existingMgr = windows.find((w) => w.appId === 'qq-msgmgr');
        if (existingMgr) {
          if (payload?.initialTargetId) {
            setWindows((prev) =>
              prev.map((w) => (w.id === existingMgr.id ? { ...w, payload } : w))
            );
          }
          focusWindow(existingMgr.id);
          return;
        }
      }

      if (appId === 'qq-profile') {
        const existingProf = windows.find(
          (w) =>
            w.appId === 'qq-profile' &&
            (w.payload?.friendId || 'self') === (payload?.friendId || 'self')
        );
        if (existingProf) {
          focusWindow(existingProf.id);
          return;
        }
      }

      if (appId === 'qq-chat' && payload?.targetId) {
        const existingChat = windows.find(
          (w) => w.appId === 'qq-chat' && w.payload?.targetId === payload.targetId
        );
        if (existingChat) {
          focusWindow(existingChat.id);
          return;
        }
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight - 40;
      const offset = (windows.length % 6) * 24;
      const z = nextZ();
      const id = `win-${appId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

      let spec: Omit<WindowInstance, 'id' | 'zIndex' | 'minimized' | 'maximized'>;

      switch (appId) {
        case 'qq-login': {
          const isStd = qqLoginMode === 'std';
          const w = isStd ? 250 : 358;
          const h = isStd ? Math.min(561, vh - 36) : 318;
          spec = {
            appId,
            title: 'QQ2010',
            icon: 'qq',
            x: isStd ? Math.max(20, vw - 274) : Math.max(40, Math.round((vw - w) / 2)),
            y: isStd ? 16 : Math.max(30, Math.round((vh - h) / 2) - 10),
            width: w,
            height: h,
            resizable: false,
            customChrome: isStd, // MiniLoginPanel has sysCaption=1 -> REAL Windows 7 Aero Glass frame!
            hideMaximizer: false,
          };
          break;
        }
        case 'qq-main':
          spec = {
            appId,
            title: 'QQ2010',
            icon: 'qq',
            x: Math.max(20, vw - 274),
            y: 16,
            width: 250,
            height: Math.min(600, vh - 36),
            minWidth: 250,
            minHeight: 360,
            resizable: true,
            customChrome: true,
            hideMaximizer: true,
          };
          break;
        case 'qq-chat':
          spec = {
            appId,
            title: payload?.title || 'QQ 聊天',
            icon: 'qq',
            x: Math.max(50, Math.round((vw - 534) / 2) - 60 + offset),
            y: Math.max(20, Math.round((vh - 505) / 2) + offset / 2),
            width: 534,
            height: 505,
            minWidth: 440,
            minHeight: 390,
            resizable: true,
            customChrome: true,
            payload,
          };
          break;
        case 'qq-find':
          spec = {
            appId,
            title: '查找/添加好友 - QQ2010',
            icon: 'qq',
            x: Math.max(60, Math.round((vw - 440) / 2)),
            y: Math.max(50, Math.round((vh - 370) / 2)),
            width: 440,
            height: 370,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
          };
          break;
        case 'qq-msgbox':
          spec = {
            appId,
            title: '消息盒子 - QQ2010',
            icon: 'qq',
            x: Math.max(50, Math.round((vw - 486) / 2)),
            y: Math.max(40, Math.round((vh - 365) / 2)),
            width: 486,
            height: 365,
            minWidth: 420,
            minHeight: 300,
            resizable: true,
            customChrome: true,
          };
          break;
        case 'qq-msgmgr':
          spec = {
            appId,
            title: '消息管理器 - QQ2010',
            icon: 'qq',
            x: Math.max(40, Math.round((vw - 640) / 2)),
            y: Math.max(30, Math.round((vh - 445) / 2)),
            width: 640,
            height: 445,
            minWidth: 520,
            minHeight: 350,
            resizable: true,
            customChrome: true,
            payload,
          };
          break;
        case 'qq-profile': {
          const isSelf = !payload?.friendId || payload?.mode === 'self';
          spec = {
            appId,
            title: isSelf ? '我的资料' : '好友资料',
            icon: 'qq',
            x: Math.max(30, Math.round((vw - 640) / 2) + offset / 2),
            y: Math.max(24, Math.round((vh - 438) / 2) + offset / 2),
            width: 640,
            height: 438,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
            payload,
          };
          break;
        }
        case 'qq-settings':
          spec = {
            appId,
            title: '系统设置 - QQ2010',
            icon: 'qq',
            x: Math.max(50, Math.round((vw - 560) / 2)),
            y: Math.max(36, Math.round((vh - 418) / 2)),
            width: 560,
            height: 418,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
          };
          break;
        case 'qq-about':
          spec = {
            appId,
            title: '关于腾讯QQ2010',
            icon: 'qq',
            x: Math.max(60, Math.round((vw - 385) / 2)),
            y: Math.max(50, Math.round((vh - 308) / 2)),
            width: 385,
            height: 308,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
          };
          break;
        case 'my-computer':
          spec = {
            appId,
            title: payload?.initialPath || '计算机',
            icon: payload?.initialPath === 'Administrator 的文档' ? 'my-documents' : 'my-computer',
            x: 110 + offset,
            y: 52 + offset,
            width: 740,
            height: 490,
            minWidth: 480,
            minHeight: 320,
            resizable: true,
            glassExtended: true,
            payload,
          };
          break;
        case 'ie6':
          spec = {
            appId,
            title: 'hao123 网址之家 - Windows Internet Explorer',
            icon: 'ie6',
            x: 90 + offset,
            y: 36 + offset,
            width: 860,
            height: 560,
            minWidth: 560,
            minHeight: 380,
            resizable: true,
            payload,
          };
          break;
        case 'notepad':
          spec = {
            appId,
            title: payload?.title || '无标题 - 记事本',
            icon: 'notepad',
            x: 160 + offset,
            y: 85 + offset,
            width: 520,
            height: 380,
            minWidth: 300,
            minHeight: 220,
            resizable: true,
            payload,
          };
          break;
        case 'minesweeper':
          spec = {
            appId,
            title: '扫雷',
            icon: 'minesweeper',
            x: Math.max(80, Math.round((vw - 260) / 2)),
            y: 80,
            width: 266,
            height: 344,
            resizable: false,
            hideMaximizer: true,
          };
          break;
        case 'calculator':
          spec = {
            appId,
            title: '计算器',
            icon: 'calculator',
            x: 240 + offset,
            y: 100 + offset,
            width: 234,
            height: 326,
            resizable: false,
            hideMaximizer: true,
          };
          break;
        case 'cmd':
          spec = {
            appId,
            title: 'C:\\Windows\\system32\\cmd.exe',
            icon: 'cmd',
            x: 140 + offset,
            y: 90 + offset,
            width: 600,
            height: 360,
            minWidth: 400,
            minHeight: 240,
            resizable: true,
          };
          break;
        case 'recycle-bin':
          spec = {
            appId,
            title: '回收站',
            icon: 'recycle-bin',
            x: 140 + offset,
            y: 72 + offset,
            width: 640,
            height: 410,
            minWidth: 440,
            minHeight: 280,
            resizable: true,
          };
          break;
        case 'display-props':
          spec = {
            appId,
            title: '个性化',
            icon: 'display-props',
            x: Math.max(40, Math.round((vw - 800) / 2)),
            y: Math.max(20, Math.round((vh - 40 - 560) / 2)),
            width: Math.min(800, vw - 40),
            height: Math.min(560, vh - 60),
            minWidth: 640,
            minHeight: 460,
            resizable: true,
            glassExtended: true,
          };
          break;
        case 'sound-props':
          spec = {
            appId,
            title: '声音',
            icon: 'sound-props',
            x: Math.max(40, Math.round((vw - 420) / 2) - 120),
            y: Math.max(30, Math.round((vh - 480) / 2) - 30),
            width: 420,
            height: 480,
            resizable: false,
            hideMaximizer: true,
            dialogOnlyClose: true,
          };
          break;
        case 'screensaver-props':
          spec = {
            appId,
            title: '屏幕保护程序设置',
            icon: 'screensaver-props',
            x: Math.max(40, Math.round((vw - 410) / 2) - 100),
            y: Math.max(30, Math.round((vh - 470) / 2) - 30),
            width: 410,
            height: 470,
            resizable: false,
            hideMaximizer: true,
            dialogOnlyClose: true,
          };
          break;
        case 'mouse-props':
          spec = {
            appId,
            title: '鼠标 属性',
            icon: 'mouse-props',
            x: Math.max(40, Math.round((vw - 410) / 2) - 80),
            y: Math.max(30, Math.round((vh - 490) / 2) - 20),
            width: 410,
            height: 490,
            resizable: false,
            hideMaximizer: true,
            dialogOnlyClose: true,
          };
          break;
        case 'task-manager':
          spec = {
            appId,
            title: '任务管理器',
            icon: 'task-manager',
            x: Math.max(50, Math.round((vw - 440) / 2)),
            y: Math.max(36, Math.round((vh - 460) / 2)),
            width: 440,
            height: 460,
            minWidth: 380,
            minHeight: 380,
            resizable: true,
            hideMaximizer: true,
          };
          break;
        case 'qq-music': {
          const libOpen = payload?.libraryOpen !== false;
          const w = libOpen ? 819 : 300;
          const h = 519;
          spec = {
            appId,
            title: 'QQ音乐',
            icon: 'qq-music',
            x: Math.max(12, Math.round((vw - w) / 2)),
            y: Math.max(12, Math.round((vh - h) / 2) - 8),
            width: w,
            height: h,
            minWidth: 300,
            minHeight: 519,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
            payload: { libraryOpen: libOpen },
          };
          break;
        }
        case '360-safe': {
          const w = 800;
          const h = 572;
          spec = {
            appId,
            title: '360安全卫士 7.3',
            icon: '360safe',
            x: Math.max(12, Math.round((vw - w) / 2)),
            y: Math.max(10, Math.round((vh - h) / 2) - 8),
            width: w,
            height: h,
            minWidth: 750,
            minHeight: 520,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
            payload,
          };
          break;
        }
        case '360-softmgr': {
          const w = 780;
          const h = 540;
          spec = {
            appId,
            title: '360软件管家',
            icon: '360softmgr',
            x: Math.max(20, Math.round((vw - w) / 2) + 26),
            y: Math.max(16, Math.round((vh - h) / 2) + 12),
            width: w,
            height: h,
            minWidth: 720,
            minHeight: 480,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
            payload,
          };
          break;
        }
        case 'meitu-xiuxiu': {
          const w = Math.min(1024, vw - 24);
          const h = Math.min(660, vh - 24);
          spec = {
            appId,
            title: '美图秀秀',
            icon: 'meitu-xiuxiu',
            x: Math.max(12, Math.round((vw - w) / 2)),
            y: Math.max(8, Math.round((vh - h) / 2) - 4),
            width: w,
            height: h,
            minWidth: 820,
            minHeight: 540,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
            payload,
          };
          break;
        }
        case 'meitu-kankan': {
          const w = Math.min(860, vw - 24);
          const h = Math.min(590, vh - 24);
          spec = {
            appId,
            title: '美图看看',
            icon: 'meitu-kankan',
            x: Math.max(16, Math.round((vw - w) / 2) + 18),
            y: Math.max(12, Math.round((vh - h) / 2) + 6),
            width: w,
            height: h,
            minWidth: 660,
            minHeight: 460,
            resizable: false,
            customChrome: true,
            hideMaximizer: true,
            payload,
          };
          break;
        }
        case 'qq-player': {
          const w = Math.min(Math.max(552, payload?.playlistOpen ? 730 : 620), vw - 32);
          const h = Math.min(Math.max(385, 420), vh - 44);
          spec = {
            appId,
            title: payload?.title ? `${payload.title} - QQ影音` : 'QQ影音',
            icon: 'qq-player',
            x: Math.max(16, Math.round((vw - w) / 2)),
            y: Math.max(14, Math.round((vh - h) / 2) - 8),
            width: w,
            height: h,
            minWidth: 552,
            minHeight: 385,
            resizable: true,
            customChrome: true,
            payload,
          };
          break;
        }
        case 'xunlei': {
          const w = Math.min(780, vw - 40);
          const h = Math.min(540, vh - 56);
          spec = {
            appId,
            title: '迅雷 5.9',
            icon: 'xunlei',
            x: Math.max(20, Math.round((vw - w) / 2) + 8),
            y: Math.max(16, Math.round((vh - h) / 2) - 6),
            width: w,
            height: h,
            minWidth: 640,
            minHeight: 440,
            resizable: true,
            customChrome: true,
            payload,
          };
          break;
        }
        case 'run-dialog':
          spec = {
            appId,
            title: '运行',
            icon: 'cmd',
            x: 22,
            y: Math.max(60, vh - 200),
            width: 364,
            height: 184,
            resizable: false,
            hideMaximizer: true,
            dialogOnlyClose: true,
          };
          break;
        default:
          spec = {
            appId,
            title: '计算机',
            icon: 'my-computer',
            x: 120,
            y: 80,
            width: 680,
            height: 440,
            resizable: true,
          };
      }

      const newWin: WindowInstance = {
        ...spec,
        id,
        zIndex: z,
        minimized: false,
        maximized: false,
        animState: 'opening',
      };

      // Realistic 2010 PC launch latency + animated Win7 spinning "Working in Background" cursor!
      const launchDelayMap: Partial<Record<AppId, number>> = {
        'qq-login': 780,
        'qq-music': 520,
        '360-safe': 540,
        '360-softmgr': 460,
        'meitu-xiuxiu': 520,
        'meitu-kankan': 340,
        'qq-player': 360,
        xunlei: 420,
        ie6: 720,
        'display-props': 520,
        'my-computer': 420,
        'task-manager': 460,
        minesweeper: 360,
        'recycle-bin': 320,
        notepad: 240,
        calculator: 240,
        cmd: 280,
        'sound-props': 160,
        'screensaver-props': 160,
        'mouse-props': 160,
      };
      const launchDelay = payload?.instant ? 0 : (launchDelayMap[appId] ?? 0);

      const mountWin = () => {
        setWindows((prev) => [...prev, newWin]);
        setActiveWinId(id);
        window.setTimeout(() => {
          setWindows((prev) =>
            prev.map((w) => (w.id === id && w.animState === 'opening' ? { ...w, animState: 'idle' } : w))
          );
        }, 235);
      };

      if (launchDelay > 0) {
        const launchKey = `${appId}:${payload?.targetId || ''}`;
        if (pendingLaunchesRef.current.has(launchKey)) return;
        pendingLaunchesRef.current.add(launchKey);
        cursorActivity.trigger('working', launchDelay);
        window.setTimeout(() => {
          pendingLaunchesRef.current.delete(launchKey);
          mountWin();
        }, launchDelay);
      } else {
        mountWin();
      }
    },
    [windows, qqLoggedIn, qqLoginMode, focusWindow]
  );

  // Auto-open QQ 2010 Login on first entering Windows 7 desktop ONLY when qqAutoStart is explicitly enabled
  const enteredDesktopOnce = useRef(false);
  useEffect(() => {
    if (phase === 'desktop' && !enteredDesktopOnce.current) {
      enteredDesktopOnce.current = true;
      if (qqAutoStart && directorStatus === 'idle') {
        const t1 = setTimeout(() => {
          openApp('qq-login');
        }, 1750);
        return () => {
          clearTimeout(t1);
        };
      }
    }
  }, [phase, openApp, directorStatus, qqAutoStart]);

  // Ambient incoming QQ message shortly after logging in (suppressed during Director playback)
  useEffect(() => {
    if (!qqLoggedIn || ambientSentRef.current || directorStatus !== 'idle') return;
    ambientSentRef.current = true;

    const timer = setTimeout(() => {
      const friendId = 'f-1';
      const friend = INITIAL_QQ_FRIENDS.find((f) => f.id === friendId);
      if (!friend) return;

      soundEngine.playQQMessage();
      const incoming: QQMessage = {
        id: `m-amb-${Date.now()}`,
        senderId: friendId,
        senderName: friend.nickname,
        content: '兄弟终于上线了！[呲牙] Win7 旗舰版配 QQ 2010 太帅了！快双击我聊天，点右上角画板还能切换“飘雪/山水”官方皮肤！[酷]',
        timestamp: formatStoryTimeNow(),
        type: 'text',
      };

      setMessagesMap((prev) => ({
        ...prev,
        [friendId]: [...(prev[friendId] || []), incoming],
      }));
      setFriends((prev) =>
        prev.map((f) => (f.id === friendId ? { ...f, unreadCount: f.unreadCount + 1 } : f))
      );
      setRecentIds((prev) => [friendId, ...prev.filter((id) => id !== friendId)]);
      showBalloon(
        `${friend.nickname} 发来消息`,
        '兄弟终于上线了！快双击跳动头像或点击右下角 QQ 企鹅查看~',
        'qq'
      );
    }, 3600);

    return () => clearTimeout(timer);
  }, [qqLoggedIn, showBalloon]);

  const handleQQLoginSuccess = (qqNumber: string, status: QQStatus) => {
    setQqProfile((p) => ({ ...p, qqNumber, status }));
    setQqLoggedIn(true);
    setWindows((prev) => prev.filter((w) => w.appId !== 'qq-login'));

    const vw = window.innerWidth;
    const vh = window.innerHeight - 40;
    const z = nextZ();
    const id = `win-qq-main-${Date.now()}`;
    const mainWin: WindowInstance = {
      id,
      appId: 'qq-main',
      title: 'QQ2010',
      icon: 'qq',
      x: Math.max(20, vw - 274),
      y: 16,
      width: 250,
      height: Math.min(600, vh - 36),
      minWidth: 250,
      minHeight: 360,
      zIndex: z,
      minimized: false,
      maximized: false,
      resizable: true,
      customChrome: true,
      hideMaximizer: true,
    };
    setWindows((prev) => [...prev, mainWin]);
    setActiveWinId(id);

    setTimeout(() => {
      soundEngine.playQQOnlineKnock();
    }, 1500);
  };

  const handleQQLogout = () => {
    setQqLoggedIn(false);
    ambientSentRef.current = false;
    setWindows((prev) =>
      prev.filter((w) => !['qq-main', 'qq-chat', 'qq-find'].includes(w.appId))
    );
  };

  const handleQQSwitchAccount = () => {
    setQqLoggedIn(false);
    ambientSentRef.current = false;
    setQqLoginInitialAcct('');
    setQqLoginInitialPwd('');

    const vw = window.innerWidth;
    const vh = window.innerHeight - 40;
    const isStd = qqLoginMode === 'std';
    const w = isStd ? 250 : 358;
    const h = isStd ? Math.min(561, vh - 36) : 318;
    const loginWinId = `win-qq-login-${Date.now()}`;
    const loginWin: WindowInstance = {
      id: loginWinId,
      appId: 'qq-login',
      title: 'QQ2010',
      icon: 'qq',
      x: isStd ? Math.max(20, vw - 274) : Math.max(40, Math.round((vw - w) / 2)),
      y: isStd ? 16 : Math.max(30, Math.round((vh - h) / 2) - 10),
      width: w,
      height: h,
      zIndex: nextZ(),
      minimized: false,
      maximized: false,
      animState: 'opening',
      resizable: false,
      customChrome: isStd,
      hideMaximizer: false,
    };

    setWindows((prev) => [
      ...prev.filter((win) => !['qq-main', 'qq-chat', 'qq-find', 'qq-login'].includes(win.appId)),
      loginWin,
    ]);
    setActiveWinId(loginWinId);
    window.setTimeout(() => {
      setWindows((prev) =>
        prev.map((win) => (win.id === loginWinId && win.animState === 'opening' ? { ...win, animState: 'idle' } : win))
      );
    }, 235);
  };

  const openFriendChat = useCallback(
    (friendId: string) => {
      const friend = friends.find((f) => f.id === friendId);
      if (!friend) return;
      setFriends((prev) => prev.map((f) => (f.id === friendId ? { ...f, unreadCount: 0 } : f)));
      setRecentIds((prev) => [friendId, ...prev.filter((id) => id !== friendId)]);
      openApp('qq-chat', {
        targetType: 'friend',
        targetId: friendId,
        title: `与 ${friend.nickname} 聊天中`,
      });
    },
    [friends, openApp]
  );

  const openGroupChat = useCallback(
    (groupId: string) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) return;
      setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, unreadCount: 0 } : g)));
      setRecentIds((prev) => [groupId, ...prev.filter((id) => id !== groupId)]);
      openApp('qq-chat', {
        targetType: 'group',
        targetId: groupId,
        title: `${group.name} (${group.groupNumber})`,
      });
    },
    [groups, openApp]
  );

  const triggerNudgeOnWindow = (winId: string) => {
    soundEngine.playQQNudge();
    setNudgingWinId(winId);
    setTimeout(() => {
      setNudgingWinId((cur) => (cur === winId ? null : cur));
    }, 520);
  };

  const handleSendQQMessage = (
    winId: string,
    targetType: 'friend' | 'group',
    targetId: string,
    text: string,
    fontStyle: QQFontStyle
  ) => {
    const myMsg: QQMessage = {
      id: `m-${Date.now()}`,
      senderId: 'me',
      senderName: qqProfile.nickname,
      content: text,
      timestamp: formatStoryTimeNow(),
      type: 'text',
      fontStyle,
    };

    setMessagesMap((prev) => ({
      ...prev,
      [targetId]: [...(prev[targetId] || []), myMsg],
    }));

    if (targetType === 'friend') {
      const friend = friends.find((f) => f.id === targetId);
      if (!friend) return;

      if (friend.status === 'offline') {
        if (directorStatus !== 'idle') return;
        setTimeout(() => {
          setMessagesMap((prev) => ({
            ...prev,
            [targetId]: [
              ...(prev[targetId] || []),
              {
                id: `m-sys-${Date.now()}`,
                senderId: 'system',
                senderName: '系统',
                content: `对方当前处于离线状态，您发送的消息将在 ${friend.nickname} 下次上线时收到。`,
                timestamp: formatStoryTimeNow(),
                type: 'system',
              },
            ],
          }));
        }, 400);
        return;
      }

      // Suppress random nostalgic auto-reply during scripted Director playback
      if (directorStatus !== 'idle') return;

      setTypingMap((prev) => ({ ...prev, [targetId]: true }));
      const delay = 850 + Math.random() * 900;
      setTimeout(() => {
        setTypingMap((prev) => ({ ...prev, [targetId]: false }));
        const reply = generateNostalgicReply(friend, text, false);
        const replyMsg: QQMessage = {
          id: `m-rep-${Date.now()}`,
          senderId: friend.id,
          senderName: friend.nickname,
          content: reply.text,
          timestamp: formatStoryTimeNow(),
          type: 'text',
        };
        soundEngine.playQQMessage();
        setMessagesMap((prev) => ({
          ...prev,
          [targetId]: [...(prev[targetId] || []), replyMsg],
        }));
        setWindows((prev) =>
          prev.map((w) =>
            w.id === winId && (w.minimized || activeWinId !== winId) ? { ...w, flashing: true } : w
          )
        );
      }, delay);
    } else {
      const group = groups.find((g) => g.id === targetId);
      if (!group) return;
      setTimeout(() => {
        const rep = generateGroupReply(group, text);
        soundEngine.playQQMessage();
        setMessagesMap((prev) => ({
          ...prev,
          [targetId]: [
            ...(prev[targetId] || []),
            {
              id: `m-grep-${Date.now()}`,
              senderId: rep.senderId,
              senderName: rep.senderName,
              content: rep.text,
              timestamp: formatStoryTimeNow(),
              type: 'text',
            },
          ],
        }));
      }, 1000 + Math.random() * 800);
    }
  };

  const handleSendNudge = (winId: string, friendId: string) => {
    const friend = friends.find((f) => f.id === friendId);
    if (!friend) return;
    triggerNudgeOnWindow(winId);

    setMessagesMap((prev) => ({
      ...prev,
      [friendId]: [
        ...(prev[friendId] || []),
        {
          id: `m-ndg-${Date.now()}`,
          senderId: 'system',
          senderName: '系统',
          content: '您发送了一个窗口抖动。',
          timestamp: formatStoryTimeNow(),
          type: 'nudge',
        },
      ],
    }));

    if (friend.status !== 'offline') {
      setTypingMap((prev) => ({ ...prev, [friendId]: true }));
      setTimeout(() => {
        setTypingMap((prev) => ({ ...prev, [friendId]: false }));
        const reply = generateNostalgicReply(friend, '', true);
        if (reply.nudgeBack) {
          triggerNudgeOnWindow(winId);
          setMessagesMap((prev) => ({
            ...prev,
            [friendId]: [
              ...(prev[friendId] || []),
              {
                id: `m-ndgb-${Date.now()}`,
                senderId: 'system',
                senderName: '系统',
                content: `${friend.nickname} 给您回了一个窗口抖动！`,
                timestamp: formatStoryTimeNow(),
                type: 'nudge',
              },
            ],
          }));
        } else {
          soundEngine.playQQMessage();
        }
        setMessagesMap((prev) => ({
          ...prev,
          [friendId]: [
            ...(prev[friendId] || []),
            {
              id: `m-nrep-${Date.now()}`,
              senderId: friend.id,
              senderName: friend.nickname,
              content: reply.text,
              timestamp: formatStoryTimeNow(),
              type: 'text',
            },
          ],
        }));
      }, 950);
    }
  };

  const qqUnreadTotal = useMemo(
    () =>
      friends.reduce((s, f) => s + f.unreadCount, 0) +
      groups.reduce((s, g) => s + g.unreadCount, 0),
    [friends, groups]
  );

  const qqUnreadItems = useMemo<QQTrayUnreadItem[]>(() => {
    const out: QQTrayUnreadItem[] = [];
    for (const f of friends) {
      if (f.unreadCount > 0) {
        const list = messagesMap[f.id] || [];
        const last = list[list.length - 1];
        out.push({
          type: 'friend',
          id: f.id,
          name: f.nickname,
          avatarId: f.avatarId,
          avatarUrl: f.avatarUrl,
          unreadCount: f.unreadCount,
          lastPreview: last ? last.content : '发来了一条新消息',
        });
      }
    }
    for (const g of groups) {
      if (g.unreadCount > 0) {
        const list = messagesMap[g.id] || [];
        const last = list[list.length - 1];
        out.push({
          type: 'group',
          id: g.id,
          name: g.name,
          groupIcon: g.groupIcon,
          unreadCount: g.unreadCount,
          lastPreview: last ? `${last.senderName}: ${last.content}` : '有新群消息',
        });
      }
    }
    return out;
  }, [friends, groups, messagesMap]);

  const handleIgnoreAllUnread = useCallback(() => {
    setFriends((prev) => prev.map((f) => ({ ...f, unreadCount: 0 })));
    setGroups((prev) => prev.map((g) => ({ ...g, unreadCount: 0 })));
  }, []);

  const handleIgnoreSingleUnread = useCallback((type: 'friend' | 'group', id: string) => {
    if (type === 'friend') {
      setFriends((prev) => prev.map((f) => (f.id === id ? { ...f, unreadCount: 0 } : f)));
    } else {
      setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, unreadCount: 0 } : g)));
    }
  }, []);

  const handleQQTrayClick = () => {
    if (!qqLoggedIn) {
      openApp('qq-login');
      return;
    }
    const unreadFriend = friends.find((f) => f.unreadCount > 0);
    if (unreadFriend) {
      openFriendChat(unreadFriend.id);
      return;
    }
    const mainWin = windows.find((w) => w.appId === 'qq-main');
    if (mainWin) {
      if (mainWin.minimized || activeWinId !== mainWin.id) {
        focusWindow(mainWin.id);
      } else {
        minimizeWindow(mainWin.id);
      }
    } else {
      openApp('qq-main');
    }
  };

  const handleTaskbarWindowClick = (id: string) => {
    const win = windows.find((w) => w.id === id);
    if (!win) return;
    if (win.minimized || activeWinId !== id) {
      focusWindow(id);
    } else {
      minimizeWindow(id);
    }
  };

  const handleShowDesktop = () => {
    const anyVisible = windows.some((w) => !w.minimized);
    setWindows((prev) => prev.map((w) => ({ ...w, minimized: anyVisible })));
    if (anyVisible) setActiveWinId(null);
  };

  const handleCreateTextFile = () => {
    const count = desktopIcons.filter((i) => i.label.startsWith('新建文本文档')).length;
    const label = count === 0 ? '新建文本文档.txt' : `新建文本文档 (${count + 1}).txt`;
    const rowsPerCol = getDesktopRowsPerCol();
    const nextRow = desktopIcons.length % rowsPerCol;
    const nextCol = Math.floor(desktopIcons.length / rowsPerCol);
    setDesktopIcons((prev) => [
      ...prev,
      {
        id: `ic-txt-${Date.now()}`,
        label,
        icon: 'notepad',
        appId: 'notepad',
        payload: { title: `${label} - 记事本`, content: '' },
        col: nextCol,
        row: nextRow,
      },
    ]);
  };

  const handleDeleteDesktopIcon = (id: string) => {
    const icon = desktopIcons.find((ic) => ic.id === id);
    if (!icon) return;
    soundEngine.playXpRecycle();
    setDesktopIcons((prev) => prev.filter((ic) => ic.id !== id));
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `2010-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    setDeletedFiles((prev) => [
      {
        id: `del-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: icon.label,
        originalLocation: 'C:\\Users\\Administrator\\Desktop',
        size: icon.appId === 'notepad' ? '2 KB' : '1.4 KB',
        deletedDate: dateStr,
        type: icon.appId === 'notepad' ? '文本文档' : '快捷方式',
        originalIcon: icon,
      },
      ...prev,
    ]);
  };

  const handleRestoreRecycleItem = (id: string) => {
    const item = deletedFiles.find((d) => d.id === id);
    if (!item) return;
    soundEngine.playXpDing();
    setDeletedFiles((prev) => prev.filter((d) => d.id !== id));
    if (item.originalIcon) {
      setDesktopIcons((prev) =>
        prev.some((ic) => ic.id === item.originalIcon!.id) ? prev : [...prev, item.originalIcon!]
      );
    }
  };

  const handleRestoreAllRecycle = () => {
    soundEngine.playXpDing();
    const toRestore = deletedFiles.filter((d) => d.originalIcon).map((d) => d.originalIcon!);
    if (toRestore.length > 0) {
      setDesktopIcons((prev) => {
        const ids = new Set(prev.map((i) => i.id));
        return [...prev, ...toRestore.filter((ic) => !ids.has(ic.id))];
      });
    }
    setDeletedFiles([]);
  };

  const handleRenameDesktopIcon = (id: string, nextLabel: string) => {
    setDesktopIcons((prev) => prev.map((ic) => (ic.id === id ? { ...ic, label: nextLabel } : ic)));
  };

  // Global Win7 Shortcuts: Ctrl+Shift+Esc (Task Manager) & Alt+Tab / Alt+Q (Aero Window Switcher)
  useEffect(() => {
    if (phase !== 'desktop') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Escape') {
        e.preventDefault();
        openApp('task-manager');
        return;
      }
      if (e.altKey && (e.key === 'Tab' || e.key.toLowerCase() === 'q')) {
        if (windows.length === 0) return;
        e.preventDefault();
        setAltTabOpen(true);
        setAltTabIdx((prev) => (altTabOpen ? (prev + 1) % windows.length : windows.length > 1 ? 1 : 0));
      } else if (altTabOpen && e.key === 'Escape') {
        setAltTabOpen(false);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' && altTabOpen) {
        const sorted = [...windows].sort((a, b) => b.zIndex - a.zIndex);
        const picked = sorted[altTabIdx % Math.max(1, sorted.length)];
        setAltTabOpen(false);
        if (picked) focusWindow(picked.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [phase, windows, altTabOpen, altTabIdx, openApp, focusWindow]);

  // Idle timer for Windows 7 Screensaver
  useEffect(() => {
    if (phase !== 'desktop' || screensaver === 'none' || activeScreensaver) return;
    let idleTimer = window.setTimeout(() => {
      setActiveScreensaver(screensaver);
    }, screensaverWaitMin * 60_000);

    const resetIdle = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        setActiveScreensaver(screensaver);
      }, screensaverWaitMin * 60_000);
    };
    window.addEventListener('mousemove', resetIdle);
    window.addEventListener('mousedown', resetIdle);
    window.addEventListener('keydown', resetIdle);
    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('mousedown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
    };
  }, [phase, screensaver, screensaverWaitMin, activeScreensaver]);

  const handleArrangeIcons = () => {
    setDesktopIcons((prev) => arrangeIconsColumnFirst(prev));
  };

  const handleTurnOffSystem = () => {
    setTurnOffDialogOpen(false);
    soundEngine.playXpShutdown();
    setPhase('shutdown');
    setTimeout(() => {
      setPhase('off');
    }, 2200);
  };

  const handleRestartSystem = () => {
    setTurnOffDialogOpen(false);
    soundEngine.playXpShutdown();
    setPhase('shutdown');
    setTimeout(() => {
      setWindows([]);
      setQqLoggedIn(false);
      enteredDesktopOnce.current = false;
      ambientSentRef.current = false;
      setPhase('boot');
    }, 1800);
  };

  // Keep DirectorBridge synced with latest React state callbacks every render
  directorBridgeRef.current = {
    getWorldState: () => ({
      phase, clock: { time: clockTimeOverride, date: clockDateOverride },
      wallpaperRef: customWallpaperUrl || wallpaper,
      focusedWindowId: activeWinId,
      windows: windows.map(win => ({ instanceId: win.id, appId: win.appId, title: win.title,
        bounds: { x: win.x, y: win.y, width: win.width, height: win.height }, zIndex: win.zIndex, minimized: win.minimized, maximized: win.maximized })),
    }),
    getPhase: () => phaseRef.current,
    setPhase: (nextPhase) => {
      if (nextPhase === 'desktop') enteredDesktopOnce.current = true;
      setBsodConfig(null);
      setPhase(nextPhase);
    },
    startBoot: (from) => {
      setBsodConfig(null);
      setSystemDialog(null);
      setWindows([]);
      setActiveWinId(null);
      setQqLoggedIn(false);
      setStartMenuOpen(false);
      setActiveScreensaver(null);
      enteredDesktopOnce.current = true;
      ambientSentRef.current = true;
      if (from === 'welcome') {
        setPhase('welcome');
      } else {
        setBootSubPhasePref(from);
        setBootNonce((n) => n + 1);
        setPhase('boot');
      }
    },
    startShutdown: (to) => {
      setBsodConfig(null);
      setSystemDialog(null);
      soundEngine.playXpShutdown();
      setPhase(to);
    },
    setOsConfig: (cfg) => {
      if (cfg.username !== undefined) setOsUsername(cfg.username || 'Administrator');
      if (cfg.userAvatarUrl !== undefined) setOsUserAvatarUrl(cfg.userAvatarUrl || undefined);
      if (cfg.clockTime !== undefined) {
        // The next script command can send a message before React renders the new time.
        clockTimeRef.current = cfg.clockTime;
        setClockTimeOverride(cfg.clockTime);
      }
      if (cfg.clockDate !== undefined) setClockDateOverride(cfg.clockDate);
      if (cfg.autoStartQQ !== undefined) setQqAutoStart(Boolean(cfg.autoStartQQ));
      if (cfg.autoLoginQQ !== undefined) setQqAutoLogin(Boolean(cfg.autoLoginQQ));
    },
    setWallpaper: (wp) => {
      setCustomWallpaperUrl(null);
      setWallpaper(wp);
    },
    setWallpaperUrl: (url) => setCustomWallpaperUrl(url),
    setAeroColor: (c) => setAeroColor(c),
    setAeroTransparent: (v) => setAeroTransparent(v),
    setQQSkin: (skin) => setQqSkinId(skin),
    setScreensaver: (mode) => setScreensaver(mode),
    clearWindows: () => {
      setWindows([]);
      setActiveWinId(null);
      setStartMenuOpen(false);
      setAltTabOpen(false);
      setActiveScreensaver(null);
      setSystemDialog(null);
      setBsodConfig(null);
    },
    openApp: (aid, payload) => openApp(aid, payload),
    focusApp: (aid, targetId) => {
      const targetWin = windows.find(
        (w) => w.appId === aid && (!targetId || w.payload?.targetId === targetId)
      );
      if (targetWin) {
        focusWindow(targetWin.id);
      }
    },
    layoutWindow: (instanceId, bounds, focus = true) => {
      const window = windows.find(item => item.id === instanceId);
      if (!window) throw new Error('窗口实例不存在：' + instanceId);
      if (bounds.width < (window.minWidth ?? 100) || bounds.height < (window.minHeight ?? 80)) throw new Error('布局小于窗口最小尺寸');
      setWindows(previous => previous.map(item => item.id === instanceId ? { ...item, ...bounds, minimized: false, maximized: false, animState: 'idle', animBounds: false } : item));
      if (focus) focusWindow(instanceId);
    },
    setNetworkConnected: (connected, notify = false) => {
      setNetworkConnected(connected);
      if (connected) {
        soundEngine.playWin7HwInsert();
      } else {
        soundEngine.playWin7HwRemove();
        if (notify) {
          showBalloon('本地连接', '网络电缆被拔出', 'warning');
        }
      }
    },
    closeApp: (target) => {
      if (target === 'all') {
        setWindows([]);
        setActiveWinId(null);
      } else {
        setWindows((prev) => prev.filter((w) => w.appId !== target));
      }
    },
    showBalloon: (title, message, icon) => showBalloon(title, message, icon),
    showDialog: (dlg) => showSystemDialog(dlg),
    closeDialog: () => setSystemDialog(null),
    triggerBsod: (cfg) => triggerBsod(cfg),
    clearBsod: () => setBsodConfig(null),
    addDesktopFile: (id, label, content, col, row) => {
      setDesktopIcons((prev) => {
        const filtered = prev.filter((ic) => ic.id !== id);
        const rowsPerCol = getDesktopRowsPerCol();
        const nextIdx = filtered.length;
        return [
          ...filtered,
          {
            id,
            label,
            icon: 'notepad',
            appId: 'notepad',
            payload: { title: `${label} - 记事本`, content },
            col: col ?? Math.floor(nextIdx / rowsPerCol),
            row: row ?? (nextIdx % rowsPerCol),
          },
        ];
      });
    },
    resetDesktopIcons: () => {
      setDesktopIcons(arrangeIconsColumnFirst(INITIAL_DESKTOP_ICONS));
    },
    setQQProfile: (patch) => {
      const next: QQUserProfile = {
        ...qqProfileRef.current,
        ...(patch.qqNumber !== undefined ? { qqNumber: patch.qqNumber } : {}),
        ...(patch.nickname !== undefined ? { nickname: patch.nickname } : {}),
        ...(patch.signature !== undefined ? { signature: patch.signature } : {}),
        ...(patch.avatarId !== undefined ? { avatarId: patch.avatarId } : {}),
        ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.level !== undefined ? { level: patch.level } : {}),
        ...(patch.isVip !== undefined ? { isVip: patch.isVip } : {}),
        ...(patch.vipLevel !== undefined ? { vipLevel: patch.vipLevel } : {}),
        ...(patch.qqShowOutfit !== undefined ? { qqShowOutfit: patch.qqShowOutfit } : {}),
      };
      qqProfileRef.current = next;
      setQqProfile(next);
    },
    setQQFriends: (configs, mode) => {
      const toFriend = (c: (typeof configs)[number], idx: number): QQFriend => ({
        id: c.id,
        qqNumber: c.qqNumber || String(10000000 + idx * 1234567),
        nickname: c.nickname,
        signature: c.signature ?? '',
        avatarId: c.avatarId ?? ((idx % 40) + 1),
        avatarUrl: c.avatarUrl,
        status: c.status ?? 'online',
        group: c.group || '我的好友',
        level: c.level ?? 16,
        isVip: c.isVip ?? false,
        vipLevel: c.vipLevel,
        hasQZoneUpdate: c.hasQZoneUpdate ?? false,
        personality: c.personality ?? 'chill',
        qqShowOutfit: c.qqShowOutfit ?? 'sweet-pink',
        unreadCount: c.unreadCount ?? 0,
      });

      if (mode === 'replace') {
        const nextList = configs.map(toFriend);
        friendsRef.current = nextList;
        setFriends(nextList);
      } else {
        const prev = friendsRef.current;
        const map = new Map(prev.map((f) => [f.id, f]));
        configs.forEach((c, idx) => {
          const existing = map.get(c.id);
          if (existing) {
            map.set(c.id, {
              ...existing,
              ...c,
            });
          } else {
            map.set(c.id, toFriend(c, prev.length + idx));
          }
        });
        const nextList = Array.from(map.values());
        friendsRef.current = nextList;
        setFriends(nextList);
      }
    },
    setQQGroups: (configs, mode) => {
      // Resolve references before scheduling React state updates so a bad ID
      // reaches the stage's line diagnostics without a partially changed list.
      const rosters = configs.map(c => groupRoster(c.friendIds ?? [], qqProfileRef.current, friendsRef.current));
      const toGroup = (c: (typeof configs)[number], idx: number, offset = 0): QQGroup => ({
        id: c.id,
        groupNumber: c.groupNumber || String(88000000 + (offset + idx) * 11111),
        name: c.name,
        notice: c.announcement || '欢迎加入本群！',
        groupIcon: '/qq2010/group/normal_group_40.png',
        unreadCount: c.unreadCount ?? 0,
        ...rosters[idx],
      });
      if (mode === 'replace') {
        setGroups(configs.map((c, idx) => toGroup(c, idx)));
      } else {
        setGroups((prev) => {
          const map = new Map(prev.map((g) => [g.id, g]));
          configs.forEach((c, idx) => {
            const existing = map.get(c.id);
            map.set(
              c.id,
              existing
                ? {
                    ...existing,
                    name: c.name ?? existing.name,
                    groupNumber: c.groupNumber ?? existing.groupNumber,
                    notice: c.announcement ?? existing.notice,
                    unreadCount: c.unreadCount ?? existing.unreadCount,
                    ...(c.friendIds && rosters[idx]),
                  }
                : toGroup(c, idx, prev.length)
            );
          });
          return Array.from(map.values());
        });
      }
    },
    setQQHistory: (targetId, msgs, clear = true) => {
      const ids = msgs.flatMap(message => message.id ?? []);
      if (new Set(ids).size !== ids.length) throw new Error('历史消息 ID 重复');
      const friend = friendsRef.current.find((f) => f.id === targetId);
      const curProfile = qqProfileRef.current;
      const converted: QQMessage[] = msgs.map((m, idx) => ({
        id: m.id ?? `m-cfg-${Date.now()}-${idx}`,
        senderId: m.sender === 'me' ? 'me' : m.sender === 'system' ? 'system' : targetId,
        senderName:
          m.senderName ||
          (m.sender === 'me' ? curProfile.nickname : m.sender === 'system' ? '系统' : friend?.nickname || '好友'),
        content: m.text,
        timestamp: m.time || formatStoryTimeNow(),
        type: m.type || (m.sender === 'system' ? 'system' : 'text'),
      }));
      setMessagesMap((prev) => ({
        ...prev,
        [targetId]: clear ? converted : [...(prev[targetId] || []), ...converted],
      }));
    },
    clearQQMessages: () => {
      setMessagesMap({});
      setTypingMap({});
      setQqScrollLockMap({});
      setQqCallMap({});
    },
    resetQQData: () => {
      qqProfileRef.current = DEFAULT_USER_PROFILE;
      friendsRef.current = INITIAL_QQ_FRIENDS;
      setQqProfile(DEFAULT_USER_PROFILE);
      setFriends(INITIAL_QQ_FRIENDS);
      setGroups(INITIAL_QQ_GROUPS);
      setMessagesMap(INITIAL_MESSAGES);
      setRecentIds(['f-1', 'f-2', 'g-1']);
      setQqScrollLockMap({});
      setQqCallMap({});
    },
    qqLogin: (account) => {
      ambientSentRef.current = true;
      handleQQLoginSuccess(account || qqProfileRef.current.qqNumber, 'online');
    },
    setQQLoginConfig: (cfg) => {
      if (cfg.initialAccount !== undefined) setQqLoginInitialAcct(cfg.initialAccount);
      if (cfg.initialPassword !== undefined) setQqLoginInitialPwd(cfg.initialPassword);
      if (cfg.savedAccounts !== undefined) setQqSavedAccounts(cfg.savedAccounts);
    },
    qqLogout: () => {
      handleQQLogout();
      ambientSentRef.current = true;
    },
    recallQQMessage: (friendId, messageId, text) => {
      const message = (messagesMap[friendId] ?? []).find(item => item.id === messageId);
      if (!message) throw new Error('找不到需要撤回的消息：' + messageId);
      setMessagesMap(previous => ({ ...previous, [friendId]: (previous[friendId] ?? []).map(item => item.id === messageId
        ? { ...item, type: 'system', imageUrl: undefined, content: text ?? `${item.senderName}撤回了一条消息` } : item) }));
    },
    qqIncomingMessage: (friendId, text, nudge, imageUrl, id) => {
      if (id && (messagesMap[friendId] ?? []).some(message => message.id === id)) throw new Error('消息 ID 已存在：' + id);
      const friend = friendsRef.current.find((f) => f.id === friendId) || INITIAL_QQ_FRIENDS.find((f) => f.id === friendId);
      if (!friend) return;
      const incoming: QQMessage = {
        id: id ?? `m-dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: friendId,
        senderName: friend.nickname,
        content: text,
        imageUrl,
        timestamp: formatStoryTimeNow(),
        type: 'text',
      };
      setMessagesMap((prev) => ({
        ...prev,
        [friendId]: [...(prev[friendId] || []), incoming],
      }));
      setRecentIds((prev) => [friendId, ...prev.filter((id) => id !== friendId)]);

      const chatWin = windows.find((w) => w.appId === 'qq-chat' && w.payload?.targetId === friendId);
      if (!chatWin) {
        friendsRef.current = friendsRef.current.map((f) =>
          f.id === friendId ? { ...f, unreadCount: f.unreadCount + 1 } : f
        );
        setFriends(friendsRef.current);
      }
      if (nudge) {
        soundEngine.playQQNudge();
        if (chatWin) {
          setNudgingWinId(chatWin.id);
          window.setTimeout(() => setNudgingWinId(null), 560);
        }
      } else {
        soundEngine.playQQMessage();
      }
    },
    setQQTyping: (friendId, active) => {
      setTypingMap((prev) => ({ ...prev, [friendId]: active }));
    },
    qqFriendOnline: (friendId) => {
      const friend = friendsRef.current.find((f) => f.id === friendId);
      soundEngine.playQQOnlineKnock();
      friendsRef.current = friendsRef.current.map((f) => (f.id === friendId ? { ...f, status: 'online' } : f));
      setFriends(friendsRef.current);
      if (friend) {
        showBalloon('好友上线提醒', `${friend.nickname} 上线了`, 'qq');
      }
    },
    qqFriendNudge: (friendId) => {
      const friend = friendsRef.current.find((f) => f.id === friendId);
      soundEngine.playQQNudge();
      const chatWin = windows.find((w) => w.appId === 'qq-chat' && w.payload?.targetId === friendId);
      if (chatWin) {
        setNudgingWinId(chatWin.id);
        window.setTimeout(() => setNudgingWinId(null), 560);
      }
      if (friend) {
        setMessagesMap((prev) => ({
          ...prev,
          [friendId]: [
            ...(prev[friendId] || []),
            {
              id: `m-nudge-${Date.now()}`,
              senderId: 'system',
              senderName: '系统',
              content: `${friend.nickname.trim() || '对方'} 给您发送了一个窗口抖动。`,
              timestamp: formatStoryTimeNow(),
              type: 'nudge',
            },
          ],
        }));
      }
    },
    setQQScrollLock: (targetId, locked, scrollToBottom) => {
      setQqScrollLockMap((prev) => ({ ...prev, [targetId]: locked }));
      if (!locked && scrollToBottom) {
        setQqScrollBottomSignalMap((prev) => ({ ...prev, [targetId]: (prev[targetId] || 0) + 1 }));
      }
    },
    upsertQQFileTransfer: ({ targetId, id, sender = 'friend', fileName, fileSize, progress, status = 'pending' }) => {
      const friend = friendsRef.current.find((f) => f.id === targetId);
      const senderName = sender === 'me' ? qqProfileRef.current.nickname : (friend?.nickname || '对方');
      const pct = progress ?? (status === 'done' ? 100 : status === 'pending' ? 0 : 45);
      const nextMsg: QQMessage = {
        id,
        senderId: sender === 'me' ? 'me' : targetId,
        senderName,
        content: `[文件] ${fileName}`,
        timestamp: formatStoryTimeNow(),
        type: 'file',
        fileTransfer: { fileName, fileSize, progress: pct, status },
      };
      setMessagesMap((prev) => {
        const list = prev[targetId] || [];
        const exists = list.some((m) => m.id === id);
        return {
          ...prev,
          [targetId]: exists ? list.map((m) => (m.id === id ? { ...m, ...nextMsg } : m)) : [...list, nextMsg],
        };
      });
      if (status === 'pending' || status === 'done') soundEngine.playQQSystem();
    },
    setQQCallState: ({ targetId, kind = 'voice', state, incoming = true, durationText, videoUrl, note }) => {
      setQqCallMap((prev) => ({
        ...prev,
        [targetId]: { kind, state, incoming, durationText, videoUrl, note },
      }));
      if (state === 'ringing') soundEngine.playQQOnlineKnock();
      else if (state === 'ended' || state === 'missed') soundEngine.playQQSystem();
    },
    controlQQPlayer: (cmd) => {
      qqPlayerCmdNonceRef.current += 1;
      setQqPlayerCommand({ nonce: qqPlayerCmdNonceRef.current, ...cmd });
    },
    controlXunleiTask: (cmd) => {
      if (cmd.action === 'clear') {
        setXunleiTasks([]);
        return;
      }
      if (cmd.action === 'remove' && cmd.id) {
        setXunleiTasks((prev) => prev.filter((t) => t.id !== cmd.id));
        return;
      }
      if (cmd.action === 'upsert' && cmd.id) {
        setXunleiTasks((prev) => {
          const existing = prev.find((t) => t.id === cmd.id);
          const nextItem: XunleiTaskItem = {
            id: cmd.id!,
            name: cmd.name ?? existing?.name ?? '未命名任务.rar',
            size: cmd.size ?? existing?.size ?? '128.0 MB',
            progress: cmd.progress ?? existing?.progress ?? 0,
            speed: cmd.speed ?? existing?.speed ?? '0 KB/s',
            status: cmd.status ?? existing?.status ?? 'downloading',
            eta: cmd.eta ?? existing?.eta,
          };
          return existing ? prev.map((t) => (t.id === cmd.id ? nextItem : t)) : [nextItem, ...prev];
        });
      }
    },
    runCmdLine: (cmd) => {
      cmdCmdNonceRef.current += 1;
      setCmdCommand({ nonce: cmdCmdNonceRef.current, ...cmd });
    },
    controlTaskMgrProcess: (cmd) => {
      if (cmd.switchTab) setTaskMgrProcsSignal((s) => s + 1);
      if (cmd.action === 'clear') {
        setCustomProcesses([]);
        return;
      }
      if (cmd.action === 'kill' && cmd.id) {
        setCustomProcesses((prev) => prev.filter((p) => p.id !== cmd.id));
        return;
      }
      if (cmd.action === 'upsert' && cmd.id && cmd.name) {
        setCustomProcesses((prev) => {
          const existing = prev.find((p) => p.id === cmd.id);
          const nextProc: CustomTaskProcess = {
            id: cmd.id!,
            pid: cmd.pid ?? existing?.pid ?? (4100 + prev.length * 16),
            name: cmd.name!,
            user: cmd.user ?? existing?.user ?? 'Administrator',
            cpu: cmd.cpu ?? existing?.cpu ?? 12,
            memKb: cmd.memKb ?? existing?.memKb ?? 28400,
            desc: cmd.desc ?? existing?.desc ?? '后台进程',
          };
          return existing ? prev.map((p) => (p.id === cmd.id ? nextProc : p)) : [...prev, nextProc];
        });
      }
    },
    registerIePage: (page) => {
      setIeCustomPages((prev) => ({ ...prev, [page.id]: page }));
    },
    controlIeTab: (cmd) => {
      ieCmdNonceRef.current += 1;
      setIeTabCommand({ nonce: ieCmdNonceRef.current, ...cmd });
    },
    mountFsDrive: ({ id, name, desc, usedPercent, notify = true, openExplorer = false }) => {
      const driveNode: VfsNode = {
        id,
        name,
        type: 'drive',
        icon: 'drive-usb',
        fileType: '可移动磁盘',
        desc: desc ?? '3.4 GB 可用，共 4.0 GB',
        usedPercent: usedPercent ?? 15,
      };
      setVfsState((prev) => {
        const rootList = prev.vfs['计算机'] || [];
        const exists = rootList.some((n) => n.id === id);
        const nextRoot = exists
          ? rootList.map((n) => (n.id === id ? driveNode : n))
          : [...rootList, driveNode];
        return {
          vfs: {
            ...prev.vfs,
            '计算机': nextRoot,
            [name]: prev.vfs[name] ?? [],
          },
          parentMap: {
            ...prev.parentMap,
            [name]: '计算机',
          },
        };
      });
      if (notify) {
        soundEngine.playXpBalloon();
        showBalloon('发现可移动存储设备', `${name} 已准备就绪，可以在「计算机」中打开。`, 'info');
      }
      if (openExplorer) {
        openApp('my-computer', { initialPath: name, instant: true });
      }
    },
    unmountFsDrive: (id, notify = true) => {
      let removedName = '';
      setVfsState((prev) => {
        const rootList = prev.vfs['计算机'] || [];
        const target = rootList.find((n) => n.id === id);
        if (!target) return prev;
        removedName = target.name;
        const nextVfs: Record<string, VfsNode[]> = { ...prev.vfs, '计算机': rootList.filter((n) => n.id !== id) };
        delete nextVfs[target.name];
        const nextParents = { ...prev.parentMap };
        delete nextParents[target.name];
        return { vfs: nextVfs, parentMap: nextParents };
      });
      if (notify) {
        soundEngine.playXpBalloon();
        showBalloon('安全移除硬件', `${removedName || '可移动磁盘'} 现在可以安全地从计算机移除了。`, 'info');
      }
    },
    addFsNode: (parentPath, node) => {
      const mediaKind = node.mediaKind ?? (node.videoUrl ? 'video' : node.imageUrl ? 'image' : 'text');
      const vfsNode: VfsNode = {
        id: node.id,
        name: node.name,
        type: node.type,
        icon: node.type === 'folder' ? 'folder' : mediaKind === 'image' ? 'image' : mediaKind === 'video' ? 'video' : 'notepad',
        mediaKind: node.type === 'file' ? mediaKind : undefined,
        size: node.size ?? (node.type === 'file' ? (mediaKind === 'video' ? '42.6 MB' : mediaKind === 'image' ? '1.4 MB' : '2 KB') : undefined),
        fileType: node.fileType ?? (node.type === 'folder' ? '文件夹' : mediaKind === 'video' ? 'MP4 视频' : mediaKind === 'image' ? 'JPEG 图像' : '文本文档'),
        content: node.content,
        imageUrl: node.imageUrl,
        videoUrl: node.videoUrl,
        date: node.date,
        camera: node.camera,
        iso: node.iso,
        aperture: node.aperture,
        dimLabel: node.dimLabel,
        baseBrightness: node.baseBrightness,
      };
      setVfsState((prev) => {
        const list = prev.vfs[parentPath] || [];
        const exists = list.some((item) => item.id === node.id);
        const nextList = exists
          ? list.map((item) => (item.id === node.id ? vfsNode : item))
          : [...list, vfsNode];
        const nextVfs: Record<string, VfsNode[]> = {
          ...prev.vfs,
          [parentPath]: nextList,
        };
        const nextParents = { ...prev.parentMap };
        if (node.type === 'folder') {
          if (!nextVfs[node.name]) nextVfs[node.name] = [];
          nextParents[node.name] = parentPath;
        }
        return { vfs: nextVfs, parentMap: nextParents };
      });
    },
    resetFs: () => {
      setVfsState(createInitialVfs());
    },
  };

  // Instantiate DirectorEngine once and expose window.__SIM_DIRECTOR__ for Playwright/CLI rendering
  useEffect(() => {
    const proxyBridge: DirectorBridge = {
      getWorldState: () => directorBridgeRef.current!.getWorldState(),
      getPhase: () => directorBridgeRef.current?.getPhase() || 'desktop',
      setPhase: (...a) => directorBridgeRef.current?.setPhase(...a),
      startBoot: (...a) => directorBridgeRef.current?.startBoot(...a),
      startShutdown: (...a) => directorBridgeRef.current?.startShutdown(...a),
      setOsConfig: (...a) => directorBridgeRef.current?.setOsConfig(...a),
      setWallpaper: (...a) => directorBridgeRef.current?.setWallpaper(...a),
      setWallpaperUrl: (...a) => directorBridgeRef.current?.setWallpaperUrl(...a),
      setAeroColor: (...a) => directorBridgeRef.current?.setAeroColor(...a),
      setAeroTransparent: (...a) => directorBridgeRef.current?.setAeroTransparent(...a),
      setQQSkin: (...a) => directorBridgeRef.current?.setQQSkin(...a),
      setScreensaver: (...a) => directorBridgeRef.current?.setScreensaver(...a),
      clearWindows: () => directorBridgeRef.current?.clearWindows(),
      openApp: (...a) => directorBridgeRef.current?.openApp(...a),
      focusApp: (...a) => directorBridgeRef.current?.focusApp(...a),
      layoutWindow: (...a) => directorBridgeRef.current!.layoutWindow(...a),
      setNetworkConnected: (...a) => directorBridgeRef.current?.setNetworkConnected(...a),
      closeApp: (...a) => directorBridgeRef.current?.closeApp(...a),
      showBalloon: (...a) => directorBridgeRef.current?.showBalloon(...a),
      showDialog: (...a) => directorBridgeRef.current?.showDialog(...a),
      closeDialog: () => directorBridgeRef.current?.closeDialog(),
      triggerBsod: (...a) => directorBridgeRef.current?.triggerBsod(...a),
      clearBsod: () => directorBridgeRef.current?.clearBsod(),
      addDesktopFile: (...a) => directorBridgeRef.current?.addDesktopFile(...a),
      resetDesktopIcons: () => directorBridgeRef.current?.resetDesktopIcons(),
      setQQProfile: (...a) => directorBridgeRef.current?.setQQProfile(...a),
      setQQFriends: (...a) => directorBridgeRef.current?.setQQFriends(...a),
      setQQGroups: (...a) => directorBridgeRef.current?.setQQGroups(...a),
      setQQHistory: (...a) => directorBridgeRef.current?.setQQHistory(...a),
      clearQQMessages: () => directorBridgeRef.current?.clearQQMessages(),
      resetQQData: () => directorBridgeRef.current?.resetQQData(),
      qqLogin: (...a) => directorBridgeRef.current?.qqLogin(...a),
      setQQLoginConfig: (...a) => directorBridgeRef.current?.setQQLoginConfig(...a),
      qqLogout: () => directorBridgeRef.current?.qqLogout(),
      qqIncomingMessage: (...a) => directorBridgeRef.current?.qqIncomingMessage(...a),
      recallQQMessage: (...a) => directorBridgeRef.current!.recallQQMessage(...a),
      setQQTyping: (...a) => directorBridgeRef.current?.setQQTyping(...a),
      qqFriendOnline: (...a) => directorBridgeRef.current?.qqFriendOnline(...a),
      qqFriendNudge: (...a) => directorBridgeRef.current?.qqFriendNudge(...a),
      setQQScrollLock: (...a) => directorBridgeRef.current?.setQQScrollLock(...a),
      upsertQQFileTransfer: (...a) => directorBridgeRef.current?.upsertQQFileTransfer(...a),
      setQQCallState: (...a) => directorBridgeRef.current?.setQQCallState(...a),
      controlQQPlayer: (...a) => directorBridgeRef.current?.controlQQPlayer(...a),
      controlXunleiTask: (...a) => directorBridgeRef.current?.controlXunleiTask(...a),
      runCmdLine: (...a) => directorBridgeRef.current?.runCmdLine(...a),
      controlTaskMgrProcess: (...a) => directorBridgeRef.current?.controlTaskMgrProcess(...a),
      registerIePage: (...a) => directorBridgeRef.current?.registerIePage(...a),
      controlIeTab: (...a) => directorBridgeRef.current?.controlIeTab(...a),
      mountFsDrive: (...a) => directorBridgeRef.current?.mountFsDrive(...a),
      unmountFsDrive: (...a) => directorBridgeRef.current?.unmountFsDrive(...a),
      addFsNode: (...a) => directorBridgeRef.current?.addFsNode(...a),
      resetFs: () => directorBridgeRef.current?.resetFs(),
    };

    let progress = INITIAL_STAGE_PROGRESS;
    const listeners = new Set<(progress: StageProgress) => void>();
    const publish = (update: Partial<StageProgress>) => {
      progress = { ...progress, ...update };
      for (const listener of listeners) listener(progress);
    };
    const engine = new DirectorEngine(proxyBridge, {
      getStageEl: () => stageRef.current,
      getCamera: () => cameraRef.current,
      setCamera: setCameraState,
      getCursor: () => cursorRef.current,
      setCursor: setGhostCursor,
      setSubtitle: setSubtitleState,
      setIme: setImeState,
      onStatusChange: (status) => {
        setDirectorStatus(status);
        publish({ status });
      },
      onStepChange: (stepIndex, totalSteps, line) => publish({ stepIndex, totalSteps, line }),
      onLog: (message) => publish({ logs: [...progress.logs.slice(-49), { line: progress.line, message }] }),
    });

    const api: DirectorStageApi = {
      stageId: win7.id, engineVersion: win7.engineVersion, capabilityVersion: win7.capabilityVersion,
      prepareRecording: async (script) => {
        if (engine.getStatus() !== 'idle') throw new Error('已有剧本在回放');
        const { steps, errors } = parseDirectorScript(script);
        const first = steps[0]?.step;
        // Only a zero-time opening curtain belongs to the initial frame. A timed
        // fade must still start on the desktop, and run() owns all script events.
        if (errors.length || first?.op !== 'camera.fade' || first.duration !== 0) return;
        flushSync(() => setCameraState(prev => cameraWithFade(prev, first)));
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      },
      run: async (script, options) => {
        if (engine.getStatus() !== 'idle') return { status: 'failed', line: 0, message: '已有剧本在回放' };
        const { steps, errors } = parseDirectorScript(script);
        if (errors.length > 0) return { status: 'failed', ...errors[0] };
        const throughLine = options?.throughLine;
        const runSteps = throughLine === undefined ? steps : steps.filter(({ line }) => line <= throughLine);
        if (runSteps.length === 0) return { status: 'failed', line: 0, message: '剧本没有可运行的步骤' };
        engine.setStoryBaseUrl(options?.baseUrl ?? null);
        publish({ ...INITIAL_STAGE_PROGRESS, totalSteps: runSteps.length });
        const result = await engine.play(runSteps, checkMode && options?.validate === true, options?.evidence);
        if (replayMode) soundEngine.stopCustomUrl();
        return result;
      },
      playJsonl: async (script, baseUrl) => {
        const result = await api.run(script, { baseUrl });
        if (result.status === 'failed') throw new Error(`第 ${result.line} 行：${result.message}`);
        return result.status === 'completed';
      },
      playStory: async (storyId) => {
        const project = await loadStoryProject(storyId);
        if (!project) throw new Error(`Story folder not found: public/stories/${storyId}/`);
        return api.playJsonl(project.script, project.baseUrl);
      },
      enableAudio: () => soundEngine.enablePlayback(),
      pause: () => {
        if (engine.getStatus() !== 'playing') return;
        engine.pause();
        if (replayMode) soundEngine.setPlaybackPaused(true);
      },
      resume: () => {
        if (engine.getStatus() !== 'paused') return;
        if (replayMode) soundEngine.setPlaybackPaused(false);
        engine.resume();
      },
      stop: () => {
        engine.stop();
        if (replayMode) soundEngine.setPlaybackPaused(false);
      },
      getStatus: () => engine.getStatus(),
      subscribe: (listener) => {
        listeners.add(listener);
        listener(progress);
        return () => { listeners.delete(listener); };
      },
      openStudio: (visible) => {
        if (visible && !stageMode) window.location.assign(STUDIO_PATH);
      },
    };
    window.__SIM_DIRECTOR__ = api;
    const detachCheck = checkMode ? startStageCheckFrame(api, soundEngine) : undefined;
    if (stageMode && !checkMode && window.parent !== window) window.parent.postMessage(STAGE_READY, window.location.origin);
    if (checkMode) soundEngine.muted = true;

    // Optional URL autoplay support: ?story=demo-2010-summer&autoplay=1&hud=0
    const params = new URLSearchParams(window.location.search);
    const storyParam = params.get('story');
    let disposed = false;
    let autoplayTimer: number | undefined;
    if (!checkMode && storyParam && params.get('autoplay') === '1') {
      void (async () => {
        const project = await loadStoryProject(storyParam);
        const script = project?.script ?? SAMPLE_STORIES.find((s) => s.id === storyParam)?.script;
        if (disposed || !script) return;
        autoplayTimer = window.setTimeout(() => {
          void api.run(script, { baseUrl: project?.baseUrl });
        }, 300);
      })();
    }

    return () => {
      disposed = true;
      detachCheck?.();
      if (autoplayTimer !== undefined) window.clearTimeout(autoplayTimer);
      listeners.clear();
      engine.stop();
      if (window.__SIM_DIRECTOR__ === api) delete window.__SIM_DIRECTOR__;
    };
  }, [stageMode, checkMode, replayMode]);

  useEffect(() => {
    if (stageMode) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        window.location.assign(STUDIO_PATH);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stageMode]);

  const activeAero = AERO_COLORS[aeroColor] || AERO_COLORS.sky;
  const desktopRootStyle: React.CSSProperties = {
    ...(WALLPAPER_STYLES[wallpaper] || WALLPAPER_STYLES['win7-default']).css,
    ...(customWallpaperUrl
      ? {
          backgroundImage: `url("${customWallpaperUrl}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }
      : {}),
    ['--w7-aero-tint' as string]: aeroTransparent ? activeAero.tint : activeAero.swatch,
    ['--w7-aero-inactive' as string]: aeroTransparent ? activeAero.inactive : '#D5E2EE',
  };

  return (
    <>
      <CameraStage
        camera={cameraState}
        cursor={ghostCursor}
        subtitle={subtitleState}
        ime={imeState}
        stageRef={stageRef}
      >
        {phase !== 'desktop' ? (
          <BootScreen
            phase={phase}
            username={osUsername}
            userAvatarUrl={osUserAvatarUrl}
            initialBootSubPhase={bootSubPhasePref}
            bootNonce={bootNonce}
            onEnterWelcome={() => setPhase('welcome')}
            onLoginDesktop={() => setPhase('desktop')}
            onPowerOn={() => {
              setWindows([]);
              setQqLoggedIn(false);
              setBootSubPhasePref('bios');
              setBootNonce((n) => n + 1);
              enteredDesktopOnce.current = false;
              ambientSentRef.current = false;
              setPhase('boot');
            }}
          />
        ) : (
          <div
            className={`w7-desktop-root ${hydratingDesktop ? 'hydrating-desktop' : ''} ${turnOffDialogOpen ? 'shutting-down' : ''}`}
            style={desktopRootStyle}
          >
      {/* Desktop Icons & Context Menu */}
      <Desktop
        icons={desktopIcons}
        recycleFull={deletedFiles.length > 0}
        iconHydration={iconHydration}
        onOpenApp={openApp}
        onMoveIcon={(id, col, row) =>
          setDesktopIcons((prev) => prev.map((ic) => (ic.id === id ? { ...ic, col, row } : ic)))
        }
        onDeleteIcon={handleDeleteDesktopIcon}
        onRenameIcon={handleRenameDesktopIcon}
        onCreateTextFile={handleCreateTextFile}
        onArrangeIcons={handleArrangeIcons}
        onCloseStartMenu={() => setStartMenuOpen(false)}
      />

      {/* Aero Snap Frosted Preview Overlay */}
      {snapPreview && (
        <div
          className={`w7-aero-snap-preview snap-${snapPreview}`}
        />
      )}

      {/* Open Windows (Win7 Aero Glass & QQ 2010 Skin Chrome) */}
      {windows.map((win) => (
        <XpWindow
          key={win.id}
          win={win}
          active={win.id === activeWinId}
          nudging={nudgingWinId === win.id}
          aeroPeeking={aeroPeeking}
          recycleFull={deletedFiles.length > 0}
          qqSkinId={qqSkinId}
          onFocus={focusWindow}
          onClose={closeWindow}
          onMinimize={minimizeWindow}
          onToggleMaximize={toggleMaximize}
          onUpdateRect={updateWindowRect}
          onSnapPreview={setSnapPreview}
        >
          {win.appId === 'my-computer' && (
            <MyComputer
              initialPath={win.payload?.initialPath}
              vfs={vfsState.vfs}
              parentMap={vfsState.parentMap}
              onCreateFolder={(parentPath, name) => {
                const id = `nf-${Date.now()}`;
                setVfsState((prev) => ({
                  vfs: {
                    ...prev.vfs,
                    [parentPath]: [...(prev.vfs[parentPath] || []), { id, name, type: 'folder', icon: 'folder', fileType: '文件夹' }],
                    [name]: [],
                  },
                  parentMap: { ...prev.parentMap, [name]: parentPath },
                }));
                return id;
              }}
              onOpenApp={openApp}
            />
          )}
          {win.appId === 'ie6' && (
            <IE6
              initialUrl={win.payload?.url}
              initialPageId={win.payload?.pageId}
              initialTabId={win.payload?.tabId}
              customPages={ieCustomPages}
              tabCommand={ieTabCommand}
              onTitleChange={(tabTitle) => {
                const nextTitle = `${tabTitle} - Windows Internet Explorer`;
                setWindows((prev) =>
                  prev.map((w) => (w.id === win.id && w.title !== nextTitle ? { ...w, title: nextTitle } : w))
                );
              }}
            />
          )}
          {win.appId === 'notepad' && <Notepad initialContent={win.payload?.content} />}
          {win.appId === 'minesweeper' && <Minesweeper />}
          {win.appId === 'calculator' && <Calculator />}
          {win.appId === 'cmd' && (
            <CmdPrompt
              command={cmdCommand}
              onOpenApp={openApp}
              onShowDialog={showSystemDialog}
              onTriggerBsod={triggerBsod}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'recycle-bin' && (
            <RecycleBin
              items={deletedFiles}
              onEmpty={() => {
                soundEngine.playXpRecycle();
                setDeletedFiles([]);
              }}
              onRestoreAll={handleRestoreAllRecycle}
              onRestoreItem={handleRestoreRecycleItem}
              onDeleteItem={(id) => {
                soundEngine.playXpRecycle();
                setDeletedFiles((prev) => prev.filter((d) => d.id !== id));
              }}
            />
          )}
          {win.appId === 'display-props' && (
            <DisplayProps
              currentWallpaper={wallpaper}
              aeroColor={aeroColor}
              aeroTransparent={aeroTransparent}
              screensaver={screensaver}
              onApplyWallpaper={(wp) => {
                setCustomWallpaperUrl(null);
                setWallpaper(wp);
              }}
              onChangeAeroColor={setAeroColor}
              onToggleAeroTransparent={setAeroTransparent}
              onOpenApp={openApp}
              onNotify={(t, m) => showBalloon(t, m)}
            />
          )}
          {win.appId === 'sound-props' && <SoundDialog onClose={() => closeWindow(win.id)} />}
          {win.appId === 'screensaver-props' && (
            <ScreenSaverDialog
              currentWallpaper={wallpaper}
              screensaver={screensaver}
              screensaverWaitMin={screensaverWaitMin}
              screensaverText={screensaverText}
              onChangeScreensaver={setScreensaver}
              onChangeScreensaverWait={setScreensaverWaitMin}
              onChangeScreensaverText={setScreensaverText}
              onPreviewScreensaver={(mode) => setActiveScreensaver(mode)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'mouse-props' && <MousePropsDialog onClose={() => closeWindow(win.id)} />}
          {win.appId === 'task-manager' && (
            <TaskManager
              initialTab={win.payload?.initialTab}
              switchToProcsSignal={taskMgrProcsSignal}
              customProcesses={customProcesses}
              onKillCustomProcess={(id) => setCustomProcesses((prev) => prev.filter((p) => p.id !== id))}
              windows={windows}
              qqLoggedIn={qqLoggedIn}
              onFocusWindow={focusWindow}
              onCloseWindow={closeWindow}
              onKillAppId={(aid) => setWindows((prev) => prev.filter((w) => w.appId !== aid))}
              onKillQQ={handleQQLogout}
              onOpenRun={() => openApp('run-dialog')}
              onShowDialog={showSystemDialog}
              onTriggerBsod={triggerBsod}
            />
          )}
          {win.appId === 'qq-player' && (
            <QQPlayer
              initialSrc={win.payload?.src}
              initialTitle={win.payload?.title}
              initialAutoPlay={win.payload?.autoPlay}
              initialLoop={win.payload?.loop}
              initialMuted={win.payload?.muted}
              initialVolume={win.payload?.volume}
              initialPlaylistOpen={win.payload?.playlistOpen}
              maximized={win.maximized}
              command={qqPlayerCommand}
              onMinimize={() => minimizeWindow(win.id)}
              onToggleMaximize={() => toggleMaximize(win.id)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'xunlei' && (
            <Thunder5
              initialTab={win.payload?.initialTab}
              tasks={xunleiTasks}
              maximized={win.maximized}
              onMinimize={() => minimizeWindow(win.id)}
              onToggleMaximize={() => toggleMaximize(win.id)}
              onClose={() => closeWindow(win.id)}
              onAddTask={(nameOrUrl, options) => {
                const raw = nameOrUrl.trim();
                const name = raw.includes('/') ? decodeURIComponent(raw.split('/').filter(Boolean).pop() || raw) : raw;
                const id = `xl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                const paused = !!options?.paused;
                setXunleiTasks((prev) => [
                  {
                    id,
                    name,
                    size: '128.6 MB',
                    progress: 0,
                    speed: paused ? '0 KB/s' : '264 KB/s',
                    status: paused ? 'paused' : 'downloading',
                    eta: paused ? '--' : '00:08:19',
                  },
                  ...prev,
                ]);
              }}
              onRenameTask={(id, newName) =>
                setXunleiTasks((prev) => prev.map((t) => (t.id === id ? { ...t, name: newName } : t)))
              }
              onTogglePause={(id) =>
                setXunleiTasks((prev) =>
                  prev.map((t) =>
                    t.id === id
                      ? {
                          ...t,
                          status: t.status === 'downloading' ? 'paused' : 'downloading',
                          speed: t.status === 'downloading' ? '0 KB/s' : '312 KB/s',
                        }
                      : t
                  )
                )
              }
              onRemoveTask={(id) => setXunleiTasks((prev) => prev.filter((t) => t.id !== id))}
            />
          )}
          {win.appId === 'run-dialog' && (
            <RunDialog
              onOpenApp={openApp}
              onShowDialog={showSystemDialog}
              onTriggerBsod={triggerBsod}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-login' && (
            <QQLogin
              defaultQQ={qqLoginInitialAcct}
              defaultPassword={qqLoginInitialPwd}
              savedAccounts={qqSavedAccounts}
              mode={qqLoginMode}
              autoLoginEnabled={qqAutoLogin}
              onAutoLoginChange={setQqAutoLogin}
              onRememberAccount={(acct) =>
                setQqSavedAccounts((prev) => {
                  const rest = prev.filter((item) => item.qqNumber !== acct.qqNumber);
                  return [acct, ...rest];
                })
              }
              onToggleMode={(nextMode) => {
                setQqLoginMode(nextMode);
                const vw = window.innerWidth;
                const vh = window.innerHeight - 40;
                const isStd = nextMode === 'std';
                const w = isStd ? 250 : 358;
                const h = isStd ? Math.min(561, vh - 36) : 318;
                setWindows((prev) =>
                  prev.map((item) =>
                    item.id === win.id
                      ? {
                          ...item,
                          x: isStd ? Math.max(20, vw - 274) : Math.max(40, Math.round((vw - w) / 2)),
                          y: isStd ? 16 : Math.max(30, Math.round((vh - h) / 2) - 10),
                          width: w,
                          height: h,
                          customChrome: isStd,
                        }
                      : item
                  )
                );
              }}
              onLoggingInChange={(isLoggingIn) => {
                const vw = window.innerWidth;
                const vh = window.innerHeight - 40;
                setWindows((prev) =>
                  prev.map((w) => {
                    if (w.id !== win.id) return w;
                    if (isLoggingIn) {
                      return {
                        ...w,
                        x: Math.max(20, vw - 274),
                        y: 16,
                        width: 250,
                        height: Math.min(561, vh - 36),
                        customChrome: true,
                        payload: { ...w.payload, loggingIn: true },
                      };
                    }
                    const isStd = qqLoginMode === 'std';
                    const rw = isStd ? 250 : 358;
                    const rh = isStd ? Math.min(561, vh - 36) : 318;
                    return {
                      ...w,
                      x: isStd ? Math.max(20, vw - 274) : Math.max(40, Math.round((vw - rw) / 2)),
                      y: isStd ? 16 : Math.max(30, Math.round((vh - rh) / 2) - 10),
                      width: rw,
                      height: rh,
                      customChrome: isStd,
                      payload: { ...w.payload, loggingIn: false },
                    };
                  })
                );
              }}
              onLoginSuccess={handleQQLoginSuccess}
              onCancel={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-main' && (
            <QQMainPanel
              profile={qqProfile}
              skinId={qqSkinId}
              friends={friends}
              groups={groups}
              recentIds={recentIds}
              onChangeSkin={setQqSkinId}
              onChangeStatus={(status) => setQqProfile((p) => ({ ...p, status }))}
              onUpdateSignature={(signature) => setQqProfile((p) => ({ ...p, signature }))}
              onOpenFriendChat={openFriendChat}
              onOpenGroupChat={openGroupChat}
              onOpenFindDialog={() => openApp('qq-find')}
              onOpenApp={openApp}
              onLogout={handleQQLogout}
            />
          )}
          {win.appId === 'qq-chat' && (
            <QQChatWindow
              profile={qqProfile}
              targetType={win.payload?.targetType || 'friend'}
              friend={friends.find((f) => f.id === win.payload?.targetId)}
              group={groups.find((g) => g.id === win.payload?.targetId)}
              messages={messagesMap[win.payload?.targetId] || []}
              isTyping={Boolean(typingMap[win.payload?.targetId])}
              scrollLocked={Boolean(qqScrollLockMap[win.payload?.targetId])}
              scrollToBottomSignal={qqScrollBottomSignalMap[win.payload?.targetId] || 0}
              callState={qqCallMap[win.payload?.targetId] || null}
              onCallAction={(action) => {
                const tid = win.payload?.targetId;
                if (!tid) return;
                setQqCallMap((prev) => {
                  const cur = prev[tid];
                  if (!cur) return prev;
                  return {
                    ...prev,
                    [tid]: action === 'accept' ? { ...cur, state: 'connected' } : { ...cur, state: 'ended' },
                  };
                });
              }}
              onUnlockScroll={() => {
                const tid = win.payload?.targetId;
                if (tid) setQqScrollLockMap((prev) => ({ ...prev, [tid]: false }));
              }}
              onSendMessage={(text, fontStyle) =>
                handleSendQQMessage(
                  win.id,
                  win.payload?.targetType || 'friend',
                  win.payload?.targetId,
                  text,
                  fontStyle
                )
              }
              onSendNudge={() => handleSendNudge(win.id, win.payload?.targetId)}
              onCycleMyOutfit={() =>
                setQqProfile((p) => {
                  const idx = OUTFITS.indexOf(p.qqShowOutfit);
                  return { ...p, qqShowOutfit: OUTFITS[(idx + 1) % OUTFITS.length] };
                })
              }
              onOpenApp={openApp}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-find' && (
            <QQFindDialog
              existingIds={friends.map((f) => f.id)}
              onAddFriend={(newFriend) => setFriends((prev) => [newFriend, ...prev])}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-msgbox' && (
            <QQMsgBoxDialog
              friends={friends}
              groups={groups}
              messagesMap={messagesMap}
              onOpenFriendChat={(fid) => openFriendChat(fid)}
              onOpenGroupChat={(gid) => openGroupChat(gid)}
              onIgnoreItem={handleIgnoreSingleUnread}
              onIgnoreAll={handleIgnoreAllUnread}
              onOpenSettings={() => openApp('qq-settings')}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-msgmgr' && (
            <QQMsgMgrDialog
              friends={friends}
              groups={groups}
              messagesMap={messagesMap}
              initialTargetId={win.payload?.initialTargetId}
              onClearHistory={(tid) =>
                setMessagesMap((prev) => ({ ...prev, [tid]: [] }))
              }
              onOpenFriendChat={(fid) => openFriendChat(fid)}
              onOpenGroupChat={(gid) => openGroupChat(gid)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-profile' && (
            <QQProfileDialog
              mode={win.payload?.mode === 'friend' ? 'friend' : 'self'}
              profile={qqProfile}
              friend={friends.find((f) => f.id === win.payload?.friendId)}
              onUpdateProfile={(patch) => setQqProfile((p) => ({ ...p, ...patch }))}
              onOpenSettings={() => openApp('qq-settings')}
              onStartChat={(fid) => openFriendChat(fid)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-settings' && (
            <QQSettingsDialog
              skinId={qqSkinId}
              status={qqProfile.status}
              autoStart={qqAutoStart}
              autoLogin={qqAutoLogin}
              onChangeSkin={setQqSkinId}
              onChangeStatus={(status) => setQqProfile((p) => ({ ...p, status }))}
              onChangeAutoStart={setQqAutoStart}
              onChangeAutoLogin={setQqAutoLogin}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'qq-about' && <QQAboutDialog onClose={() => closeWindow(win.id)} />}
          {win.appId === 'qq-music' && (
            <QQMusic
              username={osUsername}
              userAvatarUrl={osUserAvatarUrl}
              libraryOpen={win.payload?.libraryOpen !== false}
              onToggleLibrary={(nextOpen) => {
                const vw = window.innerWidth;
                const nextW = nextOpen ? 819 : 300;
                setWindows((prev) =>
                  prev.map((item) => {
                    if (item.id !== win.id) return item;
                    const clampedX = Math.max(8, Math.min(item.x, vw - nextW - 8));
                    return {
                      ...item,
                      x: clampedX,
                      width: nextW,
                      payload: { ...item.payload, libraryOpen: nextOpen },
                    };
                  })
                );
              }}
              onMinimize={() => minimizeWindow(win.id)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === '360-safe' && (
            <Safe360
              onOpenApp={openApp}
              onMinimize={() => minimizeWindow(win.id)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === '360-softmgr' && (
            <SoftMgr360
              initialTab={win.payload?.initialTab}
              onOpenApp={openApp}
              onMinimize={() => minimizeWindow(win.id)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'meitu-xiuxiu' && (
            <MeituXiuXiu
              initialPhotoUrl={win.payload?.photoUrl}
              initialPhotoName={win.payload?.photoName}
              initialTab={win.payload?.initialTab}
              initialBrightness={win.payload?.initialBrightness}
              onSetWallpaper={(url) => setCustomWallpaperUrl(url)}
              onOpenApp={openApp}
              onMinimize={() => minimizeWindow(win.id)}
              onClose={() => closeWindow(win.id)}
            />
          )}
          {win.appId === 'meitu-kankan' && (
            <MeituKanKan
              initialPhoto={win.payload?.initialPhoto}
              onOpenApp={openApp}
              onMinimize={() => minimizeWindow(win.id)}
              onClose={() => closeWindow(win.id)}
            />
          )}
        </XpWindow>
      ))}

      {/* QQ音乐 2010/2011 Floating Karaoke-Sweep Desktop Lyrics (persists while QQ音乐 is open, even when minimized!) */}
      <QQMusicLyrics
        visible={
          phase === 'desktop' &&
          !bsodConfig &&
          !activeScreensaver &&
          !turnOffDialogOpen &&
          windows.some((w) => w.appId === 'qq-music')
        }
      />

      {/* Classic 2010 Sogou Pinyin 5.0 Floating Status Bar */}
      <SogouStatusBar
        visible={!bsodConfig && !activeScreensaver && !turnOffDialogOpen}
        composing={imeState.visible}
      />

      {/* Windows 7 Aero Glass Start Menu */}
      {startMenuOpen && (
        <StartMenu
          username={osUsername}
          userAvatarUrl={osUserAvatarUrl}
          onOpenApp={openApp}
          onLogOff={() => {
            soundEngine.playXpShutdown();
            setPhase('welcome');
          }}
          onTurnOff={() => setTurnOffDialogOpen(true)}
          onClose={() => setStartMenuOpen(false)}
        />
      )}

      {/* Windows 7 Aero Glass Superbar */}
      <Taskbar
        windows={windows}
        activeWindowId={activeWinId}
        startMenuOpen={startMenuOpen}
        recycleFull={deletedFiles.length > 0}
        qqLoggedIn={qqLoggedIn}
        qqProfile={qqProfile}
        qqStatus={qqProfile.status}
        qqUnreadTotal={qqUnreadTotal}
        qqUnreadItems={qqUnreadItems}
        balloon={balloon}
        clockTimeOverride={clockTimeOverride}
        clockDateOverride={clockDateOverride}
        hydrating={hydratingDesktop}
        trayHydrated={trayHydrated}
        networkConnected={networkConnected}
        onAeroPeekChange={handleAeroPeekChange}
        onToggleStartMenu={() => setStartMenuOpen((v) => !v)}
        onTaskbarWindowClick={handleTaskbarWindowClick}
        onShowDesktop={handleShowDesktop}
        onOpenApp={openApp}
        onQQTrayClick={handleQQTrayClick}
        onQQTrayOpenItem={(type, id) => {
          if (type === 'friend') openFriendChat(id);
          else openGroupChat(id);
        }}
        onQQTrayIgnoreAll={handleIgnoreAllUnread}
        onQQChangeStatus={(status) => setQqProfile((p) => ({ ...p, status }))}
        onQQSwitchAccount={handleQQSwitchAccount}
        onQQExit={handleQQLogout}
        onDismissBalloon={() => setBalloon(null)}
      />

      {/* Windows 7 Aero Alt+Tab Window Switcher */}
      {altTabOpen && windows.length > 0 && (() => {
        const sorted = [...windows].sort((a, b) => b.zIndex - a.zIndex);
        const cur = sorted[altTabIdx % sorted.length];
        return (
          <div className="w7-alttab-overlay" onMouseDown={() => setAltTabOpen(false)}>
            <div className="w7-alttab-box" onMouseDown={(e) => e.stopPropagation()}>
              <div className="w7-alttab-grid">
                {sorted.map((w, idx) => {
                  const sel = idx === altTabIdx % sorted.length;
                  return (
                    <div
                      key={w.id}
                      className={`w7-alttab-tile ${sel ? 'selected' : ''}`}
                      onMouseEnter={() => setAltTabIdx(idx)}
                      onClick={() => {
                        setAltTabOpen(false);
                        focusWindow(w.id);
                      }}
                    >
                      <div className="w7-alttab-thumb">
                        {renderAppIcon(w.icon, 36, deletedFiles.length > 0)}
                      </div>
                      <div className="w7-alttab-name">{w.title}</div>
                    </div>
                  );
                })}
              </div>
              <div className="w7-alttab-title">{cur?.title}</div>
            </div>
          </div>
        );
      })()}

      {/* Real Windows 7 Canvas Screensaver Overlay */}
      {activeScreensaver && (
        <ScreensaverOverlay
          mode={activeScreensaver}
          text3dValue={screensaverText}
          onExit={() => setActiveScreensaver(null)}
        />
      )}

      {/* Windows 7 System MessageBox Dialog (info / warning / error / question) */}
      {systemDialog && (
        <Win7MessageBox
          dialog={systemDialog}
          onDismiss={() => setSystemDialog(null)}
        />
      )}
          </div>
        )}

        {/* Turn Off Dialog — rendered outside dimmed desktop root so modal itself stays crisp & bright */}
        {phase === 'desktop' && turnOffDialogOpen && (
          <TurnOffDialog
            onCancel={() => setTurnOffDialogOpen(false)}
            onStandby={() => {
              setTurnOffDialogOpen(false);
              setPhase('welcome');
            }}
            onTurnOff={handleTurnOffSystem}
            onRestart={handleRestartSystem}
          />
        )}

        {/* Authentic Windows 7 Blue Screen of Death (BSOD) — works from any phase */}
        {bsodConfig && (
          <Win7Bsod
            config={bsodConfig}
            onRecoverDesktop={() => setBsodConfig(null)}
            onReboot={() => {
              musicPlayer.pause();
              setBsodConfig(null);
              setWindows([]);
              setQqLoggedIn(false);
              setBootSubPhasePref('bios');
              setBootNonce((n) => n + 1);
              enteredDesktopOnce.current = false;
              ambientSentRef.current = false;
              setPhase('boot');
            }}
          />
        )}
      </CameraStage>

      {directorHudVisible && directorStatus === 'idle' && (
        <nav className="director-launcher" aria-label="舞台导航">
          <Button asChild variant="ghost" className="director-launcher-pill">
            <a href={SIMULATOR_PATH}><ArrowLeft size={14} aria-hidden="true" />模拟器列表</a>
          </Button>
          <Button asChild variant="ghost" className="director-launcher-pill">
            <a href={STUDIO_PATH} title="打开导演台（Ctrl/⌘+Shift+D）">导演台<ArrowUpRight size={14} aria-hidden="true" /></a>
          </Button>
        </nav>
      )}
    </>
  );
}
