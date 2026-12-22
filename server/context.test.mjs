import { stageBinding } from '../src/stages/registry.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTEXT_BUCKETS, displayedContext, estimateTokens, measureContext, promptPart, sumContext, userPrompt } from '../src/director/contextProtocol.ts';
import { activeSummary, compactChat, compactionBatches, compactionPlan, contextHistory } from '../src/studio/chatContext.ts';
import { capabilitiesFor, directorMessages, projectPromptParts } from '../src/director/agentPrompts.ts';
import { readChatCompletion } from './chatCompletion.ts';
import { requestCompaction } from '../src/studio/agentClient.ts';

function sampleChat() {
  const messages = [];
  for (let i = 0; i < 15; i++) {
    messages.push({ id: `u${i}`, role: 'user', text: `第 ${i} 轮，保留我指定的开场和结尾。` });
    messages.push({ id: `a${i}`, role: 'assistant', member: 'director', text: '这一轮交付的原稿内容。'.repeat(60) });
  }
  messages[1].tools = [{ id: 'search', name: 'web_search', state: 'done', sources: [{ title: '资料', url: 'https://example.com/reference', snippet: '校核年份' }] }];
  messages[1].attachments = [{ ref: 'asset:original-file', name: '秋天的照片.jpg', type: 'image/jpeg' }];
  return { id: 'chat', projectId: 'project', episodeId: 'episode', title: '测试', members: ['writer'], updatedAt: 1, messages };
}

test('uncompressed history keeps messages older than the previous 20-message cut-off', () => {
  const chat = sampleChat();
  const history = contextHistory(chat);
  assert.equal(history.length, 30);
  assert.match(history[0].text, /第 0 轮/);
  assert.doesNotMatch(history[1].text, /校核年份/);
  assert.match(history[1].text, /asset:original-file/);
});

test('compaction changes the outgoing prefix, preserves original records, and can be repeated or restored', async () => {
  let chat = sampleChat();
  const original = structuredClone(chat.messages);
  const calls = [];
  const commit = async change => { chat = change(chat); return chat; };
  const summarize = async input => {
    calls.push(input);
    return { text: '群主确认开场和结尾；参考资料 https://example.com/reference。', modelLabel: '测试编剧模型' };
  };
  await compactChat(chat, 'model', 128_000, new AbortController().signal, () => {}, summarize, commit);
  assert.deepEqual(chat.messages, original);
  assert.equal(activeSummary(chat).coveredMessages, 28);
  assert.equal(contextHistory(chat).length, 2);
  assert.match(calls[0].transcript, /asset:original-file/);
  chat.messages = [...chat.messages, { id: 'u15', role: 'user', text: '下一轮请继续调整' }, { id: 'a15', role: 'assistant', text: '草稿完成。'.repeat(80) }];
  await compactChat(chat, 'model', 128_000, new AbortController().signal, () => {}, summarize, commit);
  assert.match(calls.at(-1).previous, /群主确认/);
  assert.match(calls.at(-1).transcript, /第 14 轮/);
  assert.doesNotMatch(calls.at(-1).transcript, /第 0 轮/);
  assert.deepEqual(chat.messages.slice(0, 30), original);
  chat.contextSummary = undefined;
  assert.equal(contextHistory(chat).length, 32);
});

test('failed, aborted, or stale compaction never commits a partial summary', async () => {
  const chat = sampleChat();
  const signal = new AbortController();
  let writes = 0;
  const commit = async change => { writes++; return change(chat); };
  await assert.rejects(compactChat(chat, 'model', 8192, signal.signal, () => {}, async () => { throw new Error('provider failure'); }, commit), /provider failure/);
  assert.equal(writes, 0);
  const abort = new AbortController();
  await assert.rejects(compactChat(chat, 'model', 8192, abort.signal, () => {}, async () => {
    abort.abort(new Error('cancelled'));
    return { text: '摘要', modelLabel: 'mock' };
  }, commit), /cancelled/);
  assert.equal(writes, 0);
  await assert.rejects(compactChat(chat, 'model', 8192, signal.signal, () => {}, async () => ({ text: '摘要', modelLabel: 'mock' }), async change => {
    const changed = structuredClone(chat);
    changed.messages[4].text = '已在另一窗口改动';
    return change(changed);
  }), /聊天记录发生变化/);
  assert.equal(chat.contextSummary, undefined);
});

test('approvals in compressed history continue to expose their latest status', async () => {
  let chat = sampleChat();
  chat.messages[1].proposal = { summary: '开场修改', status: 'pending' };
  await compactChat(chat, 'model', 128000, new AbortController().signal, () => {}, async () => ({ text: '开场待审阅', modelLabel: 'mock' }), async change => { chat = change(chat); return chat; });
  chat.messages[1].proposal.status = 'applied';
  assert.match(contextHistory(chat)[0].text, /开场修改（applied）/);
  assert.doesNotMatch(contextHistory(chat)[0].text, /这一轮交付的原稿内容/);
});

test('large historical messages are split into complete, bounded compaction batches', () => {
  const entries = [{ id: 'large', text: '旧消息'.repeat(40_000) }];
  const batches = compactionBatches(entries, 10000);
  assert.ok(batches.length > 1);
  assert.ok(batches.every(batch => batch.length <= 10000));
  assert.equal(batches.join(''), '[消息 large]\n' + entries[0].text + '\n\n');
});

test('director sees only explicitly selected pictures on vision tiers, and text context stays free of image bytes', () => {
  const attached = [
    {ref:'asset:one',name:'立绘.webp',type:'image/webp',image:'data:image/jpeg;base64,QUJDRA=='},
    {ref:'asset:sound',name:'录音.wav',type:'audio/wav'},
    {ref:'asset:two',name:'附件.png',type:'image/png',image:'data:image/jpeg;base64,RUZHSA=='},
  ];
  const input = {stageBinding:stageBinding('win7'),profileId:'tier-3',title:'项目',script:'',assets:attached,
    assetCatalog:[{ref:'asset:other',name:'旧图片',type:'image/jpeg'}],
    messages:[{role:'user',text:'@立绘.webp 对比一下这两张图片。'}],team:{members:[],mentions:[],roles:{}}};
  const access = capabilitiesFor('director', input);
  const current = {assets:attached,members:[],manuscripts:[],deliveries:[],catalogSize:4};
  const plain = directorMessages(input,access,current);
  assert.equal(typeof plain.at(-1).content,'string');
  assert.doesNotMatch(JSON.stringify(plain),/data:image/);
  const visual = directorMessages(input,access,{...current,vision:true});
  const prompt = visual.at(-1);
  assert.equal(prompt.role,'user');
  assert.match(prompt.content[0].text,/立绘\.webp.*附件\.png/);
  assert.deepEqual(prompt.content.slice(1).map(p=>p.image_url.url),[attached[0].image,attached[2].image]);
  assert.doesNotMatch(JSON.stringify([visual.slice(0,-1),prompt.contextParts,prompt.content[0]]),/data:image|QUJDRA==|RUZHSA==/);
  const noPictures = {...prompt,content:prompt.content[0].text};
  assert.equal(measureContext([prompt]).project-measureContext([noPictures]).project,2400);
  const next = directorMessages({...input,assets:[]},access,{...current,assets:[],vision:true});
  assert.equal(typeof next.at(-1).content,'string');
});

test('the shared prompt measures only payload actually sent and includes the historical summary for the director', () => {
  const input = { stageBinding: stageBinding('win7'), profileId: 'm', title: '秋天', script: 'not sent automatically', assets: [], messages: [{ role: 'user', text: '写下一场' }],
    contextSummary: '先前确认的故事背景', team: { members: ['writer'], mentions: [], roles: {} } };
  const access = capabilitiesFor('director', input);
  const messages = directorMessages(input, access);
  const counts = measureContext(messages, access.tools);
  assert.ok(counts.system > 0 && counts.tools > 0 && counts.summary > 0 && counts.project > 0);
  assert.match(messages.at(-1).content, /先前确认的故事背景/);
  assert.ok(projectPromptParts(input).some(part => part.bucket === 'summary' && part.text.includes(input.contextSummary)));
  assert.ok(estimateTokens('一二三四五六七八九十') > estimateTokens('abcdefghij'));
  const withImage = measureContext([{ ...userPrompt([promptPart('request', '看图片')]), content: [{ type: 'text', text: '看图片' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + 'A'.repeat(300000) } }] }]);
  assert.ok(sumContext(withImage) < 3000);
});

test('usage-only final SSE frame provides real counts without being considered a new reply', async () => {
  const response = new Response([
    { model: 'upstream-model', choices: [{ index: 0, delta: { content: '好' }, finish_reason: 'stop' }] },
    { choices: [], usage: { prompt_tokens: 4321, completion_tokens: 19, total_tokens: 4340 } },
  ].map(chunk => 'data: ' + JSON.stringify(chunk) + '\n\n').join('') + 'data: [DONE]\n\n',
  { headers: { 'Content-Type': 'text/event-stream' } });
  const reply = await readChatCompletion(response, () => {});
  assert.equal(reply.model, 'upstream-model');
  assert.deepEqual(reply.usage, { inputTokens: 4321, outputTokens: 19 });
  const shown = displayedContext({ counts: { system: 10, history: 22, tools: 3 }, reportedInputTokens: 4321, reportedOutputTokens: 19 });
  assert.equal(sumContext(shown), 4340);
  assert.ok(CONTEXT_BUCKETS.every(key => (shown[key] ?? 0) >= 0));
});

test('the browser accepts a streamed summary only after the complete reply', async t => {
  const result = { text: '摘要', modelLabel: 'mock' };
  const response = events => new Response(events.map(event => JSON.stringify(event) + '\n').join(''), {
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
  let events = [{ type: 'context-summary', id: 'summary', result }];
  t.mock.method(globalThis, 'fetch', async () => response(events));
  await assert.rejects(requestCompaction({ profileId: 'model', transcript: '历史' }, AbortSignal.timeout(500)), /模型连接中断/);
  events = [...events, { type: 'done' }];
  assert.deepEqual(await requestCompaction({ profileId: 'model', transcript: '历史' }, AbortSignal.timeout(500)), result);
});
