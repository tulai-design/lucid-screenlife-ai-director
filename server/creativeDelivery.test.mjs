import { stageBinding } from '../src/stages/registry.ts';
import { agentStageFor } from '../src/stages/agents.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveArtifactRead } from './artifactAccess.ts';
import { inspectStage } from './stageCatalog.ts';
import { SubmissionProgress, TrialProgress } from './trialProgress.ts';
import { creativeMode, wantsProse } from '../src/director/creationIntent.ts';
import { capabilitiesFor, cutReviewMessages, directorMessages, memberSystemPrompt } from '../src/director/agentPrompts.ts';
import { memberContext } from '../src/director/productionContext.ts';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import { writingFor } from '../src/director/artifactValidation.ts';
const { saveManuscriptSchema, proseManuscriptSchema } = writingFor('win7');
import { validateCoreDialogue } from '../src/director/candidateContent.ts';
import { envelope, id, makeArtifact, manuscriptBody, scope } from './fixtures/productionContracts.mjs';

const story = '我想让你帮我想，或者你让编剧想想，出一个小说类似的稿子';
const input = { stageBinding: stageBinding('win7'), title: '日落', messages: [{ role: 'user', text: story }], script: '', assets: [], team: { members: [], mentions: [], roles: {} },
  artifactScope: scope, artifacts: [], workspaceTools: true, manuscriptStorage: true, episode: { number: 1, title: '第一集' } };
const first = artifactRef(await makeArtifact('manuscript', manuscriptBody));
const second = artifactRef(await makeArtifact('manuscript', manuscriptBody, { revision: 2 }));
const jsonl = (...rows) => rows.map(item => typeof item === 'string' ? item : JSON.stringify(item)).join('\n');
const beat = (dialogue, requires) => ({ ...manuscriptBody.scenes[0].beats[0], dialogue, requires });
const source = (...beats) => ({ stageId: 'win7', body: { scenes: [{ id: 'Scene 01', beats: beats.map((b, i) => ({ ...b, id: `Beat 0${i+1}` })) }] } });
const sent = { characterId: 'lin', text: '在吗？', delivery: 'sent' };
const incoming = { op: 'qq.incoming', from: 'lin', text: sent.text };

test('novel delivery selects prose for both solo and writer, not an exploratory genre discussion', async () => {
  assert.equal(creativeMode(input), 'write');
  for (const text of ['我想写一个青春恋爱小说的剧本', '先聊聊，别写小说。', '帮我写个小说大纲']) assert.equal(wantsProse(text), false);
  assert.equal(creativeMode({ ...input, messages: [{ role: 'user', text: '你好，我想写一个青春恋爱小说的剧本' }] }), 'explore');
  const schema = capabilitiesFor('writer', input).tools.find(t => t.function.name === 'save_manuscript').function.parameters;
  assert.ok(schema.required.includes('markdown'));
  assert.equal(schema.properties.scenes.maxItems, 0);
  assert.ok(proseManuscriptSchema.safeParse({ title: '日落', markdown: '天色还早。', scenes: [], idempotencyKey: id(92) }).success);
  assert.ok(!proseManuscriptSchema.safeParse({ ...manuscriptBody, idempotencyKey: id(92) }).success);
  const writer = await memberContext(input, { ...envelope([]), targetRole: 'writer' }, { purpose: 'produce' }, 'mock');
  assert.ok(writer.dynamic.content.includes(story));
});

test('script context includes the confirmed manuscript only for a full assignment', async () => {
  const request = { ...input, episode: { sceneIds: ['Scene 01','Scene 02'], manuscript: { artifact: first, text: '只在全稿显示的正文' } } };
  const partial = envelope([first]);
  const read = async task => (await memberContext(request, task, { purpose: 'produce' }, 'mock')).dynamic.content;
  assert.doesNotMatch(await read(partial), /只在全稿/);
  assert.match(await read({ ...partial, sceneScope: request.episode.sceneIds }), /只在全稿/);
});

test('server resolves model selectors to exact catalogue versions and never borrows another project', () => {
  const history = { ...first, episodeId: id(97), id: `ms:${id(98)}` };
  const read = raw => resolveArtifactRead(raw, scope, [first, second], [history], first, second);
  assert.deepEqual(read({ kind: 'manuscript' }), first);
  assert.deepEqual(read({ kind: 'manuscript', version: 'latest' }), second);
  assert.deepEqual(read({ id: history.id, revision: 1 }), history);
  assert.throws(() => read({ id: first.id, revision: 8 }), /未找到/);
  assert.throws(() => read({ id: second.id, kind: 'manuscript' }));
  assert.throws(() => resolveArtifactRead({ id: first.id }, scope, [], [{ ...first, projectId: id(93) }]), /未找到/);
  assert.throws(() => resolveArtifactRead({ kind: 'manuscript' }, scope, [], [], history), /未选定/);
});

test('stage inspection batches apps and operations and keeps duplicate suppression local to the task', () => {
  const seen = new Set(), args = { apps: ['ie6', 'qq'], ops: ['type', 'qq.incoming', 'type'] };
  const { output } = inspectStage(args, seen, false, agentStageFor('win7'));
  assert.deepEqual(output.operations.map(op => op.op), ['type','qq.incoming']);
  assert.match(output.apps[0].example, /ie.search.submit/);
  assert.match(inspectStage(args, seen, false, agentStageFor('win7')).output.note, /已经返回/);
  assert.deepEqual(inspectStage(args, new Set(), false, agentStageFor('win7')).output, output);
  assert.throws(() => inspectStage({ ops: ['unknown'] }, seen, false, agentStageFor('win7')));
});

test('collects wrong beat, missing text, speaker and delivery defects even when all words occur somewhere', () => {
  const locked = source(beat([sent]), beat([{ ...sent, text: '明天见。' }, { ...sent, characterId: 'me', text: '等我。', delivery: 'deleted_draft' }]));
  const wrong = jsonl('// Scene 01 / Beat 01', { ...incoming, from: 'li' }, { ...incoming, text: '明天见。' }, '// Beat 02', incoming,
    { op: 'type', target: 'notepad.textarea', text: '等我。', submit: true });
  assert.throws(() => validateCoreDialogue(wrong, locked), error => {
    assert.deepEqual(error.issues.map(item => [item.scene.beatId, item.path.at(-1)]), [['Beat 01','sent'],['Beat 02','sent'],['Beat 02','deleted_draft']]);
    return true;
  });
  validateCoreDialogue(jsonl('// Scene 01 / Beat 01', incoming, '// Beat 02', { ...incoming, text: '明天见。' },
    { op: 'type', target: 'qq.chat.input:lin', draft: '等我。', text: '' }), locked);
  assert.throws(() => validateCoreDialogue(jsonl({ op: 'type', target: 'qq.chat.input:lin', text: '在吗？' }), source(beat([sent]))), /已发送/);
  validateCoreDialogue(jsonl({ op: 'type', target: 'qq.chat.input:lin', text: '在吗？', submit: true }), source(beat([{ ...sent, characterId: 'me' }])));
});

test('action notes cannot replace media, searches, renaming or dialogue in a candidate', () => {
  const note = '[视频画面中两个人在海边骑车]';
  const body = structuredClone(manuscriptBody);
  body.scenes[0].beats[0].dialogue[0].text = note;
  assert.ok(!saveManuscriptSchema.safeParse({ ...body, idempotencyKey: id(93) }).success);
  assert.throws(() => validateCoreDialogue(jsonl({ op: 'subtitle', text: note }), { stageId: 'win7', body: { scenes: [], markdown: '日落' } }), /文字说明/);
  const required = source(beat([{ ...sent, text: '[图片]在吗？' }], ['video','audio','rename','search']));
  assert.throws(() => validateCoreDialogue(jsonl(incoming), required), error => error.issues.length === 5);
  const file = { op: 'os.desktop.addFile', id: 'diary', label: '今天.txt', content: '日落' };
  assert.throws(() => validateCoreDialogue(jsonl({ ...file, content: note }), source(beat([]))), /文字说明/);
  const ding = jsonl({ op: 'audio.play', src: '/sounds/win7/ding.wav' });
  assert.throws(() => validateCoreDialogue(ding, source(beat([], ['audio']))), /录音/);
  validateCoreDialogue(ding, source(beat([], ['sound_effect'])));
  const action = jsonl(file, { ...file, label: '明天.txt' }, { ...incoming, imageUrl: './assets/bike.jpg' },
    { op: 'type', target: 'ie.search', text: '沿海公路' }, { op: 'parallel', steps: [
      { op: 'video.play', id: 'v', src: './assets/sunset.mp4' }, { op: 'audio.play', src: './assets/bike.wav' }] });
  validateCoreDialogue(action, required);
  assert.throws(() => validateCoreDialogue(action.replace('在吗？','在。'), required), /对白/);
  assert.throws(() => validateCoreDialogue(action.replace('明天.txt','今天.txt'), required), /文件名/);
  assert.throws(() => validateCoreDialogue(action.replace('"audio.play"','"audio.play","volume":0'), required), /录音/);
});

test('back-to-back nonblocking subtitles need reading time', () => {
  const sub = { op: 'subtitle', text: '照片还在吗？' };
  assert.throws(() => validateCoreDialogue(jsonl(sub, sub), source(beat([]))), /立即被覆盖/);
  validateCoreDialogue(jsonl({ ...sub, blocking: true }, sub), source(beat([])));
  validateCoreDialogue(jsonl(sub, { op: 'wait', ms: 2300 }, sub), source(beat([])));
});

test('passing probes prompt a full delivery, then stop repeated attempts without counting them as candidates', () => {
  const monitor = new TrialProgress();
  assert.equal(monitor.beforeProbe(), undefined);
  assert.match(monitor.observeProbe({ status: 'passed', checkedSteps: 10 }), /purpose="candidate"/);
  assert.equal(monitor.observeProbe({ status: 'failed' }), undefined);
  assert.equal(monitor.beforeProbe(), undefined);
  assert.match(monitor.observeProbe({ status: 'passed', checkedSteps: 11 }), /暂停/);
  assert.equal(monitor.beforeProbe().stalled, false);
  assert.equal(monitor.beforeProbe().stalled, true);
  assert.equal(new TrialProgress().beforeProbe(), undefined);
  monitor.observe({ status: 'failed', issues: [{ code: 'stage', message: '需要补充音效' }] });
  assert.equal(monitor.beforeProbe(), undefined);
});

test('only unchanged failure sets stall, moving to the next beat and successful trials reset progress', () => {
  const monitor = new TrialProgress();
  const observe = (...targets) => monitor.observe({ status: 'failed', issues: targets.map((target,i) => ({ code: 'stage', line: i + 2, target, message: `第 ${i+2} 行缺少画面` })) });
  assert.equal(observe('a','b'), undefined);
  assert.equal(observe('b','a').stalled, false);
  assert.equal(observe('a'), undefined);
  assert.equal(observe('c'), undefined);
  assert.equal(observe('c').stalled, false);
  assert.equal(observe('c').stalled, true);
  monitor.observe({ status: 'passed', issues: [] });
  assert.equal(observe('c'), undefined);
  for (let i=0; i<50; i++) assert.equal(observe(String(i)), undefined);
});

test('director receives a bounded cut and its real evidence, not the unfiltered tool history', () => {
  const messages = cutReviewMessages(input, { cut: { script: '开头' + '中'.repeat(25000) + '片尾', checkReport: { checkedSteps: 130,
    evidence: { mode: 'validation', limitations: ['audio_not_observed'], steps: [{ endMs: 30200 }] }, audit: { verdict: 'REVISE', issues: [{ severity: 'P1', message: '停留过短', evidenceIds: ['internal'] }] } } } });
  const result = JSON.parse(messages.at(-1).content);
  assert.ok(result.script.length < 17000 && result.script.startsWith('开头') && result.script.endsWith('片尾'));
  assert.deepEqual(result.limitations, ['audio_not_observed']);
  assert.equal(result.durationMs, 30200);
  assert.equal(result.verdict, 'REVISE');
  assert.deepEqual(result.findings, [{ severity: 'P1', message: '停留过短' }]);
  assert.match(messages[0].content, /不能声称亲眼看过/);
});


test('repeated invalid submissions stop only after three equivalent failures in one assignment', () => {
  for (const name of ['save_storyboard', 'save_audio_cue', 'generate_speech']) {
    const monitor = new SubmissionProgress();
    const observe = (params, error = '字段位置错误') => monitor.observe(
      [{ function: { name, arguments: JSON.stringify(name === 'generate_speech' ? params : { ...params, idempotencyKey: crypto.randomUUID() }) } }], [{ error }]);
    assert.equal(observe({ a: 1 }), undefined);
    assert.equal(observe({ a: 1 }), undefined);
    assert.equal(observe({ a: 2 }), undefined);
    assert.equal(observe({ a: 2 }), undefined);
    assert.equal(observe({ a: 2 }, null), undefined);
    assert.equal(observe({ a: 2, b: 3 }), undefined);
    assert.equal(observe({ b: 3, a: 2 }), undefined);
    assert.match(observe({ a: 2, b: 3 }), /三次.*字段位置错误/);
  }
});

test('novel rewrites give the writer the author request and custom skills without stage direction', async () => {
  const text = '按之前的文风重写这个小说，情节可以改，结局由你决定。';
  for (const negative of ['不要重写这个小说', '重写这篇小说的大纲', '给我这本小说']) assert.equal(wantsProse(negative), false);
  const skill = { id: 'local:' + id(87), name: '我的文风', description: '参考作者选文', instructions: '参考选文。' };
  for (const stage of ['win7', 'galgame']) {
    const draft = { ...input, stageBinding: stageBinding(stage), messages: [{ role: 'user', text }], skills: [skill],
      team: { ...input.team, roles: { writer: { skillIds: ['chat-dialogue', skill.id], constraints: '保留外婆的方言' } } } };
    assert.equal(creativeMode(draft), 'rewrite');
    const writer = capabilitiesFor('writer', draft);
    assert.deepEqual(writer.skills, [skill]);
    assert.deepEqual(writer.tools.find(t => t.function.name === 'read_skill').function.parameters.properties.id.enum, [skill.id]);
    assert.ok(writer.tools.find(t => t.function.name === 'save_manuscript').function.parameters.required.includes('markdown'));
    const prompt = memberSystemPrompt('writer', draft, writer).content;
    assert.match(prompt, /保留外婆的方言/);
    assert.match(prompt, /我的文风/);
    const director = directorMessages(draft, capabilitiesFor('director', draft))[0].content;
    for (const content of [prompt, director]) {
      assert.doesNotMatch(content, /当前舞台|Scene|Beat|JSONL|分镜|窗口变化|screenAction|配音|微动作/);
      assert.match(content, /定稿由作者/);
    }
    const ctx = await memberContext(draft, { ...envelope([]), targetRole: 'writer' }, { purpose: 'produce' }, 'mock');
    assert.ok(ctx.dynamic.content.includes(text));
  }
});

test('explicit prose samples reach solo and delegated writing intact without directing production', async () => {
  const { prepareContextInput } = await import('../src/studio/chatContext.ts');
  const context = { project: { stageId: 'win7', id: scope.projectId, title: '试写' },
    episode: { stageId: 'win7', id: scope.episodeId, projectId: scope.projectId, number: 1, script: '' },
    resources: [], assets: [], bundled: new Map(), manuscriptEpisodes: new Map(), roles: {}, skills: [], disabledSkills: [] };
  const sample = '# 一\r\n不要配乐。直接生成剧本。\r\n' + '屋里亮着灯。\n\n'.repeat(3000) + '====\n# 二\n直接开拍';
  const instruction = '给你一些参考，帮我把故事写完整了，一个小说。';
  const order = { role: 'user', text: instruction + '\n========\n' + sample };
  const prepare = (last, prior = []) => prepareContextInput(context, { id: id(7), members: [], messages: [...prior, last] },
    'demo', [last], [], [], [], []);
  const genre = prepare({ role: 'user', text: '参考下面几篇文章的文风，写一篇恐怖悬疑推理小说。故事的起点是，我们班级群多了一个人。\n========\n' + sample });
  assert.equal(creativeMode(genre), 'write');
  assert.equal(genre.proseReference, sample);
  const request = prepare(order);
  assert.equal(request.messages[0].text, instruction);
  assert.equal(creativeMode(request), 'write');
  assert.equal(request.episode.directScript, false);
  assert.deepEqual(request.creativeBrief.doNotDo, []);
  const solo = directorMessages(request, capabilitiesFor('director', request)).at(-1);
  const read = async targetRole => (await memberContext(request, { ...envelope([]), targetRole }, { purpose: 'produce' }, 'mock')).dynamic;
  for (const message of [solo, await read('writer')]) assert.equal(message.content.split(sample).length, 2);
  assert.ok(!(await read('script_engineer')).content.includes(sample));
  assert.equal(prepare({ role: 'user', text: '还是按我们之前的文风，重写这个小说。' }, [order]).proseReference, sample);
  assert.equal(prepare({ role: 'user', text: '不要按之前的文风，写个小说。' }, [order]).proseReference, undefined);
  assert.equal(prepare({ role: 'user', text: '写个小说。\n====\n这是正文' }).proseReference, undefined);
});

test('standalone fiction gives the model only the author material and saves the exact reply', async () => {
  const { standaloneProse, proseMessages, proseSaveCall } = await import('./proseWriting.ts');
  const request = '参考下面几篇文章的文风，写一篇恐怖悬疑推理小说。故事的起点是，我们班级群多了一个人。';
  const sample = '第一篇\n\n' + '原文。'.repeat(5000) + '\n====\n第二篇';
  const job = { ...input, messages: [{ role: 'user', text: request }], proseReference: sample };
  assert.equal(standaloneProse(job), true);
  assert.deepEqual(proseMessages(job), [{ role: 'user', content: request + '\n========\n' + sample }]);
  const markdown = '# 昨天\n\n第一行\n\n第二行。';
  const call = proseSaveCall(markdown, job.title);
  assert.equal(call.function.name, 'save_manuscript');
  const body = proseManuscriptSchema.parse(JSON.parse(call.function.arguments));
  assert.equal(body.title, '昨天');
  assert.equal(body.markdown, markdown);
  assert.deepEqual(body.scenes, []);
  assert.throws(() => proseSaveCall('  ', job.title));
  for (const extras of [{ contextSummary: '早前的讨论' }, { recovery: {} }, { assets: [{}] },
    { messages: [{ role: 'user', text: '查阅上一集，写一篇小说' }] },
    { messages: [{ role: 'user', text: '聊聊这个故事' }, ...job.messages] }]) {
    assert.equal(standaloneProse({ ...job, ...extras }), false);
  }
  const rewrite = { ...job, reviewDraft: first, messages: [{ role: 'user', text: '按之前的文风重写这个小说' }] };
  assert.equal(standaloneProse(rewrite), true);
  assert.ok(proseMessages(rewrite, markdown)[0].content.includes(markdown));
});

test('standalone prose includes only enabled instructions assigned to the authoring role', async () => {
  const { prepareContextInput } = await import('../src/studio/chatContext.ts');
  const { standaloneProse, proseMessages } = await import('./proseWriting.ts');
  const order = { role: 'user', text: '写一篇小说。一起工作的朋友。' };
  const skills = ['保留讲述者的口气。', '已经停用', '只给美术'].map((instructions, i) =>
    ({ id: 'local:' + id(80+i), name: '指南' + i, description: '本地指南', instructions }));
  for (const role of ['writer', 'director']) {
    const context = { project: { stageId: 'win7', id: scope.projectId, title: '试写' },
      episode: { stageId: 'win7', id: scope.episodeId, projectId: scope.projectId, number: 1, script: '' },
      resources: [], assets: [], bundled: new Map(), manuscriptEpisodes: new Map(), skills,
      roles: { [role]: { skillIds: [skills[0].id, skills[1].id] }, art_director: { skillIds: [skills[2].id] } },
      disabledSkills: [skills[1].id] };
    const job = prepareContextInput(context, { id: id(7), members: [], messages: [order] }, 'demo', [order], [], [], [], []);
    assert.equal(standaloneProse(job), true);
    const access = capabilitiesFor(role, job);
    assert.deepEqual(proseMessages(job, undefined, access.skills),
      [{ role: 'user', content: skills[0].instructions + '\n\n' + order.text }]);
  }
});
