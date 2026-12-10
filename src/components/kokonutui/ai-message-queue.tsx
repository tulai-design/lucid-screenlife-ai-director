"use client";

/**
 * @author: @kokonutui
 * @description: AI Message Queue
 * @version: 1.1.0
 * @date: 2026-10-21
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 */

import { ArrowUp, GripVertical, Pencil, Play, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion, Reorder, useDragControls } from "motion/react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface QueuedMessage {
  id: string;
  text: string;
  detail?: string;
}

interface AIMessageQueueProps {
  queue: QueuedMessage[];
  running: boolean;
  paused?: boolean;
  waiting?: string;
  onReorder(ids: string[]): Promise<unknown>;
  onEdit(id: string, text: string): Promise<unknown>;
  onRemove(id: string): Promise<unknown>;
  onSendNow(id: string): Promise<unknown>;
  onResume(): Promise<unknown>;
  className?: string;
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const icon = "size-7 shrink-0 rounded-full text-zinc-500 hover:text-zinc-800";

export default function AIMessageQueue({ queue, running, paused, waiting, onReorder, onEdit, onRemove, onSendNow, onResume, className }: AIMessageQueueProps) {
  const [announcement, setAnnouncement] = useState("");
  const [order, setOrder] = useState<string[]>();
  const dragged = useRef<string[] | undefined>(undefined);
  const byId = new Map(queue.map(message => [message.id, message]));
  const ids = order ? [...order.filter(id => byId.has(id)), ...queue.flatMap(message => order.includes(message.id) ? [] : [message.id])]
    : queue.map(message => message.id);
  const sendLabel = running ? "停止当前轮并发送" : "立即发送";

  async function saveOrder(next: string[], message: string) {
    setOrder(next);
    try {
      await onReorder(next);
      setAnnouncement(message);
    } catch { /* Studio shows the save error. */ }
    finally { setOrder(undefined); }
  }

  function move(id: string, direction: number) {
    const from = ids.indexOf(id);
    const to = from + direction;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    void saveOrder(next, `已移动到第 ${to + 1} 条`);
  }

  return <MotionConfig reducedMotion="user">
    <AnimatePresence initial={false}>
      {queue.length > 0 && <motion.section aria-label="消息队列"
        className={cn("min-w-0 overflow-hidden rounded-xl bg-zinc-100/80 p-1.5 dark:bg-white/5", className)}
        animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} initial={{ height: 0, opacity: 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT }}>
        <header className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-2 px-1.5 text-xs text-zinc-500">
          <strong className="shrink-0 font-medium text-zinc-700 dark:text-zinc-200">待发送 {queue.length}</strong>
          <span role="status" className="min-w-0 break-words">{waiting ?? (running ? "当前轮结束后发送" : "按顺序发送")}</span>
          {paused && <Button type="button" size="xs" variant="ghost" className="ml-auto shrink-0" onClick={() => void onResume().catch(() => {})}>
            <Play size={12} aria-hidden="true" />继续发送
          </Button>}
        </header>
        <Reorder.Group axis="y" className="studio-queue-list relative space-y-1 overflow-y-auto p-0.5" values={ids}
          onReorder={next => { dragged.current = next; setOrder(next); }}>
          <AnimatePresence initial={false}>
            {ids.map(id => {
              const message = byId.get(id);
              return message && <QueueRow key={id} message={message} sendLabel={sendLabel}
                onMove={by => move(id, by)}
                onDragEnd={() => {
                  const next = dragged.current;
                  dragged.current = undefined;
                  if (next) void saveOrder(next, "已调整发送顺序");
                }}
                onEdit={text => onEdit(id, text)} onRemove={() => onRemove(id)} onSendNow={() => onSendNow(id)} />;
            })}
          </AnimatePresence>
        </Reorder.Group>
        <span className="sr-only" aria-live="polite">{announcement}</span>
      </motion.section>}
    </AnimatePresence>
  </MotionConfig>;
}

function QueueRow({ message, sendLabel, onEdit, onMove, onDragEnd, onRemove, onSendNow }: {
  message: QueuedMessage;
  sendLabel: string;
  onEdit(text: string): Promise<unknown>;
  onMove(by: number): void;
  onDragEnd(): void;
  onRemove(): Promise<unknown>;
  onSendNow(): Promise<unknown>;
}) {
  const controls = useDragControls();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState("");
  const editRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef(false);

  async function act(action: () => Promise<unknown>) {
    if (actionRef.current) return false;
    actionRef.current = true;
    setBusy(true);
    try { await action(); return true; }
    catch { return false; }
    finally { actionRef.current = false; setBusy(false); }
  }

  function endEdit() {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  }

  return <Reorder.Item value={message.id} dragControls={controls} dragListener={false} onDragEnd={onDragEnd}
    animate={{ opacity: 1, y: 0 }} initial={{ opacity: 0, y: 6 }} exit={{ opacity: 0, y: -5 }}
    transition={{ duration: 0.2, ease: EASE_OUT }} whileDrag={{ boxShadow: "0 5px 16px rgb(0 0 0 / 12%)", zIndex: 1 }}
    className="relative flex min-h-8 min-w-0 items-center gap-1 rounded-lg bg-white p-0.5 pr-1 dark:bg-zinc-900">
    <Button size="icon-xs" variant="ghost" className={cn(icon, "cursor-grab touch-none active:cursor-grabbing")}
      aria-label={`调整发送顺序：${message.text}`} title="拖动或使用方向键排序" disabled={editing || busy}
      onPointerDown={event => controls.start(event)} onKeyDown={event => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        onMove(event.key === "ArrowUp" ? -1 : 1);
      }}><GripVertical size={14} aria-hidden="true" /></Button>
    {editing ? <form className="flex min-w-0 flex-1 flex-wrap items-center gap-1 py-1" onSubmit={event => {
      event.preventDefault();
      if (value.trim() || message.detail) void act(() => onEdit(value.trim())).then(saved => { if (saved) endEdit(); });
    }}>
      <Textarea autoFocus rows={2} className="min-w-32 flex-1 resize-none border-0 bg-zinc-50 text-sm" value={value} disabled={busy}
        aria-label="编辑待发消息" maxLength={12000} onChange={event => setValue(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") { event.preventDefault(); endEdit(); }
          else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
        }} />
      <div className="ml-auto flex gap-1">
        <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={endEdit}>取消</Button>
        <Button type="submit" size="xs" disabled={busy || !value.trim() && !message.detail}>保存</Button>
      </div>
    </form> : <div className="min-w-0 flex-1 px-1 text-xs">
      <p className="truncate text-zinc-700 dark:text-zinc-200" title={message.text}>{message.text.trim() || "附件消息"}</p>
      {message.detail && <p className="truncate text-[10px] text-zinc-500" title={message.detail}>{message.detail}</p>}
    </div>}
    <div className={cn("ml-auto flex shrink-0 items-center", editing && "hidden")}>
      <Button type="button" size="icon-xs" variant="ghost" ref={editRef} className={icon} disabled={busy}
        aria-label="编辑待发消息" title="编辑待发消息" onClick={() => { setValue(message.text); setEditing(true); }}><Pencil size={12} aria-hidden="true" /></Button>
      <Button type="button" size="icon-xs" variant="ghost" className={icon} disabled={busy}
        aria-label={sendLabel} title={sendLabel} onClick={() => void act(onSendNow)}><ArrowUp size={14} aria-hidden="true" /></Button>
      <Button type="button" size="icon-xs" variant="ghost" className={icon} disabled={busy}
        aria-label="移除待发消息" title="移除待发消息" onClick={() => void act(onRemove)}><X size={14} aria-hidden="true" /></Button>
    </div>
  </Reorder.Item>;
}
