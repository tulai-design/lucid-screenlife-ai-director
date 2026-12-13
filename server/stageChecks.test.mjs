import { stageBinding } from '../src/stages/registry.ts';
import { fixtureReport } from './fixtures/stageEvidence.mjs';
const waitFor = async predicate => { for (let i = 0; !predicate(); i++) { if (i > 200) throw new Error('event missing'); await new Promise(resolve => setTimeout(resolve, 2)); } };
import assert from 'node:assert/strict';
import test from 'node:test';
import { stageChecks } from './stageChecks.ts';

const script = '{"op":"wait","ms":150}';
const passed = await fixtureReport(script);

test('a one-time browser report resumes just its waiting tool call', async () => {
  const checks = stageChecks();
  const events = [];
  const run = checks.runner(event => events.push(event));
  const pending = run('message', { stageBinding: stageBinding('win7'), script, throughLine: 1 }, new AbortController().signal);
  await waitFor(() => events.length > 0);
  assert.equal(events[0].type, 'stage-check');
  const id = events[0].check.checkId;
  assert.equal(checks.accept(id, { status: 'passed' }), 'invalid');
  assert.equal(checks.accept(id, passed), 'ok');
  assert.deepEqual(await pending, passed);
  assert.equal(checks.accept(id, passed), 'missing');
});

test('a probe returns observations without accepting candidate credentials', async () => {
  const checks = stageChecks();
  const events = [];
  const run = checks.runner(event => events.push(event));
  const pending = run('director', { stageBinding: stageBinding('win7'), script, purpose: 'probe' }, new AbortController().signal);
  await waitFor(() => events.length > 0);
  const request = events[0].check;
  assert.equal(request.purpose, 'probe');
  assert.equal(checks.accept(request.checkId, { ...passed, artifacts: { candidate: {}, check: {} } }), 'invalid');
  assert.equal(checks.accept(request.checkId, { ...passed, auditHash: 'forged' }), 'invalid');
  assert.equal(checks.accept(request.checkId, passed), 'ok');
  assert.deepEqual(await pending, passed);
});

test('parallel requests run in browser order, and cancelled checks release their slot', async () => {
  const checks = stageChecks();
  const controller = new AbortController();
  const events = [];
  const run = checks.runner(event => events.push(event));
  const pending = run('message', { stageBinding: stageBinding('win7'), script }, controller.signal);
  const next = run('another', { stageBinding: stageBinding('win7'), script }, new AbortController().signal);
  await waitFor(() => events.length > 0);
  assert.equal(events.length, 1);
  const firstId = events[0].check.checkId;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(checks.accept(firstId, passed), 'missing');
  await waitFor(() => events.length === 2);
  assert.equal(events[1].id, 'another');
  assert.equal(checks.accept(events[1].check.checkId, passed), 'ok');
  assert.deepEqual(await next, passed);
});

test('stage checks can continue beyond the former six-check round limit', async () => {
  const checks = stageChecks();
  const run = checks.runner(event => {
    assert.equal(checks.accept(event.check.checkId, passed), 'ok');
  });
  const signal = new AbortController().signal;
  for (let index = 0; index < 8; index++) {
    assert.deepEqual(await run('message', { stageBinding: stageBinding('win7'), script }, signal), passed);
  }
});
