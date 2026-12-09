import assert from 'node:assert/strict';
import test from 'node:test';
import { ChatCompletionError, readChatCompletion } from './chatCompletion.ts';

function stream(chunks, finish = true) {
  const frames = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`);
  if (finish) frames.push('data: [DONE]\n\n');
  return new Response(frames.join(''), { headers: { 'Content-Type': 'text/event-stream' } });
}

const choice = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] });

test('AIHubMix object reasoning is displayed and replayed as an object', async () => {
  const thoughts = [];
  const reply = await readChatCompletion(stream([
    choice({ reasoning_details: { type: 'thinking', thinking: 'one ', signature: 'first' } }),
    choice({ reasoning_details: { type: 'thinking', thinking: 'two', signature: '-last' } }),
    choice({ tool_calls: [{ index: 0, id: 'tool_1', function: { name: 'inspect_stage', arguments: '{"app":' } }] }),
    choice({ tool_calls: [{ index: 0, function: { arguments: '"qq"}' } }] }, 'tool_calls'),
  ]), (kind, text) => { if (kind === 'reasoning') thoughts.push(text); });
  assert.equal(thoughts.join(''), 'one two');
  assert.deepEqual({ ...reply.continuation.reasoning_details }, { type: 'thinking', thinking: 'one two', signature: 'first-last' });
  assert.deepEqual(reply.toolCalls[0], { id: 'tool_1', type: 'function', function: { name: 'inspect_stage', arguments: '{"app":"qq"}' } });
});

test('array reasoning stays compatible with tool calls and with streamed text', async () => {
  const shown = [];
  const reply = await readChatCompletion(stream([
    choice({ reasoning_details: [{ index: 0, type: 'reasoning.text', text: 'think' }] }),
    choice({ reasoning_details: [{ index: 0, type: 'reasoning.text', text: 'ing' }] }),
    choice({ content: 'ready' }, 'stop'),
  ]), (kind, text) => shown.push([kind, text]));
  assert.deepEqual(shown, [['reasoning', 'think'], ['reasoning', 'ing'], ['text', 'ready']]);
  assert.ok(Array.isArray(reply.continuation.reasoning_details));
  assert.equal(reply.continuation.reasoning_details[0].text, 'thinking');
});

test('only model output and tool-call progress refresh the idle timeout', async () => {
  let progress = 0;
  const writer = [
    ': provider keepalive\n\n',
    ...[
      choice({ role: 'assistant', content: '' }),
      { choices: [], usage: { total_tokens: 5 } },
      choice({ reasoning_details: [{ index: 0, type: 'reasoning.encrypted', data: 'opaque' }] }),
      choice({ reasoning_content: 'thinking' }),
      choice({ tool_calls: [{ index: 0, id: 'call_1', function: { name: 'test_scene', arguments: '{' } }] }),
      choice({ tool_calls: [{ index: 0, id: 'call_1' }] }),
      choice({ tool_calls: [{ index: 0, function: { arguments: '}' } }] }),
      choice({ content: 'paragraph' }),
      choice({}, 'stop'),
    ].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`),
    'data: [DONE]\n\n',
  ].join('');
  const response = new Response(writer, { headers: { 'Content-Type': 'text/event-stream' } });
  await readChatCompletion(response, () => {}, () => { progress++; });
  assert.equal(progress, 5);
});

test('only an empty interrupted stream is eligible for an automatic retry', async () => {
  for (const [chunks, retryable] of [[[], true], [[choice({ content: 'partial' })], false]]) {
    await assert.rejects(
      readChatCompletion(stream(chunks, false), () => {}),
      error => error instanceof ChatCompletionError && error.kind === 'stream' && error.retryable === retryable,
    );
  }
});

test('malformed SSE identifies a format error', async () => {
  const response = new Response('data: {broken\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  await assert.rejects(readChatCompletion(response, () => {}), error => error instanceof ChatCompletionError && error.kind === 'format');
});
