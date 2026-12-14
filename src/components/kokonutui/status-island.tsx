"use client";

/**
 * @author: @dorianbaffier
 * @description: Status Island
 * @version: 1.0.0
 * @date: 2026-10-15
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, CircleAlert, Clock3, Pause, Sparkle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export type IslandTaskStatus = "running" | "waiting" | "paused" | "done" | "cancelled" | "error";

export interface IslandTask {
  id: string;
  /** What is happening, e.g. "Uploading 12 photos". */
  label: string;
  /** Optional second part, shown dimmed after the label. */
  detail?: string;
  status: IslandTaskStatus;
  /** 0 to 1 while running. Leave it out for work without a known length. */
  progress?: number;
  /** A follow-up, like Undo, Open or Retry. */
  action?: { label: string; onClick: () => void };
  secondaryAction?: IslandTask["action"];
  /** Keep a finished result available until the user dismisses it. */
  persistent?: boolean;
  /** Active prompts and playback controls must remain reachable. */
  dismissible?: boolean;
}

export interface StatusIslandProps {
  /** The last task is featured in the summary and shown first in the list. */
  tasks: IslandTask[];
  /** Called when a finished task has been on screen for `dismissAfter`. */
  onDismiss?: (id: string) => void;
  /** Milliseconds a done task stays. Errors stay twice as long. Paused while open. */
  dismissAfter?: number;
  compact?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  className?: string;
}

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

/** A number whose digits roll to their new value. */
function RollingNumber({ value }: { value: number }) {
  const text = String(value);
  return (
    <span aria-hidden="true" className="inline-flex tabular-nums">
      {text.split("").map((char, i) => {
        // Keyed from the right, so the ones stay the ones when a digit is added.
        const key = text.length - i;
        const digit = Number(char);
        return (
          <span className="relative inline-block h-4 overflow-hidden" key={key}>
            <span
              className="flex flex-col transition-transform duration-200 motion-reduce:transition-none"
              style={{
                transform: `translateY(${-digit * 10}%)`,
                transitionTimingFunction: EASE_OUT,
              }}
            >
              {"0123456789".split("").map((d) => (
                <span className="h-4 leading-4" key={d}>
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

const icons = { running: Sparkle, waiting: Clock3, paused: Pause, done: Check, cancelled: X, error: CircleAlert };

function percent(task: IslandTask) {
  if ((task.status === "running" || task.status === "paused") && task.progress !== undefined && Number.isFinite(task.progress)) {
    return Math.round(100 * Math.min(1, Math.max(0, task.progress)));
  }
}

function describe(task: IslandTask) {
  const value = percent(task);
  return [task.label, task.detail, value !== undefined && `${value}%`].filter(Boolean).join("，");
}

function TaskIcon({ task }: { task: IslandTask }) {
  const Icon = icons[task.status];
  const value = percent(task);
  return (
    <span className="studio-activity-icon" data-status={task.status} aria-hidden="true">
      {value !== undefined && (
        <svg className="studio-activity-ring" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="14.75" pathLength="100" stroke="currentColor" strokeWidth="2.5"
            strokeDasharray="100" strokeDashoffset={100 - value} />
        </svg>
      )}
      <Icon className="studio-activity-glyph" strokeWidth={2.3} key={task.status} />
    </span>
  );
}

function TaskProgress({ task }: { task: IslandTask }) {
  const value = percent(task);
  if (value === undefined) return null;
  return <span className="studio-activity-progress" role="progressbar" aria-label={task.label} aria-valuenow={value}>
    <RollingNumber value={value} />%
  </span>;
}

function TaskRow({ task, onDismiss, onAction }: {
  task: IslandTask;
  onDismiss?: StatusIslandProps["onDismiss"];
  onAction: () => void;
}) {
  const actionButton = (action: IslandTask["action"], kind: "primary" | "secondary") => action && (
    <Button type="button" variant="ghost" size="sm" data-action={kind}
      onClick={() => { onAction(); action.onClick(); }}>
      {action.label}
    </Button>
  );
  return (
    <li className="studio-activity-row" data-status={task.status}>
      <TaskIcon task={task} />
      <div className="studio-activity-content">
        <div className="studio-activity-title"><strong>{task.label}</strong><TaskProgress task={task} /></div>
        {task.detail && <p>{task.detail}</p>}
        {(task.action || task.secondaryAction) && (
          <div className="studio-activity-actions">
            {actionButton(task.action, "primary")}
            {actionButton(task.secondaryAction, "secondary")}
          </div>
        )}
      </div>
      {onDismiss && task.status !== "running" && task.dismissible !== false && (
        <Button type="button" variant="ghost" size="icon-sm" className="studio-activity-dismiss"
          aria-label={`关闭通知 ${task.label}`} onClick={() => onDismiss(task.id)}><X /></Button>
      )}
    </li>
  );
}

/** Keep the summary stable until activated. Opening the list pauses dismissal. */
export function StatusIsland({
  tasks,
  onDismiss,
  dismissAfter = 4000,
  compact = false,
  collapsed = false,
  onCollapsedChange,
  className,
}: StatusIslandProps) {
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const doneAt = useRef(new Map<string, number>());
  const lastStatus = useRef(new Map<string, IslandTaskStatus>());
  const current = tasks.at(-1);
  const expanded = open && !!current && !collapsed;
  const islandRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!expanded || compact) return;
    const closeOutside = (event: Event) => {
      if (!islandRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [compact, expanded]);

  // Announce new tasks and status changes once, even if progress updates rapidly.
  useEffect(() => {
    if (!tasks.length) {
      setOpen(false);
      setAnnouncement("");
    }
    for (const task of tasks) {
      if (lastStatus.current.get(task.id) !== task.status) {
        lastStatus.current.set(task.id, task.status);
        doneAt.current.delete(task.id);
        setAnnouncement(describe(task));
      }
    }
    const ids = new Set(tasks.map((task) => task.id));
    for (const id of lastStatus.current.keys()) {
      if (!ids.has(id)) {
        lastStatus.current.delete(id);
        doneAt.current.delete(id);
      }
    }
  }, [tasks]);

  // Finished tasks leave on their own, but never while someone is reading.
  useEffect(() => {
    if (!onDismiss || expanded) {
      return;
    }
    const now = Date.now();
    const timers: number[] = [];
    for (const task of tasks) {
      if (task.status === "running" || task.status === "waiting" || task.status === "paused" || task.persistent || task.dismissible === false) {
        continue;
      }
      const since = doneAt.current.get(task.id) ?? now;
      doneAt.current.set(task.id, since);
      const duration = task.status === "error" ? dismissAfter * 2 : dismissAfter;
      const left = Math.max(0, duration - (now - since));
      timers.push(window.setTimeout(() => onDismiss(task.id), left));
    }
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
    };
  }, [tasks, expanded, onDismiss, dismissAfter]);

  // Give the reader a full interval after closing the list.
  useEffect(() => {
    if (expanded) {
      doneAt.current.clear();
    }
  }, [expanded]);

  const live = <output aria-live="polite" className="sr-only">{announcement}</output>;
  if (!current) return live;

  const count = <span className="studio-activity-count" aria-hidden="true">{tasks.length}</span>;
  const title = `通知与任务，${tasks.length} 项`;
  const list = (compact || expanded) && (
    <ul className="studio-activity-task-list" id={listId} aria-label="通知与任务">
      {tasks.slice().reverse().map(task => (
        <TaskRow key={task.id} task={task} onDismiss={onDismiss} onAction={() => setOpen(false)} />
      ))}
    </ul>
  );

  if (compact) return <>
    {live}
    <Dialog open={expanded} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="studio-activity-mobile-trigger" data-status={current.status}
          aria-label={`${title}，${describe(current)}`}>
          <TaskIcon task={current} />{count}
        </Button>
      </DialogTrigger>
      <DialogContent className="studio-dialog studio-modal studio-activity-dialog" overlayClassName="studio-modal-overlay"
        aria-describedby={undefined} showCloseButton={false}
        onOpenAutoFocus={event => { event.preventDefault(); (event.target as HTMLElement).focus({ preventScroll: true }); }}>
        <DialogHeader><DialogTitle>通知与任务{count}</DialogTitle></DialogHeader>
        {list}
        <DialogClose asChild>
          <Button variant="ghost" size="icon" className="studio-modal-close" aria-label="关闭通知与任务"><X /></Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  </>;

  return <>
    {live}
    <div ref={islandRef} className={cn("studio-activity-island", className)} data-status={current.status}
      data-expanded={expanded} data-collapsed={collapsed}
      onKeyDown={event => {
        if (expanded && event.key === "Escape") {
          event.stopPropagation();
          setOpen(false);
          toggleRef.current?.focus({ preventScroll: true });
        }
      }}>
      <div className="studio-activity-bar">
        <Button ref={toggleRef} type="button" variant="ghost"
          className={collapsed ? "studio-activity-compact" : "studio-activity-summary"}
          aria-label={expanded ? "收起任务列表" : `${collapsed ? "展开" : "查看"}${title}，${describe(current)}`}
          aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
          onClick={() => collapsed ? onCollapsedChange?.(false) : setOpen(!expanded)}>
          {expanded ? <><strong>通知与任务</strong>{count}<ChevronDown /></> : <>
            <TaskIcon task={current} />
            {!collapsed && <>
              <span className="studio-activity-copy" key={current.id}>
                <strong>{current.label}</strong>
                {current.detail && <span>{current.detail}</span>}
              </span>
              <TaskProgress task={current} />
            </>}
            {(collapsed || tasks.length > 1) && count}
          </>}
        </Button>
        {!expanded && !collapsed && onCollapsedChange && (
          <Button type="button" variant="ghost" size="icon" className="studio-activity-collapse"
            aria-label="收起通知与任务" title="收起通知与任务"
            onClick={() => { toggleRef.current?.focus({ preventScroll: true }); onCollapsedChange(true); }}>
            <ChevronDown />
          </Button>
        )}
      </div>
      {list}
    </div>
  </>;
}

type DemoKind = "upload" | "export" | "archive" | "sync";

const DEMO_ACTIONS: { kind: DemoKind; label: string }[] = [
  { kind: "upload", label: "Upload photos" },
  { kind: "export", label: "Export report" },
  { kind: "archive", label: "Archive thread" },
  { kind: "sync", label: "Sync calendar" },
];

/** A playground: each button starts a pretend task that reports to the island. */
export default function StatusIslandDemo({
  className,
}: {
  className?: string;
}) {
  const [tasks, setTasks] = useState<IslandTask[]>([]);
  const timers = useRef(new Set<number>());
  const counter = useRef(0);

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active) {
        window.clearInterval(timer);
        window.clearTimeout(timer);
      }
    };
  }, []);

  const update = useCallback((id: string, patch: Partial<IslandTask>) => {
    setTasks((list) =>
      list.map((task) => (task.id === id ? { ...task, ...patch } : task))
    );
  }, []);

  const remove = useCallback((id: string) => {
    setTasks((list) => list.filter((task) => task.id !== id));
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      fn();
    }, ms);
    timers.current.add(timer);
  }, []);

  const run = useCallback(
    (
      id: string,
      options: { speed: number; failAt?: number; onDone: () => void }
    ) => {
      let progress = 0;
      const timer = window.setInterval(() => {
        progress = Math.min(
          1,
          progress + options.speed * (0.5 + Math.random())
        );
        if (options.failAt !== undefined && progress >= options.failAt) {
          window.clearInterval(timer);
          timers.current.delete(timer);
          update(id, {
            status: "error",
            label: "Sync failed",
            detail: "Calendar offline",
            progress: undefined,
            action: {
              label: "Retry",
              onClick: () => {
                update(id, {
                  status: "running",
                  label: "Syncing calendar",
                  detail: undefined,
                  progress: 0,
                  action: undefined,
                });
                run(id, { speed: options.speed, onDone: options.onDone });
              },
            },
          });
          return;
        }
        update(id, { progress });
        if (progress >= 1) {
          window.clearInterval(timer);
          timers.current.delete(timer);
          later(options.onDone, 250);
        }
      }, 180);
      timers.current.add(timer);
    },
    [later, update]
  );

  const start = useCallback(
    (kind: DemoKind) => {
      counter.current += 1;
      const id = `${kind}-${counter.current}`;
      if (kind === "archive") {
        setTasks((list) => [
          ...list,
          {
            id,
            status: "done",
            label: "Thread archived",
            action: {
              label: "Undo",
              onClick: () =>
                update(id, {
                  label: "Thread restored",
                  action: undefined,
                }),
            },
          },
        ]);
        return;
      }
      if (kind === "upload") {
        setTasks((list) => [
          ...list,
          {
            id,
            status: "running",
            label: "Uploading",
            detail: "12 photos",
            progress: 0,
          },
        ]);
        run(id, {
          speed: 0.045,
          onDone: () =>
            update(id, {
              status: "done",
              label: "12 photos uploaded",
              detail: undefined,
              action: { label: "View", onClick: () => remove(id) },
            }),
        });
        return;
      }
      if (kind === "export") {
        setTasks((list) => [
          ...list,
          { id, status: "running", label: "Exporting report", progress: 0 },
        ]);
        run(id, {
          speed: 0.07,
          onDone: () =>
            update(id, {
              status: "done",
              label: "Report ready",
              detail: "Q3.csv",
              action: { label: "Open", onClick: () => remove(id) },
            }),
        });
        return;
      }
      setTasks((list) => [
        ...list,
        { id, status: "running", label: "Syncing calendar", progress: 0 },
      ]);
      run(id, {
        speed: 0.06,
        failAt: counter.current % 2 === 0 ? undefined : 0.62,
        onDone: () =>
          update(id, {
            status: "done",
            label: "Calendar synced",
            detail: undefined,
            action: undefined,
          }),
      });
    },
    [remove, run, update]
  );

  return (
    <div
      className={cn(
        "relative flex h-[360px] w-full max-w-2xl flex-col items-center justify-between py-6",
        className
      )}
    >
      <div className="flex flex-wrap justify-center gap-2 px-4">
        {DEMO_ACTIONS.map((action) => (
          <Button
            variant="outline"
            className="h-8 rounded-full border border-zinc-200 bg-white px-3.5 font-medium text-[13px] text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 active:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:active:bg-zinc-800 dark:hover:bg-zinc-900 dark:hover:text-white"
            key={action.kind}
            onClick={() => start(action.kind)}
            type="button"
          >
            {action.label}
          </Button>
        ))}
      </div>
      {tasks.length === 0 ? (
        <p className="text-sm text-zinc-400 dark:text-zinc-500">
          Start a task, then open the island
        </p>
      ) : null}
      <StatusIsland onDismiss={remove} tasks={tasks} />
    </div>
  );
}
