import { soundEngine } from '../utils/sound';
import { DirectorStep } from './types';

/**
 * Records real user clicks, double-clicks, and typing on the OS/QQ UI
 * into a clean, editable JSONL Director script!
 */
export class ActionScriptRecorder {
  private active = false;
  private steps: DirectorStep[] = [];
  private lastTs = 0;
  private typingEl: HTMLElement | null = null;
  private typingTargetId: string | null = null;
  private typingBuffer = '';
  private onUpdate?: (count: number) => void;

  constructor(onUpdate?: (count: number) => void) {
    this.onUpdate = onUpdate;
  }

  public isRecording() {
    return this.active;
  }

  public start() {
    if (this.active) return;
    this.active = true;
    this.steps = [{ op: 'cursor.show' }];
    this.lastTs = performance.now();
    this.typingEl = null;
    this.typingTargetId = null;
    this.typingBuffer = '';
    window.addEventListener('click', this.handleClick, true);
    window.addEventListener('dblclick', this.handleDblClick, true);
    window.addEventListener('input', this.handleInput, true);
    window.addEventListener('keydown', this.handleKeyDown, true);
    this.onUpdate?.(this.steps.length);
  }

  public stop(): DirectorStep[] {
    if (!this.active) return [];
    this.flushTyping();
    this.active = false;
    window.removeEventListener('click', this.handleClick, true);
    window.removeEventListener('dblclick', this.handleDblClick, true);
    window.removeEventListener('input', this.handleInput, true);
    window.removeEventListener('keydown', this.handleKeyDown, true);
    return [...this.steps];
  }

  private pushWaitIfNeeded() {
    const now = performance.now();
    const gap = Math.round(now - this.lastTs);
    this.lastTs = now;
    if (gap > 320) {
      this.steps.push({ op: 'wait', ms: Math.min(gap, 4000) });
    }
  }

  private findDirectorId(el: EventTarget | null): { id: string | null; isDirectorUi: boolean } {
    if (!(el instanceof HTMLElement)) return { id: null, isDirectorUi: false };
    if (el.closest('[data-director-ui="true"]')) return { id: null, isDirectorUi: true };
    const anchor = el.closest<HTMLElement>('[data-director-id]');
    return { id: anchor?.getAttribute('data-director-id') || null, isDirectorUi: false };
  }

  private flushTyping(submit = false) {
    if (!this.typingEl || !this.typingBuffer) {
      this.typingEl = null;
      this.typingTargetId = null;
      this.typingBuffer = '';
      return;
    }
    const step: DirectorStep = {
      op: 'type',
      target: this.typingTargetId || undefined,
      text: this.typingBuffer,
      cps: 9,
      clear: true,
      ...(submit ? { submit: true } : {}),
    };
    this.steps.push(step);
    this.typingEl = null;
    this.typingTargetId = null;
    this.typingBuffer = '';
    this.onUpdate?.(this.steps.length);
  }

  private handleClick = (e: MouseEvent) => {
    const { id, isDirectorUi } = this.findDirectorId(e.target);
    if (isDirectorUi) return;
    // Don't record the click if user clicked inside the same typing box
    if (this.typingEl && e.target === this.typingEl) return;
    this.flushTyping();
    this.pushWaitIfNeeded();
    if (id) {
      this.steps.push({ op: 'cursor.click', target: id });
    } else {
      this.steps.push({ op: 'cursor.click', x: Math.round(e.clientX), y: Math.round(e.clientY) });
    }
    this.onUpdate?.(this.steps.length);
  };

  private handleDblClick = (e: MouseEvent) => {
    const { id, isDirectorUi } = this.findDirectorId(e.target);
    if (isDirectorUi) return;
    this.flushTyping();
    // Collapse the preceding single click(s) on the same target into a clean dblclick
    while (this.steps.length > 0) {
      const last = this.steps[this.steps.length - 1];
      if (last.op === 'cursor.click' && ((id && last.target === id) || (!id && last.x !== undefined))) {
        this.steps.pop();
      } else {
        break;
      }
    }
    if (id) {
      this.steps.push({ op: 'cursor.dblclick', target: id });
    } else {
      this.steps.push({ op: 'cursor.dblclick', x: Math.round(e.clientX), y: Math.round(e.clientY) });
    }
    this.lastTs = performance.now();
    this.onUpdate?.(this.steps.length);
  };

  private handleInput = (e: Event) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    const { id, isDirectorUi } = this.findDirectorId(target);
    if (isDirectorUi) return;
    if (this.typingEl !== target) {
      this.flushTyping();
      this.pushWaitIfNeeded();
      this.typingEl = target;
      this.typingTargetId = id;
    }
    this.typingBuffer = target.value;
    this.lastTs = performance.now();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && this.typingEl && e.target === this.typingEl) {
      this.flushTyping(true);
      this.lastTs = performance.now();
    }
  };
}

/**
 * In-browser Screen + Synthesized System Audio Video Exporter (WebM/VP9)
 */
export class VideoCaptureSession {
  private mediaRecorder: MediaRecorder | null = null;
  private displayStream: MediaStream | null = null;
  private chunks: Blob[] = [];

  public async start(): Promise<void> {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('当前浏览器不支持 getDisplayMedia 录屏 API');
    }

    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 60, max: 60 },
      },
      audio: false,
      // Hint Chrome/Edge to pre-select the current tab for 1-click capture
      ...({ preferCurrentTab: true } as Record<string, unknown>),
    });
    this.displayStream = displayStream;

    // Mix in live WebAudio capture stream from SoundEngine so Win7 & QQ sounds are crystal clear!
    const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
    const audioStream = soundEngine.getCaptureStream();
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }
    const combined = new MediaStream(tracks);

    const preferredMimes = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const mimeType = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    this.chunks = [];
    this.mediaRecorder = new MediaRecorder(combined, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 8_000_000,
    });
    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.mediaRecorder.start(250);
  }

  public async stopAndDownload(filename?: string): Promise<void> {
    if (!this.mediaRecorder) return;
    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      if (recorder.state !== 'inactive') recorder.stop();
      else resolve();
    });

    if (this.displayStream) {
      this.displayStream.getTracks().forEach((t) => t.stop());
      this.displayStream = null;
    }

    if (this.chunks.length === 0) return;
    const blob = new Blob(this.chunks, { type: recorder.mimeType || 'video/webm' });
    this.chunks = [];

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.download = filename || `win7-qq2010-story-${stamp}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  public abort() {
    try {
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      }
    } catch {
      // ignore
    }
    this.mediaRecorder = null;
    if (this.displayStream) {
      this.displayStream.getTracks().forEach((t) => t.stop());
      this.displayStream = null;
    }
    this.chunks = [];
  }
}
