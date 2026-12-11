import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectMessage } from './projectStore';
import type { ContextUsage } from '../director/contextProtocol';
import type { StageCheckSurface } from './checkStagePlayback';

export interface RunningStageCheck {
  id: string;
  scene: string;
  realtime: boolean;
  surface: StageCheckSurface;
  stop(): void;
}
import type { StudioRole } from '../director/agentProtocol';

export interface DirectorRunProgress {
  startedAt?: number;
  roundId?: string;
  liveMessages?: ReadonlyMap<string, ProjectMessage>;
  error?: string;
  unsent?: { text: string; files: File[] };
  compacting?: { completed: number; total: number };
  contextUsage?: Partial<Record<StudioRole, ContextUsage>>;
  stageCheck?: RunningStageCheck;
}

export interface DirectorRunOutcome {
  sent: boolean;
  status: 'completed' | 'stopped' | 'failed';
}

interface ChatRun {
  active: boolean;
  progress: DirectorRunProgress;
}

type Run = (signal: AbortSignal, publish: (progress: DirectorRunProgress) => void) => Promise<DirectorRunOutcome | void>;

export function useDirectorRuns(chatId?: string) {
  const controllers = useRef(new Map<string, AbortController>());
  const flights = useRef(new Map<string, Promise<DirectorRunOutcome | void>>());
  const [runs, setRuns] = useState<ReadonlyMap<string, ChatRun>>(() => new Map());

  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running.values()) controller.abort();
      running.clear();
      flights.current.clear();
    };
  }, []);

  function start(id: string, run: Run) {
    if (flights.current.has(id)) return;
    const controller = new AbortController();
    controllers.current.set(id, controller);
    const startedAt = performance.now();
    const publish = (progress: DirectorRunProgress) => {
      if (controllers.current.get(id) === controller) {
        setRuns(current => new Map(current).set(id, { active: true, progress: { ...progress, startedAt } }));
      }
    };
    publish({});

    const flight = Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return run(controller.signal, publish);
    }).catch((failure: unknown): DirectorRunOutcome => {
      if (!controller.signal.aborted) publish({ error: failure instanceof Error ? failure.message : '导演请求失败' });
      return { sent: false, status: controller.signal.aborted ? 'stopped' : 'failed' };
    }).finally(() => {
      if (controllers.current.get(id) !== controller) return;
      controllers.current.delete(id);
      flights.current.delete(id);
      setRuns(current => {
        const entry = current.get(id);
        if (!entry) return current;
        const next = new Map(current);
        const { liveMessages, error, unsent } = entry.progress;
        if (liveMessages || error || unsent) next.set(id, { ...entry, active: false });
        else next.delete(id);
        return next;
      });
    });
    flights.current.set(id, flight);
    return flight;
  }

  const activeChats = useMemo(() => new Set([...runs].filter(([, run]) => run.active).map(([id]) => id)), [runs]);
  return {
    activeChats,
    records: runs,
    current: chatId ? runs.get(chatId)?.progress : undefined,
    isRunning: (id: string) => controllers.current.has(id),
    start,
    stop(id: string, flight?: Promise<DirectorRunOutcome | void>) {
      if (!flight || flights.current.get(id) === flight) controllers.current.get(id)?.abort();
    },
    wait: (id: string) => flights.current.get(id),
    reportError(id: string, error: string, unsent?: DirectorRunProgress['unsent']) {
      setRuns(current => new Map(current).set(id, { active: controllers.current.has(id), progress: { ...current.get(id)?.progress, error, unsent } }));
    },
    clearUnsent: (id: string) => setRuns(current => {
      const entry = current.get(id);
      if (!entry?.progress.unsent) return current;
      const next = new Map(current);
      const { error, liveMessages } = entry.progress;
      if (entry.active || error || liveMessages) next.set(id, { ...entry, progress: { ...entry.progress, unsent: undefined } });
      else next.delete(id);
      return next;
    }),
  };
}
