import { soundEngine } from '../utils/sound';
import {
  CameraEasing,
  CameraState,
  DirectorBridge,
  DirectorStatus,
  DirectorStep,
  GhostCursorState,
  ParsedDirectorStep,
  SogouImeState,
  SubtitleState,
} from './types';
import {
  INITIAL_CAMERA_STATE,
  INITIAL_CURSOR_STATE,
  INITIAL_IME_STATE,
  INITIAL_SUBTITLE_STATE,
} from './CameraStage';
import { resolveStoryAssetUrl } from './storyLoader';
import {
  buildSogouFrames,
  hasChinese,
  measureCaretStagePosition,
  segmentForSogouIme,
} from '../utils/sogouPinyin';

export interface DirectorEngineCallbacks {
  getStageEl: () => HTMLDivElement | null;
  getCamera: () => CameraState;
  setCamera: (updater: (prev: CameraState) => CameraState) => void;
  getCursor: () => GhostCursorState;
  setCursor: (updater: (prev: GhostCursorState) => GhostCursorState) => void;
  setSubtitle: (updater: (prev: SubtitleState) => SubtitleState) => void;
  setIme: (updater: (prev: SogouImeState) => SogouImeState) => void;
  onStatusChange: (status: DirectorStatus) => void;
  onStepChange: (index: number, total: number, line: number) => void;
  onLog?: (msg: string) => void;
  onComplete?: (aborted: boolean) => void;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function setNativeInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export class DirectorEngine {
  private bridge: DirectorBridge;
  private cb: DirectorEngineCallbacks;
  private status: DirectorStatus = 'idle';
  private runId = 0;
  private pausePromise: Promise<void> | null = null;
  private pauseResolve: (() => void) | null = null;
  private subtitleTimer: number | null = null;
  private lastHoveredEl: HTMLElement | null = null;
  private storyBaseUrl: string | null = null;

  constructor(bridge: DirectorBridge, callbacks: DirectorEngineCallbacks) {
    this.bridge = bridge;
    this.cb = callbacks;
  }

  public setStoryBaseUrl(baseUrl: string | null) {
    this.storyBaseUrl = baseUrl;
  }

  public getStoryBaseUrl(): string | null {
    return this.storyBaseUrl;
  }

  private resolveAsset(url: string | undefined | null): string | undefined {
    return resolveStoryAssetUrl(url, this.storyBaseUrl);
  }

  public getStatus(): DirectorStatus {
    return this.status;
  }

  public stop() {
    this.runId += 1;
    this.status = 'idle';
    if (this.pauseResolve) {
      this.pauseResolve();
      this.pauseResolve = null;
      this.pausePromise = null;
    }
    if (this.subtitleTimer) {
      window.clearTimeout(this.subtitleTimer);
      this.subtitleTimer = null;
    }
    soundEngine.stopCustomUrl();
    this.cb.setCamera(() => ({ ...INITIAL_CAMERA_STATE, durationMs: 350 }));
    this.cb.setCursor(() => ({ ...INITIAL_CURSOR_STATE }));
    this.cb.setSubtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
    this.cb.setIme(() => ({ ...INITIAL_IME_STATE }));
    this.cb.onStatusChange('idle');
    this.cb.onStepChange(-1, 0, -1);
  }

  public pause() {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.cb.onStatusChange('paused');
    this.pausePromise = new Promise<void>((res) => {
      this.pauseResolve = res;
    });
  }

  public resume() {
    if (this.status !== 'paused') return;
    this.status = 'playing';
    this.cb.onStatusChange('playing');
    if (this.pauseResolve) {
      this.pauseResolve();
      this.pauseResolve = null;
      this.pausePromise = null;
    }
  }

  public async play(steps: ParsedDirectorStep[], startIndex = 0): Promise<boolean> {
    this.runId += 1;
    const myRun = this.runId;
    this.status = 'playing';
    this.cb.onStatusChange('playing');

    let aborted = false;
    try {
      for (let i = startIndex; i < steps.length; i++) {
        await this.checkPauseAndAbort(myRun);
        const item = steps[i];
        this.cb.onStepChange(i, steps.length, item.line);
        this.cb.onLog?.(`[L${item.line}] ${item.step.op}`);
        await this.executeStep(item.step, myRun);
      }
    } catch (err) {
      if ((err as Error).message === '__DIRECTOR_ABORT__') {
        aborted = true;
      } else {
        this.cb.onLog?.(`执行异常: ${(err as Error).message}`);
      }
    }

    if (this.runId === myRun) {
      this.status = 'idle';
      this.cb.onStatusChange('idle');
      this.cb.onComplete?.(aborted);
    }
    return !aborted;
  }

  public async runSingleStep(step: DirectorStep): Promise<void> {
    const myRun = this.runId;
    await this.executeStep(step, myRun);
  }

  private async checkPauseAndAbort(myRun: number) {
    if (this.runId !== myRun) throw new Error('__DIRECTOR_ABORT__');
    if (this.pausePromise) {
      await this.pausePromise;
      if (this.runId !== myRun) throw new Error('__DIRECTOR_ABORT__');
    }
  }

  private async sleep(ms: number, myRun: number): Promise<void> {
    if (ms <= 0) return;
    const chunk = 50;
    let remaining = ms;
    while (remaining > 0) {
      await this.checkPauseAndAbort(myRun);
      const step = Math.min(chunk, remaining);
      await new Promise((r) => window.setTimeout(r, step));
      remaining -= step;
    }
  }

  private findElementNow(target: string): HTMLElement | null {
    if (target.startsWith('css:')) {
      return document.querySelector<HTMLElement>(target.slice(4));
    }
    if (target.startsWith('text:')) {
      const needle = target.slice(5).trim();
      const all = Array.from(document.querySelectorAll<HTMLElement>('button, a, span, div, td'));
      return all.find((el) => el.childElementCount === 0 && el.textContent?.trim() === needle) || null;
    }
    const esc = CSS.escape(target);
    const exactSub = document.querySelector<HTMLElement>(`[data-director-subid="${esc}"]`);
    if (exactSub) return exactSub;
    const matches = Array.from(document.querySelectorAll<HTMLElement>(`[data-director-id="${esc}"]`));
    if (matches.length <= 1) return matches[0] || null;
    // If multiple windows share the same anchor (e.g. multiple qq-chat windows), prefer the frontmost window
    let best = matches[0];
    let bestZ = -1;
    for (const el of matches) {
      const win = el.closest<HTMLElement>('.w7-window, .qq-window');
      const z = win ? parseInt(win.style.zIndex || '0', 10) || 0 : 0;
      if (z >= bestZ) {
        bestZ = z;
        best = el;
      }
    }
    return best;
  }

  private async resolveTarget(target: string, myRun: number, timeoutMs = 3500): Promise<HTMLElement | null> {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      await this.checkPauseAndAbort(myRun);
      const el = this.findElementNow(target);
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return el;
      }
      await new Promise((r) => window.setTimeout(r, 60));
    }
    return this.findElementNow(target);
  }

  private getStageRect(el: HTMLElement): { x: number; y: number; width: number; height: number } {
    const stageEl = this.cb.getStageEl();
    const rect = el.getBoundingClientRect();
    if (!stageEl) {
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    }
    const sRect = stageEl.getBoundingClientRect();
    const curScale = sRect.width / (stageEl.offsetWidth || window.innerWidth || 1);
    return {
      x: (rect.left - sRect.left) / curScale,
      y: (rect.top - sRect.top) / curScale,
      width: rect.width / curScale,
      height: rect.height / curScale,
    };
  }

  private computeClampedCamera(cx: number, cy: number, zoom: number, free = false): { tx: number; ty: number; scale: number } {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.max(0.5, Math.min(3.5, zoom));
    let tx = vw / 2 - cx * scale;
    let ty = vh / 2 - cy * scale;
    if (!free && scale >= 1) {
      tx = Math.min(0, Math.max(vw - vw * scale, tx));
      ty = Math.min(0, Math.max(vh - vh * scale, ty));
    }
    return { tx, ty, scale };
  }

  private detectCursorVariant(el: HTMLElement | null): GhostCursorState['variant'] {
    if (!el) return 'default';
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || el.isContentEditable) return 'text';
    if (tag === 'a' || el.classList.contains('w7-cp-link') || el.classList.contains('w7-pers-bottom-tile')) {
      return 'pointer';
    }
    return 'default';
  }

  private async animateCursorTo(
    destX: number,
    destY: number,
    durationMs: number,
    arcBias: number | undefined,
    myRun: number,
    targetEl?: HTMLElement | null
  ): Promise<void> {
    const cur = this.cb.getCursor();
    const startX = cur.visible ? cur.x : Math.round(window.innerWidth * 0.52);
    const startY = cur.visible ? cur.y : Math.round(window.innerHeight * 0.54);

    if (!cur.visible) {
      this.cb.setCursor((p) => ({ ...p, visible: true, x: startX, y: startY }));
    }

    const dx = destX - startX;
    const dy = destY - startY;
    const dist = Math.hypot(dx, dy);
    const dur = Math.max(80, durationMs ?? Math.min(950, Math.max(260, dist * 0.85)));

    // Subtle human curved arc perpendicular to travel vector
    const arc = arcBias !== undefined ? arcBias : Math.min(55, dist * 0.12) * (dx >= 0 ? -1 : 1);
    const nx = dist > 1 ? -dy / dist : 0;
    const ny = dist > 1 ? dx / dist : 0;
    const ctrlX = (startX + destX) / 2 + nx * arc;
    const ctrlY = (startY + destY) / 2 + ny * arc;

    const startTime = performance.now();

    return new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (this.runId !== myRun) {
          reject(new Error('__DIRECTOR_ABORT__'));
          return;
        }
        const elapsed = performance.now() - startTime;
        const rawT = Math.min(1, elapsed / dur);
        const t = easeOutCubic(rawT);
        const inv = 1 - t;
        const x = inv * inv * startX + 2 * inv * t * ctrlX + t * t * destX;
        const y = inv * inv * startY + 2 * inv * t * ctrlY + t * t * destY;

        const variant = rawT > 0.78 ? this.detectCursorVariant(targetEl || null) : 'default';
        this.cb.setCursor((p) => ({ ...p, visible: true, x, y, variant }));

        const cam = this.cb.getCamera();
        if (cam.followCursor) {
          const nextCam = this.computeClampedCamera(x, y, cam.followZoom);
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: nextCam.tx,
            ty: nextCam.ty,
            scale: nextCam.scale,
            durationMs: 140,
            easing: 'linear',
          }));
        }

        if (rawT < 1) {
          requestAnimationFrame(tick);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(tick);
    });
  }

  private stageToClient(sx: number, sy: number): { clientX: number; clientY: number } {
    const stageEl = this.cb.getStageEl();
    if (!stageEl) return { clientX: sx, clientY: sy };
    const sRect = stageEl.getBoundingClientRect();
    const curScale = sRect.width / (stageEl.offsetWidth || window.innerWidth || 1);
    return {
      clientX: sRect.left + sx * curScale,
      clientY: sRect.top + sy * curScale,
    };
  }

  private dispatchMouseOn(el: HTMLElement, type: string, button = 0, pt?: { sx: number; sy: number }) {
    let clientX: number;
    let clientY: number;
    if (pt) {
      const c = this.stageToClient(pt.sx, pt.sy);
      clientX = c.clientX;
      clientY = c.clientY;
    } else {
      const rect = el.getBoundingClientRect();
      clientX = rect.left + rect.width / 2;
      clientY = rect.top + rect.height / 2;
    }
    const ev = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX,
      clientY,
      button,
      buttons: type === 'mousedown' ? (button === 2 ? 2 : 1) : 0,
    });
    el.dispatchEvent(ev);
  }

  private async resolvePoint(
    target?: string,
    x?: number,
    y?: number,
    offsetX = 0,
    offsetY = 0,
    myRun = this.runId
  ): Promise<{ x: number; y: number; el: HTMLElement | null }> {
    if (target) {
      const el = await this.resolveTarget(target, myRun);
      if (el) {
        const r = this.getStageRect(el);
        return {
          x: r.x + r.width / 2 + offsetX,
          y: r.y + r.height / 2 + offsetY,
          el,
        };
      }
      this.cb.onLog?.(`未找到目标锚点: ${target}`);
    }
    return {
      x: (x ?? window.innerWidth / 2) + offsetX,
      y: (y ?? window.innerHeight / 2) + offsetY,
      el: null,
    };
  }

  private async executeStep(step: DirectorStep, myRun: number): Promise<void> {
    await this.checkPauseAndAbort(myRun);

    switch (step.op) {
      case 'scene': {
        if (step.clearWindows) this.bridge.clearWindows();
        if (step.logoutQQ) {
          this.bridge.qqLogout();
          this.bridge.clearQQMessages();
        }
        if (step.phase) this.bridge.setPhase(step.phase);
        if (step.wallpaper) {
          this.bridge.setWallpaperUrl(null);
          this.bridge.setWallpaper(step.wallpaper);
        }
        if (step.wallpaperUrl !== undefined) {
          this.bridge.setWallpaperUrl(step.wallpaperUrl ? (this.resolveAsset(step.wallpaperUrl) ?? null) : null);
        }
        if (step.aeroColor) this.bridge.setAeroColor(step.aeroColor);
        if (step.aeroTransparent !== undefined) this.bridge.setAeroTransparent(step.aeroTransparent);
        if (step.qqSkin) this.bridge.setQQSkin(step.qqSkin);
        if (step.resetCamera !== false) {
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: 0,
            ty: 0,
            scale: 1,
            followCursor: false,
            durationMs: 0,
          }));
        }
        await this.sleep(60, myRun);
        return;
      }

      case 'os.open': {
        this.bridge.openApp(step.appId, step.payload);
        await this.sleep(120, myRun);
        return;
      }

      case 'os.focus': {
        this.bridge.focusApp(step.appId, step.targetId);
        await this.sleep(140, myRun);
        return;
      }

      case 'os.network': {
        this.bridge.setNetworkConnected(step.connected, step.notify);
        await this.sleep(160, myRun);
        return;
      }

      case 'os.close': {
        this.bridge.closeApp(step.target);
        await this.sleep(100, myRun);
        return;
      }

      case 'os.wallpaper': {
        if (step.url !== undefined) {
          this.bridge.setWallpaperUrl(step.url ? (this.resolveAsset(step.url) ?? null) : null);
        } else if (step.id) {
          this.bridge.setWallpaperUrl(null);
          this.bridge.setWallpaper(step.id);
        }
        return;
      }

      case 'os.aeroColor': {
        this.bridge.setAeroColor(step.id);
        if (step.transparent !== undefined) this.bridge.setAeroTransparent(step.transparent);
        return;
      }

      case 'os.screensaver': {
        this.bridge.setScreensaver(step.mode);
        return;
      }

      case 'os.balloon': {
        this.bridge.showBalloon(step.title, step.message, step.icon);
        return;
      }

      case 'os.dialog': {
        this.bridge.showDialog({
          title: step.title,
          heading: step.heading,
          message: step.message,
          icon: step.icon || 'warning',
          buttons: (step.buttons || ['确定']).map((label, i) => ({ label, primary: i === 0 })),
        });
        await this.sleep(160, myRun);
        return;
      }

      case 'os.dialog.close': {
        this.bridge.closeDialog();
        return;
      }

      case 'os.config': {
        this.bridge.setOsConfig({
          username: step.username,
          userAvatarUrl:
            step.userAvatarUrl === undefined
              ? undefined
              : step.userAvatarUrl === null
                ? null
                : (this.resolveAsset(step.userAvatarUrl) ?? null),
          clockTime: step.clockTime,
          clockDate: step.clockDate,
          autoStartQQ: step.autoStartQQ,
          autoLoginQQ: step.autoLoginQQ,
        });
        return;
      }

      case 'os.boot': {
        const from = step.from || 'bios';
        this.bridge.startBoot(from);
        const waitFor = step.waitFor ?? (from === 'welcome' ? 'none' : 'welcome');
        if (waitFor === 'video') {
          await this.resolveTarget('boot.video', myRun, 6000);
        } else if (waitFor === 'welcome' || waitFor === 'desktop') {
          const deadline = performance.now() + 16000;
          while (performance.now() < deadline) {
            await this.checkPauseAndAbort(myRun);
            if (this.bridge.getPhase() === waitFor) break;
            await new Promise((r) => window.setTimeout(r, 80));
          }
          await this.sleep(180, myRun);
        }
        return;
      }

      case 'os.shutdown': {
        this.bridge.startShutdown(step.to || 'shutdown');
        await this.sleep(250, myRun);
        return;
      }

      case 'os.bsod': {
        this.bridge.triggerBsod({
          stopName: step.stopName,
          stopCode: step.stopCode,
          driver: step.driver,
          autoRebootMs: step.autoRebootMs,
        });
        return;
      }

      case 'os.bsod.clear': {
        this.bridge.clearBsod();
        return;
      }

      case 'os.desktop.addFile': {
        this.bridge.addDesktopFile(step.id, step.label, step.content, step.col, step.row);
        await this.sleep(100, myRun);
        return;
      }

      case 'os.desktop.reset': {
        this.bridge.resetDesktopIcons();
        return;
      }

      case 'qq.profile': {
        this.bridge.setQQProfile({
          qqNumber: step.qqNumber,
          nickname: step.nickname,
          signature: step.signature,
          avatarId: step.avatarId,
          avatarUrl: step.avatarUrl !== undefined ? this.resolveAsset(step.avatarUrl) : undefined,
          status: step.status,
          level: step.level,
          isVip: step.isVip,
          vipLevel: step.vipLevel,
          qqShowOutfit: step.qqShowOutfit,
        });
        return;
      }

      case 'qq.friends': {
        const resolvedFriends = (step.friends || []).map((f) => ({
          ...f,
          avatarUrl: f.avatarUrl !== undefined ? this.resolveAsset(f.avatarUrl) : undefined,
        }));
        this.bridge.setQQFriends(resolvedFriends, step.mode || 'replace');
        return;
      }

      case 'qq.groups': {
        this.bridge.setQQGroups(step.groups || [], step.mode || 'replace');
        return;
      }

      case 'qq.history': {
        this.bridge.setQQHistory(step.targetId, step.messages || [], step.clear);
        return;
      }

      case 'qq.resetData': {
        this.bridge.resetQQData();
        return;
      }

      case 'qq.login': {
        this.bridge.qqLogin(step.account);
        await this.sleep(150, myRun);
        return;
      }

      case 'qq.loginConfig': {
        this.bridge.setQQLoginConfig({
          initialAccount: step.initialAccount,
          initialPassword: step.initialPassword,
          savedAccounts: step.savedAccounts,
        });
        return;
      }

      case 'qq.logout': {
        this.bridge.qqLogout();
        await this.sleep(150, myRun);
        return;
      }

      case 'qq.incoming': {
        const resolvedImg = step.imageUrl ? this.resolveAsset(step.imageUrl) : undefined;
        if (!step.instant) {
          const readDelay = step.readMs ?? Math.min(1100, Math.max(420, 350 + Math.round(step.text.length * 18)));
          if (readDelay > 0) {
            await this.sleep(readDelay, myRun);
          }
          // Realistic human typing duration proportional to message length (default ~5.2 chars/sec)
          const cleanLen = step.text.replace(/\[[^\]]+\]/g, 'X').length;
          const friendCps = Math.max(2, step.cps ?? 5.2);
          const computedTypingMs = Math.min(
            9500,
            Math.max(1100, Math.round(650 + (cleanLen / friendCps) * 1000))
          );
          const typingDuration = step.typingMs ?? computedTypingMs;
          this.bridge.setQQTyping(step.from, true);
          try {
            await this.sleep(typingDuration, myRun);
          } finally {
            this.bridge.setQQTyping(step.from, false);
          }
        }
        this.bridge.qqIncomingMessage(step.from, step.text, step.nudge, resolvedImg);
        return;
      }

      case 'qq.typing': {
        this.bridge.setQQTyping(step.friendId, step.active);
        return;
      }

      case 'qq.online': {
        this.bridge.qqFriendOnline(step.friendId);
        return;
      }

      case 'qq.nudge': {
        this.bridge.qqFriendNudge(step.friendId);
        return;
      }

      case 'qq.skin': {
        this.bridge.setQQSkin(step.skinId);
        return;
      }

      case 'cursor.show': {
        this.cb.setCursor((p) => ({
          ...p,
          visible: true,
          x: step.x ?? p.x,
          y: step.y ?? p.y,
        }));
        return;
      }

      case 'cursor.hide': {
        this.cb.setCursor((p) => ({ ...p, visible: false }));
        return;
      }

      case 'cursor.move': {
        const pt = await this.resolvePoint(step.target, step.x, step.y, step.offsetX, step.offsetY, myRun);
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? 620, step.arc, myRun, pt.el);
        return;
      }

      case 'cursor.hover': {
        const pt = await this.resolvePoint(step.target, undefined, undefined, 0, 0, myRun);
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? 520, undefined, myRun, pt.el);
        if (this.lastHoveredEl && this.lastHoveredEl !== pt.el) {
          this.dispatchMouseOn(this.lastHoveredEl, 'mouseleave');
          this.dispatchMouseOn(this.lastHoveredEl, 'mouseout');
        }
        if (pt.el) {
          this.dispatchMouseOn(pt.el, 'mouseover');
          this.dispatchMouseOn(pt.el, 'mouseenter');
          this.lastHoveredEl = pt.el;
        }
        if (step.hold) {
          await this.sleep(step.hold, myRun);
          if (pt.el) {
            this.dispatchMouseOn(pt.el, 'mouseleave');
            this.dispatchMouseOn(pt.el, 'mouseout');
            this.lastHoveredEl = null;
          }
        }
        return;
      }

      case 'cursor.click': {
        const pt = await this.resolvePoint(step.target, step.x, step.y, step.offsetX, step.offsetY, myRun);
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? 540, undefined, myRun, pt.el);
        this.cb.setCursor((p) => ({
          ...p,
          clicking: true,
          rippleKey: step.ripple === false ? p.rippleKey : p.rippleKey + 1,
          rippleX: pt.x,
          rippleY: pt.y,
        }));
        soundEngine.playMouseClick();
        const btn = step.button === 'right' ? 2 : 0;
        const clickCoords = { sx: pt.x, sy: pt.y };
        let clickEl = pt.el;
        if (!clickEl) {
          const c = this.stageToClient(pt.x, pt.y);
          clickEl = document.elementFromPoint(c.clientX, c.clientY) as HTMLElement | null;
        }
        if (clickEl) {
          this.dispatchMouseOn(clickEl, 'mousedown', btn, clickCoords);
          await this.sleep(75, myRun);
          this.dispatchMouseOn(clickEl, 'mouseup', btn, clickCoords);
          if (btn === 2) {
            this.dispatchMouseOn(clickEl, 'contextmenu', 2, clickCoords);
          } else {
            clickEl.click();
          }
        } else {
          await this.sleep(75, myRun);
        }
        this.cb.setCursor((p) => ({ ...p, clicking: false }));
        await this.sleep(80, myRun);
        return;
      }

      case 'cursor.dblclick': {
        const pt = await this.resolvePoint(step.target, step.x, step.y, step.offsetX, step.offsetY, myRun);
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? 580, undefined, myRun, pt.el);
        for (let c = 0; c < 2; c++) {
          this.cb.setCursor((p) => ({
            ...p,
            clicking: true,
            rippleKey: p.rippleKey + 1,
            rippleX: pt.x,
            rippleY: pt.y,
          }));
          soundEngine.playMouseClick();
          if (pt.el) {
            this.dispatchMouseOn(pt.el, 'mousedown', 0);
            await this.sleep(45, myRun);
            this.dispatchMouseOn(pt.el, 'mouseup', 0);
            pt.el.click();
          } else {
            await this.sleep(45, myRun);
          }
          this.cb.setCursor((p) => ({ ...p, clicking: false }));
          if (c === 0) await this.sleep(85, myRun);
        }
        if (pt.el) {
          this.dispatchMouseOn(pt.el, 'dblclick', 0);
        }
        await this.sleep(100, myRun);
        return;
      }

      case 'cursor.drag': {
        const fromPt =
          typeof step.from === 'string'
            ? await this.resolvePoint(step.from, undefined, undefined, 0, 0, myRun)
            : { x: step.from.x, y: step.from.y, el: null };
        const toPt =
          typeof step.to === 'string'
            ? await this.resolvePoint(step.to, undefined, undefined, 0, 0, myRun)
            : { x: step.to.x, y: step.to.y, el: null };

        await this.animateCursorTo(fromPt.x, fromPt.y, 450, undefined, myRun, fromPt.el);
        this.cb.setCursor((p) => ({ ...p, clicking: true, variant: 'move' }));
        soundEngine.playMouseClick();

        const stageEl = this.cb.getStageEl();
        const sRect = stageEl?.getBoundingClientRect();
        const curScale = stageEl && sRect ? sRect.width / (stageEl.offsetWidth || window.innerWidth || 1) : 1;
        const toClient = (sx: number, sy: number) => ({
          cx: (sRect?.left || 0) + sx * curScale,
          cy: (sRect?.top || 0) + sy * curScale,
        });

        const startC = toClient(fromPt.x, fromPt.y);
        if (fromPt.el) {
          fromPt.el.dispatchEvent(
            new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: startC.cx, clientY: startC.cy, button: 0, buttons: 1 })
          );
        }

        const dur = step.duration ?? 720;
        const t0 = performance.now();
        await new Promise<void>((resolve, reject) => {
          const tick = () => {
            if (this.runId !== myRun) {
              reject(new Error('__DIRECTOR_ABORT__'));
              return;
            }
            const rawT = Math.min(1, (performance.now() - t0) / dur);
            const t = easeOutCubic(rawT);
            const sx = fromPt.x + (toPt.x - fromPt.x) * t;
            const sy = fromPt.y + (toPt.y - fromPt.y) * t;
            this.cb.setCursor((p) => ({ ...p, x: sx, y: sy }));
            const c = toClient(sx, sy);
            window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: c.cx, clientY: c.cy, buttons: 1 }));
            if (rawT < 1) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });

        const endC = toClient(toPt.x, toPt.y);
        window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: endC.cx, clientY: endC.cy, button: 0 }));
        this.cb.setCursor((p) => ({ ...p, clicking: false, variant: 'default' }));
        await this.sleep(100, myRun);
        return;
      }

      case 'type': {
        let el: HTMLElement | null = null;
        if (step.target) {
          const pt = await this.resolvePoint(step.target, undefined, undefined, 0, 0, myRun);
          el = pt.el;
          if (el) {
            if (step.noCursor) {
              el.focus();
            } else {
              await this.animateCursorTo(pt.x, pt.y, 420, undefined, myRun, el);
              this.cb.setCursor((p) => ({ ...p, clicking: true, variant: 'text' }));
              soundEngine.playMouseClick();
              el.focus();
              el.click();
              await this.sleep(60, myRun);
              this.cb.setCursor((p) => ({ ...p, clicking: false }));
            }
          }
        } else {
          el = document.activeElement as HTMLElement | null;
        }
        if (!el) return;

        const inputEl = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
        const existingVal = inputEl ? inputEl.value : el.textContent || '';
        const playSound = step.sound !== false;
        let currentVal = existingVal;
        if (step.clear) {
          if (existingVal.length > 0 && inputEl) {
            // Realistic human behavior: select existing text in blue, pause briefly, press Backspace!
            inputEl.focus();
            inputEl.setSelectionRange(0, existingVal.length);
            await this.sleep(340, myRun);
            if (playSound) soundEngine.playKeystroke('backspace');
            setNativeInputValue(inputEl, '');
            currentVal = '';
            await this.sleep(210, myRun);
          } else {
            currentVal = '';
            if (inputEl) setNativeInputValue(inputEl, '');
            else el.textContent = '';
          }
        }

        const cps = Math.max(2, step.cps ?? 5.8);
        const baseDelay = 1000 / cps;
        const chars = Array.from(step.text);
        const typo = step.typo;

        const appendChunk = (chunk: string) => {
          currentVal += chunk;
          if (inputEl) {
            setNativeInputValue(inputEl, currentVal);
            inputEl.selectionStart = currentVal.length;
            inputEl.selectionEnd = currentVal.length;
          } else {
            el!.textContent = currentVal;
            el!.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };

        const appendChar = async (ch: string) => {
          appendChunk(ch);
          if (playSound) soundEngine.playKeystroke(ch === ' ' ? 'space' : 'key');
          const jitter = baseDelay * (0.72 + Math.random() * 0.62);
          const punctExtra = /[，。！？、,.!?~…—]/.test(ch) ? baseDelay * 1.15 : 0;
          await this.sleep(jitter + punctExtra, myRun);
        };

        const backspaceOne = async () => {
          const arr = Array.from(currentVal);
          arr.pop();
          currentVal = arr.join('');
          if (inputEl) {
            setNativeInputValue(inputEl, currentVal);
            inputEl.selectionStart = currentVal.length;
            inputEl.selectionEnd = currentVal.length;
          } else {
            el!.textContent = currentVal;
            el!.dispatchEvent(new Event('input', { bubbles: true }));
          }
          if (playSound) soundEngine.playKeystroke('backspace');
          await this.sleep(baseDelay * 0.72, myRun);
        };

        const isPasswordField =
          Boolean(step.target?.includes('password')) ||
          (el instanceof HTMLInputElement && el.type === 'password');
        const useSogouIme = step.ime !== false && !isPasswordField && hasChinese(step.text);

        const typeWithSogou = async (segmentText: string) => {
          const tokens = segmentForSogouIme(segmentText);
          // Calibrate per-pinyin-letter delay (~1/2.8 of Hanzi delay so overall WPM matches cps cleanly)
          const letterBaseDelay = Math.max(42, Math.min(115, Math.round(baseDelay * 0.36)));

          for (const tok of tokens) {
            if (tok.kind === 'raw') {
              this.cb.setIme(() => ({ ...INITIAL_IME_STATE }));
              for (const rch of Array.from(tok.text)) {
                await appendChar(rch);
              }
              continue;
            }

            const frames = buildSogouFrames(tok.text);
            const pos = measureCaretStagePosition(el!, this.cb.getStageEl());
            for (const frame of frames) {
              this.cb.setIme(() => ({
                visible: true,
                x: pos.x,
                y: pos.y,
                pinyin: frame.displayPinyin,
                candidates: frame.candidates,
                selectedIdx: 0,
              }));
              if (playSound) soundEngine.playKeystroke('key');
              const jitter = letterBaseDelay * (0.72 + Math.random() * 0.56);
              await this.sleep(jitter, myRun);
            }

            // Brief human visual confirmation before pressing Space to commit candidate #1
            await this.sleep(Math.round(65 + Math.random() * 55), myRun);
            if (playSound) soundEngine.playKeystroke('space');
            this.cb.setIme(() => ({ ...INITIAL_IME_STATE }));
            appendChunk(tok.text);
            await this.sleep(Math.round(60 + Math.random() * 55), myRun);
          }
        };

        try {
          if (useSogouIme) {
            if (typo && typo.at >= 0 && typo.at <= chars.length) {
              const before = chars.slice(0, typo.at).join('');
              const after = chars.slice(typo.at).join('');
              if (before) await typeWithSogou(before);
              await typeWithSogou(typo.wrong);
              await this.sleep(typo.pause ?? 380, myRun);
              for (let b = 0; b < Array.from(typo.wrong).length; b++) {
                await backspaceOne();
              }
              await this.sleep(170, myRun);
              if (after) await typeWithSogou(after);
            } else {
              await typeWithSogou(step.text);
            }
          } else {
            for (let idx = 0; idx < chars.length; idx++) {
              if (typo && idx === typo.at) {
                for (const wch of Array.from(typo.wrong)) {
                  await appendChar(wch);
                }
                await this.sleep(typo.pause ?? 340, myRun);
                for (let b = 0; b < Array.from(typo.wrong).length; b++) {
                  await backspaceOne();
                }
                await this.sleep(160, myRun);
              }
              await appendChar(chars[idx]);
            }
          }
        } finally {
          this.cb.setIme(() => ({ ...INITIAL_IME_STATE }));
        }

        if (step.submit) {
          await this.sleep(160, myRun);
          if (playSound) soundEngine.playKeystroke('enter');
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
          el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
        }
        return;
      }

      case 'key': {
        const targetEl = (document.activeElement as HTMLElement) || window;
        targetEl.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: step.key,
            ctrlKey: Boolean(step.ctrl),
            altKey: Boolean(step.alt),
            shiftKey: Boolean(step.shift),
            bubbles: true,
            cancelable: true,
          })
        );
        await this.sleep(60, myRun);
        targetEl.dispatchEvent(
          new KeyboardEvent('keyup', {
            key: step.key,
            ctrlKey: Boolean(step.ctrl),
            altKey: Boolean(step.alt),
            shiftKey: Boolean(step.shift),
            bubbles: true,
          })
        );
        return;
      }

      case 'camera.focus': {
        const pt = await this.resolvePoint(step.target, step.x, step.y, step.offsetX, step.offsetY, myRun);
        const zoom = step.zoom ?? 1.45;
        const durationMs = step.duration ?? 820;
        const easing: CameraEasing = step.easing ?? 'smooth';
        const nextCam = this.computeClampedCamera(pt.x, pt.y, zoom, Boolean(step.free));
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: nextCam.tx,
          ty: nextCam.ty,
          scale: nextCam.scale,
          durationMs,
          easing,
          followCursor: false,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'camera.follow': {
        const zoom = step.zoom ?? 1.4;
        const durationMs = step.duration ?? 450;
        if (step.enabled) {
          const cur = this.cb.getCursor();
          const nextCam = this.computeClampedCamera(cur.x, cur.y, zoom);
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: nextCam.tx,
            ty: nextCam.ty,
            scale: nextCam.scale,
            durationMs,
            easing: 'smooth',
            followCursor: true,
            followZoom: zoom,
          }));
        } else {
          this.cb.setCamera((prev) => ({ ...prev, followCursor: false }));
        }
        return;
      }

      case 'camera.reset': {
        const durationMs = step.duration ?? 800;
        const easing: CameraEasing = step.easing ?? 'smooth';
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: 0,
          ty: 0,
          scale: 1,
          durationMs,
          easing,
          followCursor: false,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'camera.vignette': {
        this.cb.setCamera((prev) => ({
          ...prev,
          vignette: Math.max(0, Math.min(1, step.strength)),
        }));
        return;
      }

      case 'camera.fade': {
        const durationMs = step.duration ?? 700;
        this.cb.setCamera((prev) => ({
          ...prev,
          fadeOpacity: Math.max(0, Math.min(1, step.opacity)),
          fadeDurationMs: durationMs,
          fadeText: step.text !== undefined ? step.text : step.opacity === 0 ? '' : prev.fadeText,
          fadeSubtext: step.subtext !== undefined ? step.subtext : step.opacity === 0 ? '' : prev.fadeSubtext,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'subtitle': {
        if (this.subtitleTimer) {
          window.clearTimeout(this.subtitleTimer);
          this.subtitleTimer = null;
        }
        if (!step.text) {
          this.cb.setSubtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
          return;
        }
        this.cb.setSubtitle(() => ({
          visible: true,
          text: step.text,
          speaker: step.speaker,
          position: step.position ?? 'bottom',
        }));
        const dur = step.duration ?? 2600;
        if (step.blocking) {
          await this.sleep(dur, myRun);
          this.cb.setSubtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
        } else if (dur > 0) {
          this.subtitleTimer = window.setTimeout(() => {
            this.cb.setSubtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
          }, dur);
        }
        return;
      }

      case 'wait': {
        await this.sleep(step.ms, myRun);
        return;
      }

      case 'audio.sfx': {
        switch (step.sound) {
          case 'startup': soundEngine.playXpStartup(); break;
          case 'shutdown': soundEngine.playXpShutdown(); break;
          case 'ding': soundEngine.playXpDing(); break;
          case 'error': soundEngine.playXpError(); break;
          case 'balloon': soundEngine.playXpBalloon(); break;
          case 'recycle': soundEngine.playXpRecycle(); break;
          case 'qq-msg': soundEngine.playQQMessage(); break;
          case 'qq-online': soundEngine.playQQOnlineKnock(); break;
          case 'qq-login': soundEngine.playQQLogin(); break;
          case 'qq-nudge': soundEngine.playQQNudge(); break;
          case 'qq-sys': soundEngine.playQQSystem(); break;
        }
        return;
      }

      case 'audio.play': {
        const url = this.resolveAsset(step.src);
        if (url) {
          await soundEngine.playCustomUrl(url, {
            id: step.id,
            volume: step.volume,
            loop: step.loop,
            wait: step.wait,
          });
        }
        return;
      }

      case 'audio.stop': {
        soundEngine.stopCustomUrl(step.id);
        return;
      }

      case 'parallel': {
        await Promise.all(step.steps.map((s) => this.executeStep(s, myRun)));
        return;
      }
    }
  }
}
