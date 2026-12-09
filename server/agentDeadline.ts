export class AgentTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentTimeoutError';
  }
}

export function startAgentDeadline(parent: AbortSignal, milliseconds: number, message: string) {
  const deadline = new AbortController();
  const signal = AbortSignal.any([parent, deadline.signal]);
  let timer = schedule();
  function schedule() {
    return setTimeout(() => deadline.abort(new AgentTimeoutError(message)), milliseconds).unref();
  }
  return {
    signal,
    refresh() {
      if (signal.aborted) return;
      clearTimeout(timer);
      timer = schedule();
    },
    clear() { clearTimeout(timer); },
  };
}
