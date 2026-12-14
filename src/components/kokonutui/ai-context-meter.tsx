"use client";

/**
 * @author: @kokonutui
 * @description: AI Context Meter
 * @version: 1.0.0
 * @date: 2026-10-15
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 */

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useChatPanelPlacement } from "./useChatPanelPlacement";

export interface ContextSegment {
  id: string;
  label: string;
  tokens: number;
  /** A Tailwind background class for the segment, such as `bg-sky-500`. */
  color?: string;
}

interface AIContextMeterProps {
  triggerRef?: RefObject<HTMLButtonElement | null>;
  /**
   * What fills the context window, in the order to draw it. When omitted, a
   * demo conversation grows on its own.
   */
  segments?: ContextSegment[];
  /** The model's context window, in tokens. */
  limit?: number;
  /** A real model may not expose its capacity. */
  capacityUnknown?: boolean;
  compactDisabled?: boolean;
  compactLabel?: string;
  compactHint?: string;
  usageLabel?: string;
  detail?: ReactNode;
  expanded?: boolean;
  onExpandedChange?(open: boolean): void;
  /** Share of the window at which the conversation compacts, 0 to 1. */
  compactAt?: number;
  /** Shows a Compact button in the panel. The demo compacts by itself. */
  onCompact?: () => void;
  /** Shown beside the meter, like the footer of a prompt box. */
  model?: string;
  defaultOpen?: boolean;
  className?: string;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const FALLBACK_COLORS = [
  "bg-zinc-300 dark:bg-zinc-600",
  "bg-zinc-400 dark:bg-zinc-500",
  "bg-zinc-600 dark:bg-zinc-400",
  "bg-zinc-900 dark:bg-zinc-100",
];

const DEMO_BASE: ContextSegment[] = [
  { id: "system", label: "System prompt", tokens: 3100 },
  { id: "tools", label: "Tools", tokens: 14_200 },
  { id: "files", label: "Files", tokens: 38_600 },
];
const DEMO_START_MESSAGES = 61_000;
const DEMO_TICK_MS = 1100;
const AUTO_COMPACT_DELAY_MS = 1400;
const SUMMARY_TOKENS = 5800;

/**
 * Grows the demo conversation a turn at a time, pausing offscreen. At the
 * compact threshold it swaps the messages for a short summary, like an agent
 * compacting its context, and carries on.
 */
function useDemoContext(
  enabled: boolean,
  limit: number,
  compactAt: number,
  rootRef: React.RefObject<HTMLElement | null>
) {
  const [messages, setMessages] = useState(DEMO_START_MESSAGES);
  const [summary, setSummary] = useState(0);
  const [visible, setVisible] = useState(true);
  const turnRef = useRef(0);

  useEffect(() => {
    const element = rootRef.current;
    if (!(enabled && element)) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting)
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, rootRef]);

  const base = DEMO_BASE.reduce((sum, segment) => sum + segment.tokens, 0);
  const total = base + summary + messages;
  const full = total >= limit * compactAt;

  useEffect(() => {
    if (!(enabled && visible) || full) {
      return;
    }
    const id = setInterval(() => {
      // Turns alternate between short replies and longer tool results.
      turnRef.current += 1;
      const size =
        turnRef.current % 3 === 0 ? 9400 : 2600 + (turnRef.current % 4) * 900;
      setMessages((value) => value + size);
    }, DEMO_TICK_MS);
    return () => clearInterval(id);
  }, [enabled, visible, full]);

  // Summary is always listed so it grows in from nothing when compacting.
  const segments: ContextSegment[] = [
    ...DEMO_BASE,
    { id: "summary", label: "Summary", tokens: summary },
    { id: "messages", label: "Messages", tokens: messages },
  ];

  const compact = useCallback(() => {
    // The new summary replaces the old one along with the messages.
    setSummary(SUMMARY_TOKENS);
    setMessages(0);
  }, []);

  useEffect(() => {
    if (!(enabled && visible && full)) {
      return;
    }
    const id = setTimeout(compact, AUTO_COMPACT_DELAY_MS);
    return () => clearTimeout(id);
  }, [enabled, visible, full, compact]);

  return { segments, compact };
}

const DEMO_COLORS: Record<string, string> = {
  system: "bg-zinc-300 dark:bg-zinc-500",
  tools: "bg-violet-400 dark:bg-violet-400",
  files: "bg-orange-400 dark:bg-orange-400",
  summary: "bg-sky-300 dark:bg-sky-700",
  messages: "bg-sky-500 dark:bg-sky-400",
};

/** Eases a number toward its target, so counts roll instead of jumping. */
function useTweened(target: number, duration = 450) {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  const valueRef = useRef(target);

  useEffect(() => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduce) {
      valueRef.current = target;
      setValue(target);
      return;
    }
    fromRef.current = valueRef.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      valueRef.current = fromRef.current + (target - fromRef.current) * eased;
      setValue(valueRef.current);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

const formatTokens = (tokens: number) =>
  tokens >= 1000
    ? `${(tokens / 1000).toFixed(tokens >= 10_000 ? 0 : 1)}k`
    : `${Math.round(tokens)}`;

const exactTokens = (value: number) => Math.round(value).toLocaleString();
const percent = (value: number) => value > 0 && value < 0.1 ? "<0.1%" : `${value.toFixed(1)}%`;
export const contextPercent = (share: number) => share > 0 && share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`;

/** A number that counts to its new value, so compacting reads as tokens draining. */
function Tweened({
  value,
  format,
}: {
  value: number;
  format: (value: number) => string;
}) {
  return <>{format(useTweened(value))}</>;
}

const neutralColor = "text-zinc-600 dark:text-zinc-400";

function warningColor(share: number, compactAt: number) {
  // Dark enough to read at 12px on the light bar (amber-500 was 2:1).
  if (share >= compactAt + (1 - compactAt) / 2) {
    return "text-red-600 dark:text-red-400";
  }
  if (share * 100 >= compactAt * 100 - 10) {
    return "text-orange-700 dark:text-orange-400";
  }
}

function Ring({ share }: { share: number }) {
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg
      aria-hidden="true"
      className="size-4 shrink-0 -rotate-90"
      fill="none"
      viewBox="0 0 16 16"
    >
      <circle
        className="stroke-zinc-200 dark:stroke-zinc-700"
        cx="8"
        cy="8"
        r={radius}
        strokeWidth="2"
      />
      <circle
        // No CSS transition: `share` is already tweened, and easing it twice
        // made the ring trail the percentage beside it.
        className="stroke-current"
        cx="8"
        cy="8"
        r={radius}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - Math.min(1, share))}
        strokeLinecap="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function Breakdown({
  segments,
  limit,
  compactAt,
  colors,
  onCompact,
  knownLimit,
  compactDisabled,
  compactLabel,
  compactHint,
  usageLabel,
  detail,
}: {
  segments: ContextSegment[];
  limit: number;
  compactAt: number;
  colors: string[];
  onCompact?: () => void;
  knownLimit: boolean;
  compactDisabled?: boolean;
  compactLabel?: string;
  compactHint?: string;
  usageLabel?: string;
  detail?: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const used = segments.reduce((sum, segment) => sum + segment.tokens, 0);
  const free = Math.max(0, limit - used);
  const shownUsed = useTweened(used);
  const share = shownUsed / limit;
  const warning = knownLimit ? warningColor(share, compactAt) : undefined;

  return (
    <div data-context-breakdown="">
      <div data-context-heading="">
        <div>
          <p>上下文窗口{usageLabel && <small> · {usageLabel}</small>}</p>
          <p><strong>{exactTokens(shownUsed)}</strong>{knownLimit ? ` / ${limit.toLocaleString()} Token` : " Token · 容量未知"}</p>
        </div>
        {knownLimit && <span className={warning} data-context-share="" data-warning={warning ? true : undefined}>
          <Ring share={share} /><span>{contextPercent(share)}</span>
        </span>}
      </div>
      {knownLimit && <p>剩余 {exactTokens(free)} · 建议在 {Math.round(compactAt * 100)}% 前压缩</p>}

      {/* The ring shows capacity. Normalize the breakdown to the tokens in use. */}
      {used > 0 && <div data-context-composition="" onPointerLeave={() => setActive(null)}>
        <p>用量构成</p>
        <div data-context-bar="" aria-hidden="true" onPointerLeave={() => setActive(null)}>
          {segments.map(({ id, tokens }, index) => tokens > 0 && (
            <span key={id} className={colors[index]} style={{ width: `${tokens / used * 100}%` }}
              data-dimmed={active && active !== id ? true : undefined} onPointerEnter={() => setActive(id)} />
          ))}
        </div>
        <ul>
          {segments.map(({ id, tokens, label }, index) => tokens > 0 && (
            <li key={id} data-active={active === id || undefined}
              onPointerEnter={() => setActive(id)} onPointerLeave={() => setActive(null)}>
              <span className={colors[index]} />{label}
              <span><Tweened format={exactTokens} value={tokens} /></span>
              <span><Tweened format={percent} value={tokens / used * 100} /></span>
            </li>
          ))}
        </ul>
      </div>}
      {detail}
      {onCompact && <div data-context-actions="">
        <p>{compactHint ?? "整理较早消息"}</p>
        <Button size="sm" type="button" disabled={compactDisabled ?? (used / limit < 0.4)} onClick={onCompact}>
          {compactLabel ?? "压缩上下文"}
        </Button>
      </div>}
    </div>
  );
}

export default function AIContextMeter({
  triggerRef: suppliedTriggerRef,
  segments: segmentsProp,
  limit: suppliedLimit = 200_000,
  capacityUnknown = false,
  compactDisabled,
  compactLabel,
  compactHint,
  usageLabel,
  detail,
  expanded,
  onExpandedChange,
  compactAt = 0.8,
  onCompact,
  model = "Claude Opus",
  defaultOpen = false,
  className,
}: AIContextMeterProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const demo = useDemoContext(
    segmentsProp === undefined,
    suppliedLimit,
    compactAt,
    rootRef
  );
  const isDemo = segmentsProp === undefined;
  const segments = segmentsProp ?? demo.segments;
  const colors = segments.map(
    (segment, index) =>
      segment.color ??
      (isDemo
        ? DEMO_COLORS[segment.id]
        : FALLBACK_COLORS[
            Math.max(0, FALLBACK_COLORS.length - segments.length + index)
          ])
  );

  const used = segments.reduce((sum, segment) => sum + segment.tokens, 0);
  const limit = capacityUnknown ? Math.max(1, used) : Math.max(1, suppliedLimit);
  const share = capacityUnknown ? 0 : used / limit;
  const shownShare = useTweened(share);
  const warning = capacityUnknown ? undefined : warningColor(share, compactAt);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = expanded ?? internalOpen;
  const setOpen = useCallback((next: boolean) => {
    if (expanded === undefined) setInternalOpen(next);
    onExpandedChange?.(next);
  }, [expanded, onExpandedChange]);
  const panelId = useId();
  const localTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = suppliedTriggerRef ?? localTriggerRef;
  const { panelRef, placement } = useChatPanelPlacement(open, "right");

  // Closes on Escape or a press outside, like any popover.
  useEffect(() => {
    if (!open) {
      return;
    }
    const closeOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Focus inside the panel would be lost with it; hand it back.
        if (rootRef.current?.contains(document.activeElement)) {
          triggerRef.current?.focus();
        }
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen, triggerRef]);

  const handleCompact = isDemo ? demo.compact : onCompact;

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("w-full max-w-sm", className)} ref={rootRef}>
        <div className="relative flex h-11 items-center justify-between rounded-full bg-black/5 pr-1.5 pl-4 dark:bg-white/5" data-context-trigger-row="">
          {model && <span className="text-xs text-zinc-600 dark:text-zinc-300">
            {model}
          </span>}
          <button
            aria-controls={panelId}
            aria-expanded={open}
            aria-label={capacityUnknown ? `上下文用量 ${used} Token，容量未知，查看明细` : `上下文用量 ${contextPercent(share)}，查看明细`}
            title="上下文详情"
            data-capacity-unknown={capacityUnknown || undefined}
            data-warning={warning ? true : undefined}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs outline-hidden transition-colors duration-150 hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:hover:bg-white/10",
              open && "bg-black/5 dark:bg-white/10",
              warning ?? neutralColor
            )}
            onClick={() => setOpen(!open)}
            ref={triggerRef}
            type="button"
          >
            <Ring share={shownShare} />
            <span className="font-medium tabular-nums">
              {capacityUnknown ? formatTokens(used) + " Token" : contextPercent(shownShare)}
            </span>
          </button>
          {/* After the trigger in the DOM, so Tab moves into the panel. */}
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panelRef}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                className={cn(
                  "absolute right-0 z-10 overflow-auto rounded-2xl bg-white shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10",
                  placement?.below ? "origin-top-right" : "origin-bottom-right"
                )}
                style={placement?.style}
                exit={{
                  opacity: 0,
                  scale: 0.97,
                  y: placement?.below ? -4 : 4,
                  transition: { duration: 0.12, ease: EASE_OUT },
                }}
                id={panelId}
                data-context-panel=""
                initial={{ opacity: 0, scale: 0.97, y: placement?.below ? -4 : 4 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
              >
                <Breakdown
                  colors={colors}
                  compactAt={compactAt}
                  limit={limit}
                  onCompact={handleCompact}
                  segments={segments}
                  knownLimit={!capacityUnknown}
                  compactDisabled={compactDisabled}
                  compactLabel={compactLabel}
                  compactHint={compactHint}
                  usageLabel={usageLabel}
                  detail={detail}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
