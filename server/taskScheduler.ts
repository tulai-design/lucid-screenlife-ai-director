import type { SpecialistCrewRole } from '../src/director/crewProtocol.ts';

/** One lane per role; the gate is installed before asynchronous task setup. */
export class TaskScheduler<T> {
  private lanes = new Map<SpecialistCrewRole, Promise<unknown>>();
  private tasks = new Map<string, Promise<T>>();
  schedule(role: SpecialistCrewRole, key: string, signal: AbortSignal, execute: () => Promise<T>): Promise<T> {
    const known = this.tasks.get(key); if (known) return known;
    const prior = this.lanes.get(role) ?? Promise.resolve();
    const pending = prior.catch(() => {}).then(() => { signal.throwIfAborted(); return execute(); });
    this.lanes.set(role, pending); this.tasks.set(key, pending);
    void pending.catch(() => { this.tasks.delete(key); });
    return pending;
  }
}
export class TaskBudget {
  constructor(public rounds = 0, public reminded = false) {}
  reserve() { if (this.rounds >= 12) return false; this.rounds++; return true; }
  reminder() { if (this.rounds < 8 || this.reminded) return false; this.reminded = true; return true; }
}
