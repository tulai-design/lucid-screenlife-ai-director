import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { streamReply } from './agentModelLoop.ts';
import { diagnosticError, diagnosticSnapshot } from './diagnostics.ts';
import { ArtifactValidationError } from '../src/director/artifactValidation.ts';
import { estimateModelCost } from './modelPricing.ts';
import { submitImageTask, toolUpstreamDiagnostic } from './directorToolServices.ts';
import { summarizeRunUsage } from '../src/studio/runUsage.ts';

const apiKey = 'test-secret-provider-key';
const provider = {
  id: 'fixture', label: 'Fixture', model: 'claude-haiku-4-5', baseUrl: 'https://api.anthropic.com/v1',
  protocol: 'anthropic-messages', apiKey,
};
const prompt = [{ role: 'user', content: '使用工具检查本集' }];
const sse = event => `data: ${JSON.stringify(event)}\n\n`;

test('a locked script permission error gives an assignment hint instead of a JSON parser hint', () => {
  const error = new ArtifactValidationError([{ code: 'PERMISSION_DENIED', path: [], message: '本任务没有锁定 JSONL' }]);
  const diagnostic = diagnosticError(error);
  assert.equal(diagnostic.message, '本任务没有锁定 JSONL');
  assert.match(diagnostic.hint, /派工.*权限/);
  assert.doesNotMatch(diagnostic.hint, /解析/);
});

test('stream parser errors retain reported usage, tool fragments, and redacted upstream details', async t => {
  const events = [];
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    async start(controller) {
      const send = event => controller.enqueue(new TextEncoder().encode(sse(event)));
      send({ type: 'message_start', message: { model: provider.model, usage: { input_tokens: 120, cache_read_input_tokens: 30 } } });
      send({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'inspect_stage', id: 'tool_1', input: {} } });
      await delay(215);
      send({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"app":"qq"' } });
      send({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'must-hide-signature' } });
      send({ type: 'content_block_stop', index: 0 });
      controller.close();
    },
  }), { headers: { 'content-type': 'text/event-stream', 'request-id': 'req_claude_1' } }));
  await assert.rejects(streamReply(provider, prompt, new AbortController().signal, {
    id: 'reply', member: 'director', step: 0, idleSeconds: 3, emit: event => events.push(event),
  }), /不完整的工具参数.*req_claude_1/);
  const diagnostic = events.findLast(event => event.type === 'model-request').diagnostic;
  assert.equal(diagnostic.status, 'failed');
  assert.equal(diagnostic.httpStatus, 200);
  assert.equal(diagnostic.usage.reportedInputTokens, 150);
  assert.equal(diagnostic.usage.cachedInputTokens, 30);
  assert.equal(diagnostic.usage.cost.status, 'estimated');
  assert.ok(diagnostic.usage.counts.output > 0);
  assert.match(diagnostic.response.text, /partial_json/);
  assert.match(diagnostic.error.cause, /inspect_stage.*tool_1/);
  assert.match(diagnostic.request.text, /使用工具检查本集/);
  assert.doesNotMatch(JSON.stringify(diagnostic), /test-secret-provider-key|must-hide-signature/);
});

test('HTTP retries remain visible and a rejected attempt has unknown cost', async t => {
  let attempts = 0;
  const events = [];
  t.mock.method(globalThis, 'fetch', async () => ++attempts === 1
    ? Response.json({ error: { message: 'gateway saturated', api_key: apiKey } }, { status: 503 })
    : Response.json({ type: 'message', model: provider.model, stop_reason: 'end_turn',
      content: [{ type: 'text', text: '完成' }], usage: { input_tokens: 40, output_tokens: 7 } }));
  await streamReply(provider, prompt, new AbortController().signal, {
    id: 'reply', member: 'director', step: 1, idleSeconds: 3, emit: event => events.push(event),
  });
  const requests = events.filter(event => event.type === 'model-request' && event.diagnostic.status !== 'running').map(event => event.diagnostic);
  assert.deepEqual(requests.map(request => request.attempt), [1, 2]);
  assert.notEqual(requests[0].id, requests[1].id);
  assert.equal(requests[0].usage.cost.status, 'unknown');
  assert.match(requests[0].response.text, /gateway saturated/);
  assert.doesNotMatch(requests[0].response.text, /test-secret-provider-key/);
  assert.equal(requests[1].usage.reportedOutputTokens, 7);
  const totals = summarizeRunUsage([{ id: 'reply', modelUsage: requests.map(request => request.usage), modelRequests: requests }]);
  assert.equal(totals.requests, 2);
  assert.equal(totals.unknownCosts, 1);
  assert.equal(totals.priced, 1);
  assert.equal(totals.estimated, 1);
  assert.equal(totals.output, 7);
  assert.ok(totals.input > 40);
});

test('APIMart submission retains the upstream error body without retrying a paid request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { code: 'unsupported_resolution', message: 'Only 1k is enabled', secret: 'echoed-secret' },
  }, { status: 422, headers: { 'x-request-id': 'req_image_1' } }));
  await assert.rejects(submitImageTask({ image: {
    baseUrl: 'https://api.apimart.ai/v1', apiKey, model: 'fixture-image', resolution: '2K',
  } }, { prompt: '图片提示词' }, new AbortController().signal, 'unique'), error => {
    const detail = toolUpstreamDiagnostic(error);
    assert.equal(detail.httpStatus, 422);
    assert.equal(detail.requestId, 'req_image_1');
    assert.match(detail.request.text, /图片提示词/);
    assert.match(detail.response.text, /unsupported_resolution/);
    assert.doesNotMatch(JSON.stringify(detail), /echoed-secret|test-secret-provider-key/);
    return true;
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test('pricing uses exact matches and accounts for cache separately', () => {
  const usage = { reportedInputTokens: 100, cachedInputTokens: 40, cacheWriteTokens: 20, reportedOutputTokens: 10, counts: {} };
  const cost = estimateModelCost(provider.model, provider.baseUrl, usage);
  assert.equal(cost.match, 'provider');
  assert.equal(cost.usd, (40 * cost.rates.input + 40 * cost.rates.cacheRead + 20 * cost.rates.cacheWrite + 10 * cost.rates.output) / 1e6);
  assert.equal(estimateModelCost(provider.model, 'https://api.apimart.ai/v1', usage).match, 'reference');
  assert.equal(estimateModelCost('claude-private-suffix', provider.baseUrl, usage).status, 'unknown');
  assert.doesNotMatch(diagnosticSnapshot('{"api_key":"arbitrary-credential","value":1}').text, /arbitrary-credential/);
});
