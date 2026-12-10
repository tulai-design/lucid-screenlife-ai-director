"use client";

/**
 * @author: @kokonutui
 * @description: AI Inline Citations
 * @version: 1.0.0
 * @date: 2026-10-15
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 */

import { ArrowUpRight } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

export interface CitationSource {
  id: string;
  title: string;
  url: string;
  /** Short site name for the chip, such as `MDN`. Defaults to the host. */
  site?: string;
  /** The passage that backs the claim, shown in the preview. */
  snippet?: string;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const CARD_WIDTH = 288;
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 90;
/** After a preview closes, the next one within this window opens at once. */
const WARM_MS = 400;
const WWW = /^www\./;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(WWW, "");
  } catch {
    return url;
  }
};
const siteOf = (source: CitationSource) => source.site ?? hostOf(source.url);

/** Soft tints for the monograms. A site keeps its tint everywhere it shows. */
const MONOGRAM_TINTS = [
  "bg-sky-100 text-sky-700 dark:bg-sky-400/20 dark:text-sky-200",
  "bg-orange-100 text-orange-700 dark:bg-orange-400/20 dark:text-orange-200",
  "bg-violet-100 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-200",
  "bg-rose-100 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200",
];
/** One tint per site, in the order the sites are listed. */
function siteTints(sources: CitationSource[]) {
  const tints = new Map<string, string>();
  for (const source of sources) {
    const site = siteOf(source);
    if (!tints.has(site)) {
      tints.set(site, MONOGRAM_TINTS[tints.size % MONOGRAM_TINTS.length]);
    }
  }
  return tints;
}

function Monogram({
  source,
  tint,
  className,
}: {
  source: CitationSource;
  tint?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] font-semibold text-[9px] uppercase",
        tint ?? MONOGRAM_TINTS[0],
        className
      )}
    >
      {siteOf(source).charAt(0)}
    </span>
  );
}

/**
 * A short delay lets the pointer move from the chip to its preview.
 */
function usePreview() {
  const [preview, setPreview] = useState<DOMRect | null>(null);
  const [warm, setWarm] = useState(false);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastClosed = useRef(0);

  const clear = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
    }
  }, []);

  const show = useCallback(
    (next: DOMRect, immediate = false) => {
      clear();
      const isWarm =
        preview !== null || Date.now() - lastClosed.current < WARM_MS;
      if (immediate || isWarm) {
        setWarm(preview !== null);
        setPreview(next);
        return;
      }
      openTimer.current = setTimeout(() => {
        setWarm(false);
        setPreview(next);
      }, OPEN_DELAY_MS);
    },
    [preview, clear]
  );

  const hide = useCallback(
    (immediate = false) => {
      clear();
      const close = () => {
        lastClosed.current = Date.now();
        setPreview(null);
      };
      if (immediate) {
        close();
        return;
      }
      closeTimer.current = setTimeout(close, CLOSE_DELAY_MS);
    },
    [clear]
  );

  useEffect(() => clear, [clear]);

  return { preview, warm, show, hide };
}

export default function AICitation({ sources, className }: {
  sources: CitationSource[];
  className?: string;
}) {
  const { preview, warm, show, hide } = usePreview();
  const rootRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLSpanElement>(null);
  const previewId = useId();
  const [height, setHeight] = useState(200);
  const first = sources[0];
  const tints = siteTints(sources);

  useLayoutEffect(() => {
    if (!preview || !cardRef.current) return;
    const card = cardRef.current;
    const update = () => setHeight(card.offsetHeight);
    const observer = new ResizeObserver(update);
    update();
    observer.observe(card);
    return () => observer.disconnect();
  }, [preview]);

  useEffect(() => {
    if (!preview) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!rootRef.current?.contains(target) && !cardRef.current?.contains(target)) hide(true);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (cardRef.current?.contains(document.activeElement)) rootRef.current?.querySelector("button")?.focus();
      hide(true);
    };
    const reposition = (event: Event) => {
      if (event.target instanceof Node && cardRef.current?.contains(event.target)) return;
      const chip = rootRef.current?.getBoundingClientRect();
      if (!chip || chip.bottom <= 0 || chip.top >= window.innerHeight) hide(true);
      else show(chip, true);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", onEscape);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", onEscape);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [preview, hide, show]);

  if (!first) return null;
  const width = preview ? Math.min(CARD_WIDTH, window.innerWidth - 24) : CARD_WIDTH;
  const cardLeft = preview ? Math.min(Math.max(12, preview.left), window.innerWidth - width - 12) : 0;
  const cardTop = preview ? Math.max(12, Math.min(
    preview.top >= height + 20 ? preview.top - height - 6 : preview.bottom + 6,
    window.innerHeight - height - 12,
  )) : 0;

  return (
    <MotionConfig reducedMotion="user">
      <span className={cn("inline", className)} data-citation-inline="" ref={rootRef}>
        <button
          aria-controls={previewId}
          aria-expanded={Boolean(preview)}
          aria-label={`来源：${sources.map(siteOf).join("、")}`}
          className={cn(
            "ml-1 inline-flex h-5 max-w-[12rem] translate-y-[-1px] items-center gap-1 rounded-full py-0 pr-1.5 pl-0.5 align-middle font-medium text-[11px] outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-sky-500/50",
            preview
              ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-white/10 dark:text-zinc-300 dark:hover:bg-white/15"
          )}
          data-citation-chip=""
          onPointerEnter={event => { if (event.pointerType === "mouse") show(event.currentTarget.getBoundingClientRect()); }}
          onPointerLeave={event => { if (event.pointerType === "mouse") hide(); }}
          onClick={event => {
            show(event.currentTarget.getBoundingClientRect(), true);
            if (event.detail === 0) requestAnimationFrame(() => cardRef.current?.querySelector('a')?.focus());
          }}
          onKeyDown={event => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            show(event.currentTarget.getBoundingClientRect(), true);
            requestAnimationFrame(() => cardRef.current?.querySelector("a")?.focus());
          }}
          type="button"
        >
          <Monogram className="size-4 rounded-full" source={first} tint={tints.get(siteOf(first))} />
          <span className="truncate">{siteOf(first)}</span>
          {sources.length > 1 && <span className="opacity-60">+{sources.length - 1}</span>}
        </button>
        {typeof document !== "undefined" && createPortal(
          <AnimatePresence>
            {preview && <motion.span
              ref={cardRef}
              id={previewId}
              role="region"
              aria-label="引用来源"
              data-citation-preview=""
              className="fixed z-[60] block max-h-[calc(100dvh-24px)] overflow-auto rounded-xl bg-white p-1 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.2)] dark:bg-zinc-900"
              style={{ top: cardTop, left: cardLeft, width }}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: warm ? 0.12 : 0.18, ease: EASE_OUT }}
              onPointerEnter={event => { if (event.pointerType === "mouse") show(preview, true); }}
              onPointerLeave={event => { if (event.pointerType === "mouse") hide(); }}
            >
              {sources.map(source => <a key={source.id}
                className="block rounded-lg p-2.5 outline-hidden hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-sky-500/50 dark:hover:bg-white/5"
                href={source.url} target="_blank" rel="noopener noreferrer">
                <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Monogram source={source} tint={tints.get(siteOf(source))} />
                  <span className="min-w-0 flex-1 truncate">{hostOf(source.url)}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
                </span>
                <span className="mt-1.5 block font-medium text-sm text-zinc-900 leading-snug dark:text-zinc-100">{source.title}</span>
                {source.snippet && <span className="mt-1 block max-h-28 overflow-auto text-xs text-zinc-500 leading-relaxed dark:text-zinc-400">{source.snippet}</span>}
              </a>)}
            </motion.span>}
          </AnimatePresence>,
          document.body,
        )}
      </span>
    </MotionConfig>
  );
}
