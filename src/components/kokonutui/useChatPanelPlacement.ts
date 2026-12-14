import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";

/** The panel is positioned relative to its parent inside the scrollable chat. */
export function useChatPanelPlacement(open: boolean, align: "left" | "right") {
  const panelRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<{ below: boolean; style: CSSProperties }>();

  // The welcome composer sits near the top of the scrollable chat. A
  // conversation with messages puts the same trigger at the bottom.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = panel?.parentElement;
    if (!open || !anchor || !panel) return;
    const chat = anchor.closest("[data-empty][data-state]");
    const viewport = window.visualViewport;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const bounds = chat?.getBoundingClientRect();
      // The chat clips its children. Keep the entire panel inside the visible
      // part of the chat, including when the on-screen keyboard is open.
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const left = Math.max(x, bounds?.left ?? 0) + 8;
      const right = Math.min(x + (viewport?.width ?? window.innerWidth), bounds?.right ?? Infinity) - 8;
      const top = Math.max(y, bounds?.top ?? 0) + 8;
      const bottom = Math.min(y + (viewport?.height ?? window.innerHeight), bounds?.bottom ?? Infinity) - 8;
      const maxWidth = Math.max(0, right - left);
      const width = Math.min(panel.offsetWidth, maxWidth);
      const below = bottom - rect.bottom > rect.top - top;
      const edge = below ? Math.max(top, rect.bottom + 8) : Math.min(bottom, rect.top - 8);
      const preferredLeft = align === "right" ? rect.right - width : rect.left;
      const panelLeft = Math.max(left, Math.min(preferredLeft, right - width));
      setPlacement({ below, style: {
        maxWidth,
        ...(align === "right" ? { right: rect.right - panelLeft - width } : { left: panelLeft - rect.left }),
        maxHeight: Math.max(0, Math.min(620, below ? bottom - edge : edge - top)),
        ...(below ? { top: edge - rect.top } : { bottom: rect.bottom - edge }),
      } });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    observer.observe(anchor);
    const shell = anchor.closest("[data-composer-shell]");
    if (shell) observer.observe(shell);
    if (chat) observer.observe(chat);
    chat?.addEventListener("scroll", place);
    window.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      observer.disconnect();
      chat?.removeEventListener("scroll", place);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [align, open]);

  return { panelRef, placement };
}
