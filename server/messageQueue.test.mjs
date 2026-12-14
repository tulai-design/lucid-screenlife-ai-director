import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_QUEUE, beginQueuedMessage, canPassCheckpoint, finishQueuedMessage, interruptedRoundId, nextQueuedMessage,
  prioritizeQueuedMessage, putQueuedMessage, removeQueuedMessage, reorderQueuedMessages, waitingForVisual,
} from '../src/studio/messageQueue.ts';

const episode = { id: 'ep-1', revision: 2, script: 'before', selectedManuscriptId: 'draft-1' };
const entry = id => ({ id, version: 0, text: id, model: 'director', files: [], sources: [] });
const chat = (messageQueue, messages = []) => ({ messageQueue, messages });

test('the queue preserves message settings, references and an attachment across a structured clone', async () => {
  const file = new File(['test image'], 'still.png', { type: 'image/png' });
  const first = { ...entry('first'), files: [file], reasoningEffort: 'high', sources: [{ id: 'resource-a', label: '参考', kind: 'web' }] };
  const second = entry('second');
  const stored = structuredClone(putQueuedMessage(putQueuedMessage(EMPTY_QUEUE, first, false), second, false));
  const next = nextQueuedMessage(chat(stored), episode);
  assert.equal(next.id, 'first');
  assert.equal(next.model, 'director');
  assert.equal(next.reasoningEffort, 'high');
  assert.deepEqual(next.sources, first.sources);
  assert.equal(next.files[0].name, 'still.png');
  assert.equal(await next.files[0].text(), 'test image');
  const sending = beginQueuedMessage(chat(stored), episode, next);
  assert.equal(nextQueuedMessage(chat(sending), episode), undefined);
  assert.deepEqual(nextQueuedMessage(chat(finishQueuedMessage(sending, first.id)), episode), second);
});

test('the selected priority entry follows an explicit stop and leaves the existing queue in order', () => {
  const pending = { items: [entry('first'), entry('second'), entry('third')], activeId: 'running' };
  const prioritized = prioritizeQueuedMessage(pending, 'second');
  assert.equal(nextQueuedMessage(chat(prioritized), episode), undefined);
  const afterStop = finishQueuedMessage(prioritized, 'running', 'stopped');
  assert.deepEqual(afterStop.items.map(item => item.id), ['second', 'first', 'third']);
  assert.equal(nextQueuedMessage(chat(afterStop), episode)?.id, 'second');
  const sending = beginQueuedMessage(chat(afterStop), episode, prioritized.items[0]);
  assert.equal(sending.immediateId, undefined);
  assert.deepEqual(sending.items.map(item => item.id), ['first', 'third']);
});

test('a matching approval holds the automatic queue while stale approvals permit sending', () => {
  const proposal = { status: 'pending', episodeId: episode.id, before: episode.script, baseRevision: episode.revision, manuscriptId: episode.selectedManuscriptId };
  const approvals = [
    { proposal },
    { manuscriptProposal: { status: 'pending', episodeId: episode.id, previousId: 'draft-1', resourceId: 'draft-2' } },
    { videoExport: { status: 'approval', revision: episode.revision } },
  ];
  const first = entry('first');
  for (const approval of approvals) {
    const pending = putQueuedMessage(EMPTY_QUEUE, first, false);
    assert.equal(nextQueuedMessage(chat(pending, [approval]), episode), undefined);
    assert.equal(nextQueuedMessage(chat(prioritizeQueuedMessage(pending, first.id), [approval]), episode), first);
  }
  assert.equal(nextQueuedMessage(chat({ items: [first] }, [{ proposal }]), { ...episode, revision: 3 }), first);
});

test('a dispatch prepared before editing or reordering cannot consume an entry', () => {
  const first = entry('first');
  const second = entry('second');
  const added = entry('recently added');
  const pending = { items: [first, { ...second, version: 1, text: 'edited' }, added] };
  const reordered = reorderQueuedMessages(pending, ['deleted', 'second', 'first', 'first']);
  assert.deepEqual(reordered.items.map(item => item.id), ['second', 'first', 'recently added']);
  assert.equal(beginQueuedMessage(chat(reordered), episode, first), undefined);
  assert.equal(beginQueuedMessage(chat(reordered), episode, second), undefined);
  assert.equal(beginQueuedMessage(chat(reordered), episode, reordered.items[0])?.activeId, 'second');
});

test('recovering an interrupted round keeps later messages and ordinary stop leaves a resumable queue', () => {
  const running = entry('running');
  const pending = entry('pending');
  const state = { items: [pending], activeId: running.id };
  const messages = [{ role: 'user', roundId: running.id }, { role: 'assistant', roundId: running.id, replyStatus: 'streaming' }];
  assert.equal(interruptedRoundId(chat(state, messages)), running.id);
  const stopped = finishQueuedMessage(state, running.id, 'interrupted');
  assert.equal(stopped.activeId, undefined);
  assert.equal(stopped.paused, 'interrupted');
  assert.equal(nextQueuedMessage(chat(stopped), episode), undefined);
  assert.equal(nextQueuedMessage(chat({ ...stopped, paused: undefined }), episode), pending);
  assert.equal(removeQueuedMessage(stopped, pending.id).paused, undefined);
});

test('visual review only gates dependent artifacts, including after rejection', () => {
  const first = entry('聊聊开场');
  for (const status of ['pending', 'rejected']) {
    const state = { ...chat({ items: [first] }), visualApprovals: [{ status }] };
    assert.equal(nextQueuedMessage(state, episode), first);
    assert.equal(beginQueuedMessage(state, episode, first)?.activeId, first.id);
    state.messages.push({ videoExport: { status: 'approval', revision: episode.revision } });
    assert.equal(nextQueuedMessage(state, episode), undefined);
  }
});


test('approving a saved draft continues past its own failed turn without skipping another review or running job', () => {
  const draft = { ...entry('continue'), manuscriptDecision: { action: 'cut' } };
  const queue = putQueuedMessage(EMPTY_QUEUE, draft, true);
  const saved = { roundId: 'writing', manuscriptProposal: { status: 'applied', continuation: { id: draft.id } } };
  const room = { ...chat(queue, [saved]), id: 'room' };
  const failure = { id: 'writing', chatId: room.id, status: 'failed' };
  assert.equal(canPassCheckpoint(room, failure), true);
  for (const change of [{ status: 'running' }, { status: 'paused' }, { id: 'another' }, { chatId: 'other' }]) {
    assert.equal(canPassCheckpoint(room, { ...failure, ...change }), false);
  }
  assert.equal(nextQueuedMessage(room, episode), draft);
  assert.equal(nextQueuedMessage(chat(queue, [saved, { videoExport: { status: 'approval', revision: 2 } }]), episode), undefined);
});

const image = { action: 'visual_asset', id: 'choice', runId: 'art', chatId: 'chat', projectId: 'project', episodeId: episode.id,
  beats: [{ sceneId: '01', beatId: '02' }], target: { id: 'asset:photo', episodeId: null, projectId: 'project', revision: 1, contentHash: 'hash' }, status: 'pending' };
function visualRoom(queue, approval = image) {
  return { ...chat(queue), projectId: image.projectId, episodeId: image.episodeId, id: image.chatId, visualApprovals: [approval] };
}

test('only production that needs the pending image waits, then the original queued request runs exactly once', () => {
  for (const text of ['如果刚才那张双人主图已经入库，就用它做全场主画面，别再生图。请脚本交可播放的粗剪。',
    '采用新图继续', '请用这张图更新粗剪', '请按定稿开拍', '请生成本集剧本', '请采用此图']) {
    const message = entry(text);
    const queue = putQueuedMessage(EMPTY_QUEUE, message, false);
    const room = visualRoom(queue);
    assert.equal(waitingForVisual(room)?.id, image.id, text);
    assert.equal(nextQueuedMessage(room, episode), undefined);
    assert.equal(beginQueuedMessage(visualRoom(prioritizeQueuedMessage(queue, message.id)), episode, message), undefined);
    const approved = visualRoom(queue, { ...image, status: 'approved' });
    assert.equal(nextQueuedMessage(approved, episode), message);
    const running = beginQueuedMessage(approved, episode, message);
    assert.equal(running.activeId, message.id);
    assert.equal(nextQueuedMessage(visualRoom(running), episode), undefined);
  }
  for (const text of ['只讨论粗剪', '为什么要采用此图？', '不要做粗剪，先给我配音', '不用这张图，先做一版粗剪',
    '请导出本集 WAV，不改稿', '请按 asset:other 更新粗剪', '请检查剧本', '请让美术重做这张图片']) {
    const message = entry(text);
    assert.equal(nextQueuedMessage(visualRoom({ items: [message] }), episode), message, text);
  }
  for (const change of [{ status: 'superseded' }, { chatId: 'another' }, { episodeId: 'other' }, { beats: [] }]) {
    const message = entry('请直接开拍');
    assert.equal(nextQueuedMessage(visualRoom({ items: [message] }, { ...image, ...change }), episode), message);
  }
});

test('visual continuation resolves only its failed turn or a trial blocked by this exact approval', () => {
  const approved = { ...image, status: 'approved', decidedBy: 'owner', continuationId: 'continue' };
  const cut = { ...entry(approved.continuationId), visualDecision: { approvalId: image.id, action: 'cut', target: image.target } };
  const queue = putQueuedMessage({ items: [entry('later')], paused: 'interrupted' }, cut, true);
  const room = visualRoom(queue, approved);
  const failure = { id: 'art', chatId: room.id, status: 'failed' };
  assert.equal(nextQueuedMessage(room, episode), cut);
  assert.equal(canPassCheckpoint(room, failure), true);
  const another = { ...failure, id: 'cut' };
  assert.equal(canPassCheckpoint(room, another), false);
  room.messages.push({ roundId: 'cut', tools: [{ name: 'test_scene', stageCheck: { status: 'unavailable', issues: [{ target: 'visualApprovals.choice' }] } }] });
  assert.equal(canPassCheckpoint(room, another), true);
  for (const change of [{ status: 'running' }, { status: 'paused' }, { chatId: 'elsewhere' }]) {
    assert.equal(canPassCheckpoint(room, { ...another, ...change }), false);
  }
  for (const change of [{ continuationId: 'stale' }, { decidedBy: null }, { target: { ...image.target, revision: 2 } }]) {
    assert.equal(canPassCheckpoint(visualRoom(queue, { ...approved, ...change }), failure), false);
  }
  room.messages[0].tools.push({ name: 'test_scene', stageCheck: { status: 'unavailable', issues: [{ target: 'visualApprovals.other' }] } });
  assert.equal(canPassCheckpoint(room, another), false);
  room.messages.push({ videoExport: { status: 'approval', revision: episode.revision } });
  assert.equal(nextQueuedMessage(room, episode), undefined);
  assert.deepEqual(queue.items.map(item => item.id), ['continue', 'later']);
});
