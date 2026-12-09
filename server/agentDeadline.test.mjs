import assert from 'node:assert/strict';
import test from 'node:test';
import { AgentTimeoutError, startAgentDeadline } from './agentDeadline.ts';

test('model progress refreshes the idle timer while the parent deadline still applies', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const round = startAgentDeadline(new AbortController().signal, 160, 'round limit');
  const idle = startAgentDeadline(round.signal, 60, 'model idle');

  for (let step = 0; step < 3; step++) {
    t.mock.timers.tick(40);
    assert.equal(idle.signal.aborted, false);
    idle.refresh();
  }
  assert.equal(round.signal.aborted, false);
  t.mock.timers.tick(40);
  assert.equal(round.signal.reason.message, 'round limit');
  assert.equal(idle.signal.reason, round.signal.reason);
  idle.clear();
});

test('execution can clear the model idle timer while retaining the member deadline', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const member = startAgentDeadline(new AbortController().signal, 100, 'member limit');
  const beforeTool = startAgentDeadline(member.signal, 20, 'model idle');
  beforeTool.clear();

  t.mock.timers.tick(70);
  assert.equal(beforeTool.signal.aborted, false);
  const afterTool = startAgentDeadline(member.signal, 20, 'model idle');
  t.mock.timers.tick(20);
  assert.ok(afterTool.signal.reason instanceof AgentTimeoutError);
  assert.equal(afterTool.signal.reason.message, 'model idle');
  assert.equal(member.signal.aborted, false);
  t.mock.timers.tick(10);
  assert.equal(member.signal.reason.message, 'member limit');
  assert.equal(beforeTool.signal.reason, member.signal.reason);
});

test('a user cancellation propagates its own reason to active models and tools', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const request = new AbortController();
  const round = startAgentDeadline(request.signal, 100, 'round limit');
  const member = startAgentDeadline(round.signal, 80, 'member limit');
  const idle = startAgentDeadline(member.signal, 60, 'model idle');
  request.abort();
  t.mock.timers.tick(100);
  assert.equal(idle.signal.reason, request.signal.reason);
  assert.equal(member.signal.reason, request.signal.reason);
});
