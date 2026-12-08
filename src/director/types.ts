import { AeroColorId, AppId, BsodConfig, ScreensaverId, SystemDialogIcon, SystemDialogRequest, SystemPhase, WallpaperId } from '../types/os';
import { QQ2010SkinId } from '../types/qq';

export type CameraEasing = 'smooth' | 'snappy' | 'gentle' | 'linear';

export type DirectorStep =
  | {
      op: 'scene';
      phase?: SystemPhase;
      wallpaper?: WallpaperId;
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
      op: 'os.close';
      target: AppId | 'all';
    }
  | {
      op: 'os.wallpaper';
      id: WallpaperId;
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
      op: 'os.bsod';
      stopName?: string;
      stopCode?: string;
      driver?: string;
    }
  | {
      op: 'os.bsod.clear';
    }
  | {
      op: 'qq.login';
      account?: string;
    }
  | {
      op: 'qq.incoming';
      from: string; // friendId e.g. 'f-2'
      text: string;
      nudge?: boolean;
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

export type DirectorStatus = 'idle' | 'playing' | 'paused';

export interface DirectorBridge {
  setPhase: (phase: SystemPhase) => void;
  setWallpaper: (wp: WallpaperId) => void;
  setAeroColor: (color: AeroColorId) => void;
  setAeroTransparent: (val: boolean) => void;
  setQQSkin: (skinId: QQ2010SkinId) => void;
  setScreensaver: (mode: ScreensaverId) => void;
  clearWindows: () => void;
  openApp: (appId: AppId, payload?: Record<string, any>) => void;
  closeApp: (target: AppId | 'all') => void;
  showBalloon: (title: string, message: string, icon?: 'info' | 'qq' | 'warning') => void;
  showDialog: (dialog: Omit<SystemDialogRequest, 'id'>) => void;
  closeDialog: () => void;
  triggerBsod: (cfg?: BsodConfig) => void;
  clearBsod: () => void;
  qqLogin: (account?: string) => void;
  qqLogout: () => void;
  qqIncomingMessage: (friendId: string, text: string, nudge?: boolean) => void;
  qqFriendOnline: (friendId: string) => void;
  qqFriendNudge: (friendId: string) => void;
}
