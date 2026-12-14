type Timer = { at: number; callback: () => void; repeat?: number };

/** Capture real timers before a playback stage installs its virtual clock. */
export function createStagePainter(canvas: HTMLCanvasElement, root: HTMLElement, signal: AbortSignal) {
  const nativeTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);
  const ctx = canvas.getContext('2d', { alpha: false }) as (CanvasRenderingContext2D & {
    drawElementImage?(el: Element, x: number, y: number, width: number, height: number): void;
  }) | null;
  if (!ctx?.drawElementImage) throw new Error('当前浏览器无法绘制舞台 DOM');
  const draw = ctx.drawElementImage.bind(ctx);
  return async () => {
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const cleanup = () => {
        nativeClearTimeout(timeout);
        canvas.removeEventListener('paint', ready);
        signal.removeEventListener('abort', aborted);
      };
      const ready = () => { cleanup(); resolve(); };
      const aborted = () => { cleanup(); reject(signal.reason); };
      const timeout = nativeTimeout(() => { cleanup(); reject(new Error('舞台未能绘制，请保持导出标签页可见后重试')); }, 10_000);
      canvas.addEventListener('paint', ready, { once: true });
      signal.addEventListener('abort', aborted, { once: true });
      (canvas as HTMLCanvasElement & { requestPaint(): void }).requestPaint();
    });
    signal.throwIfAborted();
    // The element size already accounts for the canvas grid. Map the whole stage once.
    draw(root, 0, 0, canvas.width, canvas.height);
  };
}

/** Installed only in the disposable export iframe. Native tasks still let React commit and Chromium paint. */
export function installOfflineStageClock(frameMs: number, signal: AbortSignal) {
  const nativeClearTimeout = window.clearTimeout.bind(window);
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const nativeCancelRaf = window.cancelAnimationFrame.bind(window);
  const channel = new MessageChannel();
  let settled: (() => void) | undefined;
  channel.port1.onmessage = () => { const resolve = settled; settled = undefined; resolve?.(); };
  const flush = () => new Promise<void>(resolve => {
    signal.throwIfAborted();
    settled = resolve;
    channel.port2.postMessage(null);
  });
  signal.addEventListener('abort', () => settled?.(), { once: true });

  let time = 0;
  let nextId = 0;
  let random = 1337;
  const timers = new Map<number, Timer>();
  const animationTimes = new WeakMap<Animation, number>();
  const setTimer = (callback: TimerHandler, delay = 0, repeat = false, args: unknown[] = []) => {
    if (typeof callback !== 'function') throw new TypeError('离线舞台只支持函数定时器');
    const interval = Math.max(1, Number(delay) || 0);
    timers.set(--nextId, { at: time + interval, callback: () => callback(...args), repeat: repeat ? interval : undefined });
    return nextId;
  };
  const browserTimers: Window = window;
  browserTimers.setTimeout = (callback, delay, ...args) => setTimer(callback, delay, false, args);
  browserTimers.setInterval = (callback, delay, ...args) => setTimer(callback, delay, true, args);
  browserTimers.clearTimeout = browserTimers.clearInterval = id => { if (id !== undefined) id < 0 ? timers.delete(id) : nativeClearTimeout(id); };
  window.requestAnimationFrame = callback => {
    timers.set(--nextId, { at: (Math.floor((time + 1e-6) / frameMs) + 1) * frameMs, callback: () => callback(time) });
    return nextId;
  };
  window.cancelAnimationFrame = id => { if (id < 0) timers.delete(id); else nativeCancelRaf(id); };
  Object.defineProperty(performance, 'now', { value: () => time });
  const RealDate = window.Date;
  const storyEpoch = new RealDate(2010, 0, 1, 20).getTime();
  window.Date = new Proxy(RealDate, {
    apply: () => new RealDate(storyEpoch + time).toString(),
    construct: (target, args) => Reflect.construct(target, args.length ? args : [storyEpoch + time]),
    get: (target, property, receiver) => property === 'now' ? () => storyEpoch + time : Reflect.get(target, property, receiver),
  });
  Math.random = () => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return random / 0x100000000;
  };

  function seekAnimations() {
    for (const animation of document.getAnimations()) {
      let start = animationTimes.get(animation);
      if (start === undefined) {
        start = time;
        animationTimes.set(animation, start);
        animation.pause();
      }
      animation.currentTime = time - start;
    }
  }

  return {
    now: () => time,
    flush,
    async advance(to: number, settleMedia: () => Promise<void>) {
      await flush();
      await settleMedia();
      for (;;) {
        signal.throwIfAborted();
        let next: Timer | undefined;
        let id = 0;
        for (const [key, timer] of timers) {
          if (timer.at <= to + 1e-6 && (!next || timer.at < next.at)) { id = key; next = timer; }
        }
        if (!next) break;
        time = next.at;
        if (next.repeat) next.at += next.repeat;
        else timers.delete(id);
        next.callback();
        await flush();
        await settleMedia();
        seekAnimations();
      }
      time = to;
      seekAnimations();
    },
    dispose() { channel.port1.close(); channel.port2.close(); },
  };
}
