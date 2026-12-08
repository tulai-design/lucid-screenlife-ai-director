import { AeroColorId, AppId, BsodConfig, ScreensaverId, SystemDialogIcon, SystemDialogRequest, SystemPhase, WallpaperId } from '../types/os';
import { QQ2010SkinId, QQFriend, QQStatus } from '../types/qq';

export type CameraEasing = 'smooth' | 'snappy' | 'gentle' | 'linear';

export interface DirectorFriendConfig {
  id: string;
  qqNumber?: string;
  nickname: string;
  signature?: string;
  avatarId?: number;
  avatarUrl?: string;
  status?: QQStatus;
  group?: string;
  level?: number;
  isVip?: boolean;
  vipLevel?: number;
  hasQZoneUpdate?: boolean;
  personality?: QQFriend['personality'];
  qqShowOutfit?: string;
  unreadCount?: number;
}

export interface DirectorGroupConfig {
  id: string;
  groupNumber?: string;
  name: string;
  announcement?: string;
  unreadCount?: number;
}

export interface DirectorHistoryMessage {
  sender: 'me' | 'friend' | 'system';
  senderName?: string;
  text: string;
  time?: string;
  type?: 'text' | 'nudge' | 'system';
}

export interface DirectorProfilePatch {
  qqNumber?: string;
  nickname?: string;
  signature?: string;
  avatarId?: number;
  avatarUrl?: string;
  status?: QQStatus;
  level?: number;
  isVip?: boolean;
  vipLevel?: number;
  qqShowOutfit?: string;
}

export interface DirectorSavedQQAccount {
  qqNumber: string;
  password?: string;
  nickname?: string;
}

export interface DirectorQQLoginConfig {
  initialAccount?: string;
  initialPassword?: string;
  savedAccounts?: DirectorSavedQQAccount[];
}

export interface DirectorOsConfig {
  username?: string;
  userAvatarUrl?: string | null; // Custom Win7 logon & Start Menu avatar (null resets to default)
  clockTime?: string | null; // e.g. "21:30" (null resets to real clock)
  clockDate?: string | null; // e.g. "2010/08/14"
  autoStartQQ?: boolean; // Whether entering desktop auto-launches QQ2010 (default false)
  autoLoginQQ?: boolean; // Whether opening QQ2010 auto-submits login (default false)
}

export type DirectorStep =
  | {
      op: 'scene';
      phase?: SystemPhase;
      wallpaper?: WallpaperId;
      wallpaperUrl?: string | null;
      aeroColor?: AeroColorId;
      aeroTransparent?: boolean;
      qqSkin?: QQ2010SkinId;
      clearWindows?: boolean;
      logoutQQ?: boolean;
      resetCamera?: boolean;
    }
  | {
      op: 'os.open';
      appId: AppId;
      payload?: Record<string, any>;
    }
  | {
      op: 'os.focus';
      appId: AppId;
      targetId?: string;
    }
  | {
      op: 'os.network';
      connected: boolean;
      notify?: boolean;
    }
  | {
      op: 'os.close';
      target: AppId | 'all';
    }
  | {
      op: 'os.wallpaper';
      id?: WallpaperId;
      url?: string | null;
    }
  | {
      op: 'os.aeroColor';
      id: AeroColorId;
      transparent?: boolean;
    }
  | {
      op: 'os.screensaver';
      mode: ScreensaverId;
    }
  | {
      op: 'os.balloon';
      title: string;
      message: string;
      icon?: 'info' | 'qq' | 'warning';
    }
  | {
      op: 'os.dialog';
      title: string;
      heading?: string;
      message: string;
      icon?: SystemDialogIcon;
      buttons?: string[];
    }
  | {
      op: 'os.dialog.close';
    }
  | {
      op: 'os.config';
      username?: string;
      userAvatarUrl?: string | null;
      clockTime?: string | null;
      clockDate?: string | null;
      autoStartQQ?: boolean;
      autoLoginQQ?: boolean;
    }
  | {
      op: 'os.boot';
      from?: 'bios' | 'video' | 'welcome';
      waitFor?: 'video' | 'welcome' | 'desktop' | 'none';
    }
  | {
      op: 'os.shutdown';
      to?: 'shutdown' | 'off';
    }
  | {
      op: 'os.bsod';
      stopName?: string;
      stopCode?: string;
      driver?: string;
      autoRebootMs?: number;
    }
  | {
      op: 'os.bsod.clear';
    }
  | {
      op: 'os.desktop.addFile';
      id: string;
      label: string;
      content: string;
      col?: number;
      row?: number;
    }
  | {
      op: 'os.desktop.reset';
    }
  | {
      op: 'qq.profile';
      qqNumber?: string;
      nickname?: string;
      signature?: string;
      avatarId?: number;
      avatarUrl?: string;
      status?: QQStatus;
      level?: number;
      isVip?: boolean;
      vipLevel?: number;
      qqShowOutfit?: string;
    }
  | {
      op: 'qq.friends';
      mode?: 'replace' | 'merge';
      friends: DirectorFriendConfig[];
    }
  | {
      op: 'qq.groups';
      mode?: 'replace' | 'merge';
      groups: DirectorGroupConfig[];
    }
  | {
      op: 'qq.history';
      targetId: string;
      clear?: boolean;
      messages: DirectorHistoryMessage[];
    }
  | {
      op: 'qq.resetData';
    }
  | {
      op: 'qq.login';
      account?: string;
    }
  | {
      op: 'qq.loginConfig';
      initialAccount?: string;
      initialPassword?: string;
      savedAccounts?: DirectorSavedQQAccount[];
    }
  | {
      op: 'qq.logout';
    }
  | {
      op: 'qq.incoming';
      from: string; // friendId e.g. 'f-2'
      text: string;
      imageUrl?: string; // Optional image sent in QQ chat (supports ./assets/...)
      nudge?: boolean;
      instant?: boolean; // Set true to skip realistic "对方正在输入..." delay
      readMs?: number; // Pause before friend starts typing
      typingMs?: number; // Explicit typing duration override (ms)
      cps?: number; // Friend's typing speed in chars/sec (default ~5.2)
    }
  | {
      op: 'qq.typing';
      friendId: string;
      active: boolean;
    }
  | {
      op: 'qq.online';
      friendId: string;
    }
  | {
      op: 'qq.nudge';
      friendId: string;
    }
  | {
      op: 'qq.skin';
      skinId: QQ2010SkinId;
    }
  | {
      op: 'cursor.show';
      x?: number;
      y?: number;
    }
  | {
      op: 'cursor.hide';
    }
  | {
      op: 'cursor.move';
      target?: string;
      x?: number;
      y?: number;
      offsetX?: number;
      offsetY?: number;
      duration?: number;
      arc?: number;
    }
  | {
      op: 'cursor.click';
      target?: string;
      x?: number;
      y?: number;
      offsetX?: number;
      offsetY?: number;
      duration?: number;
      button?: 'left' | 'right';
      ripple?: boolean;
    }
  | {
      op: 'cursor.dblclick';
      target?: string;
      x?: number;
      y?: number;
      offsetX?: number;
      offsetY?: number;
      duration?: number;
    }
  | {
      op: 'cursor.hover';
      target: string;
      duration?: number;
      hold?: number;
    }
  | {
      op: 'cursor.drag';
      from: string | { x: number; y: number };
      to: string | { x: number; y: number };
      duration?: number;
    }
  | {
      op: 'type';
      target?: string;
      text: string;
      cps?: number;
      clear?: boolean;
      submit?: boolean;
      sound?: boolean;
      ime?: boolean; // Show 2010 Sogou Pinyin candidate bar for Chinese text (default true)
      noCursor?: boolean; // Type directly into target without moving/clicking ghost cursor
      typo?: {
        at: number;
        wrong: string;
        pause?: number;
      };
    }
  | {
      op: 'key';
      key: string;
      ctrl?: boolean;
      alt?: boolean;
      shift?: boolean;
    }
  | {
      op: 'camera.focus';
      target?: string;
      x?: number;
      y?: number;
      zoom?: number;
      duration?: number;
      easing?: CameraEasing;
      offsetX?: number;
      offsetY?: number;
      free?: boolean;
    }
  | {
      op: 'camera.follow';
      enabled: boolean;
      zoom?: number;
      duration?: number;
    }
  | {
      op: 'camera.reset';
      duration?: number;
      easing?: CameraEasing;
    }
  | {
      op: 'camera.vignette';
      strength: number; // 0 .. 1
      duration?: number;
    }
  | {
      op: 'camera.fade';
      opacity: number; // 0 (clear) .. 1 (black)
      duration?: number;
      text?: string;
      subtext?: string;
    }
  | {
      op: 'subtitle';
      text: string;
      speaker?: string;
      duration?: number;
      position?: 'bottom' | 'top' | 'center';
      blocking?: boolean;
    }
  | {
      op: 'wait';
      ms: number;
    }
  | {
      op: 'audio.sfx';
      sound:
        | 'startup'
        | 'shutdown'
        | 'ding'
        | 'error'
        | 'balloon'
        | 'recycle'
        | 'qq-msg'
        | 'qq-online'
        | 'qq-login'
        | 'qq-nudge'
        | 'qq-sys';
    }
  | {
      op: 'audio.play';
      src: string; // Supports story-local ./assets/... or /...
      id?: string;
      volume?: number;
      loop?: boolean;
      wait?: boolean;
    }
  | {
      op: 'audio.stop';
      id?: string;
    }
  | {
      op: 'parallel';
      steps: DirectorStep[];
    };

export interface ParsedDirectorStep {
  line: number;
  raw: string;
  step: DirectorStep;
}

export interface ParseResult {
  steps: ParsedDirectorStep[];
  errors: Array<{ line: number; message: string }>;
}

export interface CameraState {
  tx: number;
  ty: number;
  scale: number;
  durationMs: number;
  easing: CameraEasing;
  followCursor: boolean;
  followZoom: number;
  vignette: number;
  fadeOpacity: number;
  fadeDurationMs: number;
  fadeText: string;
  fadeSubtext: string;
}

export interface GhostCursorState {
  visible: boolean;
  x: number;
  y: number;
  variant: 'default' | 'pointer' | 'text' | 'wait' | 'move';
  clicking: boolean;
  rippleKey: number;
  rippleX: number;
  rippleY: number;
}

export interface SubtitleState {
  visible: boolean;
  text: string;
  speaker?: string;
  position: 'bottom' | 'top' | 'center';
}

export interface SogouImeState {
  visible: boolean;
  x: number;
  y: number;
  pinyin: string;
  candidates: string[];
  selectedIdx: number;
}

export type DirectorStatus = 'idle' | 'playing' | 'paused';

export interface DirectorBridge {
  getPhase: () => SystemPhase;
  setPhase: (phase: SystemPhase) => void;
  startBoot: (from: 'bios' | 'video' | 'welcome') => void;
  startShutdown: (to: 'shutdown' | 'off') => void;
  setOsConfig: (cfg: DirectorOsConfig) => void;
  setWallpaper: (wp: WallpaperId) => void;
  setWallpaperUrl: (url: string | null) => void;
  setAeroColor: (color: AeroColorId) => void;
  setAeroTransparent: (val: boolean) => void;
  setQQSkin: (skinId: QQ2010SkinId) => void;
  setScreensaver: (mode: ScreensaverId) => void;
  clearWindows: () => void;
  openApp: (appId: AppId, payload?: Record<string, any>) => void;
  focusApp: (appId: AppId, targetId?: string) => void;
  setNetworkConnected: (connected: boolean, notify?: boolean) => void;
  closeApp: (target: AppId | 'all') => void;
  showBalloon: (title: string, message: string, icon?: 'info' | 'qq' | 'warning') => void;
  showDialog: (dialog: Omit<SystemDialogRequest, 'id'>) => void;
  closeDialog: () => void;
  triggerBsod: (cfg?: BsodConfig) => void;
  clearBsod: () => void;
  addDesktopFile: (id: string, label: string, content: string, col?: number, row?: number) => void;
  resetDesktopIcons: () => void;
  setQQProfile: (patch: DirectorProfilePatch) => void;
  setQQFriends: (friends: DirectorFriendConfig[], mode: 'replace' | 'merge') => void;
  setQQGroups: (groups: DirectorGroupConfig[], mode: 'replace' | 'merge') => void;
  setQQHistory: (targetId: string, messages: DirectorHistoryMessage[], clear?: boolean) => void;
  clearQQMessages: () => void;
  resetQQData: () => void;
  qqLogin: (account?: string) => void;
  setQQLoginConfig: (cfg: DirectorQQLoginConfig) => void;
  qqLogout: () => void;
  qqIncomingMessage: (friendId: string, text: string, nudge?: boolean, imageUrl?: string) => void;
  setQQTyping: (friendId: string, active: boolean) => void;
  qqFriendOnline: (friendId: string) => void;
  qqFriendNudge: (friendId: string) => void;
}
