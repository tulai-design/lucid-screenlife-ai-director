import assert from 'node:assert/strict';
import test from 'node:test';
import { citationId, normalizeSourceUrl, registerCitation } from '../src/director/citations.ts';
import { modelReasoning, reasoningParameters, supportedEffort } from '../src/director/modelReasoning.ts';
import { readChatCompletion } from './chatCompletion.ts';
import { buildModelRequest } from './modelRequest.ts';
import { readNativeCompletion } from './nativeModelStream.ts';

const tools = [{ type: 'function', function: { name: 'web_search', description: 'Search', parameters: { type: 'object', properties: { query: { type: 'string' } } } } }];
const history = [{ role: 'system', content: '规则' }, { role: 'user', content: '查资料' }];
const profile = (baseUrl, model, reasoningEffort, protocol) => ({ baseUrl, model, reasoningEffort, protocol, apiKey: 'test-key' });
const stream = frames => new Response(frames.map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join(''), {
  headers: { 'Content-Type': 'text/event-stream' },
});

test('nine distinct stage queries survive a single reply and retain their ordered tool results', async () => {
  const ops = ['camera.fit', 'camera.cut', 'camera.creep', 'camera.follow', 'os.desktop.addFile', 'qq.friends', 'qq.login', 'os.config', 'camera.fade'];
  const calls = ops.map((op, index) => ({ id: `call_${index}`, type: 'function', function: { name: 'inspect_stage', arguments: JSON.stringify({ op }) } }));
  const claude = await readNativeCompletion(stream([
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: 'fixture' } },
    { type: 'content_block_stop', index: 0 },
    ...calls.flatMap(({ id, function: fn }, i) => [
      { type: 'content_block_start', index: i + 1, content_block: { type: 'tool_use', id, name: fn.name, input: {} } },
      { type: 'content_block_delta', index: i + 1, delta: { type: 'input_json_delta', partial_json: fn.arguments } },
      { type: 'content_block_stop', index: i + 1 },
    ]),
    { type: 'message_delta', delta: { stop_reason: 'tool_use' } }, { type: 'message_stop' },
  ]), 'anthropic-messages', () => {});
  assert.deepEqual(claude.toolCalls, calls);
  const next = buildModelRequest(profile('https://api.anthropic.com/v1', 'claude', 'medium', 'anthropic-messages'), [...history,
    { role: 'assistant', content: null, tool_calls: claude.toolCalls, ...claude.continuation },
    ...calls.map(call => ({ role: 'tool', tool_call_id: call.id, content: '{}' })),
  ]);
  assert.deepEqual(next.body.messages.at(-1).content.map(block => block.tool_use_id), calls.map(call => call.id));
  const chat = await readChatCompletion(stream(calls.map((call, index) => ({ choices: [{ delta: { tool_calls: [{ ...call, index }] }, finish_reason: index === 8 ? 'tool_calls' : null }] }))), () => {});
  assert.deepEqual(chat.toolCalls, calls);
});

test('duplicate call IDs still reject the whole reply before tool execution', async () => {
  const content = ['camera.cut', 'camera.fade'].map(op => ({ type: 'tool_use', name: 'inspect_stage', id: 'same', input: { op } }));
  await assert.rejects(readNativeCompletion(stream([{ type: 'message', content }]), 'anthropic-messages', () => {}), /重复的调用 ID/);
  const tool_calls = content.map(({ name, id, input }, index) => ({ id, index, function: { name, arguments: JSON.stringify(input) } }));
  await assert.rejects(readChatCompletion(stream([{ choices: [{ delta: { tool_calls }, finish_reason: 'tool_calls' }] }]), () => {}), /重复的调用 ID/);
});

test('only documented reasoning values are exposed, including GPT models that require Responses for tools', () => {
  const gpt = profile('https://api.openai.com/v1', 'gpt-6.2-sol', 'high');
  assert.equal(modelReasoning(gpt).efforts.includes('none'), false);
  assert.deepEqual(reasoningParameters(gpt, 'high', true).parameters.reasoning, { effort: 'high', summary: 'auto' });
  assert.equal(buildModelRequest(gpt, history, tools).url, 'https://api.openai.com/v1/responses');
  const luna = profile('https://aihubmix.com/v1', 'gpt-6-luna');
  assert.equal(buildModelRequest(luna, history, tools).url, 'https://aihubmix.com/v1/chat/completions');
  assert.equal(buildModelRequest(luna, history, tools).body.reasoning_effort, 'none');
  assert.equal(buildModelRequest({ ...luna, reasoningEffort: 'medium' }, history, tools).protocol, 'openai-responses');
  assert.equal(buildModelRequest({ ...luna, model: 'gpt-6-sol', reasoningEffort: 'high' }, history, tools).protocol, 'openai-responses');
  const mini = profile('https://api.openai.com/v1', 'gpt-5-mini-2025-08-07', 'minimal');
  assert.equal(buildModelRequest(mini, history, tools).body.reasoning_effort, 'minimal');
  const unknown = profile('https://example.com/v1', 'gpt-unknown', 'high');
  assert.equal(supportedEffort(unknown, 'high'), undefined);
  assert.equal(Object.hasOwn(buildModelRequest(unknown, history, tools).body, 'reasoning_effort'), false);
});

test('Claude routes through native Messages and keeps adaptive, manual and always-on modes distinct', () => {
  const opus = buildModelRequest(profile('https://aihubmix.com/v1', 'claude-opus-4-7', 'xhigh'), history, tools);
  assert.equal(opus.url, 'https://aihubmix.com/v1/messages');
  assert.equal(opus.headers['x-api-key'], 'test-key');
  assert.equal(opus.headers['anthropic-version'], '2023-06-01');
  assert.deepEqual(opus.body.thinking, { type: 'adaptive', display: 'summarized' });
  assert.deepEqual(opus.body.output_config, { effort: 'xhigh' });
  assert.equal(opus.body.system, '规则');
  assert.deepEqual(opus.body.tool_choice, { type: 'auto' });
  const legacy = buildModelRequest(profile('https://api.apimart.ai/v1', 'claude-sonnet-4-5-20250929', 'medium'), history, tools);
  const haiku = buildModelRequest(profile('https://api.apimart.ai/v1', 'claude-haiku-5-5'), history, tools);
  assert.equal(haiku.url, 'https://api.apimart.ai/v1/messages');
  assert.equal(haiku.headers['anthropic-version'], '2023-06-01');
  assert.equal(legacy.body.thinking.budget_tokens, 8192);
  assert.ok(legacy.body.max_tokens > legacy.body.thinking.budget_tokens);
  assert.equal(Object.hasOwn(legacy.body, 'output_config'), false);
  const required = profile('https://api.anthropic.com/v1', 'claude-sonnet-5-5', 'none');
  assert.equal(supportedEffort(required, 'none'), undefined);
  assert.equal(buildModelRequest(required, history, tools).body.thinking.type, 'adaptive');
  const compatible = buildModelRequest(profile('https://aihubmix.com/v1', 'claude-sonnet-4-6', 'low', 'chat-completions'), history, tools);
  assert.equal(compatible.body.reasoning_effort, 'low');
  assert.equal(Object.hasOwn(compatible.body, 'thinking'), false);
});

test('Gemini uses levels or budgets without adding duplicate effort fields, and DeepSeek uses native supported values', () => {
  const pro = profile('https://generativelanguage.googleapis.com/v1beta', 'gemini-3-pro-preview', 'high');
  assert.deepEqual(modelReasoning(pro).efforts, ['low', 'high']);
  assert.equal(supportedEffort(pro, 'medium'), undefined);
  const gemini = buildModelRequest(pro, history, tools);
  assert.equal(gemini.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-preview:streamGenerateContent?alt=sse');
  assert.equal(gemini.headers['x-goog-api-key'], 'test-key');
  assert.deepEqual(gemini.body.generationConfig.thinkingConfig, { includeThoughts: true, thinkingLevel: 'HIGH' });
  assert.ok(gemini.body.tools[0].functionDeclarations[0].parametersJsonSchema);
  const redirected = profile('https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-flash', 'high');
  assert.equal(modelReasoning(redirected).efforts.includes('none'), false);
  assert.deepEqual(buildModelRequest(redirected, history, tools).body.generationConfig.thinkingConfig, { includeThoughts: true, thinkingLevel: 'HIGH' });
  const flash = buildModelRequest(profile('https://api.inferera.com/v1', 'gemini-2.5-flash', 'none'), history, tools);
  assert.match(flash.url, /api\.inferera\.com\/gemini\/v1beta\/models\//);
  assert.deepEqual(flash.body.generationConfig.thinkingConfig, { includeThoughts: false, thinkingBudget: 0 });
  const lite = buildModelRequest(profile('https://api.apib.ai/v1', 'gemini-2.5-flash-lite', 'high'), history, tools);
  assert.equal(lite.body.generationConfig.thinkingConfig.thinkingBudget, 24576);
  assert.match(lite.url, /api\.apib\.ai\/v1beta\/models\//);
  assert.equal(lite.headers.Authorization, 'Bearer test-key');
  assert.equal(buildModelRequest({ ...pro, protocol: 'chat-completions' }, history, tools).url,
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  const deepseek = profile('https://api.deepseek.com', 'deepseek-v4-pro', 'max');
  assert.deepEqual(modelReasoning(deepseek).efforts, ['none', 'low', 'high', 'max']);
  assert.deepEqual(modelReasoning(profile('https://aihubmix.com/v1', 'deepseek-v4.1-flash-1017')).efforts, ['none', 'low', 'high', 'max']);
  assert.deepEqual(modelReasoning(profile('https://aihubmix.com/v1', 'deepseek-v4-pro-0813')).efforts, ['none', 'low', 'high', 'max']);
  assert.equal(buildModelRequest(deepseek, history, tools).body.reasoning_effort, 'max');
  assert.deepEqual(buildModelRequest({ ...deepseek, reasoningEffort: 'none' }, history, tools).body.thinking, { type: 'disabled' });
});

test('Responses tool continuation replays encrypted items in order without storing private messages upstream', async () => {
  const reasoning = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'opaque-test' };
  const call = { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'web_search', arguments: '{"query":"资料"}', status: 'completed' };
  const shown = [];
  const reply = await readNativeCompletion(stream([
    { type: 'response.reasoning_summary_text.delta', delta: '正在判断' },
    { type: 'response.output_item.done', output_index: 1, item: call },
    { type: 'response.completed', response: { output: [reasoning, call], usage: { input_tokens: 100, output_tokens: 23 } } },
  ]), 'openai-responses', (kind, text) => shown.push([kind, text]));
  assert.deepEqual(shown, [['reasoning', '正在判断']]);
  assert.deepEqual(reply.usage, { inputTokens: 100, outputTokens: 23 });
  const request = buildModelRequest(profile('https://api.openai.com/v1', 'gpt-6.2-sol', 'high'), [...history,
    { role: 'assistant', content: null, tool_calls: reply.toolCalls, ...reply.continuation },
    { role: 'tool', tool_call_id: 'call_1', content: '{"result":"有"}' },
  ], tools);
  assert.equal(request.body.store, false);
  assert.deepEqual(request.body.input.slice(-3), [reasoning, call, { type: 'function_call_output', call_id: 'call_1', output: '{"result":"有"}' }]);
  assert.equal(request.body.tools[0].strict, false);
});

test('Claude keeps opaque thinking blocks and sends adjacent tool results together', async () => {
  const records = await readNativeCompletion(stream([
    { type: 'message_start', message: { model: 'claude-sonnet-4-6', usage: { input_tokens: 12, cache_read_input_tokens: 5, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '思考' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'keep-this' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'redacted_thinking', data: 'also-keep-this' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'tool_1', name: 'web_search', input: {} } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"query":' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '"资料"}' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '' } },
    { type: 'content_block_stop', index: 2 },
    { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 18 } },
    { type: 'message_stop' },
  ]), 'anthropic-messages', () => {});
  assert.equal(records.usage.inputTokens, 17);
  const followUp = buildModelRequest(profile('https://api.anthropic.com/v1', 'claude-sonnet-4-6', 'medium'), [...history,
    { role: 'assistant', content: null, tool_calls: records.toolCalls, ...records.continuation },
    { role: 'tool', tool_call_id: 'tool_1', content: '{}' },
  ], tools);
  assert.deepEqual(followUp.body.messages.at(-2).content, [
    { type: 'thinking', thinking: '思考', signature: 'keep-this' },
    { type: 'redacted_thinking', data: 'also-keep-this' },
    { type: 'tool_use', id: 'tool_1', name: 'web_search', input: { query: '资料' } },
  ]);
  assert.equal(followUp.body.messages.at(-1).content[0].tool_use_id, 'tool_1');
});

test('Claude accepts empty JSON deltas for parallel tools with no arguments', async () => {
  const calls = ['read_script', 'list_assets'].map((name, index) => ({ type: 'tool_use', id: `tool_${index}`, name, input: {} }));
  const reply = await readNativeCompletion(stream([
    { type: 'message_start', message: { model: 'claude-haiku-5-5', content: [], usage: { input_tokens: 50, output_tokens: 0 } } },
    ...calls.flatMap((call, index) => [
      { type: 'content_block_start', index, content_block: call },
      { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: '' } },
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } },
    { type: 'message_stop' },
  ]), 'anthropic-messages', () => {});
  assert.equal(reply.finishReason, 'tool_use');
  assert.equal(reply.usage.outputTokens, 20);
  assert.deepEqual(reply.toolCalls.map(({ function: call }) => call), [
    { name: 'read_script', arguments: '{}' },
    { name: 'list_assets', arguments: '{}' },
  ]);
  assert.deepEqual(reply.continuation.nativeItems, calls);
});

test('Gemini keeps parallel function-call signatures attached and orders corresponding results', async () => {
  const first = { functionCall: { name: 'web_search', args: { query: '资料' } }, thoughtSignature: 'signature-a' };
  const second = { functionCall: { name: 'inspect_stage', args: { app: 'qq' } } };
  const reply = await readNativeCompletion(stream([
    { candidates: [{ content: { parts: [first, second] } }] },
    { candidates: [{ finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, thoughtsTokenCount: 8 } },
  ]), 'gemini-native', () => {});
  assert.equal(reply.usage.outputTokens, 10);
  const followUp = buildModelRequest(profile('https://api.apimart.ai/v1', 'gemini-3.1-pro-preview', 'low'), [...history,
    { role: 'assistant', content: null, tool_calls: reply.toolCalls, ...reply.continuation },
    ...reply.toolCalls.map(call => ({ role: 'tool', tool_call_id: call.id, content: '{"valid":true}' })),
  ], tools);
  assert.deepEqual(followUp.body.contents.at(-2).parts, [first, second]);
  assert.deepEqual(followUp.body.contents.at(-1).parts.map(part => part.functionResponse.name), ['web_search', 'inspect_stage']);
});

test('compatible Gemini tool signatures and DeepSeek reasoning are replayed unchanged', async () => {
  const fields = { reasoning_content: 'reasoning', tool_calls: [{ index: 0, id: 'identifier', type: 'function', function: { name: 'web_search', arguments: '{}' }, extra_content: { google: { thought_signature: 'opaque' } } }] };
  const reply = await readChatCompletion(stream([{ choices: [{ delta: fields, finish_reason: 'tool_calls' }] }]), () => {});
  assert.equal(reply.continuation.reasoning_content, 'reasoning');
  assert.equal(reply.toolCalls[0].extra_content.google.thought_signature, 'opaque');
});

test('citation identifiers only resolve to recorded sources and stay stable when search results repeat', () => {
  const sources = new Map();
  const first = registerCitation(sources, { url: 'https://example.com', title: '甲', snippet: '保留原摘要' });
  const same = registerCitation(sources, { url: 'https://example.com/', title: '甲', snippet: '' });
  const second = registerCitation(sources, { url: 'https://example.net/item', title: '乙' });
  assert.equal(first.citationId, '1');
  assert.equal(same.citationId, '1');
  assert.equal(same.snippet, '保留原摘要');
  assert.equal(second.citationId, '2');
  assert.equal(citationId('#source-2'), '2');
  assert.equal(citationId('https://example.com/#source-2'), undefined);
  assert.equal(normalizeSourceUrl('https://user:pass@example.com'), undefined);
  assert.equal(registerCitation(sources, { url: 'javascript:alert(1)', title: '无效' }), undefined);
});
