// Animated Windows 7 "Working in Background" & "Busy" cursor controller
// Cycles through real 12-frame PNGs extracted from official Win7 Working.ani / Busy.ani

export type BusyCursorMode = 'idle' | 'working' | 'busy';

type Listener = (mode: BusyCursorMode, frame: number) => void;

const FRAME_COUNT = 12;
const FRAME_MS = 65;

class CursorActivityController {
  private mode: BusyCursorMode = 'idle';
  private frame = 0;
  private endTime = 0;
  private intervalId: number | null = null;
  private listeners = new Set<Listener>();
  private preloaded = false;

  public preload() {
    if (this.preloaded || typeof window === 'undefined') return;
    this.preloaded = true;
    for (let i = 0; i < FRAME_COUNT; i++) {
      const w = new Image();
      w.src = `/win7/cursors/anim/working-${i}.png`;
      const b = new Image();
      b.src = `/win7/cursors/anim/busy-${i}.png`;
    }
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.mode, this.frame);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach((fn) => fn(this.mode, this.frame));
  }

  private applyDom() {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (this.mode === 'idle') {
      document.body.classList.remove('w7-working', 'w7-busy');
      root.style.removeProperty('--w7-cur-progress');
      root.style.removeProperty('--w7-cur-wait');
      return;
    }
    if (this.mode === 'working') {
      root.style.setProperty(
        '--w7-cur-progress',
        `url('/win7/cursors/anim/working-${this.frame}.png') 0 8, progress`
      );
      document.body.classList.remove('w7-busy');
      document.body.classList.add('w7-working');
    } else {
      root.style.setProperty(
        '--w7-cur-wait',
        `url('/win7/cursors/anim/busy-${this.frame}.png') 16 15, wait`
      );
      document.body.classList.remove('w7-working');
      document.body.classList.add('w7-busy');
    }
  }

  public trigger(mode: 'working' | 'busy', durationMs: number) {
    if (typeof window === 'undefined' || durationMs <= 0) return;
    this.preload();
    const now = performance.now();
    this.endTime = Math.max(this.endTime, now + durationMs);
    this.mode = mode;
    this.applyDom();
    this.emit();

    if (this.intervalId === null) {
      this.intervalId = window.setInterval(() => {
        if (performance.now() >= this.endTime) {
          this.clear();
          return;
        }
        this.frame = (this.frame + 1) % FRAME_COUNT;
        this.applyDom();
        this.emit();
      }, FRAME_MS);
    }
  }

  public clear() {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.mode = 'idle';
    this.endTime = 0;
    this.applyDom();
    this.emit();
  }
}

export const cursorActivity = new CursorActivityController();
