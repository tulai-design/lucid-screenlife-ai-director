import { declaredStepDuration, defaultDuration, incomingTiming } from './timing';
import { win7 } from '../manifest';
import { RuntimeObserver } from './runtimeObserver';
import { STAGE_EVIDENCE_VERSION, stageStepLocation, type StageEvidence, type StageStepEvidence, type EvidenceRunInput } from '../../../director/stageEvidence';
import { soundEngine } from '../utils/sound';
import type { SoundKey } from './soundCatalog';
import { StageVideo } from './StageVideo';
import {
  CameraEasing,
  CameraState,
  DirectorBridge,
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
import { resolveStoryAssetUrl } from '../../../director/storyLoader';
import type { DirectorRunResult, DirectorStatus } from '../../../director/stageApi';
import type { StageCheckIssue } from '../../../director/stageCheckProtocol';
import {
  buildSogouFrames,
  hasChinese,
  measureCaretStagePosition,
  measureInputCharStagePoint,
  measureInputRangeStageRect,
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
}

export function cameraWithFade(prev: CameraState, step: Extract<DirectorStep, { op: 'camera.fade' }>): CameraState {
  return {
    ...prev,
    fadeOpacity: Math.max(0, Math.min(1, step.opacity)),
    fadeDurationMs: step.duration ?? defaultDuration[step.op],
    fadeText: step.text !== undefined ? step.text : step.opacity === 0 ? '' : prev.fadeText,
    fadeSubtext: step.subtext !== undefined ? step.subtext : step.opacity === 0 ? '' : prev.fadeSubtext,
  };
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

class StageCheckFailure extends Error {
  constructor(message: string, readonly diagnostic: Pick<StageCheckIssue, 'code' | 'target'>) { super(message); }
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
  // The studio's non-interactive check frame can reject native focus. Keep
  // the last explicit editing target for the same run without focusing Studio.
  private editTarget: HTMLElement | null = null;
  private keyboardTarget() {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) return active;
    if (this.editTarget?.isConnected && this.editTarget.getClientRects().length &&
        !this.editTarget.matches(':disabled') && getComputedStyle(this.editTarget).visibility === 'visible') return this.editTarget;
    return document.body;
  }
  private storyBaseUrl: string | null = null;
  private validating = false;
  private logicalTimeMs = 0;
  private evidenceBytes = 0;
  private evidence: StageEvidence | undefined;
  private currentAudioEvents: StageStepEvidence['audioEvents'] = [];
  private runtimeObserver: RuntimeObserver | undefined;
  private observedSubtitle: SubtitleState = { ...INITIAL_SUBTITLE_STATE };
  private videos: StageVideo;
  private mediaAbort = new AbortController();
  private savedCameras = new Map<string, { tx: number; ty: number; scale: number }>();

  private evidenceCamera() { const camera = this.cb.getCamera(); return { scale: camera.scale, x: camera.tx, y: camera.ty }; }
  private visibleText(): StageStepEvidence['visibleText'] {
    return [...document.querySelectorAll<HTMLElement>('[data-director-id]')].flatMap(el => {
      const anchor = el.dataset.directorSubid || el.dataset.directorId || '';
      if (!/input|textarea|lastMsg|clock|header|ie\.block|cmd\.output|xunlei\.task/.test(anchor)) return [];
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(el).visibility !== 'visible') return [];
      const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.innerText;
      return text?.trim() ? [{ anchor: anchor.slice(0, 250), text: text.slice(0, 2000), bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } }] : [];
    }).slice(0, 30);
  }
  private subtitle(updater: (previous: SubtitleState) => SubtitleState) {
    this.observedSubtitle = updater(this.observedSubtitle);
    this.cb.setSubtitle(() => this.observedSubtitle);
  }
  private creepRaf: number | null = null;
  private shakeRaf: number | null = null;
  private followFocalX = 0;
  private followFocalY = 0;
  private followInitialized = false;
  private prevCursorX = 0;
  private prevCursorY = 0;

  constructor(bridge: DirectorBridge, callbacks: DirectorEngineCallbacks) {
    this.bridge = bridge;
    this.cb = callbacks;
    this.videos = new StageVideo(callbacks.getStageEl);
  }

  private cancelCreep() {
    if (this.creepRaf !== null) {
      cancelAnimationFrame(this.creepRaf);
      this.creepRaf = null;
    }
  }

  private cancelShake() {
    if (this.shakeRaf !== null) {
      cancelAnimationFrame(this.shakeRaf);
      this.shakeRaf = null;
    }
    this.cb.setCamera((prev) => (prev.shakeX !== 0 || prev.shakeY !== 0 ? { ...prev, shakeX: 0, shakeY: 0 } : prev));
  }

  public setStoryBaseUrl(baseUrl: string | null) {
    this.storyBaseUrl = baseUrl;
  }

  private resolveAsset(url: string | undefined | null): string | undefined {
    return resolveStoryAssetUrl(url, this.storyBaseUrl);
  }

  public getStatus(): DirectorStatus {
    return this.status;
  }

  public stop() {
    this.editTarget = null;
    soundEngine.setSceneMuted(false);
    this.mediaAbort.abort(new Error('__DIRECTOR_ABORT__'));
    this.videos.stop();
    this.runtimeObserver?.finish(false); this.runtimeObserver = undefined;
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
    this.cancelCreep();
    this.cancelShake();
    this.followInitialized = false;
    soundEngine.stopCustomUrl();
    soundEngine.setPlaybackPaused(false);
    const keepRatio = this.cb.getCamera().aspectRatio;
    this.cb.setCamera(() => ({ ...INITIAL_CAMERA_STATE, aspectRatio: keepRatio, durationMs: 350 }));
    this.cb.setCursor(() => ({ ...INITIAL_CURSOR_STATE }));
    this.subtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
    this.cb.setIme(() => ({ ...INITIAL_IME_STATE }));
    this.cb.onStatusChange('idle');
    this.cb.onStepChange(-1, 0, -1);
  }

  public pause() {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.videos.pause();
    soundEngine.setPlaybackPaused(true);
    this.cb.onStatusChange('paused');
    this.pausePromise = new Promise<void>((res) => {
      this.pauseResolve = res;
    });
  }

  public resume() {
    if (this.status !== 'paused') return;
    this.status = 'playing';
    soundEngine.setPlaybackPaused(false);
    this.videos.resume();
    this.cb.onStatusChange('playing');
    if (this.pauseResolve) {
      this.pauseResolve();
      this.pauseResolve = null;
      this.pausePromise = null;
    }
  }

  public async play(steps: ParsedDirectorStep[], validate = false, capture?: EvidenceRunInput): Promise<DirectorRunResult> {
    this.editTarget = null;
    this.mediaAbort.abort(new Error('__DIRECTOR_ABORT__'));
    this.mediaAbort = new AbortController();
    soundEngine.setSceneMuted(false);
    this.videos.stop();
    soundEngine.setPlaybackPaused(false);
    this.runId += 1;
    const myRun = this.runId;
    this.validating = validate;
    this.logicalTimeMs = 0;
    this.evidenceBytes = 0;
    soundEngine.stopCustomUrl();
    this.evidence = capture ? { version: STAGE_EVIDENCE_VERSION, stageId: win7.id, engineVersion: win7.engineVersion, capabilityVersion: win7.capabilityVersion, sourceHash: capture.sourceHash,
      framing: capture.framing, mode: validate ? 'validation' : 'playback', coverage: capture.coverage, totalSteps: capture.totalSteps,
      steps: [], sceneStates: [], limitations: [...(validate ? ['accelerated_timing'] as const : []), 'audio_not_observed', ...(capture.coverage === 'partial' ? ['partial_coverage'] as const : []), 'sampling_not_continuous'],
    } : undefined;
    this.status = 'playing';
    this.cb.onStatusChange('playing');
    if (capture && !validate) this.runtimeObserver = new RuntimeObserver(() => this.evidenceCamera());

    let line = 0;
    let result: DirectorRunResult = { status: 'completed' };
    try {
      for (let i = 0; i < steps.length; i++) {
        await this.checkPauseAndAbort(myRun);
        const item = steps[i];
        line = item.line;
        this.cb.onStepChange(i, steps.length, item.line);
        this.cb.onLog?.(`[L${item.line}] ${item.step.op}`);
        const beforeCamera = this.evidenceCamera();
        const beforeText = this.evidence ? this.visibleText() : [];
        const location = capture && stageStepLocation(capture, item.line);
        this.runtimeObserver?.locate({ line: item.line, sceneId: location?.sceneId ?? 'Scene 01', beatId: location?.beatId ?? 'Beat 01' }, capture?.eventByLine?.[item.line]);
        const runtimeStart = this.runtimeObserver?.time() ?? 0;
        const started = performance.now();
        const startMs = this.logicalTimeMs;
        this.currentAudioEvents = [];
        await this.executeStep(item.step, myRun);
        if (item.step.op.startsWith('camera.')) this.runtimeObserver?.motion(beforeCamera, this.evidenceCamera(), runtimeStart);
        const duration = declaredStepDuration(item.step as unknown as Record<string, unknown>);
        this.logicalTimeMs += Math.max(0, Math.round(duration.ms));
        // Estimated camera and typing times cannot establish that audio has ended.
        if (validate && duration.timing === 'exact') soundEngine.advanceValidation(duration.ms);
        if (this.evidence && capture && location) {
          // Let state mutations reach React before sampling the committed desktop.
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const { marker, sceneId, beatId } = location;
          const subtitleRect = document.querySelector('.director-subtitle-box')?.getBoundingClientRect();
          const sample: StageStepEvidence = { line: item.line, op: item.step.op, sceneId, beatId, startMs, endMs: this.logicalTimeMs,
            timing: duration.timing, elapsedWallMs: Math.round(performance.now() - started), beforeCamera, afterCamera: this.evidenceCamera(),
            subtitleBounds: subtitleRect && subtitleRect.width > 0 ? { x: subtitleRect.x, y: subtitleRect.y, width: subtitleRect.width, height: subtitleRect.height } : null,
            declaredSubtitle: item.step.op === 'subtitle' ? { text: item.step.text.slice(0, 2000), durationMs: item.step.duration ?? defaultDuration.subtitle, position: item.step.position ?? 'bottom', blocking: item.step.blocking ?? false } : null,
            beforeText, visibleText: this.visibleText(), subtitle: { text: this.observedSubtitle.text.slice(0, 2000), position: this.observedSubtitle.position, visible: this.observedSubtitle.visible },
            audioEvents: [...this.currentAudioEvents],
          };
          this.evidenceBytes += new TextEncoder().encode(JSON.stringify(sample)).byteLength;
          if (this.evidenceBytes > 2_500_000 || this.evidence.steps.length >= 5000) throw new StageCheckFailure('试跑证据过大，请缩小检查范围', { code: 'stage' });
          this.evidence.steps.push(sample);
          if (duration.timing !== 'exact' && !this.evidence.limitations.includes('timing_estimated')) this.evidence.limitations.push('timing_estimated');
          if (!marker || marker.throughLine === item.line || i === steps.length - 1) {
            this.evidence.sceneStates.push({ sceneId, beatId, line: item.line, logicalTimeMs: this.logicalTimeMs, candidateHash: capture.sourceHash,
              world: this.bridge.getWorldState(), camera: this.evidenceCamera(), audioTracks: soundEngine.getStoryTracks(), videoTracks: this.videos.snapshot(), sceneMuted: soundEngine.sceneMuted,
            });
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      result = message === '__DIRECTOR_ABORT__'
        ? { status: 'stopped' }
        : { status: 'failed', line, message, ...(err instanceof StageCheckFailure && { diagnostic: err.diagnostic }) };
    }

    if (this.runtimeObserver && this.evidence) { this.evidence.observation = this.runtimeObserver.finish(result.status === 'completed');
      this.evidence.limitations = this.evidence.limitations.filter(value => value !== 'audio_not_observed');
      this.evidence.limitations.push('speaker_output_not_measured'); this.runtimeObserver = undefined; }
    if (this.runId === myRun) {
      if (result.status === 'failed') {
        soundEngine.setSceneMuted(false);
        this.mediaAbort.abort(); this.videos.stop(); soundEngine.stopCustomUrl();
        // Stop any sibling operations still running after a parallel step failed.
        this.runId += 1;
        this.cancelCreep();
        this.cancelShake();
        this.cb.onLog?.(`执行失败：${result.message}`);
      }
      this.status = 'idle';
      this.cb.onStatusChange('idle');
      return { ...result, ...(this.evidence && { evidence: this.evidence }) };
    }
    return { status: 'stopped' };
  }

  private async checkPauseAndAbort(myRun: number) {
    this.videos.check();
    if (this.runId !== myRun) throw new Error('__DIRECTOR_ABORT__');
    if (this.pausePromise) {
      await this.pausePromise;
      if (this.runId !== myRun) throw new Error('__DIRECTOR_ABORT__');
    }
  }

  private async sleep(ms: number, myRun: number): Promise<void> {
    if (ms <= 0) return;
    const chunk = 50;
    let remaining = this.validating ? Math.min(ms, 300) : ms;
    while (remaining > 0) {
      await this.checkPauseAndAbort(myRun);
      const step = Math.min(chunk, remaining);
      await new Promise((r) => window.setTimeout(r, step));
      remaining -= step;
    }
  }

  private missingAnchor(target: string) {
    if (this.validating || soundEngine.offlineSink) throw new StageCheckFailure(`未找到可见锚点：${target}`, { code: 'anchor', target });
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
    const aliasTarget = target === 'taskbar.network' ? 'taskbar.tray.network' : target;
    if (aliasTarget.startsWith('qq.msg:')) {
      const msgId = CSS.escape(aliasTarget.slice('qq.msg:'.length));
      const msgEl = document.querySelector<HTMLElement>(`[data-director-msg-id="${msgId}"]`);
      if (msgEl) return msgEl;
    }
    const esc = CSS.escape(aliasTarget);
    const exactSub = document.querySelector<HTMLElement>(`[data-director-subid="${esc}"]`);
    if (exactSub) return exactSub;
    const matches = Array.from(document.querySelectorAll<HTMLElement>(`[data-director-id="${esc}"]`));
    if (matches.length <= 1) return matches[0] || null;
    // If multiple windows share the same anchor (e.g. multiple qq-chat windows), prefer the frontmost window
    let best = matches[0];
    let bestZ = -1;
    for (const el of matches) {
      const win = el.closest<HTMLElement>(
        '.w7-window, .qq-window, .qqmusic-window-host, .s360-window-host, .meitu-window-host, .qqplayer-window-host, .thunder5-window-host'
      );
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
        if (rect.width > 0 && rect.height > 0 && (!this.validating || getComputedStyle(el).visibility === 'visible')) return el;
      }
      await new Promise((r) => window.setTimeout(r, 60));
    }
    this.missingAnchor(target);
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

  private getFrameViewport(): { fw: number; fh: number; sw: number; sh: number } {
    const frameEl = document.querySelector<HTMLElement>('[data-director-frame="true"]');
    const stageEl = this.cb.getStageEl();
    const fw = frameEl?.clientWidth || window.innerWidth;
    const fh = frameEl?.clientHeight || window.innerHeight;
    const sw = stageEl?.offsetWidth || window.innerWidth;
    const sh = stageEl?.offsetHeight || window.innerHeight;
    return { fw, fh, sw, sh };
  }

  private computeClampedCamera(
    cx: number,
    cy: number,
    zoom: number,
    free = false,
    anchorX = 0.5,
    anchorY = 0.5
  ): { tx: number; ty: number; scale: number } {
    const { fw, fh, sw, sh } = this.getFrameViewport();
    const scale = Math.max(0.4, Math.min(6.8, zoom));
    let tx = fw * anchorX - cx * scale;
    let ty = fh * anchorY - cy * scale;
    if (!free && scale >= 1) {
      const minTx = Math.min(0, fw - sw * scale);
      const minTy = Math.min(0, fh - sh * scale);
      tx = Math.min(0, Math.max(minTx, tx));
      ty = Math.min(0, Math.max(minTy, ty));
    }
    return { tx, ty, scale };
  }

  private async resolveTargetRect(
    target: string,
    myRun: number
  ): Promise<{ rect: { x: number; y: number; width: number; height: number }; el: HTMLElement | null } | null> {
    // Special semantic target: notepad.line:N (1-based line inside Notepad textarea)
    const lineMatch = /^notepad\.line:(\d+)$/.exec(target);
    if (lineMatch) {
      const lineNum = Math.max(1, parseInt(lineMatch[1], 10));
      const el = await this.resolveTarget('notepad.textarea', myRun);
      if (el instanceof HTMLTextAreaElement) {
        const lines = el.value.split('\n');
        if (this.validating && lineNum > lines.length) this.missingAnchor(target);
        const idx = Math.min(lines.length - 1, lineNum - 1);
        let start = 0;
        for (let i = 0; i < idx; i++) start += lines[i].length + 1;
        const end = start + Math.max(1, lines[idx].length);
        const r = measureInputRangeStageRect(el, this.cb.getStageEl(), start, end);
        return { rect: r, el };
      }
      this.missingAnchor(target);
    }

    const el = await this.resolveTarget(target, myRun);
    if (!el) return null;
    return { rect: this.getStageRect(el), el };
  }

  private syncMacroCaret(el: HTMLElement, durationMs = 200) {
    const cam = this.cb.getCamera();
    if (!cam.macroTrackCaret) return;
    const pt = measureInputCharStagePoint(el, this.cb.getStageEl());
    const next = this.computeClampedCamera(
      pt.x,
      pt.y,
      cam.macroZoom,
      true,
      cam.macroAnchorX,
      cam.macroAnchorY
    );
    this.cb.setCamera((prev) => ({
      ...prev,
      tx: next.tx,
      ty: next.ty,
      scale: next.scale,
      durationMs,
      easing: 'smooth',
    }));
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
    const dur = this.validating ? 80 : Math.max(80, durationMs ?? Math.min(950, Math.max(260, dist * 0.85)));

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
          const { fw, fh } = this.getFrameViewport();
          if (!this.followInitialized) {
            this.followFocalX = (fw / 2 - cam.tx) / (cam.scale || 1);
            this.followFocalY = (fh / 2 - cam.ty) / (cam.scale || 1);
            this.prevCursorX = x;
            this.prevCursorY = y;
            this.followInitialized = true;
          }
          const vx = x - this.prevCursorX;
          const vy = y - this.prevCursorY;
          this.prevCursorX = x;
          this.prevCursorY = y;

          const speed = Math.hypot(vx, vy);
          const leadScale = speed > 0.5 ? Math.min(1, speed / 12) * cam.followLead : 0;
          const targetX = x + (speed > 0.5 ? (vx / speed) * leadScale : 0);
          const targetY = y + (speed > 0.5 ? (vy / speed) * leadScale : 0);

          // Central deadzone in stage coordinates: camera stays rock-steady while cursor works inside central box
          const halfDeadW = (fw * cam.followDeadzone) / (2 * cam.followZoom);
          const halfDeadH = (fh * cam.followDeadzone) / (2 * cam.followZoom);
          let desiredX = this.followFocalX;
          let desiredY = this.followFocalY;
          if (Math.abs(targetX - this.followFocalX) > halfDeadW) {
            desiredX = targetX - Math.sign(targetX - this.followFocalX) * halfDeadW;
          }
          if (Math.abs(targetY - this.followFocalY) > halfDeadH) {
            desiredY = targetY - Math.sign(targetY - this.followFocalY) * halfDeadH;
          }

          const damp = Math.max(0.04, Math.min(0.45, cam.followDamping));
          this.followFocalX += (desiredX - this.followFocalX) * damp;
          this.followFocalY += (desiredY - this.followFocalY) * damp;

          const nextCam = this.computeClampedCamera(this.followFocalX, this.followFocalY, cam.followZoom);
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: nextCam.tx,
            ty: nextCam.ty,
            scale: nextCam.scale,
            durationMs: 0,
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
    if (this.editTarget && /^(scene$|os\.(?:open|focus|close|dialog|boot|shutdown|layout)|qq\.(?:login|logout|resetData)|cursor\.(?:click|dblclick|drag))/.test(step.op)) {
      this.editTarget = null;
    }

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
          this.cancelCreep();
          this.cancelShake();
          this.followInitialized = false;
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: 0,
            ty: 0,
            scale: 1,
            followCursor: false,
            macroTarget: null,
            macroTrackCaret: false,
            macroBgColor: null,
            spotlight: null,
            driftEnabled: false,
            shakeX: 0,
            shakeY: 0,
            durationMs: 0,
          }));
        }
        await this.sleep(60, myRun);
        return;
      }

      case 'os.open': {
        let payload = step.payload;
        if (payload && typeof payload === 'object') {
          payload = { ...payload };
          if (typeof payload.photoUrl === 'string') {
            payload.photoUrl = this.resolveAsset(payload.photoUrl);
          }
          if (payload.initialPhoto && typeof payload.initialPhoto.url === 'string') {
            payload.initialPhoto = {
              ...payload.initialPhoto,
              url: this.resolveAsset(payload.initialPhoto.url),
            };
          }
        }
        this.bridge.openApp(step.appId, payload);
        await this.sleep(120, myRun);
        if (this.validating && step.appId !== 'run-dialog') await this.resolveTarget(`window:${step.appId}`, myRun, 1800);
        return;
      }

      case 'os.focus': {
        this.bridge.focusApp(step.appId, step.targetId);
        await this.sleep(140, myRun);
        return;
      }
      case 'os.layout': {
        this.bridge.layoutWindow(step.instanceId, { x: step.x, y: step.y, width: step.width, height: step.height }, step.focus);
        await this.sleep(80, myRun);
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
          if (this.validating && this.bridge.getPhase() !== waitFor) throw new StageCheckFailure(`未进入启动阶段 ${waitFor}`, { code: 'step' });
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
          ...(f.avatarUrl !== undefined && { avatarUrl: this.resolveAsset(f.avatarUrl) }),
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
          const { readMs, typingMs } = incomingTiming(step);
          if (readMs > 0) await this.sleep(readMs, myRun);
          this.bridge.setQQTyping(step.from, true);
          try {
            await this.sleep(typingMs, myRun);
          } finally {
            this.bridge.setQQTyping(step.from, false);
          }
        }
        this.bridge.qqIncomingMessage(step.from, step.text, step.nudge, resolvedImg, step.id);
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
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? defaultDuration[step.op], step.arc, myRun, pt.el);
        return;
      }

      case 'cursor.hover': {
        const pt = await this.resolvePoint(step.target, undefined, undefined, 0, 0, myRun);
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? defaultDuration[step.op], undefined, myRun, pt.el);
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
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? defaultDuration[step.op], undefined, myRun, pt.el);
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
            if (btn === 0 && (clickEl instanceof HTMLInputElement || clickEl instanceof HTMLTextAreaElement || clickEl.isContentEditable)) {
              this.editTarget = clickEl;
            }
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
        await this.animateCursorTo(pt.x, pt.y, step.duration ?? defaultDuration[step.op], undefined, myRun, pt.el);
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

        const dur = this.validating ? 100 : step.duration ?? defaultDuration[step.op];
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

      case 'cursor.select': {
        const el = await this.resolveTarget(step.target, myRun);
        if (!el) {
          this.cb.onLog?.(`cursor.select 未找到目标: ${step.target}`);
          return;
        }
        const dur = this.validating ? 100 : Math.max(160, step.duration ?? defaultDuration[step.op]);
        const holdMs = step.hold ?? 850;
        const trackCamera = step.trackCamera !== false;
        const camZoom = step.zoom ?? 3.6;

        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
          const val = el.value;
          let startIdx = step.from ?? 0;
          let endIdx = step.to ?? val.length;
          if (step.text) {
            const found = val.indexOf(step.text);
            if (found >= 0) {
              startIdx = found;
              endIdx = found + step.text.length;
            }
          }
          startIdx = Math.max(0, Math.min(val.length, startIdx));
          endIdx = Math.max(startIdx, Math.min(val.length, endIdx));
          if (endIdx <= startIdx) return;

          const startPt = measureInputCharStagePoint(el, this.cb.getStageEl(), startIdx);
          if (trackCamera) {
            this.cancelCreep();
            const preCam = this.computeClampedCamera(startPt.x, startPt.y, camZoom, true, 0.3, 0.5);
            this.cb.setCamera((prev) => ({
              ...prev,
              tx: preCam.tx,
              ty: preCam.ty,
              scale: preCam.scale,
              durationMs: 420,
              easing: 'smooth',
              followCursor: false,
              macroTrackCaret: false,
              macroBgColor: null,
            }));
          }

          await this.animateCursorTo(startPt.x, startPt.y, 400, undefined, myRun, el);
          this.editTarget = el;
          el.focus({ preventScroll: true });
          el.setSelectionRange(startIdx, startIdx);
          this.cb.setCursor((p) => ({ ...p, clicking: true, variant: 'text' }));
          soundEngine.playMouseClick();

          const totalChars = endIdx - startIdx;
          const t0 = performance.now();
          let lastChar = startIdx;
          await new Promise<void>((resolve, reject) => {
            const tick = () => {
              if (this.runId !== myRun) {
                reject(new Error('__DIRECTOR_ABORT__'));
                return;
              }
              const rawT = Math.min(1, (performance.now() - t0) / dur);
              const curChar = startIdx + Math.max(1, Math.round(totalChars * rawT));
              if (curChar !== lastChar) {
                lastChar = curChar;
                el.setSelectionRange(startIdx, curChar);
                const pt = measureInputCharStagePoint(el, this.cb.getStageEl(), curChar);
                this.cb.setCursor((p) => ({ ...p, x: pt.x, y: pt.y, variant: 'text' }));
                if (trackCamera) {
                  const anchorX = 0.3 + 0.36 * rawT;
                  const nextCam = this.computeClampedCamera(pt.x, pt.y, camZoom, true, anchorX, 0.5);
                  this.cb.setCamera((prev) => ({
                    ...prev,
                    tx: nextCam.tx,
                    ty: nextCam.ty,
                    scale: nextCam.scale,
                    durationMs: 120,
                    easing: 'linear',
                  }));
                }
              }
              if (rawT < 1) requestAnimationFrame(tick);
              else resolve();
            };
            requestAnimationFrame(tick);
          });

          this.cb.setCursor((p) => ({ ...p, clicking: false, variant: 'text' }));
          if (holdMs > 0) await this.sleep(holdMs, myRun);
          if (step.clearAfter) el.setSelectionRange(endIdx, endIdx);
          return;
        }

        // Regular DOM text node selection (e.g., QQ chat bubbles!)
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const textNodes: Text[] = [];
        let node: Node | null;
        while ((node = walker.nextNode())) {
          if (node.textContent && node.textContent.length > 0) textNodes.push(node as Text);
        }
        const fullText = textNodes.map((n) => n.textContent || '').join('');
        if (!fullText) return;

        let startGlobal = step.from ?? 0;
        let endGlobal = step.to ?? fullText.length;
        if (step.text) {
          const idx = fullText.indexOf(step.text);
          if (idx >= 0) {
            startGlobal = idx;
            endGlobal = idx + step.text.length;
          }
        }
        startGlobal = Math.max(0, Math.min(fullText.length, startGlobal));
        endGlobal = Math.max(startGlobal + 1, Math.min(fullText.length, endGlobal));

        const locateOffset = (globalIdx: number): { node: Text; offset: number } => {
          let acc = 0;
          for (const tn of textNodes) {
            const len = tn.textContent?.length || 0;
            if (globalIdx <= acc + len) {
              return { node: tn, offset: Math.max(0, globalIdx - acc) };
            }
            acc += len;
          }
          const last = textNodes[textNodes.length - 1];
          return { node: last, offset: last.textContent?.length || 0 };
        };

        const stageEl = this.cb.getStageEl();
        const clientToStage = (cx: number, cy: number) => {
          const sRect = stageEl?.getBoundingClientRect();
          const curScale = stageEl && sRect ? sRect.width / (stageEl.offsetWidth || window.innerWidth || 1) : 1;
          return {
            x: sRect ? (cx - sRect.left) / curScale : cx,
            y: sRect ? (cy - sRect.top) / curScale : cy,
          };
        };

        const startLoc = locateOffset(startGlobal);
        const probeRange = document.createRange();
        probeRange.setStart(startLoc.node, startLoc.offset);
        const firstEnd = locateOffset(Math.min(endGlobal, startGlobal + 1));
        probeRange.setEnd(firstEnd.node, firstEnd.offset);
        const firstRect = probeRange.getBoundingClientRect();
        const startStage = clientToStage(firstRect.left, firstRect.top + firstRect.height / 2);

        if (trackCamera) {
          this.cancelCreep();
          const preCam = this.computeClampedCamera(startStage.x, startStage.y, camZoom, true, 0.3, 0.5);
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: preCam.tx,
            ty: preCam.ty,
            scale: preCam.scale,
            durationMs: 420,
            easing: 'smooth',
            followCursor: false,
            macroTrackCaret: false,
            macroBgColor: null,
          }));
        }

        await this.animateCursorTo(startStage.x, startStage.y, 400, undefined, myRun, el);
        this.cb.setCursor((p) => ({ ...p, clicking: true, variant: 'text' }));
        soundEngine.playMouseClick();

        const sel = window.getSelection();
        const totalChars = endGlobal - startGlobal;
        const t0 = performance.now();
        let lastOffset = startGlobal;

        await new Promise<void>((resolve, reject) => {
          const tick = () => {
            if (this.runId !== myRun) {
              reject(new Error('__DIRECTOR_ABORT__'));
              return;
            }
            const rawT = Math.min(1, (performance.now() - t0) / dur);
            const cur = startGlobal + Math.max(1, Math.round(totalChars * rawT));
            if (cur !== lastOffset) {
              lastOffset = cur;
              const endLoc = locateOffset(cur);
              const range = document.createRange();
              range.setStart(startLoc.node, startLoc.offset);
              range.setEnd(endLoc.node, endLoc.offset);
              sel?.removeAllRanges();
              sel?.addRange(range);

              const rects = range.getClientRects();
              const tail = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
              const pt = clientToStage(tail.right, tail.top + tail.height / 2);
              this.cb.setCursor((p) => ({ ...p, x: pt.x, y: pt.y, variant: 'text' }));
              if (trackCamera) {
                const anchorX = 0.3 + 0.36 * rawT;
                const nextCam = this.computeClampedCamera(pt.x, pt.y, camZoom, true, anchorX, 0.5);
                this.cb.setCamera((prev) => ({
                  ...prev,
                  tx: nextCam.tx,
                  ty: nextCam.ty,
                  scale: nextCam.scale,
                  durationMs: 120,
                  easing: 'linear',
                }));
              }
            }
            if (rawT < 1) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });

        this.cb.setCursor((p) => ({ ...p, clicking: false, variant: 'text' }));
        if (holdMs > 0) await this.sleep(holdMs, myRun);
        if (step.clearAfter) sel?.removeAllRanges();
        return;
      }

      case 'type': {
        let el: HTMLElement | null = null;
        if (step.target) {
          const pt = await this.resolvePoint(step.target, undefined, undefined, 0, 0, myRun);
          el = pt.el;
          if (el) {
            if (step.noCursor) {
              el.focus({ preventScroll: true });
            } else {
              await this.animateCursorTo(pt.x, pt.y, 420, undefined, myRun, el);
              this.cb.setCursor((p) => ({ ...p, clicking: true, variant: 'text' }));
              soundEngine.playMouseClick();
              el.focus({ preventScroll: true });
              el.click();
              await this.sleep(60, myRun);
              this.cb.setCursor((p) => ({ ...p, clicking: false }));
            }
          }
        } else {
          el = this.keyboardTarget();
        }
        if (!el) return;

        const inputEl = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
        if ((!inputEl && !el.isContentEditable) || inputEl?.disabled || inputEl?.readOnly) {
          if (this.validating || this.evidence) throw new StageCheckFailure('目标无法输入文本', { code: 'step', target: step.target });
          return;
        }
        this.editTarget = el;
        const existingVal = inputEl ? inputEl.value : el.textContent || '';
        const playSound = step.sound !== false;
        let currentVal = existingVal;
        if (step.clear) {
          if (existingVal.length > 0 && inputEl) {
            // Realistic human behavior: select existing text in blue, pause briefly, press Backspace!
            inputEl.focus({ preventScroll: true });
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
          this.syncMacroCaret(el!, 190);
        };

        const appendChar = async (ch: string) => {
          appendChunk(ch);
          if (playSound) soundEngine.playKeystroke(ch === ' ' ? 'space' : 'key');
          const jitter = baseDelay * (0.72 + Math.random() * 0.62);
          const punctExtra = /[，。！？、,.!?~…—]/.test(ch) ? baseDelay * 1.15 : 0;
          await this.sleep(jitter + punctExtra, myRun);
        };

        const backspaceOne = async (delayOverride?: number) => {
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
          this.syncMacroCaret(el!, 120);
          if (playSound) soundEngine.playKeystroke('backspace');
          await this.sleep(delayOverride ?? baseDelay * 0.72, myRun);
        };

        const isPasswordField =
          Boolean(step.target?.includes('password')) ||
          (el instanceof HTMLInputElement && el.type === 'password');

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

        const typeSegment = async (seg: string) => {
          if (!seg) return;
          const useSogou = step.ime !== false && !isPasswordField && hasChinese(seg);
          if (useSogou) {
            await typeWithSogou(seg);
          } else {
            for (const ch of Array.from(seg)) {
              await appendChar(ch);
            }
          }
        };

        try {
          // Screenlife V2 Psychological Acting: type inner-thought `draft` -> hesitate -> backspace all -> type final `text`!
          if (this.validating) {
            appendChunk(step.text);
            await this.sleep(60, myRun);
          } else if (step.draft) {
            await typeSegment(step.draft);
            await this.sleep(step.hesitateMs ?? 1200, myRun);
            const eraseDelay = Math.max(38, Math.round(1000 / Math.max(3, step.eraseCps ?? 13)));
            const draftLen = Array.from(step.draft).length;
            for (let b = 0; b < draftLen; b++) {
              await backspaceOne(eraseDelay);
            }
            await this.sleep(step.afterErasePauseMs ?? 420, myRun);
          }

          const useSogouIme = step.ime !== false && !isPasswordField && hasChinese(step.text);
          if (!this.validating && step.text) {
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
        const targetEl = this.keyboardTarget();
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

      case 'camera.aspect': {
        this.cb.setCamera((prev) => ({ ...prev, aspectRatio: step.ratio }));
        await this.sleep(60, myRun);
        return;
      }

      case 'camera.focus': {
        this.cancelCreep();
        this.followInitialized = false;
        const pt = await this.resolvePoint(step.target, step.x, step.y, step.offsetX, step.offsetY, myRun);
        const zoom = step.zoom ?? 1.45;
        const durationMs = step.duration ?? defaultDuration[step.op];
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
          macroTarget: null,
          macroTrackCaret: false,
          macroBgColor: null,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'camera.fit': {
        this.cancelCreep();
        this.followInitialized = false;
        const targetList = step.targets?.length ? step.targets : (step.target ? [step.target] : []);
        const rects: Array<{ x: number; y: number; width: number; height: number }> = [];
        for (const t of targetList) {
          const resolved = await this.resolveTargetRect(t, myRun);
          if (resolved) rects.push(resolved.rect);
          else this.cb.onLog?.(`camera.fit 未找到目标: ${t}`);
        }
        if (!rects.length) return;
        const minX = Math.min(...rects.map((r) => r.x));
        const minY = Math.min(...rects.map((r) => r.y));
        const maxX = Math.max(...rects.map((r) => r.x + r.width));
        const maxY = Math.max(...rects.map((r) => r.y + r.height));
        const rect = { x: minX, y: minY, width: Math.max(12, maxX - minX), height: Math.max(12, maxY - minY) };
        const { fw, fh } = this.getFrameViewport();
        const fill = Math.max(0.2, Math.min(1.15, step.fill ?? 0.82));
        const scaleW = (fw * fill) / Math.max(12, rect.width);
        const scaleH = (fh * fill) / Math.max(12, rect.height);
        const rawScale = step.mode === 'cover' ? Math.max(scaleW, scaleH) : Math.min(scaleW, scaleH);
        const minZ = step.minZoom ?? 1.0;
        const maxZ = step.maxZoom ?? 6.2;
        const zoom = Math.max(minZ, Math.min(maxZ, rawScale));
        const cx = rect.x + rect.width / 2 + (step.offsetX ?? 0);
        const cy = rect.y + rect.height / 2 + (step.offsetY ?? 0);
        const durationMs = step.duration ?? defaultDuration[step.op];
        const easing: CameraEasing = step.easing ?? 'smooth';
        // Allow free centering whenever framing tightly (>=0.82 or zoom>1.55 or cover) so bottom taskbar doesn't hijack frame!
        const allowFree = step.free ?? (step.mode === 'cover' || fill >= 0.82 || zoom > 1.55);
        const nextCam = this.computeClampedCamera(cx, cy, zoom, allowFree);
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: nextCam.tx,
          ty: nextCam.ty,
          scale: nextCam.scale,
          durationMs,
          easing,
          followCursor: false,
          macroTarget: null,
          macroTrackCaret: false,
          macroBgColor: null,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'camera.save': {
        const key = step.name?.trim() || 'default';
        const cur = this.cb.getCamera();
        this.savedCameras.set(key, { tx: cur.tx, ty: cur.ty, scale: cur.scale });
        return;
      }

      case 'camera.restore': {
        const key = step.name?.trim() || 'default';
        const saved = this.savedCameras.get(key);
        if (!saved) {
          this.cb.onLog?.(`camera.restore 未找到已保存构图: ${key}`);
          return;
        }
        this.cancelCreep();
        this.followInitialized = false;
        const durationMs = step.duration ?? defaultDuration[step.op];
        const easing: CameraEasing = step.easing ?? 'smooth';
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: saved.tx,
          ty: saved.ty,
          scale: saved.scale,
          durationMs,
          easing,
          followCursor: false,
          macroTarget: null,
          macroTrackCaret: false,
          macroBgColor: null,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'camera.macro': {
        this.cancelCreep();
        this.followInitialized = false;
        const el = await this.resolveTarget(step.target, myRun);
        if (!el) {
          this.cb.onLog?.(`camera.macro 未找到目标: ${step.target}`);
          return;
        }
        const zoom = Math.max(2.0, Math.min(6.8, step.zoom ?? 4.8));
        const anchorX = step.anchorX ?? 0.54;
        const anchorY = step.anchorY ?? 0.44;
        const trackCaret = step.trackCaret !== false;
        const durationMs = step.duration ?? defaultDuration[step.op];
        const easing: CameraEasing = step.easing ?? 'snappy';

        let bgColor: string | null = null;
        if (typeof step.fillBg === 'string') {
          bgColor = step.fillBg;
        } else if (step.fillBg !== false) {
          const csBg = window.getComputedStyle(el).backgroundColor;
          bgColor = csBg && csBg !== 'rgba(0, 0, 0, 0)' && csBg !== 'transparent' ? csBg : '#FFFFFF';
        }

        const pt = measureInputCharStagePoint(el, this.cb.getStageEl());
        const nextCam = this.computeClampedCamera(pt.x, pt.y, zoom, true, anchorX, anchorY);
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: nextCam.tx,
          ty: nextCam.ty,
          scale: nextCam.scale,
          durationMs,
          easing,
          followCursor: false,
          macroTarget: step.target,
          macroTrackCaret: trackCaret,
          macroAnchorX: anchorX,
          macroAnchorY: anchorY,
          macroZoom: zoom,
          macroBgColor: bgColor,
          spotlight: null,
        }));
        await this.sleep(durationMs, myRun);
        return;
      }

      case 'camera.cut': {
        this.cancelCreep();
        this.followInitialized = false;
        let cx = step.x ?? window.innerWidth / 2;
        let cy = step.y ?? window.innerHeight / 2;
        let zoom = step.zoom ?? 1.8;

        if (step.target) {
          const resolved = await this.resolveTargetRect(step.target, myRun);
          if (resolved) {
            const { rect } = resolved;
            cx = rect.x + rect.width / 2 + (step.offsetX ?? 0);
            cy = rect.y + rect.height / 2 + (step.offsetY ?? 0);
            if (step.fill && step.zoom === undefined) {
              const { fw, fh } = this.getFrameViewport();
              const fill = Math.max(0.2, Math.min(0.95, step.fill));
              zoom = Math.max(
                1.0,
                Math.min(6.2, Math.min((fw * fill) / Math.max(12, rect.width), (fh * fill) / Math.max(12, rect.height)))
              );
            }
          }
        } else {
          cx += step.offsetX ?? 0;
          cy += step.offsetY ?? 0;
        }

        const nextCam = this.computeClampedCamera(cx, cy, zoom, step.free ?? (zoom > 1.55 || Boolean(step.fill)));
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: nextCam.tx,
          ty: nextCam.ty,
          scale: nextCam.scale,
          durationMs: 0,
          easing: 'linear',
          followCursor: false,
          macroTarget: null,
          macroTrackCaret: false,
          macroBgColor: null,
          spotlight: null,
        }));
        await this.sleep(24, myRun);
        return;
      }

      case 'camera.creep': {
        this.cancelCreep();
        const curCam = this.cb.getCamera();
        const { fw, fh } = this.getFrameViewport();
        const startScale = curCam.scale || 1;
        const targetScale = Math.max(
          0.5,
          Math.min(6.5, step.toZoom ?? startScale + (step.deltaZoom ?? 0.35))
        );
        const startCx = (fw / 2 - curCam.tx) / startScale;
        const startCy = (fh / 2 - curCam.ty) / startScale;
        let endCx = startCx;
        let endCy = startCy;
        if (step.target) {
          const resolved = await this.resolveTargetRect(step.target, myRun);
          if (resolved) {
            endCx = resolved.rect.x + resolved.rect.width / 2;
            endCy = resolved.rect.y + resolved.rect.height / 2;
          }
        }
        const dur = Math.max(400, step.duration ?? defaultDuration[step.op]);
        const free = startScale > 2.6 || targetScale > 2.6;
        const t0 = performance.now();

        const tick = () => {
          if (this.runId !== myRun) {
            this.creepRaf = null;
            return;
          }
          const rawT = Math.min(1, (performance.now() - t0) / dur);
          const t = step.easing === 'smooth' ? easeOutCubic(rawT) : rawT;
          const s = startScale + (targetScale - startScale) * t;
          const cx = startCx + (endCx - startCx) * t;
          const cy = startCy + (endCy - startCy) * t;
          const next = this.computeClampedCamera(cx, cy, s, free);
          this.cb.setCamera((prev) => ({
            ...prev,
            tx: next.tx,
            ty: next.ty,
            scale: next.scale,
            durationMs: 0,
            easing: 'linear',
          }));
          if (rawT < 1) {
            this.creepRaf = requestAnimationFrame(tick);
          } else {
            this.creepRaf = null;
          }
        };
        this.creepRaf = requestAnimationFrame(tick);
        // Non-blocking background creep!
        return;
      }

      case 'camera.shake': {
        this.cancelShake();
        const intensity = Math.max(1, Math.min(28, step.intensity ?? 8));
        const dur = Math.max(80, step.duration ?? defaultDuration[step.op]);
        const freq = step.frequency ?? 30;
        const t0 = performance.now();

        const tick = () => {
          if (this.runId !== myRun) {
            this.cancelShake();
            return;
          }
          const elapsed = performance.now() - t0;
          const p = Math.min(1, elapsed / dur);
          if (p >= 1) {
            this.shakeRaf = null;
            this.cb.setCamera((prev) => ({ ...prev, shakeX: 0, shakeY: 0 }));
            return;
          }
          const decay = Math.pow(1 - p, 1.8);
          const angle = (elapsed / 1000) * freq * Math.PI * 2;
          const sx = Math.sin(angle) * intensity * decay;
          const sy = Math.cos(angle * 1.37) * intensity * 0.72 * decay;
          this.cb.setCamera((prev) => ({ ...prev, shakeX: sx, shakeY: sy }));
          this.shakeRaf = requestAnimationFrame(tick);
        };
        this.shakeRaf = requestAnimationFrame(tick);
        return;
      }

      case 'camera.spotlight': {
        if (step.enabled === false || !step.target) {
          this.cb.setCamera((prev) => ({ ...prev, spotlight: null }));
          return;
        }
        const resolved = await this.resolveTargetRect(step.target, myRun);
        if (!resolved) {
          this.cb.onLog?.(`camera.spotlight 未找到目标: ${step.target}`);
          return;
        }
        const pad = step.padding ?? 10;
        const { rect } = resolved;
        this.cb.setCamera((prev) => ({
          ...prev,
          spotlight: {
            x: rect.x - pad,
            y: rect.y - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            dim: Math.max(0, Math.min(0.75, step.dim ?? 0.32)),
            blur: Math.max(0, Math.min(8, step.blur ?? 3.2)),
            radius: step.radius ?? 6,
            durationMs: step.duration ?? defaultDuration[step.op],
          },
        }));
        return;
      }

      case 'camera.drift': {
        const enabled = step.enabled ?? (step.amplitude === undefined || step.amplitude > 0);
        this.cb.setCamera((prev) => ({
          ...prev,
          driftEnabled: enabled,
          driftAmplitude: step.amplitude ?? prev.driftAmplitude,
          driftSpeed: step.speed ?? prev.driftSpeed,
        }));
        return;
      }

      case 'camera.follow': {
        this.cancelCreep();
        const zoom = step.zoom ?? 1.5;
        const durationMs = step.duration ?? defaultDuration[step.op];
        const deadzone = step.deadzone ?? 0.3;
        const damping = step.damping ?? 0.14;
        const lead = step.lead ?? 32;
        if (step.enabled) {
          const cur = this.cb.getCursor();
          this.followFocalX = cur.x;
          this.followFocalY = cur.y;
          this.prevCursorX = cur.x;
          this.prevCursorY = cur.y;
          this.followInitialized = true;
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
            followDeadzone: deadzone,
            followDamping: damping,
            followLead: lead,
            macroTarget: null,
            macroTrackCaret: false,
            macroBgColor: null,
          }));
        } else {
          this.followInitialized = false;
          this.cb.setCamera((prev) => ({ ...prev, followCursor: false }));
        }
        return;
      }

      case 'camera.reset': {
        this.cancelCreep();
        this.cancelShake();
        this.followInitialized = false;
        const durationMs = step.duration ?? defaultDuration[step.op];
        const easing: CameraEasing = step.easing ?? 'smooth';
        this.cb.setCamera((prev) => ({
          ...prev,
          tx: 0,
          ty: 0,
          scale: 1,
          durationMs,
          easing,
          followCursor: false,
          macroTarget: null,
          macroTrackCaret: false,
          macroBgColor: null,
          spotlight: null,
          driftEnabled: false,
          shakeX: 0,
          shakeY: 0,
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
        const durationMs = step.duration ?? defaultDuration[step.op];
        this.cb.setCamera(prev => cameraWithFade(prev, step));
        await this.sleep(durationMs, myRun);
        if (soundEngine.offlineSink && durationMs > 0) {
          // Leave one frame for the final opacity before an immediately following fade reverses it.
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        }
        return;
      }

      case 'subtitle': {
        if (this.subtitleTimer) {
          window.clearTimeout(this.subtitleTimer);
          this.subtitleTimer = null;
        }
        if (!step.text) {
          this.subtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
          return;
        }
        this.subtitle(() => ({
          visible: true,
          text: step.text,
          speaker: step.speaker,
          position: step.position ?? 'bottom',
        }));
        const dur = step.duration ?? defaultDuration[step.op];
        if (step.blocking) {
          await this.sleep(dur, myRun);
          this.subtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
        } else if (dur > 0) {
          this.subtitleTimer = window.setTimeout(() => {
            this.subtitle(() => ({ ...INITIAL_SUBTITLE_STATE }));
          }, dur);
        }
        return;
      }

      case 'wait': {
        await this.sleep(step.ms, myRun);
        return;
      }

      case 'audio.sfx': {
        this.currentAudioEvents.push({ action: 'builtin', sourceRef: step.sound, mode: this.validating ? 'validation_silent' : 'audible' });
        soundEngine.withEvidenceTrigger(this.runtimeObserver?.trigger(step.triggerEventId) ?? null, () => {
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
          default: soundEngine.playSample(step.sound as SoundKey); break;
        } });
        return;
      }

      case 'audio.play': {
        const url = this.resolveAsset(step.src);
        if (url) {
          this.currentAudioEvents.push({ action: 'play', sourceRef: url, mode: this.validating ? 'validation_silent' : 'audible' });
          await soundEngine.withEvidenceTrigger(this.runtimeObserver?.trigger(step.triggerEventId) ?? null, () => soundEngine.playCustomUrl(url, {
            validation: this.validating, logicalTimeMs: this.logicalTimeMs,
            id: step.id,
            volume: step.volume,
            loop: step.loop,
            wait: step.wait,
          }));
        }
        return;
      }

      case 'audio.stop': {
        this.currentAudioEvents.push({ action: 'stop', sourceRef: step.id || '*', mode: this.validating ? 'validation_silent' : 'audible' });
        soundEngine.stopCustomUrl(step.id);
        return;
      }

      case 'audio.silence': { soundEngine.setSceneMuted(step.muted); return; }
      case 'audio.volume': {
        soundEngine.setTrackVolume(step.id, step.volume, this.validating ? 0 : step.duration ?? defaultDuration[step.op]);
        if (step.duration) await this.sleep(step.duration, myRun);
        return;
      }
      case 'qq.recall': {
        this.bridge.recallQQMessage(step.friendId, step.messageId, step.text);
        await this.sleep(80, myRun);
        return;
      }

      case 'qq.scrollLock': {
        this.bridge.setQQScrollLock(step.targetId, step.locked, step.scrollToBottom);
        await this.sleep(60, myRun);
        return;
      }

      case 'qq.file': {
        this.bridge.upsertQQFileTransfer({
          targetId: step.targetId,
          id: step.id,
          sender: step.sender,
          fileName: step.fileName,
          fileSize: step.fileSize,
          progress: step.progress,
          status: step.status,
        });
        await this.sleep(80, myRun);
        return;
      }

      case 'qq.call': {
        this.bridge.setQQCallState({
          targetId: step.targetId,
          kind: step.kind,
          state: step.state,
          incoming: step.incoming,
          durationText: step.durationText,
          videoUrl: step.videoUrl ? (this.resolveAsset(step.videoUrl) || step.videoUrl) : undefined,
          note: step.note,
        });
        await this.sleep(100, myRun);
        return;
      }

      case 'qqplayer.control': {
        this.bridge.controlQQPlayer({
          action: step.action,
          src: step.src ? (this.resolveAsset(step.src) || step.src) : undefined,
          title: step.title,
          timeSec: step.timeSec,
          muted: step.muted,
          volume: step.volume,
          loop: step.loop,
          open: step.open,
          rate: step.rate,
        });
        await this.sleep(80, myRun);
        return;
      }

      case 'xunlei.task': {
        this.bridge.controlXunleiTask({
          action: step.action,
          id: step.id,
          name: step.name,
          size: step.size,
          progress: step.progress,
          speed: step.speed,
          status: step.status,
          eta: step.eta,
        });
        await this.sleep(60, myRun);
        return;
      }

      case 'cmd.run': {
        this.bridge.runCmdLine({
          command: step.command,
          output: step.output,
          clear: step.clear,
          prompt: step.prompt,
        });
        await this.sleep(80, myRun);
        return;
      }

      case 'taskmgr.process': {
        this.bridge.controlTaskMgrProcess({
          action: step.action,
          id: step.id,
          pid: step.pid,
          name: step.name,
          user: step.user,
          cpu: step.cpu,
          memKb: step.memKb,
          desc: step.desc,
          switchTab: step.switchTab,
        });
        await this.sleep(80, myRun);
        return;
      }

      case 'scroll': {
        const container = await this.resolveTarget(step.target, myRun);
        if (!container) return;
        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        let targetTop = container.scrollTop;

        if (step.intoView) {
          const lineMatch = /^notepad\.line:(\d+)$/.exec(step.intoView);
          if (lineMatch && container instanceof HTMLTextAreaElement) {
            const lineNum = Math.max(1, parseInt(lineMatch[1], 10));
            const style = getComputedStyle(container);
            const lineHeight = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 13) * 1.45;
            const padTop = parseFloat(style.paddingTop) || 0;
            const lineTop = padTop + (lineNum - 1) * lineHeight;
            const align = step.align ?? 'center';
            if (align === 'start') targetTop = lineTop;
            else if (align === 'end') targetTop = lineTop + lineHeight - container.clientHeight;
            else if (align === 'nearest') {
              if (lineTop < container.scrollTop) targetTop = lineTop;
              else if (lineTop + lineHeight > container.scrollTop + container.clientHeight) targetTop = lineTop + lineHeight - container.clientHeight;
            } else targetTop = lineTop - (container.clientHeight - lineHeight) / 2;
          } else {
            const child = this.findElementNow(step.intoView);
            if (!child) {
              this.missingAnchor(step.intoView);
              return;
            }
            const cRect = container.getBoundingClientRect();
            const eRect = child.getBoundingClientRect();
            const scale = cRect.height && container.clientHeight ? cRect.height / container.clientHeight : 1;
            const childTop = container.scrollTop + (eRect.top - cRect.top) / scale;
            const childHeight = eRect.height / scale;
            const align = step.align ?? 'center';
            if (align === 'start') targetTop = childTop - 8;
            else if (align === 'end') targetTop = childTop + childHeight - container.clientHeight + 8;
            else if (align === 'nearest') {
              if (childTop < container.scrollTop) targetTop = childTop - 8;
              else if (childTop + childHeight > container.scrollTop + container.clientHeight) {
                targetTop = childTop + childHeight - container.clientHeight + 8;
              }
            } else {
              targetTop = childTop - (container.clientHeight - childHeight) / 2;
            }
          }
        } else if (step.to !== undefined) {
          if (step.to === 'top') targetTop = 0;
          else if (step.to === 'bottom') targetTop = maxScroll;
          else targetTop = step.to;
        } else if (step.by !== undefined) {
          targetTop = container.scrollTop + step.by;
        }

        targetTop = Math.max(0, Math.min(maxScroll, Math.round(targetTop)));
        const startTop = container.scrollTop;
        const duration = this.validating ? 0 : (step.duration ?? defaultDuration.scroll);
        if (duration <= 0 || Math.abs(targetTop - startTop) < 1) {
          container.scrollTop = targetTop;
          container.dispatchEvent(new Event('scroll', { bubbles: false }));
          return;
        }
        const easing = step.easing ?? 'smooth';
        const ease = (t: number) => {
          if (easing === 'linear') return t;
          if (easing === 'snappy') return 1 - Math.pow(1 - t, 3);
          if (easing === 'gentle') return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        };
        const t0 = performance.now();
        await new Promise<void>((resolve, reject) => {
          const tick = () => {
            if (this.runId !== myRun) { reject(new Error('__DIRECTOR_ABORT__')); return; }
            const p = Math.min(1, (performance.now() - t0) / duration);
            container.scrollTop = startTop + (targetTop - startTop) * ease(p);
            if (p >= 1) {
              container.scrollTop = targetTop;
              container.dispatchEvent(new Event('scroll', { bubbles: false }));
              resolve();
            } else {
              requestAnimationFrame(tick);
            }
          };
          requestAnimationFrame(tick);
        });
        return;
      }

      case 'ie.page': {
        const resolvedBlocks = step.page.blocks.map((block) => ({
          ...block,
          ...(block.imageUrl ? { imageUrl: this.resolveAsset(block.imageUrl) || block.imageUrl } : {}),
        }));
        this.bridge.registerIePage({ ...step.page, blocks: resolvedBlocks });
        await this.sleep(40, myRun);
        return;
      }

      case 'ie.tab': {
        this.bridge.controlIeTab({
          action: step.action,
          tabId: step.tabId,
          pageId: step.pageId,
          query: step.query,
        });
        await this.sleep(80, myRun);
        return;
      }

      case 'os.fs.mount': {
        this.bridge.mountFsDrive({
          id: step.id,
          name: step.name,
          desc: step.desc,
          usedPercent: step.usedPercent,
          notify: step.notify,
          openExplorer: step.openExplorer,
        });
        await this.sleep(100, myRun);
        return;
      }

      case 'os.fs.unmount': {
        this.bridge.unmountFsDrive(step.id, step.notify);
        await this.sleep(80, myRun);
        return;
      }

      case 'os.fs.add': {
        const resolvedNode = {
          ...step.node,
          ...(step.node.imageUrl ? { imageUrl: this.resolveAsset(step.node.imageUrl) || step.node.imageUrl } : {}),
          ...(step.node.videoUrl ? { videoUrl: this.resolveAsset(step.node.videoUrl) || step.node.videoUrl } : {}),
        };
        this.bridge.addFsNode(step.parentPath, resolvedNode);
        await this.sleep(40, myRun);
        return;
      }

      case 'os.fs.reset': {
        this.bridge.resetFs();
        await this.sleep(40, myRun);
        return;
      }

      case 'video.play': {
        const src = this.resolveAsset(step.src);
        if (!src) throw new Error('找不到视频素材引用');
        await this.videos.play(step, src, this.validating, this.mediaAbort.signal);
        return;
      }
      case 'video.stop': {
        this.videos.stop(step.id);
        return;
      }

      case 'parallel': {
        await Promise.all(step.steps.map((s) => this.executeStep(s, myRun)));
        return;
      }
    }
  }
}
