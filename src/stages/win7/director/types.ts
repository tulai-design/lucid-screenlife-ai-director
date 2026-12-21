import type { StageWorldState } from '../../../director/stageEvidence';
import { AeroColorId, AppId, BsodConfig, ScreensaverId, SystemDialogIcon, SystemDialogRequest, SystemPhase, WallpaperId } from '../types/os';
import { QQ2010SkinId, QQFriend, QQStatus } from '../types/qq';

export type CameraEasing = 'smooth' | 'snappy' | 'gentle' | 'linear';
export type CameraAspectRatio = 'full' | '16:9' | '9:16';

export interface CameraSpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dim: number;
  blur: number;
  radius: number;
  durationMs: number;
}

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
  friendIds?: string[];
}

export interface DirectorHistoryMessage {
  id?: string;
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

export interface DirectorIePageBlock {
  id?: string;
  kind?: 'heading' | 'paragraph' | 'post' | 'comment' | 'result' | 'quote' | 'image';
  title?: string;
  author?: string;
  time?: string;
  text?: string;
  imageUrl?: string;
  linkLabel?: string;
  linkPageId?: string;
}

export interface DirectorIePage {
  id: string;
  title: string;
  address?: string;
  theme?: 'article' | 'forum' | 'search' | 'qzone' | 'news';
  siteName?: string;
  subtitle?: string;
  blocks: DirectorIePageBlock[];
}

export interface DirectorFsNodeConfig {
  id: string;
  name: string;
  type: 'folder' | 'file';
  mediaKind?: 'text' | 'image' | 'video';
  size?: string;
  fileType?: string;
  content?: string;
  imageUrl?: string;
  videoUrl?: string;
  date?: string;
  camera?: string;
  iso?: string;
  aperture?: string;
  dimLabel?: string;
  baseBrightness?: number;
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
      id?: string;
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
      op: 'cursor.select';
      target: string;
      text?: string; // Exact substring to sweep-select inside textarea/input or DOM element
      from?: number; // Optional char start index
      to?: number; // Optional char end index
      duration?: number; // Sweep duration (ms)
      hold?: number; // Hold selection after sweep (ms)
      trackCamera?: boolean; // Zoom & pan smoothly along the swept highlight line
      zoom?: number; // Camera zoom during sweep (default 3.6)
      clearAfter?: boolean; // Clear selection after hold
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
      draft?: string; // Screenlife V2: type this inner-thought draft first, hesitate, erase it, then type final `text`
      hesitateMs?: number; // Pause staring at the blinking caret before deleting `draft` (default 1200)
      eraseCps?: number; // Backspace speed when deleting `draft` (default 13)
      afterErasePauseMs?: number; // Quiet beat after deleting `draft` before typing final `text` (default 420)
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
      op: 'camera.aspect';
      ratio: CameraAspectRatio;
    }
  | {
      op: 'camera.fit';
      target?: string;
      targets?: string[]; // Fit multiple visible targets in one frame (union bounding box)
      fill?: number; // Fraction of active frame (0.2..1.15, default 0.82)
      mode?: 'contain' | 'cover'; // 'contain' fits whole box inside fill; 'cover' fills 100% of frame edge-to-edge
      minZoom?: number;
      maxZoom?: number;
      duration?: number;
      easing?: CameraEasing;
      offsetX?: number;
      offsetY?: number;
      free?: boolean;
    }
  | {
      op: 'camera.save';
      name?: string;
    }
  | {
      op: 'camera.restore';
      name?: string;
      duration?: number;
      easing?: CameraEasing;
    }
  | {
      op: 'camera.macro';
      target: string;
      zoom?: number; // Default 4.8 (up to 6.5)
      trackCaret?: boolean; // Follow live typing caret smoothly (default true)
      anchorX?: number; // Caret horizontal anchor in frame 0..1 (default 0.56)
      anchorY?: number; // Caret vertical anchor in frame 0..1 (default 0.46)
      fillBg?: boolean | string; // Sample target bg color (e.g. #fff) to fill frame edges seamlessly
      duration?: number;
      easing?: CameraEasing;
    }
  | {
      op: 'camera.cut';
      target?: string;
      x?: number;
      y?: number;
      zoom?: number;
      fill?: number;
      offsetX?: number;
      offsetY?: number;
      free?: boolean;
    }
  | {
      op: 'camera.creep';
      toZoom?: number;
      deltaZoom?: number;
      target?: string;
      duration?: number;
      easing?: CameraEasing;
    }
  | {
      op: 'camera.shake';
      intensity?: number; // px amplitude (default 8)
      duration?: number; // ms (default 320)
      frequency?: number; // shakes/sec (default 28)
    }
  | {
      op: 'camera.spotlight';
      target?: string;
      enabled?: boolean; // false clears spotlight
      dim?: number; // 0..0.92 (default 0.58)
      blur?: number; // px backdrop blur outside spotlight (default 1.5)
      padding?: number; // px around target rect (default 10)
      radius?: number; // corner radius px (default 6)
      duration?: number;
    }
  | {
      op: 'camera.drift';
      enabled?: boolean;
      amplitude?: number; // px (default 2.5)
      speed?: number; // Hz-ish multiplier (default 0.4)
    }
  | {
      op: 'camera.follow';
      enabled: boolean;
      zoom?: number;
      duration?: number;
      deadzone?: number; // 0..0.6 central stable zone fraction (default 0.30)
      damping?: number; // 0.04..0.5 spring smoothness (default 0.14)
      lead?: number; // px look-ahead in travel direction (default 32)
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
      triggerEventId?: string;
      sound: import('./soundCatalog').BuiltinSoundId;
    }
  | {
      op: 'audio.play';
      triggerEventId?: string;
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
  | { op: 'audio.silence'; muted: boolean }
  | { op: 'audio.volume'; id: string; volume: number; duration?: number }
  | { op: 'qq.recall'; friendId: string; messageId: string; text?: string }
  | { op: 'qq.scrollLock'; targetId: string; locked: boolean; scrollToBottom?: boolean }
  | { op: 'qq.file'; targetId: string; id: string; sender?: 'me' | 'friend'; fileName: string; fileSize?: string; progress?: number; status?: 'pending' | 'transferring' | 'done' | 'cancelled' | 'rejected' }
  | { op: 'qq.call'; targetId: string; kind?: 'voice' | 'video'; state: 'ringing' | 'connected' | 'ended' | 'missed'; incoming?: boolean; durationText?: string; videoUrl?: string; note?: string }
  | { op: 'qqplayer.control'; action: 'load' | 'play' | 'pause' | 'stop' | 'seek' | 'mute' | 'playlist' | 'toolbox' | 'rate'; src?: string; title?: string; timeSec?: number; muted?: boolean; volume?: number; loop?: boolean; open?: boolean; rate?: number }
  | { op: 'xunlei.task'; action: 'upsert' | 'remove' | 'clear'; id?: string; name?: string; size?: string; progress?: number; speed?: string; status?: 'downloading' | 'paused' | 'stalled' | 'done' | 'error'; eta?: string }
  | { op: 'cmd.run'; command?: string; output?: string[]; clear?: boolean; prompt?: string }
  | { op: 'taskmgr.process'; action: 'upsert' | 'kill' | 'clear'; id?: string; pid?: number; name?: string; user?: string; cpu?: number; memKb?: number; desc?: string; switchTab?: boolean }
  | { op: 'scroll'; target: string; to?: 'top' | 'bottom' | number; by?: number; intoView?: string; align?: 'start' | 'center' | 'end' | 'nearest'; duration?: number; easing?: CameraEasing }
  | { op: 'ie.page'; page: DirectorIePage }
  | { op: 'ie.tab'; action: 'open' | 'switch' | 'close' | 'navigate'; tabId?: string; pageId?: string; query?: string }
  | { op: 'os.fs.mount'; id: string; name: string; desc?: string; usedPercent?: number; notify?: boolean; openExplorer?: boolean }
  | { op: 'os.fs.unmount'; id: string; notify?: boolean }
  | { op: 'os.fs.add'; parentPath: string; node: DirectorFsNodeConfig }
  | { op: 'os.fs.reset' }
  | { op: 'os.layout'; instanceId: string; x: number; y: number; width: number; height: number; focus?: boolean }
  | { op: 'video.play'; id: string; src: string; x?: number; y?: number; width?: number; height?: number; muted?: boolean; volume?: number; loop?: boolean; wait?: boolean }
  | { op: 'video.stop'; id?: string }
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
  aspectRatio: CameraAspectRatio;
  followCursor: boolean;
  followZoom: number;
  followDeadzone: number;
  followDamping: number;
  followLead: number;
  macroTarget: string | null;
  macroTrackCaret: boolean;
  macroAnchorX: number;
  macroAnchorY: number;
  macroZoom: number;
  macroBgColor: string | null;
  spotlight: CameraSpotlightRect | null;
  driftEnabled: boolean;
  driftAmplitude: number;
  driftSpeed: number;
  shakeX: number;
  shakeY: number;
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

export interface DirectorBridge {
  getWorldState: () => StageWorldState;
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
  layoutWindow: (instanceId: string, bounds: { x: number; y: number; width: number; height: number }, focus?: boolean) => void;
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
  qqIncomingMessage: (friendId: string, text: string, nudge?: boolean, imageUrl?: string, id?: string) => void;
  recallQQMessage: (friendId: string, messageId: string, text?: string) => void;
  setQQTyping: (friendId: string, active: boolean) => void;
  qqFriendOnline: (friendId: string) => void;
  qqFriendNudge: (friendId: string) => void;
  setQQScrollLock: (targetId: string, locked: boolean, scrollToBottom?: boolean) => void;
  upsertQQFileTransfer: (cmd: { targetId: string; id: string; sender?: 'me' | 'friend'; fileName: string; fileSize?: string; progress?: number; status?: 'pending' | 'transferring' | 'done' | 'cancelled' | 'rejected' }) => void;
  setQQCallState: (cmd: { targetId: string; kind?: 'voice' | 'video'; state: 'ringing' | 'connected' | 'ended' | 'missed'; incoming?: boolean; durationText?: string; videoUrl?: string; note?: string }) => void;
  controlQQPlayer: (cmd: { action: 'load' | 'play' | 'pause' | 'stop' | 'seek' | 'mute' | 'playlist' | 'toolbox' | 'rate'; src?: string; title?: string; timeSec?: number; muted?: boolean; volume?: number; loop?: boolean; open?: boolean; rate?: number }) => void;
  controlXunleiTask: (cmd: { action: 'upsert' | 'remove' | 'clear'; id?: string; name?: string; size?: string; progress?: number; speed?: string; status?: 'downloading' | 'paused' | 'stalled' | 'done' | 'error'; eta?: string }) => void;
  runCmdLine: (cmd: { command?: string; output?: string[]; clear?: boolean; prompt?: string }) => void;
  controlTaskMgrProcess: (cmd: { action: 'upsert' | 'kill' | 'clear'; id?: string; pid?: number; name?: string; user?: string; cpu?: number; memKb?: number; desc?: string; switchTab?: boolean }) => void;
  registerIePage: (page: DirectorIePage) => void;
  controlIeTab: (cmd: { action: 'open' | 'switch' | 'close' | 'navigate'; tabId?: string; pageId?: string; query?: string }) => void;
  mountFsDrive: (drive: { id: string; name: string; desc?: string; usedPercent?: number; notify?: boolean; openExplorer?: boolean }) => void;
  unmountFsDrive: (id: string, notify?: boolean) => void;
  addFsNode: (parentPath: string, node: DirectorFsNodeConfig) => void;
  resetFs: () => void;
}
