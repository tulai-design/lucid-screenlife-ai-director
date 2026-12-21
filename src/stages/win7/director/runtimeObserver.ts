import type { RuntimeObservation } from '../../../director/runtimeObservation';
import { hasGeometricOcclusion } from '../../../director/qcProtocol';
import { soundEngine } from '../utils/sound';

const rect = (box: DOMRect) => ({ x: Math.round(box.x), y: Math.round(box.y), width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) });
const measured = new WeakMap<HTMLElement, { key: string; x: number; y: number; width: number; height: number }>();
function textBounds(el: HTMLElement, text: string, box: DOMRect) {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    const range = document.createRange(); range.selectNodeContents(el);
    const glyphs = range.getBoundingClientRect(); return glyphs.width && glyphs.height ? rect(glyphs) : rect(box);
  }
  const style = getComputedStyle(el);
  const key = [text, el.offsetWidth, style.font, style.letterSpacing, style.lineHeight, style.padding, style.borderWidth].join('|');
  let cache = measured.get(el);
  if (!cache || cache.key !== key) {
    const mirror = document.createElement('div');
    for (const name of ['boxSizing','padding','borderWidth','borderStyle','font','letterSpacing','lineHeight','wordBreak','overflowWrap','textTransform'] as const) mirror.style[name] = style[name];
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', pointerEvents: 'none', left: '-99999px', top: '0', width: `${el.offsetWidth}px`, whiteSpace: el instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre' });
    mirror.textContent = text; document.body.append(mirror);
    const range = document.createRange(); range.selectNodeContents(mirror);
    const glyphs = range.getBoundingClientRect(), origin = mirror.getBoundingClientRect();
    cache = { key, x: glyphs.x-origin.x, y: glyphs.y-origin.y, width: Math.max(1,glyphs.width), height: Math.max(1,glyphs.height) };
    measured.set(el, cache); mirror.remove();
  }
  const scaleX = box.width / (el.offsetWidth || box.width), scaleY = box.height / (el.offsetHeight || box.height);
  return { x: Math.round(box.x + (cache.x-el.scrollLeft)*scaleX), y: Math.round(box.y + (cache.y-el.scrollTop)*scaleY), width: Math.max(1,Math.round(cache.width*scaleX)), height: Math.max(1,Math.round(cache.height*scaleY)) };
}
/** Samples committed DOM on the real playback clock, never the accelerated timer. */
export class RuntimeObserver {
  readonly data: RuntimeObservation = { clock: 'performance', durationMs: 0, maxSampleGapMs: 0, complete: true, unobservedMedia: false,
    viewport: { width: innerWidth, height: innerHeight }, samples: [], motions: [], sounds: [], events: [] };
  private events = new Map<string, number>();
  private start = performance.now();
  private last = this.start;
  private frame = 0;
  private bytes = 0;
  private signature = '';
  private nextMessage = 0;
  private messages = new WeakMap<HTMLElement, { key: string; id: string }>();
  private documents = new WeakMap<HTMLElement, string>();
  private locations: { line: number; sceneId: string; beatId: string; atMs: number }[] = [];
  private location = { line: 1, sceneId: 'Scene 01', beatId: 'Beat 01' };
  private detach: () => void;
  constructor(private camera: () => { scale: number; x: number; y: number }) {
    this.detach = soundEngine.observePlayback(event => {
      if (event.triggerAt !== null && event.triggerAt < this.start) return;
      if (this.data.sounds.length >= 3000) { this.data.complete = false; return; }
      const location = [...this.locations].reverse().find(item => item.atMs <= Math.max(0, Math.round((event.triggerAt ?? performance.now()) - this.start))) ?? this.location;
      const triggerId = event.triggerId ?? (event.triggerAt === null ? null : `ui:${this.data.sounds.length}`);
      if (!event.triggerId && event.triggerAt !== null) this.data.events.push({ id: triggerId!, atMs: Math.max(0,Math.round(event.triggerAt-this.start)), line: location.line, sceneId: location.sceneId, beatId: location.beatId });
      this.data.sounds.push({ triggerId, line: location.line, sceneId: location.sceneId, beatId: location.beatId, source: event.source, triggerMs: event.triggerAt === null ? null : Math.max(0, Math.round(event.triggerAt - this.start)),
        startMs: event.startAt === null ? null : Math.max(0, Math.round(event.startAt - this.start)), running: event.running,
        ...(soundEngine.sceneMuted && { sceneMuted: true as const }) });
    });
    this.tick();
  }
  trigger(id?: string) { const at = id ? this.events.get(id) : undefined; return id && at !== undefined ? { id, at } : null; }
  locate(location: typeof this.location, eventId?: string) { if (eventId) { if (this.events.has(eventId)) this.data.complete = false; const at = performance.now(); this.events.set(eventId, at); if(this.data.events.length < 4000) this.data.events.push({ ...location, id: eventId, atMs: Math.max(0, Math.round(at-this.start)) }); else this.data.complete = false; } this.location = location; this.locations.push({ ...location, atMs: this.time() }); this.sample(); }
  motion(from: RuntimeObservation['motions'][number]['from'], to: RuntimeObservation['motions'][number]['to'], atMs: number) {
    if (this.data.motions.length < 2000) this.data.motions.push({ ...this.location, atMs, from, to }); else this.data.complete = false;
  }
  time() { return Math.max(0, Math.round(performance.now() - this.start)); }
  private tick = () => {
    const now = performance.now();
    if (now - this.last >= 40) { this.data.maxSampleGapMs = Math.max(this.data.maxSampleGapMs, Math.round(now - this.last)); this.last = now; this.sample(); }
    this.frame = requestAnimationFrame(this.tick);
  };
  private sample() {
    if (document.hidden || this.bytes > 900_000 || this.data.samples.length >= 5999) { this.data.complete = false; return; }
    if (!soundEngine.sceneMuted && [...document.querySelectorAll<HTMLMediaElement>('audio,video')].some(media => !media.paused && !media.muted && media.volume > 0)) this.data.unobservedMedia = true;
    const textElements = [...document.querySelectorAll<HTMLElement>('[data-director-id]')].filter(el =>
      !el.dataset.directorMsgId && /input|textarea|ie\.block|cmd\.output|xunlei\.task/.test(el.dataset.directorSubid || el.dataset.directorId || ''));
    const visibleMsgElements = [...document.querySelectorAll<HTMLElement>('[data-director-msg-id]')].filter(el => {
      const box = el.getBoundingClientRect();
      const scroller = el.closest<HTMLElement>('.qq-chat-messages');
      if (!scroller) return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight;
      const sBox = scroller.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.bottom > sBox.top && box.top < sBox.bottom;
    });
    const windows = [...document.querySelectorAll<HTMLElement>('[data-director-id^="window:"]')].filter(el => !el.dataset.directorId?.includes('.'));
    const curtain = document.querySelector<HTMLElement>('[data-director-curtain]');
    const covered = curtain && Number(getComputedStyle(curtain).opacity) >= 0.95;
    const read = (el: HTMLElement, anchor: string) => {
      const box = el.getBoundingClientRect(), style = getComputedStyle(el);
      if (!box.width || !box.height || style.visibility !== 'visible' || Number(style.opacity) === 0) return null;
      const raw = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.innerText;
      const text = raw.trim();
      if (!text) return null;
      if (text.length > 2000) this.data.complete = false;
      const ownWindow = windows.find(window => window.contains(el));
      const ownZ = ownWindow ? Number(getComputedStyle(ownWindow).zIndex) || 0 : Infinity;
      const bounds = anchor === 'subtitle' ? rect(box) : textBounds(el, raw, box);
      const videoCover = anchor !== 'subtitle' && [...document.querySelectorAll<HTMLVideoElement>('[data-director-video]')].some(video => {
        if (video.style.visibility === 'hidden') return false;
        const cover = video.getBoundingClientRect();
        return cover.width > 0 && cover.height > 0 && hasGeometricOcclusion(bounds, rect(cover));
      });
      const scroller = el.closest<HTMLElement>('.qq-chat-messages')?.getBoundingClientRect();
      const obscured = covered || videoCover || bounds.x < Math.max(0,box.left,scroller?.left ?? 0) - 2 || bounds.y < Math.max(0,box.top,scroller?.top ?? 0) - 2 ||
        bounds.x+bounds.width > Math.min(innerWidth,box.right,scroller?.right ?? innerWidth) + 2 ||
        bounds.y+bounds.height > Math.min(innerHeight,box.bottom,scroller?.bottom ?? innerHeight) + 2 || windows.some(window => {
        if (window === ownWindow || window.contains(el) || (Number(getComputedStyle(window).zIndex) || 0) <= ownZ) return false;
        const cover = window.getBoundingClientRect();
        return cover.width > 0 && cover.height > 0 && hasGeometricOcclusion(bounds, rect(cover));
      });
      return { anchor, text: text.slice(0,2000), bounds, obscured };
    };
    const texts = [
      ...textElements.flatMap(el => {
        const entry = read(el, (el.dataset.directorSubid || el.dataset.directorId || 'text').slice(0,250));
        if (!entry || entry.anchor !== 'notepad.textarea') return entry ?? [];
        const instanceId = this.documents.get(el) ?? `document-${++this.nextMessage}`;
        this.documents.set(el, instanceId);
        return [{ ...entry, instanceId }];
      }),
      ...visibleMsgElements.flatMap(el => {
        // lastMsg changes with every arrival. The message and its body stay on
        // screen, and the sender name and timestamp are not part of the draft.
        const body = el.querySelector<HTMLElement>('.qq-msg-content > div') ?? el;
        const entry = read(body, `qq.msg:${el.dataset.directorMsgId || ''}`.slice(0,250));
        if (!entry) return [];
        const chat = el.closest<HTMLElement>('.qq-chat-messages')?.dataset.directorSubid;
        const key = JSON.stringify([chat, el.dataset.directorMsgId, entry.text]);
        let identity = this.messages.get(el);
        if (identity?.key !== key) {
          identity = { key, id: String(++this.nextMessage) };
          this.messages.set(el, identity);
        }
        const from = el.dataset.directorSentFrom;
        return [{ ...entry, instanceId: identity.id, ...(from && { continuedFrom: from.slice(0, 250) }) }];
      }),
    ];
    if (texts.length > 40) this.data.complete = false;
    const subtitle = document.querySelector<HTMLElement>('.director-subtitle-box');
    const value = { ...this.location, texts: texts.slice(0,40), subtitle: subtitle ? read(subtitle, 'subtitle') : null, camera: this.camera() };
    // Camera motion has its own event log. Keep samples when text, its screen geometry or its location changes.
    const signature = JSON.stringify({ ...this.location, texts: value.texts, subtitle: value.subtitle });
    if (signature === this.signature) return;
    const sample = { ...value, atMs: this.time() };
    this.bytes += new TextEncoder().encode(JSON.stringify(sample)).byteLength + 1;
    if (this.bytes > 900_000) { this.data.complete = false; return; }
    this.signature = signature;
    this.data.samples.push(sample);
  }
  finish(complete: boolean) {
    this.data.maxSampleGapMs = Math.max(this.data.maxSampleGapMs, Math.round(performance.now() - this.last));
    this.sample(); cancelAnimationFrame(this.frame); this.detach();
    this.data.durationMs = this.time(); this.data.complete &&= complete;
    return this.data;
  }
}
