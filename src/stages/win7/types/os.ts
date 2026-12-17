export type AppId =
  | 'my-computer'
  | 'my-documents'
  | 'network-places'
  | 'recycle-bin'
  | 'ie6'
  | 'notepad'
  | 'minesweeper'
  | 'calculator'
  | 'cmd'
  | 'display-props'
  | 'sound-props'
  | 'screensaver-props'
  | 'mouse-props'
  | 'run-dialog'
  | 'task-manager'
  | 'qq-music'
  | '360-safe'
  | '360-softmgr'
  | 'meitu-xiuxiu'
  | 'meitu-kankan'
  | 'qq-player'
  | 'xunlei'
  | 'qq-login'
  | 'qq-main'
  | 'qq-chat'
  | 'qq-find'
  | 'qq-msgbox'
  | 'qq-msgmgr'
  | 'qq-profile'
  | 'qq-settings'
  | 'qq-about';

export interface WindowInstance {
  id: string;
  appId: AppId;
  title: string;
  icon: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth?: number;
  minHeight?: number;
  zIndex: number;
  minimized: boolean;
  maximized: boolean;
  animState?: 'opening' | 'closing' | 'minimizing' | 'restoring' | 'idle';
  animDelta?: { dx: number; dy: number };
  animBounds?: boolean;
  resizable: boolean;
  flashing?: boolean;
  customChrome?: boolean; // true for QQ 2010 custom skin windows
  hideMaximizer?: boolean;
  dialogOnlyClose?: boolean; // classic Win7 dialog with only Close button (e.g. 声音 / 屏幕保护程序设置)
  glassExtended?: boolean; // DWM extended Aero Glass into nav bar (e.g. 个性化 / 计算机)
  payload?: Record<string, any>;
}

export interface DesktopIconItem {
  id: string;
  label: string;
  icon: string;
  appId?: AppId; // Undefined for non-interactive 2010 placeholder shortcuts
  placeholder?: boolean;
  payload?: Record<string, any>;
  col: number;
  row: number;
}

export interface BalloonNotification {
  id: string;
  title: string;
  message: string;
  icon?: 'info' | 'qq' | 'warning';
}

export type SystemPhase = 'boot' | 'welcome' | 'desktop' | 'shutdown' | 'off';

export type WallpaperId = 'win7-default' | 'win7-landscape' | 'win7-architecture' | 'win7-nature' | 'bliss';

export type ScreensaverId = 'none' | 'mystify' | 'ribbons' | 'bubbles' | 'text3d';

export type AeroColorId = 'sky' | 'twilight' | 'sea' | 'leaf' | 'ruby' | 'lavender' | 'graphite' | 'frost';

export interface DeletedFile {
  id: string;
  name: string;
  originalLocation: string;
  size: string;
  deletedDate: string;
  type: string;
  originalIcon?: DesktopIconItem;
}

export type SystemDialogIcon = 'info' | 'warning' | 'error' | 'question' | 'none';

export interface SystemDialogButton {
  label: string;
  primary?: boolean;
  onClick?: () => void;
}

export interface SystemDialogRequest {
  id: string;
  title: string;
  heading?: string;
  message: string;
  icon: SystemDialogIcon;
  buttons?: SystemDialogButton[];
  showClose?: boolean;
}

export interface BsodConfig {
  stopName?: string;
  stopCode?: string;
  driver?: string;
  autoRebootMs?: number;
}
