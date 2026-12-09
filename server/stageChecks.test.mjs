import assert from 'node:assert/strict';
import test from 'node:test';
import { stageChecks } from './stageChecks.ts';

const script = '{"op":"wait","ms":150}';
const passed = { status: 'passed', checkedSteps: 1, throughLine: 1, issues: [] };

test('a one-time browser report resumes just its waiting tool call', async () => {
  const checks = stageChecks();
  const events = [];
  const run = checks.runner(event => events.push(event));
  const pending = run('message', { script, throughLine: 1 }, new AbortController().signal);
  assert.equal(events[0].type, 'stage-check');
  const id = events[0].check.checkId;
  assert.equal(checks.accept(id, { status: 'passed' }), 'invalid');
  assert.equal(checks.accept(id, passed), 'ok');
  assert.deepEqual(await pending, passed);
  assert.equal(checks.accept(id, passed), 'missing');
});

test('cancelling clears the check and a concurrent check cannot replace it', async () => {
  const checks = stageChecks();
  const controller = new AbortController();
  let id;
  const run = checks.runner(event => { id = event.check.checkId; });
  const pending = run('message', { script }, controller.signal);
  await assert.rejects(run('another', { script }, controller.signal), /已有场次在试跑/);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(checks.accept(id, passed), 'missing');
});
