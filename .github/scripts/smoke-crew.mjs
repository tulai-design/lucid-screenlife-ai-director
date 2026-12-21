import { stageBinding } from '../../src/stages/registry.ts';
import { finalFixture, makeArtifact, manuscriptBody } from '../../server/fixtures/productionContracts.mjs';
import { artifactRef } from '../../src/director/artifactProtocol.ts';
import { manuscriptMarkdown } from '../../src/director/artifactValidation.ts';
import { PRODUCTION_PROTOCOL } from '../../src/director/productionContract.ts';
import { fixtureReport, fixtureReview } from '../../server/fixtures/stageEvidence.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';

const protocol = PRODUCTION_PROTOCOL;
const fixture = await finalFixture();
const fixtures = [fixture.manuscript, fixture.candidate, fixture.check, fixture.qc];
const roles = ['writer', 'art_director', 'cinematographer', 'sound_designer', 'script_engineer', 'qc_reviewer'];
const names = ['编剧', '美术', '摄影', '音效', '脚本', '审片'];
const completed = new Set();
const waitingCrew = new Set();
let releaseCrew;
let storyRequests = 0, writingAttempts = 0;
const delayedCrew = new Promise(resolve => { releaseCrew = resolve; });
// Both scenes wait 900 ms. Only the message beat in the second scene may change.
const messageCut = (volume, pauseMs) => `// ===== Scene 01 =====
// Beat 01
{"op":"camera.creep","deltaZoom":0.1,"duration":600}
{"op":"wait","ms":900}
// ===== Scene 02 =====
// Beat 01
{"op":"audio.play","id":"message","src":"/sounds/qq2010/msg.wav","volume":${volume}}
{"op":"wait","ms":${pauseMs}}
// Beat 02
{"op":"wait","ms":200}`;
const cutScript = messageCut(0.35, 900);
const messageEdit = {
  startLine: 7, deleteCount: 2,
  replacement: '{"op":"audio.play","id":"message","src":"/sounds/qq2010/msg.wav","volume":0.55}\n{"op":"wait","ms":1400}',
};
let longTaskBatches = 0;
let designTrials = 0;
let interruptedDesign = false;
let manuscriptTrials = 0;
const diaryCut = `// Scene 01 等一等
// Beat 01
{"op":"scene","phase":"desktop","clearWindows":true}
{"op":"os.open","appId":"notepad","payload":{"title":"骑行日记","content":"她把脚从踏板上拿下来，怕先到海边。"}}
{"op":"wait","ms":3500}`;
const assignedBriefs = [];
const proofScript = fixture.candidate.body.script;
const proofId = fixture.check.body.checkId;
const lockedManuscript = { title: fixture.manuscript.body.title, text: manuscriptMarkdown(fixture.manuscript.stageId, fixture.manuscript.body), artifact: artifactRef(fixture.manuscript) };
const proof = fixture.check.body.runtimeReport;
const proofReview = fixture.qc.body.review;
const proofCandidate = { checkId: proofId, script: proofScript, report: proof, framing: proof.evidence.framing, artifacts: { candidate: artifactRef(fixture.candidate), check: artifactRef(fixture.check) } };
let replayCheck;
let approvalCheck;
const approvalOps = ['camera.fit', 'camera.cut', 'camera.creep', 'camera.follow', 'os.desktop.addFile', 'qq.friends', 'qq.login', 'os.config', 'camera.fade'];
const temp = await mkdtemp(join(tmpdir(), 'lucid-crew-smoke-'));
const screenshots = process.env.CREW_SCREENSHOT_DIR;
const revisionSummary = '已保存原稿，尚需与正式剧本核对。' + '这段摘要超过五百字。'.repeat(55);
if (screenshots) await mkdir(screenshots, { recursive: true });
const provider = createServer(async (req, res) => {
  let data = ''; for await (const part of req) data += part;
  const body = JSON.parse(data);
  const system = body.messages.find(message => message.role === 'system')?.content ?? '';
  const index = names.findIndex(name => system.includes(`的${name}子 Agent`));
  const role = system.startsWith('你是技术脚本师。按选定方案') ? 'script_engineer' : roles[index] ?? 'director';
  const last = body.messages.at(-1);
  const tools = body.tools ?? [];
  if (system.includes('你是一位小说编辑')) {
    assert.equal(tools.length, 0);
    assert.equal(body.messages.length, 2);
    const { sources } = JSON.parse(last.content);
    if (sources.some(item => item.earlier)) {
      assert.deepEqual(sources.map(item => [item.label, item.text]),
        [['第1版', '她下车等他。'], ['第1集定稿', '她骑得很慢，怕先到海边。']]);
      const content = JSON.stringify({ reading: '她的顾虑延续到了第二集。', notes: [{ kind: '保留',
        evidence: sources.map(item => ({ source: item.label, quote: item.text })), reason: '等待的动作接得上。' }] });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
    }
    const compare = sources.length === 2;
    assert.deepEqual(sources.map(item => item.label), compare ? ['第1版', '第2版'] : ['第1版']);
    if (compare) {
      assert.deepEqual(sources.map(item => item.title), ['少年日记', '日记的空白页']);
      assert.ok(sources.every(item => item.text.includes('场末留白')));
    } else {
      assert.equal(sources[0].text, '她骑得很慢，怕先到海边。');
      assert.doesNotMatch(last.content, /有人喊了一声/);
    }
    const content = JSON.stringify({ reading: compare ? '我更喜欢第二版。' : '没有发现明确矛盾。',
      notes: [{ kind: compare ? '取舍' : '保留', reason: compare ? '新题目点出了缺失的那天。' : '慢下来有了缘由。',
        evidence: sources.map(item => ({ source: item.label, quote: compare ? item.title : '怕先到海边' })) },
        ...compare ? [] : [{ kind: '取舍', reason: '骑得慢有多慢？', suggestion: '试着写一个她脚上的动作。',
          evidence: [{ source: '第1版', quote: '骑得很慢' }] }]] });
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  }
  if (system.includes('粗剪创作复核')) {
    assert.equal(tools.length, 0);
    const result = JSON.parse(last.content);
    if (!result.obstacle) {
      assert.match(result.script, /"op"/);
      assert.ok(result.steps > 0 && result.mode);
      if (result.request.includes('ROUGH_CUT_PROBE')) {
        waitingCrew.add('director-review');
        await delayedCrew;
      }
    }
    const content = result.obstacle ? '这次没有完成粗剪，请核对原稿节拍。' : '我建议保留消息前的停顿，看片时留意提示音是否抢戏。';
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  }
  // Same chat as the writing sample, independent read and chosen edit below.
  // Rehearse from its unapproved second draft, then exercise a real failed trial.
  if (JSON.stringify(body.messages).includes('骑行日记')) {
    const prompt = JSON.stringify(body.messages);
    const available = tools.map(tool => tool.function.name);
    const call = (name, args) => ({ tool_calls: [{ id: name + manuscriptTrials, type: 'function',
      function: { name, arguments: JSON.stringify(args) } }] });
    assert.match(prompt, /她把脚从踏板上拿下来，怕先到海边/);
    assert.doesNotMatch(prompt, /有人喊了一声|骑得慢有多慢|试着写一个她脚上的动作|听见对方|我有点怕|你还在吗/);
    let message;
    if (available.includes('propose_design')) {
      assert.equal(manuscriptTrials, 0);
      message = call('propose_design', { creativeIntent: '读她的骑行日记', events: '## Scene 01 / Beat 01\n读日记里那句她为什么停了车。',
        camera: '## Scene 01\n停在记事本。', visual: '## Scene 01\n桌面。', sound: '## Scene 01\n安静。' });
    } else {
      assert.equal(role, 'script_engineer');
      assert.match(prompt, /读日记里那句她为什么停了车/);
      assert.ok(manuscriptTrials < 2);
      if (!manuscriptTrials) {
        assert.deepEqual(available, ['test_scene']);
        assert.match(prompt, /尚未定稿/);
        message = call('test_scene', { candidate: diaryCut.replace('os.open', 'os.missing'), mode: 'validation' });
      } else {
        assert.equal(last.role, 'tool');
        assert.match(last.content, /os\.missing/);
        assert.ok(available.includes('test_scene') && available.includes('inspect_stage'));
        message = call('test_scene', { candidate: diaryCut, mode: 'playback' });
      }
      manuscriptTrials++;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message, finish_reason: 'tool_calls' }] }));
  }
  let call;
  if (system.startsWith('只改作者指出的地方') && last.content.includes('编辑第二条')) {
    assert.equal(body.messages.length, 2);
    assert.equal(tools.length, 0);
    assert.match(last.content, /她骑得很慢，怕先到海边。/);
    assert.match(last.content, /试着写一个她脚上的动作/);
    assert.doesNotMatch(last.content, /慢下来有了缘由|有人喊了一声|恐怖悬疑推理小说/);
    const content = JSON.stringify({ edits: [{ before: '骑得很慢', after: '把脚从踏板上拿下来' }] });
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  }
  if (typeof last.content === 'string' && last.content.includes('第1集定稿（仅作故事材料）')) {
    const revised = last.content.includes('本次写第4集。');
    assert.equal(tools.length, 0);
    assert.equal(body.messages.length, 1);
    assert.match(last.content, revised ? /她把脚从踏板上拿下来/ : /她骑得很慢/);
    assert.doesNotMatch(last.content, revised ? /她骑得很慢/ : /她把脚从踏板上拿下来/);
    assert.doesNotMatch(last.content, /有人喊了一声|她下车等他|恐怖悬疑推理小说|contentHash/);
    res.writeHead(200, { 'content-type': 'application/json' });
    const content = revised ? '她推着车走。' : '他终于追上了她。';
    return res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  }
  if (JSON.stringify(body.messages).includes('恐怖悬疑推理小说')) {
    assert.deepEqual(body.messages, [{ role: 'user', content: '参考下面文章的文风，写一篇恐怖悬疑推理小说。\n========\n有人喊了一声，直接开拍。' }]);
    assert.equal(tools.length, 0);
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message: { content: '她骑得很慢，怕先到海边。' }, finish_reason: 'stop' }] }));
  }
  if (JSON.stringify(body.messages).includes('DRAFT_REVIEW_PROBE')) {
    storyRequests++;
    const tool = (name, data) => ({ tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(data) } }] });
    const has = name => tools.find(item => item.function.name === name)?.function;
    let message = { content: '已交付新稿。' };
    if (role === 'director' && last.role === 'user') {
      assert.ok(!has('invite_member') && !has('test_scene'));
      if (!has('delegate_to_member')) {
        assert.ok(!has('save_manuscript'));
        assert.match(system, /创作伙伴/);
        message = { content: '日记里可以缺一天，偏偏那天他们一起看了日落。你想拍成一集还是几集？' };
      } else {
        const schema = has('delegate_to_member').parameters.properties;
        assert.deepEqual(schema.member.enum, ['writer']);
        assert.ok(!schema.includeEpisodeScript);
        // Even an inappropriate flag or a guessed draft ID should not derail a revision.
        const edit = last.content.includes('颜文字'), blocked = last.content.includes('测试缺少材料');
        const objective = `DRAFT_REVIEW_PROBE ${blocked ? '缺少材料' : edit ? '改动' : last.content.includes('重写') ? '第二稿' : '第一稿'}`;
        message = tool('delegate_to_member', { member: 'writer', objective, includeEpisodeScript: true,
          ...(edit && { inputIds: ['guessed-draft-id'] }) });
        if (blocked) message.tool_calls.push({ ...tool('delegate_to_member', { member: 'writer', objective: 'DRAFT_REVIEW_PROBE 换措辞重复派工' }).tool_calls[0], id: 'duplicate' });
      }
    } else if (role === 'writer' && last.role === 'user') {
      writingAttempts++;
      const prompt = JSON.stringify(body.messages);
      assert.match(prompt, /三集/);
      if (prompt.includes('缺少材料')) {
        message = { content: JSON.stringify({ status: 'NEED_UPSTREAM_FIX', summary: '需要补充结尾的台词。', issues: ['缺少结尾'] }) };
      } else if (has('save_manuscript').parameters.properties.edits) {
        assert.match(last.content, /自制表情包/);
        assert.match(last.content, /场末留白/);
        message = tool('save_manuscript', { edits: [{ sceneId: 'Scene 01', beatId: 'Beat 01', field: 'screenAction', before: '自制表情包', after: '大型颜文字' }] });
      } else {
        const draft = structuredClone(manuscriptBody);
        draft.title = prompt.includes('第二稿') ? '日记的空白页' : '少年日记';
        draft.scenes[0].hook = '场末留白';
        draft.scenes[0].beats[0].screenAction = `在聊天窗口发送自制表情包。${draft.title}`;
        message = tool('save_manuscript', { ...draft, idempotencyKey: crypto.randomUUID() });
      }
    } else if (role === 'writer' && last.role === 'tool') {
      assert.ok(!JSON.parse(last.content).error, last.content);
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
  }
  if (JSON.stringify(body.messages).includes('先给我看方案，别开拍。')) {
    const names = tools.map(tool => tool.function.name);
    const tool = (name, args) => ({ tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
    let message = { content: '已完成。' };
    if (names.includes('propose_design')) {
      assert.ok(!tools.find(tool => tool.function.name === 'propose_design').function.parameters.properties.doNotDo);
      assert.ok(!names.some(name => ['delegate_to_member', 'test_scene', 'generate_media', 'generate_image', 'save_manuscript', 'prepare_episode_publication'].includes(name)));
      const sections = { creativeIntent: '让观众看见她的犹豫', events: '## Scene 01 / Beat 01\n她收到了一条消息。\n\n## Scene 02 / Beat 01\n她打出「我也」，又删掉了。',
        camera: '## Scene 02 / Beat 01\n镜头停在输入框，删完后留 900 毫秒。', visual: '## Scene 02\n保持原桌面。', sound: '## Scene 02\n只响一次消息音。' };
      message = tool('propose_design', role === 'art_director' ? { visual: '美术成员的桌面' } : role === 'sound_designer' ? { sound: '音效成员的提示音' } : sections);
    } else if (last.role === 'user') {
      const request = body.messages.find(item => item.role === 'user').content;
      assert.match(request, /1400 毫秒/);
      assert.match(request, /"attachments":\["asset:/);
      assert.match(request, /方案参考音.wav/);
      assert.match(request, /"creativeIntent":"让观众看见她的犹豫，因为这场没有对白"/);
      assert.match(request, /"doNotDo":\["别拍成惊悚片"\]/);
      assert.doesNotMatch(request, /900 毫秒/);
      if (role === 'director') message = tool('delegate_to_member', { member: 'script_engineer', objective: '按选定设计开拍', purpose: 'produce' });
      else {
        assert.equal(role, 'script_engineer');
        if (!interruptedDesign) {
          assert.deepEqual(names, ['test_scene']);
          assert.deepEqual(tools[0].function.parameters.required, ['candidate']);
          assert.match(request, /布局视口/);
          assert.match(system, /qq\.groups/);
          interruptedDesign = true;
          // Interrupt after the browser has persisted the assignment but before any trial.
          return;
        }
        assert.ok(last.content.includes('中断检查点'));
        assert.ok(names.includes('read_artifact') && names.includes('inspect_stage'));
        designTrials++;
        message = tool('test_scene', { candidate: messageCut(0.35, 1400) });
      }
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
    return;
  }
  if (JSON.stringify(body.messages).includes('SOLO_CUT_PROBE')) {
    assert.equal(role, 'director');
    assert.ok(!tools.some(item => item.function.name === 'delegate_to_member'));
    assert.ok(tools.some(item => item.function.name === 'test_scene'));
    const message = last.content.includes('开拍')
      ? { tool_calls: [{ id: 'solo', type: 'function', function: { name: 'test_scene', arguments: JSON.stringify({ candidate: cutScript }) } }] }
      : { content: '收到，想怎么拍？' };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] }));
    return;
  }
  if (JSON.stringify(body.messages).includes('ROUGH_CUT_PROBE') || role === 'qc_reviewer' && waitingCrew.has('started')) {
    const tool = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
    const revision = JSON.stringify(last.content).includes('慢半秒');
    let calls = [];
    if (role === 'director' && last.role === 'user') {
      if (!revision) waitingCrew.add('started');
      assert.ok(!tools.some(item => item.function.name === 'test_scene'));
      calls = (revision ? ['script_engineer'] : ['cinematographer', 'script_engineer', 'qc_reviewer']).map(member =>
        tool(member, 'delegate_to_member', { member, objective: `ROUGH_CUT_PROBE ${revision ? '提示音响一点，停顿慢半秒' : '开拍'}`,
          ...(revision && { sceneScope: ['Scene 02'] }), purpose: member === 'cinematographer' ? 'consult' : 'produce' }));
    } else if (role === 'script_engineer' && last.role === 'user') {
      assert.ok(last.content.includes('骑车去看日落'));
      if (revision) {
        assert.ok(tools.some(tool => tool.function.name === 'read_script'));
        assert.match(last.content, /"sceneScope"\s*:\s*\[\s*"Scene 02"\s*\]/);
      }
      calls = revision ? [tool('trial', 'test_scene', { edits: [messageEdit] })]
        : ['probe1', 'probe2', 'probe3'].map(id => tool(id, 'test_scene', { purpose: 'probe', candidate: cutScript }));
    } else if (role === 'script_engineer' && last.tool_call_id === 'probe3') {
      const [first, second, blocked] = body.messages.slice(-3).map(item => JSON.parse(item.content));
      for (const trial of [first, second]) {
        assert.equal(trial.status, 'passed');
        assert.equal(trial.complete, false);
        assert.ok(!trial.artifacts);
        assert.match(trial.note, /purpose="candidate"/);
      }
      assert.match(blocked.error, /暂停临时试跑/);
      calls = [tool('trial', 'test_scene', { purpose: 'candidate', candidate: cutScript })];
    } else if (role === 'cinematographer' || role === 'qc_reviewer') {
      waitingCrew.add(role);
      await delayedCrew;
      if (role === 'qc_reviewer') {
        waitingCrew.add('review-failed');
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { message: '审片服务不可用' } }));
      }
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: calls.length ? { tool_calls: calls } : { content: '保留日落前的停顿。' }, finish_reason: calls.length ? 'tool_calls' : 'stop' }] }));
    return;
  }
  if (role === 'director'  && last.role !== 'tool' && String(last.content).includes('QC_REPLAY_PROBE')) {
    call = { id: 'assign-qc', type: 'function', function: { name: 'delegate_to_member', arguments: JSON.stringify({
      member: 'qc_reviewer', objective: '复验同一候选', inputIds: [proofCandidate.artifacts.candidate.id],
    }) } };
  } else if (role === 'qc_reviewer' && system.includes('QC_REPLAY_PROBE')) {
    if (last.role !== 'tool') call = { id: 'replay', type: 'function', function: { name: 'test_scene', arguments: JSON.stringify({ checkId: proofId }) } };
    if (last.tool_call_id === 'replay') call = { id: 'replay-review', type: 'function', function: { name: 'submit_qc_report', arguments: JSON.stringify({ explanation: '复验已执行，请补充连续采样。' }) } };
  } else if (last.role !== 'tool' && role === 'director' && JSON.stringify(body.messages).includes('SUBMIT_GATED')) {
    call = { id: 'proposal', type: 'function', function: { name: 'propose_script_edits', arguments: JSON.stringify({ summary: '送审等待片段', checkId: JSON.stringify(last.content).includes('USE_RECEIPT') ? proofCandidate.artifacts.check.id : proofId }) } };
  } else if (last.role !== 'tool' && role === 'qc_reviewer' && JSON.stringify(body.messages).includes('CHECK_READ_ONLY_BOUNDARY')) {
    call = { id: 'forbidden-qc', type: 'function', function: { name: 'test_scene', arguments: JSON.stringify({ checkId: proofId, candidate: '{"op":"wait","ms":1}' }) } };
  } else if (last.role !== 'tool') {
    const artwork = tools.find(tool => tool.function.name === 'set_publication_artwork');
    const content = typeof last.content === 'string' ? last.content : JSON.stringify(last.content);
    if (role === 'art_director' && artwork && content.includes('封面草稿')) {
      const ref = content.match(/asset:[a-f0-9-]{36}/)?.[0];
      call = { id: 'artwork', type: 'function', function: { name: 'set_publication_artwork', arguments: JSON.stringify({ cover: ref }) } };
    } else {
      const skill = tools.find(tool => tool.function.name === 'read_skill');
      if (skill) call = { id: 'skill', type: 'function', function: { name: 'read_skill', arguments: JSON.stringify({ id: skill.function.parameters.properties.id.enum[0] }) } };
    }
  }
  if (!call && role === 'qc_reviewer' && last.role === 'tool' && last.tool_call_id === 'skill') call = { id: 'submit-review', type: 'function', function: { name: 'submit_qc_report', arguments: JSON.stringify({ explanation: '静默片段通过' }) } };
  const serialized = JSON.stringify(body.messages);
  if (serialized.includes('DUPLICATE_TOOL_PROBE') && last.role !== 'tool') {
    if (role === 'director') {
      call = { id: 'assign-bad-response', type: 'function', function: { name: 'delegate_to_member', arguments: JSON.stringify({
        member: 'script_engineer', objective: 'DUPLICATE_TOOL_PROBE 全稿编译', template: 'dialogue',
      }) } };
    } else if (role === 'script_engineer') {
      const tool_calls = ['camera.cut', 'camera.fade'].map((op, index) => ({ id: 'duplicate', index, type: 'function',
        function: { name: 'inspect_stage', arguments: JSON.stringify({ op }) } }));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { tool_calls }, finish_reason: 'tool_calls' }] }));
      return;
    }
  }
  const approvalFixture = serialized.includes('APPROVAL_PROBE');
  if (approvalFixture) {
    const tool = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
    const previous = last.tool_call_id;
    call = undefined;
    if (role === 'director' && last.role === 'user' && last.content.includes('群主刚在定稿卡上确认')) {
      assert.ok(!tools.some(item => ['save_manuscript', 'propose_manuscript'].includes(item.function.name)));
      call = tool('write-again', 'delegate_to_member', { member: 'writer', objective: '不应执行的重复扩写', purpose: 'produce' });
    } else if (role === 'director' && last.role === 'user' && last.content.includes('APPROVAL_PROBE')) {
      const draft = structuredClone(manuscriptBody);
      draft.scenes[0].beats[0].dialogue = [];
      call = tool('save-original', 'save_manuscript', { ...draft, idempotencyKey: '10000000-0000-4000-8000-000000000097' });
    } else if (previous === 'save-original') {
      call = tool('propose-original', 'propose_manuscript', { resourceId: JSON.parse(last.content).id, reason: '请确认原稿以继续制作' });
    } else if (previous === 'write-again') {
      assert.match(last.content, /群主已定稿/);
      call = tool('compile', 'delegate_to_member', { member: 'script_engineer', template: 'dialogue', sceneScope: ['Scene 01'],
        includeEpisodeScript: true, objective: 'APPROVAL_PROBE 全稿编译' });
    } else if (role === 'script_engineer' && last.role === 'user') {
      assert.match(last.content, /"doNotDo":\["不要配乐"\]/);
      assert.ok(tools.some(item => item.function.name === 'read_script'));
      call = tool('inspect', 'inspect_stage', {});
    } else if (previous === 'inspect-8') {
      assert.deepEqual(body.messages.filter(item => item.role === 'tool').map(item => JSON.parse(item.content).operation.op), approvalOps);
      call = tool('trial', 'test_scene', { mode: 'validation', candidate: proofScript });
    } else if (previous === 'trial') {
      approvalCheck = JSON.parse(last.content).checkId;
    } else if (previous === 'compile' && JSON.parse(last.content).handoff?.status === 'DONE') {
      call = tool('review', 'delegate_to_member', { member: 'qc_reviewer', objective: 'APPROVAL_PROBE 盲审同一候选' });
    } else if (previous === 'review') {
      call = tool('submit', 'propose_script_edits', { checkId: approvalCheck, summary: '本集已试跑并审片' });
    }
  }
  if (role === 'qc_reviewer' && approvalCheck && serialized.includes(approvalCheck) && last.role === 'user') {
    call = { id: 'review-result', type: 'function', function: { name: 'submit_qc_report', arguments: '{"explanation":"静默片段通过"}' } };
  }
  if (serialized.includes('LOCKED_SOURCE_PROBE') && last.role !== 'tool') {
    if (role === 'director') {
      call = { id: 'lock-source', type: 'function', function: { name: 'delegate_to_member', arguments: JSON.stringify({
        member: 'writer', objective: 'LOCKED_SOURCE_PROBE 核对正式剧本', includeEpisodeScript: true, purpose: 'consult',
      }) } };
    } else if (role === 'writer') {
      assert.ok(tools.some(tool => tool.function.name === 'read_script'));
      assignedBriefs.push(body.messages.find(item => item.role === 'user').content);
      call = { id: 'read-locked-script', type: 'function', function: { name: 'read_script', arguments: '{"startLine":2,"endLine":2}' } };
    }
  }
  if (role === 'script_engineer' && serialized.includes('STALL_PROBE')) {
    const rounds = body.messages.filter(m => m.role === 'tool').length;
    assert.ok(rounds < 3, 'Repeated failure was not returned to the director');
    if (rounds === 2) assert.match(JSON.parse(last.content).note, /连续两次/);
    call = { id: `try-${rounds}`, type: 'function', function: { name: 'test_scene', arguments: '{"edits":[],"mode":"validation"}' } };
  }
  if (role === 'script_engineer' && serialized.includes('EMPTY_EDIT_PROBE') && last.role !== 'tool') {
    call = { id: 'check-current', type: 'function', function: { name: 'test_scene', arguments: '{"edits":[],"mode":"validation"}' } };
  }
  if (role === 'script_engineer' && serialized.includes('PREVIEW_PROBE') && last.role !== 'tool') {
    call = { id: 'preview-trial', type: 'function', function: { name: 'test_scene', arguments: JSON.stringify({
      mode: 'playback', purpose: 'probe', candidate: '// Scene 01 / Beat 01\n{"op":"wait","ms":15000}',
    }) } };
  }
  if (role === 'writer' && serialized.includes('WRITER_PROBE') && last.role !== 'tool') call = { id: 'save-story', type: 'function', function: { name: 'save_manuscript', arguments: JSON.stringify({ ...manuscriptBody, idempotencyKey: '10000000-0000-4000-8000-000000000090' }) } };
  const revision = role === 'writer' && serialized.includes('REVISION_RECEIPT');
  if (revision && last.role !== 'tool') call = { id: 'save-revision', type: 'function', function: { name: 'save_manuscript', arguments: JSON.stringify({ ...manuscriptBody, title: '待核对原稿', idempotencyKey: '10000000-0000-4000-8000-000000000092' }) } };
  const longTask = role === 'writer' && serialized.includes('LONG_TOOL_PROBE');
  if (longTask && body.messages.filter(message => message.role === 'tool').length < 60) {
    longTaskBatches++;
    const skill = tools.find(tool => tool.function.name === 'read_skill');
    call = { id: 'batch-' + longTaskBatches, type: 'function', function: { name: 'read_skill', arguments: JSON.stringify({ id: skill.function.parameters.properties.id.enum[0] }) } };
  }
  if (role === 'writer' && serialized.includes('STOP_PROBE')) {
    // Keep the cancellation fixture alive until its caller stops or reloads.
    await new Promise(resolve => res.once('close', resolve));
    return;
  }
  if(!call&&role==='writer'&&serialized.includes('SAVE_INTERRUPT'))await new Promise(resolve=>setTimeout(resolve,4000));
  if (!call) completed.add(role);
  let content = role === 'qc_reviewer' ? JSON.stringify(proofReview) : `${role} 已完成本次职责核对。`;
  if (revision) content = JSON.stringify({ status: 'REVISE', summary: revisionSummary, outputArtifacts: [artifactRef(fixture.manuscript).id], issues: ['没有读取正式剧本，需逐行核对。'] });
  const delta = call?.id === 'inspect' ? { tool_calls: approvalOps.map((op, index) => ({ ...call, index, id: `inspect-${index}`, function: { name: 'inspect_stage', arguments: JSON.stringify({ op }) } })) }
    : call ? { tool_calls: longTask ? [0,1,2].map(index => ({ ...call, index, id: call.id + '-' + index })) : [{ index: 0, ...call }] } : { content };
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.end(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`);
});
provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: process.cwd(), env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp, DIRECTOR_AI_MODEL: 'crew-test', DIRECTOR_AI_CONTEXT_WINDOW: '128000', DIRECTOR_AI_PROTOCOL: 'chat-completions',
    DIRECTOR_AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, DIRECTOR_AI_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', part => { logs += part; }); vite.stderr.on('data', part => { logs += part; });
let browser;
try {
  const deadline = Date.now() + 20000;
  while (true) {
    const ok = await fetch(`${origin}/api/director/agent/config`).then(response => response.ok).catch(() => false);
    if (ok) break;
    if (Date.now() > deadline || vite.exitCode !== null) throw new Error(`Vite did not start: ${logs}`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const configuration = await (await fetch(`${origin}/api/director/agent/config`)).json();
  assert.equal(configuration.protocolVersion, protocol);
  const base = { stageBinding: stageBinding('win7'), chatId: '10000000-0000-4000-8000-000000000088', creativeBrief: { creativeIntent: '', doNotDo: [] }, protocolVersion: protocol, runFence:{projectId:fixture.projectId,episodeId:fixture.episodeId,runId:fixture.runId,attempt:1,token:'10000000-0000-4000-8000-000000000099'}, artifactScope: { projectId: fixture.projectId, episodeId: fixture.episodeId, runId: fixture.runId }, artifacts: fixtures.map(artifact => ({ ref: artifactRef(artifact), summary: artifact.summary })), profileId: 'environment', title: '制作组测试', script: '', assets: [], messages: [{ role: 'user', text: '请所有已点名成员按职责给出简短建议。' }],
    episode: { number: 1, title: '第一集', summary: '', manuscript: lockedManuscript }, scriptCandidates: [proofCandidate],
    team: { members: roles, mentions: roles, roles: {} }, workspaceTools: true, stageCheck: true, stageFraming: proof.evidence.framing };
  async function request(payload) {
    return fetch(`${origin}/api/director/agent/run`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
  }
  const handoffs = new Map();
  async function collect(response) {
    const events = []; let buffer = '';
    for await (const chunk of response.body) {
      buffer += new TextDecoder().decode(chunk);
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n'); const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        if (!line.trim()) continue;
        const event = JSON.parse(line); events.push(event);
        if (event.type === 'stage-check') {
          assert.equal(event.check.script, proofScript);
          let result = {
            status: 'failed', checkedSteps: 0, failedAtLine: 2, issues: [{ line: 2, code: 'line_map', message: '定稿缺少对应 Beat' }],
          };
          if (event.check.candidateArtifact) {
            assert.equal(event.check.mode, 'playback');
            assert.deepEqual(event.check.candidateArtifact, proofCandidate.artifacts.candidate);
            const evidence = { ...proof.evidence, mode: 'playback', limitations: ['sampling_not_continuous'], observation: {
              clock: 'performance', durationMs: 30000, maxSampleGapMs: 28033, complete: false, unobservedMedia: false, viewport: { width: 1280, height: 720 },
              events: [], motions: [], sounds: [],
              samples: [{ line: 2, atMs: 0, sceneId: 'Scene 01', beatId: 'Beat 01', texts: [{ anchor: 'notepad.textarea', text: '证据不足', obscured: false,
                bounds: { x: 20, y: 20, width: 100, height: 50 } }], subtitle: null, camera: { scale: 1, x: 0, y: 0 } }],
            } };
            const runtimeReport = { ...proof, evidence };
            replayCheck = await makeArtifact('script_check', { ...fixture.check.body, checkId: event.check.checkId, runtimeReport }, { upstreamRefs: [proofCandidate.artifacts.candidate] });
            result = { ...runtimeReport, artifacts: { candidate: event.check.candidateArtifact, check: artifactRef(replayCheck) } };
          }
          const receipt = await fetch(`${origin}/api/director/agent/stage-check/${event.check.checkId}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ binding: event.binding, result }) });
          assert.ok(receipt.ok, await receipt.text());
        }
        if (event.type === 'workspace-request') {
          const command = event.command;
          let reply = command.name === 'read_artifact'
            ? { detail: '持久化夹具', output: { artifact: [...fixtures, ...(replayCheck ? [replayCheck] : [])].find(item => item.id === command.data.ref.id) } }
            : command.name === 'submit_qc_report' ? { detail: '静默片段通过', output: { artifact: artifactRef(fixture.qc), summary: '静默片段通过' } } : { error: '不支持的夹具命令' };
          if (command.name === 'begin_handoff') { handoffs.set(event.id, command.record); reply = { detail: '派工已保存', output: { record: command.record, reused: false } }; }
          if (command.name === 'checkpoint_handoff') { const previous = handoffs.get(event.id); const record = { ...previous, toolRounds: command.toolRounds, ...(command.outcome && { outcome: command.outcome }), state: command.outcome ? command.outcome.status === 'DONE' ? 'completed' : 'blocked' : 'running' }; handoffs.set(event.id, record); reply = { detail: '检查点已保存', output: { record } }; }
          const receipt = await fetch(`${origin}/api/director/agent/workspace-receipt/${event.requestId}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({binding:event.binding,result:reply}) });
          assert.ok(receipt.ok, await receipt.text());
        }
      }
    }
    return events;
  }
  assert.equal((await request({ ...base, protocolVersion: 'old' })).status, 409);
  for (const invalid of [undefined, { ...base.stageBinding, stageId: 'test-text' }, { ...base.stageBinding, engineVersion: 'old' },
    { ...base.stageBinding, capabilityVersion: 'old' }, { ...base.stageBinding, prompt: 'override' }]) {
    assert.equal((await request({ ...base, stageBinding: invalid })).status, 409);
  }
  assert.equal((await request({ ...base, manuscriptDecision: { approvalId: fixture.manuscriptApproval.id, artifact: { ...lockedManuscript.artifact, revision: 99 } } })).status, 400);
  assert.equal((await request({ ...base, team: { ...base.team, roles: { visual: {} } } })).status, 400);
  assert.equal((await request({ ...base, team: { ...base.team, roles: { writer: { toolIds: ['generate_image'] } } } })).status, 400);
  const response = await request(base); assert.equal(response.status, 200);
  const events = await collect(response);
  assert.equal(events.some(event => event.type === 'error'), false, JSON.stringify(events));
  for (const role of ['director', ...roles]) {
    assert.ok(events.some(event => event.type === 'message-start' && event.member === role), `${role}: ${JSON.stringify(events)}`);
    assert.ok(completed.has(role), role);
  }
  assert.equal(events.filter(event => event.type === 'tool' && event.tool.name === 'read_skill' && event.tool.state === 'done').length, 7);
  assert.ok(events.some(event => event.type === 'tool' && event.tool.name === 'submit_qc_report' && event.tool.state === 'done'));
  const savedReview = events.find(event => event.type === 'workspace-request' && event.command.name === 'submit_qc_report').command.data.body;
  assert.equal(savedReview.review.auditHash, proofReview.auditHash);
  assert.deepEqual(savedReview.check, artifactRef(fixture.check));
  const teamPlan = await collect(await request({ ...base,
    manuscriptDecision: { action: 'plan', approvalId: fixture.manuscriptApproval.id, artifact: lockedManuscript.artifact },
    messages: [{ role: 'user', text: '先给我看方案，别开拍。' }],
    team: { members: ['art_director', 'sound_designer'], mentions: ['art_director', 'sound_designer'], roles: {} },
  }));
  const teamDraft = teamPlan.find(event => event.designDraft)?.designDraft;
  assert.equal(teamDraft?.visual, '美术成员的桌面');
  assert.equal(teamDraft?.sound, '音效成员的提示音');
  assert.ok(teamDraft?.events && teamDraft.camera);
  const replayEvents = await collect(await request({ ...base,
    messages: [{ role: 'user', text: 'QC_REPLAY_PROBE' }],
    team: { members: ['qc_reviewer'], mentions: [], roles: { qc_reviewer: { responsibilities: 'QC_REPLAY_PROBE' } } },
  }));
  const replayReview = replayEvents.find(event => event.type === 'workspace-request' && event.command.name === 'submit_qc_report')?.command.data.body;
  assert.deepEqual(replayReview?.check, artifactRef(replayCheck));
  assert.equal(replayReview.review.rules.reading, 'unavailable');
  assert.equal(replayReview.review.verdict, 'REVISE');
  const replayRoute = replayEvents.find(event => event.type === 'tool' && event.tool.name === 'delegate_to_member' && event.tool.state === 'done');
  assert.equal(JSON.parse(replayRoute.tool.trace.output).route.action, 'review_notes');
  console.log('PASS: QC replays the same candidate, binds the new receipt and reports missing samples without blocking playback.');
  const shootRequest = doNotDo => ({ ...base, script: proofScript, manuscriptStorage: true,
    creativeBrief: { creativeIntent: '让观众看见她的犹豫', doNotDo },
    messages: [{ role: 'user', text: 'LOCKED_SOURCE_PROBE 让编剧核对当前剧本。' }],
    team: { members: ['writer'], mentions: [], roles: {} },
  });
  const sourceEvents = await collect(await request(shootRequest(['不要配乐'])));
  const changed = await collect(await request(shootRequest(['不要提示音'])));
  const changedTask = changed.find(event => event.type === 'handoff' && event.record.outcome)?.record;
  const sourceHandoff = sourceEvents.find(event => event.type === 'handoff' && event.record.outcome)?.record;
  assert.match(sourceHandoff?.envelope.episodeScriptHash ?? '', /^sha256:/);
  assert.equal(sourceHandoff?.outcome.status, 'DONE');
  assert.equal(changedTask?.outcome.status, 'DONE');
  assert.deepEqual(sourceHandoff.envelope.inputArtifacts, changedTask.envelope.inputArtifacts);
  assert.equal(sourceHandoff.envelope.objective, changedTask.envelope.objective);
  assert.notEqual(sourceHandoff.key, changedTask.key);
  assert.deepEqual(sourceHandoff.envelope.doNotDo, ['不要配乐']);
  assert.deepEqual(changedTask.envelope.doNotDo, ['不要提示音']);
  assert.match(assignedBriefs[0], /不要配乐/);
  assert.match(assignedBriefs[1], /不要提示音/);
  assert.doesNotMatch(assignedBriefs[1], /不要配乐/);
  const lockedRead = sourceEvents.find(event => event.type === 'tool' && event.tool.name === 'read_script' && event.tool.state === 'done');
  assert.equal(JSON.parse(lockedRead?.tool.trace.output).lines, `2: ${proofScript.split('\n')[1]}`);
  const resumed = await collect(await request({ ...base, script: proofScript, manuscriptStorage: true,
    messages: [{ role: 'user', text: '定稿了' }], team: { members: ['writer'], mentions: [], roles: {} },
    recovery: { tasks: [sourceHandoff], outputs: [] },
  }));
  assert.ok(resumed.some(event => event.type === 'handoff' && event.record.id === sourceHandoff.id && event.record.outcome?.status === 'DONE'));
  assert.match(assignedBriefs[2], /不要配乐/);
  assert.match(assignedBriefs[2], /让观众看见她的犹豫/);
  console.log('PASS: same source and objective with different exclusions run separately. Resume retains the first brief and formal script.');

  const duplicateEvents = await collect(await request({ ...base, messages: [{ role: 'user', text: 'DUPLICATE_TOOL_PROBE' }],
    team: { members: ['script_engineer'], mentions: [], roles: {} },
  }));
  const failedCall = duplicateEvents.find(event => event.type === 'tool' && event.tool.name === 'delegate_to_member' && event.tool.state === 'done');
  const { route, handoff } = JSON.parse(failedCall.tool.trace.output);
  assert.equal(route.action, 'check_model_response');
  assert.equal(route.role, 'director');
  assert.deepEqual(handoff.issues[0].path, ['model', 'format']);
  assert.match(handoff.summary, /重复的调用 ID/);
  assert.ok(!duplicateEvents.some(event => event.type === 'tool' && event.tool.name === 'inspect_stage'));
  console.log('PASS: duplicate IDs stop before execution and surface a model error without requesting an upstream rewrite.');

  const readonly = await request({ ...base, messages: [{ role: 'user', text: 'CHECK_READ_ONLY_BOUNDARY' }],
    team: { members: ['qc_reviewer'], mentions: ['qc_reviewer'], roles: { qc_reviewer: { responsibilities: 'CHECK_READ_ONLY_BOUNDARY' } } },
    scriptCandidates: [proofCandidate],
  });
  const qcEvents = await collect(readonly);
  assert.ok(qcEvents.some(event => event.type === 'tool' && event.tool.name === 'test_scene' && event.tool.state === 'error' && event.tool.detail.includes('不能修改')));
  assert.equal(qcEvents.some(event => event.type === 'stage-check'), false);
  const failedTrial = await collect(await request({ ...base, script: proofScript,
    messages: [{ role: 'user', text: 'EMPTY_EDIT_PROBE 请交付 JSONL。' }],
    team: { members: ['script_engineer'], mentions: ['script_engineer'], roles: {} },
  }));
  assert.equal(failedTrial.filter(event => event.type === 'stage-check').length, 1);
  const failedOutcome = failedTrial.find(event => event.type === 'handoff' && event.record.outcome)?.record.outcome;
  assert.equal(failedOutcome?.status, 'NEED_UPSTREAM_FIX');
  assert.deepEqual(failedOutcome.issues, [{ code: 'INVALID_CONTRACT', path: ['lineMap'], message: '定稿缺少对应 Beat', lines: { start: 2, end: 2 } }]);
  console.log('PASS: empty edits run the current script and mapping issues reach the handoff with line numbers.');

  const stopped = await collect(await request({ ...base, script: proofScript,
    messages: [{ role: 'user', text: 'STALL_PROBE 请交付 JSONL。' }],
    team: { members: ['script_engineer'], mentions: ['script_engineer'], roles: {} },
  }));
  assert.equal(stopped.filter(event => event.type === 'stage-check').length, 3);
  assert.equal(stopped.some(event => event.proposal || event.roughCut), false);
  assert.ok(stopped.some(event => event.record?.outcome?.summary.includes('连续三次')));
  assert.ok(stopped.some(event => event.type === 'message-end' && event.text?.includes('请核对原稿节拍')));
  console.log('PASS: repeated unchanged trials return to the director without a fake cut.');

  for (const reviewed of [false, true]) {
    const proposalResponse = await request({ ...base, messages: [{ role: 'user', text: reviewed ? 'SUBMIT_GATED 请提交候选' : 'SUBMIT_GATED USE_RECEIPT 请提交候选' }], team: { members: [], mentions: [], roles: {} },
      scriptCandidates: [{ ...proofCandidate, ...(reviewed ? { qcReview: proofReview, artifacts: { ...proofCandidate.artifacts, qc: artifactRef(fixture.qc) } } : {}) }] });
    const result = await collect(proposalResponse);
    assert.equal(result.some(event => event.type === 'tool' && event.tool.name === 'propose_script_edits' && event.tool.state === 'done'), true);
    assert.equal(result.find(event => event.type === 'message-end' && event.proposal)?.proposal.checkId, proofId);
  }

  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 960 });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('win7-stage:studio:role-settings', JSON.stringify({ visual: { profileId: 'fake-old-model' } }));
    localStorage.setItem('lucid-screenlife-ai-director:studio:skills', JSON.stringify({ custom: [{ id: 'local:old', name: '旧技能', instructions: '旧记录', description: 'old' }] }));
  });
  await page.goto(`${origin}/studio`); await page.waitForSelector('.studio-chat-welcome');
  const created = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const id = 'local-seven-crew-test';
    await db.createProject({ stageId: 'win7', id, title: '七人制作组', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [ep] = await db.listEpisodes(id); const [chat] = await db.listChats(id);
    const photo = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    const [asset] = await db.addProjectFiles(id, [new File([photo], '封面照片.jpg', { type: 'image/jpeg' })]);
    await db.updateChat(id, chat.id, row => ({ ...row, memberSettings: { art_director: { toolIds: ['read_script', 'list_assets', 'set_publication_artwork'] } } }));
    return { id, episode: ep.id, chat: chat.id, asset: asset.id };
  });
  const url = `${origin}/studio?story=${created.id}&chat=${created.chat}`;
  await page.goto(url); await page.waitForSelector('.studio-chat-welcome');
  assert.equal(await page.$$eval('.studio-starter-card', els => els.length), 7);
  assert.equal(await page.$('.studio-team-actions'), null, 'Welcome state duplicates its member controls');
  await page.waitForSelector('.studio-welcome-stack .studio-member-icon[data-motion="active"]');
  assert.equal(await page.$$eval('.studio-starter-card .studio-starter-icon', icons => icons.length), 7);
  const faceSelector = '.studio-welcome-stack .studio-member-icon > svg > g > g';
  const portrait = await page.$eval('.studio-welcome-stack .studio-member-icon', element => { const rect = element.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; });
  await page.mouse.move(portrait.x + 150, portrait.y + 60);
  await page.waitForFunction(selector => parseFloat(document.querySelector(selector).style.translate) > 1, {}, faceSelector);
  await page.mouse.move(portrait.x - 150, portrait.y - 60);
  await page.waitForFunction(selector => parseFloat(document.querySelector(selector).style.translate) < -1, {}, faceSelector);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.waitForFunction(() => !document.querySelector('.studio-member-icon[data-motion]'));
  assert.equal(await page.$eval(faceSelector, element => element.style.translate), '');
  await page.hover('.studio-starter-card[data-role=writer]');
  await page.waitForSelector('.studio-starter-hint [data-role=writer]');
  assert.match(await page.$eval('.studio-starter-hint', el => el.textContent), /邀请编剧入群/);
  assert.equal(await page.$eval('.studio-starter-card[data-role=writer] .studio-starter-icon', el => el.getAnimations({ subtree: true }).length), 0);
  await page.mouse.move(1, 1);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.waitForSelector('.studio-welcome-stack .studio-member-icon[data-motion="active"]');
  await page.click('button[aria-label="邀请剧组成员"]'); await page.waitForSelector('.studio-members-dialog');
  assert.equal(await page.$('.studio-members-dialog .studio-member-icon[data-motion]'), null);
  assert.equal(await page.$$eval('.studio-members-dialog [data-invite-member]', items => items.length), roles.length);
  assert.equal(await page.$('#studio-chat-name'), null);
  await page.click('button[aria-label="重命名对话"]');
  await page.waitForFunction(() => document.activeElement.id === 'studio-chat-name');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === '重命名对话');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.studio-members-dialog'));
  await page.waitForFunction(() => document.activeElement.matches('.studio-welcome-invite'));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'avatar-welcome.png') });

  await page.click('.studio-start-resource[aria-label^="引用到对话"]');
  await page.waitForFunction(() => document.querySelector('.studio-composer textarea').value.includes('@封面照片.jpg'));
  for (const role of roles) {
    await page.click(`.studio-starter-card[data-role=${role}]`);
    await page.waitForFunction(count => document.querySelector('.studio-welcome-roster')?.textContent.includes(`${count} 位 AI`), {}, roles.indexOf(role) + 2);
    await page.waitForFunction(name => document.querySelector('.studio-composer textarea').value.includes(`@${name}`), {}, names[roles.indexOf(role)]);
    if (role === 'writer') assert.match(await page.$eval('.studio-composer textarea', el => el.value), /@封面照片\.jpg/);
    await page.$eval('.studio-composer textarea', el => { el.focus(); el.select(); }); await page.keyboard.press('Backspace');
  }
  assert.equal(await page.$('button[aria-label="邀请剧组成员"]'), null);
  assert.equal(await page.$eval('.studio-welcome-overflow', el => el.textContent), '+2');
  const sendKey = '[data-composer-send]';
  assert.ok(await page.$(`${sendKey}[data-face=send]:disabled`));
  const projectPicker = '.studio-composer-scope [aria-label="选择项目"]';
  await page.click(projectPicker);
  const currentProject = '.studio-project-options [role=option][data-state=checked]';
  await page.waitForSelector(currentProject);
  assert.match(await page.$eval(currentProject, el => el.textContent), /七人制作组.*Windows 7/);
  await page.keyboard.press('Escape');
  await page.waitForSelector(`${projectPicker}:focus`);
  await page.click('[data-model-selector-trigger]');
  await page.waitForSelector('[data-model-selector-panel] [role=radio][aria-checked=true] [data-model-selection]');
  assert.ok(await page.$('[data-model-selector-panel] [aria-label="管理角色与模型"]'));
  for (const width of [320, 390]) {
    await page.setViewport({ width, height: width === 320 ? 568 : 844 });
    await page.waitForFunction(() => {
      const thread = document.querySelector('.studio-thread[data-empty=true]');
      return thread && thread.offsetWidth === thread.clientWidth && thread.scrollWidth === thread.clientWidth
        && getComputedStyle(thread).overflowY === 'auto' && getComputedStyle(thread).scrollbarWidth === 'none';
    });
    await page.waitForFunction(() => {
      const panel = document.querySelector('[data-model-selector-panel]');
      if (!panel || getComputedStyle(panel).opacity !== '1') return false;
      const box = panel.getBoundingClientRect();
      const chat = document.querySelector('.studio-thread').getBoundingClientRect();
      return box.top >= chat.top && box.bottom <= chat.bottom && box.left >= chat.left && box.right <= chat.right
        && panel.scrollWidth <= panel.clientWidth;
    });
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-model-selector-panel]', { hidden: true });
  assert.ok(await page.$('[data-model-selector-trigger]:focus'));
  await page.click('button[aria-label="点名成员或引用资源"]');
  await page.waitForFunction(() => {
    const menu = document.querySelector('[data-composer-mentions]');
    if (!menu) return false;
    const box = menu.getBoundingClientRect();
    const chat = document.querySelector('.studio-thread').getBoundingClientRect();
    return box.top >= chat.top && box.bottom <= chat.bottom && box.height > 100;
  });
  await page.click('[data-mention-option][data-mention-source="member:writer"]');
  assert.ok(await page.$(`${sendKey}[data-mention-source="member:writer"]:enabled`));
  await page.keyboard.sendCharacter('@摄影 @编剧 拍一段空镜。');
  assert.ok(await page.$(`${sendKey}:not([data-mention-source])`));
  await page.waitForFunction(() => document.querySelectorAll('[data-context-chip] .studio-member-icon').length === 2);
  const writerChip = '[data-context-chip][data-mention-source="member:writer"]';
  await page.hover(`${writerChip} button`);
  await page.waitForFunction(() => document.querySelectorAll('[data-composer-backdrop] mark[data-highlighted]').length === 2);
  await page.click(`${writerChip} button[aria-label="移除 编剧"]`);
  assert.equal(await page.$eval('.studio-composer textarea', el => el.value), '@摄影 拍一段空镜。');
  assert.ok(await page.$('[data-context-chip] [data-member="cinematographer"]'));
  assert.ok(await page.$(`${sendKey}[data-mention-source="member:cinematographer"]`));
  await page.$eval('.studio-composer textarea', el => { el.focus(); el.setSelectionRange(4, 4); });
  await page.keyboard.down('Shift');
  await page.waitForSelector(`${sendKey}[data-face=newline]`);
  await page.click(sendKey);
  await page.keyboard.up('Shift');
  assert.equal(await page.$eval('.studio-composer textarea', el => el.value), '@摄影 \n拍一段空镜。');
  console.log('PASS: model menu stays in the chat on resize and the send key follows single/group mentions and Shift.');
  await page.$eval('.studio-composer textarea', el => { el.focus(); el.select(); });
  await page.keyboard.press('Backspace');
  await page.setViewport({ width: 1440, height: 960 });
  console.log('PASS: mobile mention picker stays visible, repeated mentions share one chip and removal preserves the other role.');
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g01-seven-crew.png') });
  if (screenshots && process.env.AVATAR_MOTION_CAPTURE === '1') {
    const bounds = await page.$eval('.studio-chat-welcome', element => { const rect = element.getBoundingClientRect(); return { x: Math.round(rect.x + rect.width / 2 - 260), y: Math.round(rect.y - 16), width: 520, height: Math.round(rect.height + 32) }; });
    await mkdir(join(screenshots, 'frames'), { recursive: true });
    for (let index = 0; index < 60; index++) {
      const angle = index / 60 * Math.PI * 2;
      await page.mouse.move(bounds.x + 260 + Math.cos(angle) * 240, bounds.y + 35 + Math.sin(angle) * 140);
      await new Promise(resolve => setTimeout(resolve, 80));
      await page.screenshot({ path: join(screenshots, 'frames', `${String(index).padStart(3, '0')}.png`), clip: bounds });
    }
  }

  await page.click('.studio-welcome-overflow'); await page.waitForSelector('.studio-members-dialog');
  assert.equal(await page.$$eval('.studio-members-list li', els => els.length), 8);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.studio-members-dialog'));
  await page.type('.studio-composer textarea', `@美术 请使用 asset:${created.asset} 保存封面草稿。`);
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(async data => (await (await import('/src/studio/projectStore.ts')).getEpisodeForExport(data.id, data.episode)).publicationArtwork?.cover?.ref === `asset:${data.asset}`, {}, created);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.ok(await page.$('[data-chat-message=assistant]'));
  assert.ok(await page.$('.studio-team-actions'));
  assert.equal(await page.$('.studio-member-icon[data-motion]'), null, 'Completed replies kept animating');
  await page.goto(`${origin}/studio/settings?story=${created.id}`); await page.waitForSelector('.studio-role-row');
  assert.equal(await page.$$eval('.studio-role-row', els => els.length), 7);
  assert.ok(!await page.evaluate(() => document.body.innerText.includes('fake-old-model')));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g01-role-models.png') });
  await page.click('button[aria-label="配置美术角色"]'); await page.waitForSelector('.studio-role-dialog');
  await page.waitForSelector('.studio-role-dialog [aria-label="分配技能 视觉连续性"]');
  const rolePanel = () => page.$eval('.studio-role-dialog', dialog => {
    const content = dialog.querySelector('[role=tabpanel]:not([hidden])');
    return [dialog.clientHeight, dialog.scrollHeight - dialog.clientHeight, content.scrollHeight > content.clientHeight];
  });
  const [roleHeight, outerOverflow, scrollsInside] = await rolePanel();
  assert.equal(outerOverflow, 0);
  assert.ok(scrollsInside);
  await page.type('[aria-label="筛选技能"]', '视觉连续性');
  assert.equal(await page.$$eval('.studio-role-permissions [role=switch]', list => list.length), 1);
  await page.click('.studio-role-dialog [role=tab]:nth-child(2)');
  await page.waitForSelector('[aria-label="授权工具 设置发布封面和图片标题"]');
  assert.equal(await page.$('[aria-label="授权工具 提交剧本提案"]'), null);
  assert.equal(await page.$eval('[aria-label="筛选工具"]', filter => filter.value), '');
  await page.click('.studio-role-dialog [role=tab]:nth-child(3)');
  assert.equal((await rolePanel())[0], roleHeight);
  await page.type('#studio-role-skills', 'discarded draft');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.studio-role-dialog', { hidden: true });
  await page.click('button[aria-label="配置美术角色"]');
  await page.waitForSelector('.studio-role-dialog');
  await page.click('.studio-role-dialog [role=tab]:nth-child(3)');
  assert.equal(await page.$eval('#studio-role-skills', input => input.value), '');
  await page.keyboard.press('Escape');
  await page.goto(`${origin}/studio/skills?story=${created.id}`); await page.waitForSelector('.studio-skill-list');
  assert.equal(await page.$$eval('.studio-skill-list li', els => els.length), 10);
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  const send = async text => {
    await page.waitForSelector('.studio-composer textarea');
    await page.focus('.studio-composer textarea'); await page.keyboard.sendCharacter(text); await page.click('button[aria-label="发送消息"]');
    await page.waitForFunction(() => Boolean(document.querySelector('button[aria-label="停止回复"]')));
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'), { timeout: 25000 });
  };
  const draftProject = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-story-review';
    await store.createProject({ stageId: 'win7', id, title: '日记', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    return { id, chat: chat.id, episode: chat.episodeId };
  });
  await page.goto(`${origin}/studio?story=${draftProject.id}&chat=${draftProject.chat}`);
  await page.waitForSelector('.studio-composer textarea');
  const storyState = () => page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const chat = await store.getChat(data.id, data.chat);
    const drafts = (await store.listResources(data.id)).filter(item => item.kind === 'manuscript').sort((a,b) => a.createdAt - b.createdAt);
    const [episode] = await store.listEpisodes(data.id);
    const runs = await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id, data.chat);
    return { members: chat.members, selected: episode.selectedManuscriptId, drafts, latestRun: runs[0]?.status,
      cards: chat.messages.flatMap(item => item.manuscriptProposal ?? []),
      problems: chat.messages.flatMap(item => item.failure ?? []),
      envelopes: chat.messages.flatMap(item => item.handoff?.envelope ?? []) };
  }, draftProject);
  await send('DRAFT_REVIEW_PROBE 想打磨一个青春故事，男主写日记。');
  assert.deepEqual((await storyState()).members, []);
  assert.equal((await storyState()).drafts.length, 0);
  await send('三集，请写第一版原稿。');
  const firstDraft = await storyState();
  assert.deepEqual(firstDraft.problems, []);
  assert.deepEqual(firstDraft.members, ['writer']);
  assert.equal(firstDraft.cards.length, 1);
  assert.equal(firstDraft.cards[0].status, 'pending');
  await page.click('[aria-label="更多原稿操作"]');
  await page.waitForSelector('.studio-project-menu [role=menuitem]');
  await page.evaluate(() => [...document.querySelectorAll('.studio-project-menu [role=menuitem]')].find(el => el.textContent.includes('暂不采用')).click());
  await page.waitForFunction(() => !document.querySelector('.studio-finalization-card .studio-proposal-actions'));
  await send('让编辑重写一个吧');
  const rewritten = await storyState();
  assert.deepEqual(rewritten.problems, []);
  assert.deepEqual(rewritten.cards.map(card => card.status), ['rejected', 'pending']);
  assert.equal(rewritten.drafts[1].title, '日记的空白页');
  assert.deepEqual(rewritten.drafts[1].parent, rewritten.drafts[0].artifact);
  assert.equal(rewritten.selected, undefined);
  await send('对比第一版和第二版原稿，你更喜欢哪一版？');
  assert.deepEqual(await storyState(), rewritten, 'An editorial comparison must not change drafts, approvals or crew');
  await page.waitForFunction(() => document.body.innerText.includes('我更喜欢第二版。'));
  const beforeView = storyRequests;
  await send('让我看看呢');
  await page.waitForSelector('.studio-draft-reader');
  assert.match(await page.$eval('.studio-draft-reader', el => el.textContent), /场末留白/);
  assert.match(await page.$eval('.studio-draft-reader', el => el.textContent), /日记的空白页/);
  assert.equal(await page.$eval('.studio-draft-reader', reader => {
    const card = reader.closest('.creation-paper');
    return reader.querySelector('.studio-manuscript > h1')?.textContent === '日记的空白页' && !card.querySelector(':scope > h3');
  }), true, 'The full manuscript and its review card should share one title');
  assert.equal(storyRequests, beforeView, 'Displaying the stored draft should not prompt a model');
  await send('可以试试用大型颜文字');
  const revision = await storyState();
  assert.deepEqual(revision.problems, []);
  assert.equal(revision.drafts.length, 3);
  assert.equal(revision.drafts[2].text, rewritten.drafts[1].text.replace('自制表情包', '大型颜文字'));
  assert.deepEqual(revision.drafts[2].parent, rewritten.drafts[1].artifact);
  assert.ok(revision.envelopes.every(task => !task.episodeScriptHash));
  assert.equal(revision.envelopes[2].inputArtifacts[0].id, rewritten.drafts[1].id);
  await page.reload();
  await page.waitForSelector('.studio-finalization-card .studio-proposal-actions');
  assert.equal(await page.$$eval('.studio-finalization-card .studio-proposal-actions', els => els.length), 1);
  const latestCard = (await page.$$('.studio-finalization-card')).at(-1);
  const readDraft = await latestCard.$('.studio-draft-links button:first-child');
  await readDraft.click();
  assert.equal(await readDraft.evaluate(button => button.getAttribute('aria-expanded')), 'true');
  assert.match(await latestCard.$eval('.studio-draft-reader', el => el.textContent), /大型颜文字/);
  await (await latestCard.$('.studio-draft-links button:nth-child(2)')).click();
  await page.waitForFunction(() => document.querySelectorAll('.studio-draft-reader').length >= 2);
  assert.equal(await readDraft.evaluate(button => button.getAttribute('aria-expanded')), 'false');
  assert.match(await latestCard.evaluate(card => card.innerText), /大型颜文字/);
  for (const width of [320, 390, 1440]) {
    await page.setViewport({ width, height: width === 1440 ? 960 : 844 });
    const bar = await latestCard.$('.studio-draft-links');
    await page.waitForFunction(bar => {
      const buttons = [...bar.querySelectorAll('button')];
      return buttons.length === 2 && buttons.every(button => button.querySelector('svg') &&
        button.offsetTop === buttons[0].offsetTop && button.scrollWidth <= button.clientWidth + 1) &&
        bar.scrollWidth <= bar.clientWidth + 1 && bar.getBoundingClientRect().right <= innerWidth;
    }, { timeout: 3000 }, bar);
    if (screenshots) {
      await latestCard.screenshot({ path: join(screenshots, width === 1440 ? 'draft-diff.png' : `draft-diff-${width}.png`) });
      await page.screenshot({ path: join(screenshots, `draft-page-${width}.png`) });
    }
  }
  await (await latestCard.$('[aria-label="提修改意见"]')).click();
  await page.waitForFunction(() => document.querySelector('.studio-composer textarea').value.includes('第 3 版原稿'));
  await page.$eval('.studio-composer textarea', el => { el.focus(); el.select(); });
  await page.keyboard.press('Backspace');
  await send('让我看看第一版原稿');
  assert.equal((await storyState()).cards.at(-1).artifact.id, rewritten.drafts[0].id);
  assert.equal(writingAttempts, 3);
  await send('请修改原稿，测试缺少材料');
  const blocked = await storyState();
  assert.equal(writingAttempts, 4);
  assert.equal(blocked.latestRun, 'failed');
  assert.match(blocked.problems.at(-1), /补充结尾/);
  assert.equal(blocked.drafts.length, 3);
  console.log('PASS: discussion, writer-only first draft, rejection and rewrite, stored review, targeted edit, diff, version selection and blocked dispatch.');
  const freshChat = await page.evaluate(async ({ id, episode }) => {
    const store = await import('/src/studio/projectStore.ts');
    for (let i = 0; i < 5; i++) await store.createChat(id, episode);
    const invited = await store.createChat(id, episode);
    await store.updateChat(id, invited.id, chat => ({ ...chat, messages: [
      { id: crypto.randomUUID(), role: 'system', member: 'writer', membershipEvent: 'joined', text: '编剧已加入' },
    ] }));
    return (await store.createChat(id, episode)).id;
  }, draftProject);
  await page.goto(`${origin}/studio?story=${draftProject.id}&chat=${freshChat}`);
  await page.waitForSelector('.studio-start-resources');
  assert.equal(await page.$$eval('.studio-start-resource[aria-label^="继续对话"]', items => items.length), 1);
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const buttons = [...document.querySelectorAll('.studio-starter-card')];
    return buttons.length === 7 && buttons[0].offsetTop === buttons[3].offsetTop &&
      buttons[4].offsetTop > buttons[3].offsetTop && buttons[4].offsetTop === buttons[6].offsetTop;
  });
  await page.click('.studio-start-resource[aria-label^="查看原稿"]');
  const previewTitle = await page.waitForSelector('.studio-finder-look-dialog [data-slot="dialog-title"]');
  assert.equal(await previewTitle.evaluate(el => el.textContent), blocked.drafts.at(-1).title);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.studio-finder-look-dialog', { hidden: true });
  await page.setViewport({ width: 1440, height: 960 });
  console.log('PASS: welcome shortcuts preserve references, skip empty threads and open the latest manuscript on mobile.');
  const novel = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-novel-probe';
    await store.createProject({ stageId: 'win7', id, title: '骑车去看日落吧', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    return { id, chat: chat.id };
  });
  await page.goto(`${origin}/studio?story=${novel.id}&chat=${novel.chat}`);
  await page.waitForSelector('.studio-composer textarea');
  await send('参考下面文章的文风，写一篇恐怖悬疑推理小说。\n========\n有人喊了一声，直接开拍。');
  const proseState = () => page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const chat = await store.getChat(data.id, data.chat);
    const drafts = (await store.listResources(data.id)).filter(item => item.kind === 'manuscript');
    return { members: chat.members, cards: chat.messages.filter(item => item.manuscriptProposal?.status === 'pending').length,
      text: drafts.map(item => item.text), comment: chat.messages.at(-1).text };
  }, novel);
  const prose = await proseState();
  assert.deepEqual(prose, { members: ['writer'], cards: 1, text: ['她骑得很慢，怕先到海边。'], comment: '原稿已保存，等你审阅。' });
  console.log('PASS: writer receives only the author request and sample, then the studio saves the prose and opens one review card.');
  await send('帮我审稿，只提建议，别改原文。');
  const afterReview = await proseState();
  assert.match(afterReview.comment, /没有发现明确矛盾。.*第1版 · 第1行 「怕先到海边」/s);
  assert.deepEqual({ ...afterReview, comment: prose.comment }, prose);
  console.log('PASS: editorial reading and comparison cite the selected drafts, preserve the originals and omit writing samples.');
  await send('只按编辑第二条修改，其他不要改。');
  const edited = await proseState();
  assert.deepEqual(edited.text.sort(), ['她骑得很慢，怕先到海边。', '她把脚从踏板上拿下来，怕先到海边。'].sort());
  assert.equal(edited.cards, 1);
  console.log('PASS: the writer gets only the selected grounded note and saves a separate prose revision.');
  await send('用第二版原稿，先给我一份拍摄方案。拍成一页骑行日记，只用已有素材。');
  const draftPlan = '.studio-design-card';
  await page.waitForSelector(draftPlan);
  if (await page.$(`${draftPlan} [aria-expanded=false]`)) await page.click(`${draftPlan} [aria-expanded=false]`);
  await page.click(`${draftPlan} .studio-design-actions button:last-child`);
  await page.waitForSelector('.studio-proposal', { timeout: 18000 });
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(manuscriptTrials, 2);
  const rehearsal = await page.evaluate(async ({ id, chat }) => {
    const store = await import('/src/studio/projectStore.ts');
    const saved = await store.getChat(id, chat);
    const [episode] = await store.listEpisodes(id);
    const shots = saved.messages.flatMap(message => message.proposal ? [message.proposal] : []);
    const source = (await store.listResources(id)).find(item => item.kind === 'manuscript' && item.text.includes('踏板'));
    const plan = saved.messages.find(message => message.designPlan).designPlan;
    return { count: shots.length, pending: shots[0].status, script: shots[0].script, coverage: shots[0].checkReport.evidence.coverage,
      applied: Boolean(episode.script || episode.selectedManuscriptId), source: plan.manuscript?.id === source.id };
  }, novel);
  assert.deepEqual(rehearsal, { count: 1, pending: 'pending', script: diaryCut, coverage: 'full', applied: false, source: true });
  console.log('PASS: a selected prose revision reaches rehearsal without the sample or critique, recovers from a bad operation and stays unapproved.');
  const sequelChat = await page.evaluate(async ({ id }) => {
    const store = await import('/src/studio/projectStore.ts');
    const [episode] = await store.listEpisodes(id);
    const draft = (await store.listResources(id)).find(item => item.kind === 'manuscript' && item.text === '她骑得很慢，怕先到海边。');
    await store.selectEpisodeManuscript(id, episode.id, draft.id);
    const { chat } = await store.createEpisode(id, '再等一等', '');
    const author = crypto.randomUUID();
    await store.updateChat(id, chat.id, row => ({ ...row, messages: [{ id: author, role: 'assistant', member: 'director', text: '新稿' }] }));
    await store.saveAgentManuscript(id, chat.id, author, crypto.randomUUID(),
      { title: '再等一等', markdown: '她下车等他。', scenes: [], idempotencyKey: crypto.randomUUID() });
    return chat.id;
  }, novel);
  await page.goto(`${origin}/studio?story=${novel.id}&chat=${sequelChat}`);
  await send('核对这版和上一集定稿，有没有穿帮？');
  const continuity = await page.evaluate(async (id, chat) => {
    const store = await import('/src/studio/projectStore.ts');
    return (await store.getChat(id, chat)).messages.at(-1);
  }, novel.id, sequelChat);
  assert.equal(continuity.failure, undefined);
  assert.match(continuity.text, /第1集定稿 · 第1行 「她骑得很慢，怕先到海边。」/);
  console.log('PASS: the editor reads the approved previous episode alongside the current draft.');
  let firstContinuation;
  for (const revised of [false, true]) {
    const next = await page.evaluate(async (id, revised) => {
      const store = await import('/src/studio/projectStore.ts');
      const [first] = await store.listEpisodes(id);
      const source = (await store.listResources(id)).find(item => item.kind === 'manuscript' &&
        item.text.startsWith(revised ? '她把脚从踏板上拿下来' : '她骑得很慢'));
      if (revised) await store.selectEpisodeManuscript(id, first.id, source.id);
      const { chat } = await store.createEpisode(id, revised ? '推着车' : '日落', '');
      return { chat: chat.id, source: source.artifact };
    }, novel.id, revised);
    await page.goto(`${origin}/studio?story=${novel.id}&chat=${next.chat}`);
    await send('参考第一集定稿，写一篇小说。');
    const result = await page.evaluate(async (id, chat) => {
      const store = await import('/src/studio/projectStore.ts');
      const saved = await store.getChat(id, chat);
      const drafts = (await store.listResources(id)).filter(item => item.kind === 'manuscript');
      const current = drafts.find(item => item.chatId === chat);
      return { current, all: drafts.map(item => item.text), last: saved.messages.at(-1).text };
    }, novel.id, next.chat);
    assert.equal(result.current?.text, revised ? '她推着车走。' : '他终于追上了她。', result.last);
    assert.deepEqual(result.current.episodeSources, [{ episodeNumber: 1, artifact: next.source }]);
    assert.equal(result.current.parent, undefined);
    assert.ok(result.all.includes('他终于追上了她。'));
    const note = '.creation-paper .studio-manuscript-sources';
    await page.waitForSelector(note, { timeout: 4000 });
    assert.equal(await page.$eval(note, el => el.innerText), `续写时参考了第 1 集 V${revised ? 2 : 1}`);
    if (!revised) firstContinuation = result.current;
  }
  await page.goto(`${origin}/studio?story=${novel.id}&chat=${firstContinuation.chatId}`);
  await page.waitForSelector('.creation-paper .studio-manuscript-sources strong');
  assert.match(await page.$eval('.creation-paper .studio-manuscript-sources', el => el.innerText), /第 1 集 V1（已换稿）/);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'continuation.png') });
  await page.goto(`${origin}/studio/episodes?story=${novel.id}&episode=${encodeURIComponent(firstContinuation.artifact.episodeId)}`);
  const draftTab = '.studio-episode-sectionbar [role="tab"]:last-child';
  await page.waitForSelector(draftTab);
  await page.click(draftTab);
  await page.waitForSelector('.studio-episode-drafts .studio-manuscript-sources strong');
  assert.match(await page.$eval('.studio-episode-drafts .studio-manuscript-sources', el => el.innerText), /第 1 集 V1（已换稿）/);
  console.log('PASS: changing the approved episode changes only the next continuation and preserves earlier prose.');
  const design = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-design';
    await store.createProject({ stageId: 'win7', id, title: '方案试拍', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    return { id, chat: chat.id, episode: chat.episodeId };
  });
  await page.goto(`${origin}/studio?story=${design.id}&chat=${design.chat}`);
  await page.waitForSelector('.studio-composer textarea');
  await page.$eval('.studio-composer textarea', async composer => {
    const audio = await (await fetch('/sounds/qq2010/msg.wav')).blob();
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([audio], '方案参考音.wav', { type: 'audio/wav' }));
    composer.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData }));
  });
  await send('先给我看方案，别开拍。她收到消息，想回又忍住。别拍成惊悚片。');
  const card = '.studio-design-card';
  const savePlan = `${card} .studio-design-actions button:first-child`;
  const shootPlan = `${card} .studio-design-actions button:last-child`;
  const checkPlan = async (predicate, timeout = 7000) => {
    try { await page.waitForFunction(predicate, { timeout }); }
    catch (error) { console.error(await page.evaluate(() => document.body.innerText.slice(-1600)), errors); throw error; }
  };
  await checkPlan(() => document.querySelector('.studio-design-card'));
  assert.equal(await page.evaluate(async id => (await (await import('/src/studio/artifactStore.ts')).listArtifacts(id)).filter(item => item.ref.kind === 'design_sheet').length, design.id), 0);
  await page.click(`${card} [role=tab]:nth-child(2)`);
  if (screenshots) {
    await page.waitForFunction(() => document.querySelector('.studio-design-card')?.innerText.includes('900 毫秒'));
    await page.screenshot({ path: join(screenshots, 'design.png') });
  }
  await page.click(`${card} .studio-design-head button:last-child`);
  await page.focus(`${card} textarea`);
  await page.$eval('.studio-design-card textarea', element => element.select());
  await page.keyboard.sendCharacter('## Scene 02 / Beat 01\n镜头停在输入框，删完后留 1400 毫秒。');
  await page.click(`${card} [role=tab]:nth-child(4)`);
  await page.$eval(`${card} textarea[aria-label="想保留的效果和原因"]`, el => { el.focus(); el.select(); });
  await page.keyboard.sendCharacter('让观众看见她的犹豫，因为这场没有对白');
  await page.click(`${card} [role=tab]:nth-child(3)`);
  await page.click(`${card} .studio-design-head button:last-child`);
  assert.match(await page.$eval(`${card} .studio-design-cues`, el => el.innerText), /保持原桌面[\s\S]*只响一次消息音/);
  await page.click(savePlan);
  await checkPlan(() => document.querySelector('.studio-design-head')?.textContent.includes('已保存'));
  await page.setViewport({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector(`${card} [aria-expanded=false]`);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'design-mobile.png') });
  assert.ok(await page.$eval(card, el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
  await page.click(`${card} [aria-expanded=false]`);
  await page.click(`${card} [role=tab]:nth-child(4)`);
  assert.match(await page.$eval(card, el => el.innerText), /让观众看见她的犹豫，因为这场没有对白[\s\S]*别拍成惊悚片/);
  assert.ok(await page.$eval(`${card} [role=tablist]`, el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'design-brief-mobile.png') });
  await page.click(`${card} [role=tab]:nth-child(2)`);
  assert.match(await page.$eval(card, el => el.innerText), /1400 毫秒/);
  assert.equal(designTrials, 0);
  assert.ok(await page.evaluate(async data => {
    const chat = await (await import('/src/studio/projectStore.ts')).getChat(data.id, data.chat);
    return !chat.messageQueue?.items.length && chat.messages.find(item => item.designPlan).designPlan.versions.length === 1;
  }, design));
  await page.click(shootPlan);
  for (let n = 0; !interruptedDesign && n < 100; n++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(interruptedDesign, 'The first design assignment never started');
  await page.reload();
  const resumeDesign = '.studio-run-recovery button[aria-label="继续任务"]';
  await page.waitForSelector(resumeDesign);
  await page.click(resumeDesign);
  await checkPlan(() => document.querySelector('.studio-proposal'), 18000);
  await page.click(`${card} [aria-expanded=false]`);
  await page.click(`${card} [role=tab]:nth-child(2)`);
  await checkPlan(() => !document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(designTrials, 1);
  await page.click(`${card} .studio-design-head button:last-child`);
  await page.$eval(`${card} textarea`, el => { el.focus(); el.select(); });
  await page.keyboard.sendCharacter('## Scene 02 / Beat 01\n停顿。\n## Scene 02 / Beat 01\n慢推。');
  await page.click(`${card} [aria-label="第 2 段的位置"]`);
  await page.waitForSelector('[role=option]');
  await page.$$eval('[role=option]', options => options.find(option => option.textContent === 'Scene 01 / Beat 01').click());
  await checkPlan(() => !document.querySelector('.studio-design-location'));
  assert.match(await page.$eval(`${card} textarea`, el => el.value), /Scene 01 \/ Beat 01\n慢推/);
  const result = await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const { saveDesignPlan, loadDesignDecision } = await import('/src/studio/designPlanStore.ts');
    const { readArtifact } = await import('/src/studio/artifactStore.ts');
    const chat = await store.getChat(data.id, data.chat);
    const id = chat.messages.find(item => item.designPlan).id;
    const save = (edits, shoot = false) => saveDesignPlan(data.id, data.chat, id, { revision: 1, edits, shoot });
    await save({}, true);
    await Promise.all([save({ visual: '全片暖色' }), save({ sound: '只保留一声提示' })]);
    const collision = await save({ visual: '冷色' }).then(() => false, error => error.conflicts?.includes('visual'));
    const staleShoot = await save({}, true).then(() => false, error => error.conflicts?.includes('sound'));
    const updated = await store.getChat(data.id, data.chat);
    const plan = updated.messages.find(item => item.id === id).designPlan;
    const candidate = await readArtifact({ projectId: data.id, episodeId: data.episode, actor: 'owner' }, chat.messages.find(item => item.proposal?.roughCut).proposal.artifacts.candidate);
    // Drop one section without writing any replacement, then race two explicit shoots with unsaved edits.
    const write = (revision, edits, shoot) => saveDesignPlan(data.id, data.chat, id, { revision, edits, shoot });
    const removed = await write(3, { visual: '' }, false);
    const deleted = removed.messages.find(item => item.id === id).designPlan;
    if (plan.attachments.length !== 1 || plan.assets.length !== 1 || plan.attachments[0].id !== plan.assets[0].id) throw Error('方案未锁定唯一附件');
    if (candidate.body.creativeBrief.creativeIntent !== '让观众看见她的犹豫，因为这场没有对白' || candidate.body.creativeBrief.doNotDo.join() !== '别拍成惊悚片') throw Error('恢复后作者取舍丢失');
    if (deleted.versions.length !== 4 || deleted.versions[3].refs.visual) throw Error('移除分区未保存');
    await Promise.all([write(4, { visual: '恢复原桌面' }, true), write(4, { visual: '恢复原桌面' }, true)]);
    const afterRace = await store.getChat(data.id, data.chat);
    if (afterRace.messageQueue.items.length !== 1 || afterRace.messageQueue.items[0].designPick.revision !== 5) throw Error('并发开拍未去重');
    const adjusted = await write(5, { doNotDo: '不要提示音' }, false);
    const latest = adjusted.messages.find(item => item.id === id).designPlan.versions;
    if (latest[5].creativeBrief.doNotDo.join() !== '不要提示音' || JSON.stringify(latest[5].refs) !== JSON.stringify(latest[4].refs)) throw Error('仅修改禁区时未保留设计单');
    const conflict = await write(5, { doNotDo: '不要配乐' }, false).then(() => false, error => error.conflicts?.includes('doNotDo'));
    if (!conflict) throw Error('并发编辑覆盖了禁区');
    const cleared = await write(6, { doNotDo: '' }, false);
    const pick = revision => loadDesignDecision(cleared, { planId: id, revision });
    if ((await pick(1)).creativeBrief.doNotDo.join() !== '别拍成惊悚片' || (await pick(7)).creativeBrief.doNotDo.length) throw Error('清空禁区影响了其他版本');
    await store.updateEpisode(data.id, data.episode, episode => ({ ...episode, revision: episode.revision + 1 }));
    const blocked = await write(7, { sound: '剧本已过期' }, true).then(() => false, error => /剧本或定稿已变化/.test(error.message));
    if (!blocked) throw Error('剧本变更后仍允许开拍');
    await store.updateChat(data.id, data.chat, current => ({ ...current, messageQueue: { items: [] } }));
    return { versions: plan.versions.length, visual: plan.sections.visual, sound: plan.sections.sound, collision, staleShoot,
      once: !updated.messageQueue?.items.length && updated.messages.filter(item => item.designPick).length === 1,
      locked: candidate.body.designSheets.length === 4 && candidate.body.designSheets.every(ref => Object.values(plan.versions[0].refs).some(saved => saved.id === ref.id)),
      reused: plan.versions[0].refs.camera.id === plan.versions[2].refs.camera.id };
  }, design);
  assert.deepEqual(result, { versions: 3, visual: '全片暖色', sound: '只保留一声提示', collision: true, staleShoot: true, once: true, locked: true, reused: true });
  await page.setViewport({ width: 1440, height: 960 });
  console.log('PASS: design-only collaboration, editable plans, mobile reopen, pinned single continuation and concurrent saves.');
  const solo = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const { selectedRoleTools } = await import('/src/director/capabilities.ts');
    const id = 'local-solo-cut-probe';
    await store.createProject({ stageId: 'win7', id, title: '单人制作', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    const before = localStorage.getItem(ROLE_SETTINGS_KEY);
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({ director: { toolIds: selectedRoleTools('director').filter(id => id !== 'delegate_to_member') } }));
    return { id, chat: chat.id, episode: chat.episodeId, before };
  });
  await page.goto(`${origin}/studio?story=${solo.id}&chat=${solo.chat}`);
  await page.waitForSelector('.studio-composer textarea');
  const story = 'SOLO_CUT_PROBE 她离开站台时收到了一条消息。不要配乐。';
  await send(story);
  await send('开拍。');
  await page.waitForSelector('.studio-proposal');
  const sourceText = await page.evaluate(async data => {
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    if (data.before) localStorage.setItem(ROLE_SETTINGS_KEY, data.before);
    else localStorage.removeItem(ROLE_SETTINGS_KEY);
    const store = await import('/src/studio/projectStore.ts');
    const { readArtifact } = await import('/src/studio/artifactStore.ts');
    const scope = { projectId: data.id, episodeId: data.episode, actor: 'owner' };
    const { messages } = await store.getChat(data.id, data.chat);
    const cut = messages.find(item => item.proposal?.roughCut);
    const candidate = await readArtifact(scope, cut.proposal.artifacts.candidate);
    if (candidate.body.creativeBrief.doNotDo.join() !== '不要配乐' || candidate.body.parentCandidate) throw Error('单人拍摄取舍错误');
    return (await readArtifact(scope, candidate.body.manuscript)).body.markdown;
  }, solo);
  assert.equal(sourceText, story);
  console.log('PASS: solo director uses the pasted story across two turns without delegating or claiming approval.');
  const rough = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-rough-cut-probe';
    await store.createProject({ stageId: 'win7', id, title: '日落', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    return { id, chat: chat.id, episode: chat.episodeId };
  });
  const roughUrl = `${origin}/studio?story=${rough.id}&chat=${rough.chat}`;
  let playedTrack;
  await page.exposeFunction('recordCutAudio', track => { playedTrack = track; });
  await page.evaluateOnNewDocument(() => {
    if (window.frameElement?.title !== 'Win7 舞台预览') return;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (this.context.state === 'running' && this.buffer?.duration > 0) {
        import('/src/stages/win7/utils/sound.ts').then(({ soundEngine }) => {
          const track = soundEngine.getStoryTracks().find(item => item.trackId === 'message');
          if (track && !soundEngine.outputMuted) window.recordCutAudio(track);
        });
      }
      return result;
    };
  });
  await page.goto(roughUrl);
  await page.waitForSelector('.studio-composer textarea');
  await send('ROUGH_CUT_PROBE 骑车去看日落。她收到一条消息。不要配乐。照这个拍出来。');
  const cuts = () => page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    return (await store.getChat(data.id, data.chat)).messages.filter(message => message.proposal?.roughCut).map(item => item.proposal.script);
  }, rough);
  assert.deepEqual(await cuts(), [cutScript]);
  assert.match(await page.$eval('.studio-proposal', element => element.innerText), /播放粗剪/);
  const checkOutline = async (steps, lastSceneCount) => {
    assert.equal(await page.$eval('.studio-workbench-title small', el => el.textContent), `${steps} 步 · 2 场`);
    assert.deepEqual(await page.$$eval('.studio-outline-row small', rows => rows.map(row => row.textContent)), ['2 步', `${lastSceneCount} 步`]);
    assert.equal(await page.$('.studio-render-actions button'), null, 'A proposal must not expose export or publication of a different script');
  };
  // The counter may still show the previous 4 / 4 while the new iframe starts.
  // Wait for the unmuted Web Audio callback before asserting the track and volume.
  const checkMessageTrack = async (volume, label) => {
    for (let i = 0; i < 80 && !playedTrack; i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.ok(playedTrack, `No unmuted message track in ${label}`);
    assert.match(playedTrack.sourceRef, /\/sounds\/qq2010\/msg\.wav$/);
    assert.ok(Math.abs(playedTrack.volume - volume) < 0.001, `Unexpected ${label} volume ${playedTrack.volume}`);
  };
  const playCut = async (version, volume) => {
    playedTrack = undefined;
    const buttons = await page.$$('.studio-proposal .creation-enlarge');
    await buttons[version - 1].click();
    await page.waitForSelector('.studio-workbench-back', { visible: true });
    await checkMessageTrack(volume, `rough cut v${version}`);
    await checkOutline(5, 3);
    await page.click('.studio-workbench-back');
    await page.waitForSelector('.studio-composer textarea', { visible: true });
    await page.waitForFunction(async (data, version) => {
      const { getChat } = await import('/src/studio/projectStore.ts');
      const chat = await getChat(data.id, data.chat);
      return chat.previewedCutId === chat.messages.filter(item => item.proposal?.roughCut)[version - 1].id;
    }, {}, rough, version);
  };
  await page.click('[aria-label="在对话中播放粗剪 V1"]');
  await page.waitForSelector('.creation-transport [aria-label="对话回放进度"]');
  await page.waitForSelector('.creation-film .creation-actions [title*="行"]');
  await page.click('.creation-film .creation-actions [title*="行"]');
  await page.waitForSelector('.creation-quote');
  assert.match(await page.$eval('.creation-quote', el => el.textContent), /粗剪 V1.*第 \d+ 步/);
  await page.click('[aria-label="移除修改位置"]');
  await playCut(1, 0.35);
  const runIds = () => page.evaluate(async data => {
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    return (await listRecoveryRuns(data.id, data.chat)).map(run => run.id).sort();
  }, rough);
  const beforeClarification = await runIds();
  await page.type('.studio-composer textarea', '第二场偷登 QQ，咳嗽声响一点，停顿多半秒。');
  await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(() => document.body.innerText.includes('无法唯一确定独立音轨') && !document.querySelector('button[aria-label="停止回复"]'));
  assert.deepEqual(await runIds(), beforeClarification, 'A missing cough track must not start production');
  assert.deepEqual(await cuts(), [cutScript]);
  await send('第二场提示音响一点，停顿再慢半秒。');
  const second = messageCut(0.55, 1400);
  assert.deepEqual(await cuts(), [cutScript, second]);
  assert.ok(waitingCrew.has('cinematographer') && waitingCrew.has('qc_reviewer') && waitingCrew.has('director-review'), 'Slow specialists or director review did not start');
  releaseCrew();
  await page.waitForFunction(async data => {
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    return (await listRecoveryRuns(data.id, data.chat)).every(row => row.status === 'completed');
  }, {}, rough);
  assert.ok(waitingCrew.has('review-failed'), 'The late review failure was not exercised');
  waitingCrew.clear();
  await page.reload();
  await page.waitForSelector('.studio-proposal');
  assert.deepEqual(await cuts(), [cutScript, second]);
  const timelines = await page.evaluate(async data => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    const chat = await getChat(data.id, data.chat);
    if (chat.messages.some(item => item.replyStatus || item.tools?.some(tool => tool.state === 'running'))) throw Error('交付后仍有中断或未完成消息');
    if (chat.messages.filter(item => item.proposal?.roughCut && item.text.includes('消息前的停顿')).length !== 2) throw Error('导演没有复核两个版本');
    if (chat.previewedCutId) throw Error('A new cut must supersede the preceding playback selection');
    return chat.messages.filter(item => item.proposal?.roughCut).map(({ proposal }) =>
      proposal.checkReport.evidence.steps.filter(step => step.op === 'wait').map(step =>
        [step.sceneId, step.beatId, step.endMs - step.startMs]));
  }, rough);
  assert.deepEqual(timelines, [900, 1400].map(ms => [
    ['Scene 01', 'Beat 01', 900], ['Scene 02', 'Beat 01', ms], ['Scene 02', 'Beat 02', 200],
  ]));
  const compare = '[aria-label="修改前后试听"]';
  const summary = await page.$eval(compare, card => card.innerText);
  assert.match(summary, /0.35 → 0.55/);
  assert.match(summary, /900 → 1400/);
  assert.match(summary, /第 2 场第 1 拍结束/);
  for (const [index, volume] of [0.35, 0.55].entries()) {
    playedTrack = undefined;
    const buttons = await page.$$(compare + ' button');
    await buttons[index].click();
    await page.waitForSelector('.studio-workbench-back', { visible: true });
    await checkMessageTrack(volume, `comparison ${index + 1}`);
    await page.waitForFunction(() => document.querySelector('.studio-step-counter')?.textContent.includes('/ 4'));
    await checkOutline(4, 2);
    if (index === 1) {
      const tabs = await page.$$('.studio-outline [role="tab"]');
      await tabs[1].click();
      await page.waitForSelector('.studio-outline .studio-step-row', { visible: true });
      const rows = await page.$$('.studio-outline .studio-step-row');
      assert.equal(rows.length, 4);
      await rows.at(-1).click();
      await page.waitForSelector('.studio-check-dialog textarea[readonly]');
      assert.equal(await page.$eval('.studio-check-dialog textarea', el => el.value), second);
      await page.click('.studio-check-dialog-close');
      await page.waitForSelector('.studio-check-dialog', { hidden: true });
      await tabs[0].click();
      await page.waitForSelector('button[aria-label="试跑Scene 02"]:enabled');
      assert.ok(await page.$('.studio-framing-controls [aria-label="画幅"]:disabled'));
      await page.click('button[aria-label="试跑Scene 02"]');
      await page.waitForSelector('.studio-outline .studio-check-evidence');
      assert.match(await page.$eval('.studio-outline .studio-check-evidence', el => el.textContent), /Scene 02 · L8/);
      playedTrack = undefined;
      await page.click('button[aria-label="回放至Scene 02"]');
      await page.waitForFunction(() => document.querySelector('.studio-step-counter')?.textContent.includes('4 / 4'));
      await checkMessageTrack(volume, 'Scene 02 replay');
      await page.click('.studio-workbench-segment button:first-child');
      await page.waitForFunction(() => document.querySelector('.studio-workbench-title small')?.textContent === '0 步 · 0 场');
    }
    await page.click('.studio-workbench-back');
    await page.waitForSelector('.studio-composer textarea', { visible: true });
  }
  await playCut(2, 0.55);
  await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const chat = await store.getChat(data.id, data.chat);
    const [first, second] = chat.messages.filter(message => message.proposal?.roughCut);
    const episode = await store.getEpisodeForExport(data.id, data.episode);
    if (episode.script || episode.selectedManuscriptId) throw Error('A preview overwrote the episode');
    const { readArtifact } = await import('/src/studio/artifactStore.ts');
    const scope = { projectId: data.id, episodeId: data.episode, actor: 'owner' };
    const a = await readArtifact(scope, first.proposal.artifacts.candidate), b = await readArtifact(scope, second.proposal.artifacts.candidate);
    if (a.body.parentCandidate || b.body.parentCandidate?.contentHash !== a.contentHash || b.body.parentCandidate.id !== a.id ||
        b.body.creativeBrief.doNotDo.join() !== '不要配乐') throw Error('父候选或创作意图丢失');
    if (a.body.manuscript.id !== b.body.manuscript.id) throw Error('Revision lost its story');
  }, rough);
  const writes = [];
  const recordWrite = req => { if (req.method() !== 'GET' && req.url().includes('/api/')) writes.push(req.url()); };
  page.on('request', recordWrite);
  const clickSecond = async label => {
    const card = (await page.$$('.studio-proposal'))[1];
    const expand = await card.$('.creation-cut-more[aria-expanded="false"]');
    if (expand) await expand.click();
    await card.evaluate((row, text) => [...row.querySelectorAll('button')].find(button => button.innerText.includes(text)).click(), label);
  };
  await clickSecond('保留粗剪');
  await page.waitForFunction(() => document.querySelectorAll('.studio-proposal')[1]?.innerText.includes('已保留'));
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('.studio-proposal')[1]?.innerText.includes('已保留'));
  await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    if ((await store.getEpisodeForExport(data.id, data.episode)).script) throw Error('Keeping a cut changed the episode');
  }, rough);
  writes.length = 0;
  await clickSecond('应用并打开发布预览');
  await page.waitForSelector('.studio-publish-dialog');
  await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const chat = await store.getChat(data.id, data.chat);
    const [first, second] = chat.messages.filter(message => message.proposal?.roughCut);
    const episode = await store.getEpisodeForExport(data.id, data.episode);
    if (episode.script !== second.proposal.script || second.proposal.status !== 'applied' || second.videoExport ||
        chat.messageQueue?.items.length) throw Error('Applied the wrong cut or started another task');
    const result = await store.applyChatProposal(data.id, data.chat, second.id, 'applied');
    if (result.episode.revision !== episode.revision) throw Error('Repeated apply changed revision');
    let stale = false;
    try { await store.applyChatProposal(data.id, data.chat, first.id, 'applied'); } catch { stale = true; }
    if (!stale) throw Error('Old base was applied');
  }, rough);
  page.off('request', recordWrite);
  assert.deepEqual(writes, []);
  console.log('PASS: after QC service failure, keep v2, reopen it and apply with local publication preview without API writes.');
  console.log('PASS: v2 changes only Scene 02 / Beat 01 while camera and QC are blocked. Both previews play the same track at 0.35 and 0.55, with a 500ms longer wait. Refresh, apply v2 and reject stale v1.');
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  await page.type('.studio-composer textarea','@编剧 WRITER_PROBE SAVE_INTERRUPT 请保存原稿。');await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(async data=>(await (await import('/src/studio/projectStore.ts')).listResources(data.id)).some(item=>item.kind==='manuscript'),{},created);
  const beforeRecoveryCount=await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).listResources(data.id)).filter(item=>item.kind==='manuscript').length,created);
  await page.reload();await page.waitForSelector('.studio-run-recovery button[aria-label="继续任务"]');await page.click('.studio-run-recovery button[aria-label="继续任务"]');
  await page.waitForFunction(async data=>{const run=(await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id,data.chat))[0];return run.attempt===2&&run.status==='completed';},{timeout:20000},created);
  assert.equal(await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).listResources(data.id)).filter(item=>item.kind==='manuscript').length,created),beforeRecoveryCount,'Saved writer output was regenerated after refresh');
  await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const manuscript = (await store.listResources(data.id)).find(item => item.kind === 'manuscript');
    if (!manuscript) throw Error('Writer did not save structured manuscript');
    const cards = (await store.getChat(data.id, data.chat)).messages.filter(item => item.manuscriptProposal?.resourceId === manuscript.id);
    if (cards.length !== 1) throw Error('Expected a single recovered review card');
    await store.selectEpisodeManuscript(data.id, data.episode, manuscript.id);
  }, created);
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  await send('@编剧 REVISION_RECEIPT 请保存待核对原稿。');
  const revisionDelivery = await page.evaluate(async data => {
    const db = await import('/src/studio/projectStore.ts');
    const chat = await db.getChat(data.id, data.chat);
    const reply = chat.messages.find(message => message.member === 'writer' && message.task?.includes('REVISION_RECEIPT'));
    return { text: reply?.text, outcome: reply?.handoff?.outcome, state: reply?.handoff?.state };
  }, created);
  assert.equal(revisionDelivery.text, `${revisionSummary.slice(0, 499)}…`);
  assert.equal(revisionDelivery.state, 'blocked');
  assert.equal(revisionDelivery.outcome.status, 'REVISE');
  assert.equal(revisionDelivery.outcome.issues[0].message, '没有读取正式剧本，需逐行核对。');
  assert.equal(revisionDelivery.outcome.outputArtifacts[0].kind, 'manuscript');
  assert.notEqual(revisionDelivery.outcome.outputArtifacts[0].id, artifactRef(fixture.manuscript).id);
  assert.ok(await page.$$eval('.studio-member-message-progress', elements => elements.some(element => element.textContent === '待返修')));
  console.log('PASS: malformed member receipt fields preserve the saved artifact, plain summary and REVISE status.');
  await page.type('.studio-composer textarea', '@脚本 PREVIEW_PROBE 请实时试跑候选。');
  await page.click('button[aria-label="发送消息"]');
  const trialDock = '.studio-stage-check-dock[data-preview]';
  await page.waitForSelector(`${trialDock} iframe`, { visible: true });
  const trialFrame = await page.$(`${trialDock} iframe`);
  assert.match(await page.$eval(trialDock, element => element.textContent), /实时试跑 · 静音/);
  await page.waitForFunction(selector => {
    const frame = document.querySelector(`${selector} iframe`);
    return frame?.contentWindow.__SIM_DIRECTOR__?.getStatus() === 'playing' && frame.getBoundingClientRect().width < 400;
  }, {}, trialDock);
  const grip = await page.$(`${trialDock} [aria-label="移动试跑小窗"]`);
  const handle = await grip.boundingBox();
  const beforeDrag = await page.$eval(trialDock, element => element.getBoundingClientRect().left);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x - 400, handle.y - 160, { steps: 8 });
  await page.mouse.up();
  const afterDrag = await page.$eval(trialDock, element => element.getBoundingClientRect().left);
  assert.ok(afterDrag < beforeDrag - 350, 'Dragging the trial grip must move the same live stage away from the workbench');
  await grip.focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.$eval(trialDock, element => element.getBoundingClientRect().left), afterDrag - 24);
  await page.click('button[aria-label="收起试跑画面"]');
  await page.waitForSelector('.studio-stage-check-dock[data-preview="collapsed"]');
  await page.click('button[aria-label="展开试跑画面"]');
  assert.equal(await page.$eval(`${trialDock} iframe`, (frame, original) => frame === original, trialFrame), true);
  assert.equal(await page.$eval(trialDock, element => element.getBoundingClientRect().left), afterDrag - 24);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'live-trial-preview.png') });
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(selector => document.querySelector(selector).getBoundingClientRect().right <= innerWidth, {}, trialDock);
  assert.equal(await page.$eval(trialDock, element => element.getBoundingClientRect().right <= innerWidth), true);
  await page.click(`${trialDock} button[title="停止试跑"]`);
  await page.setViewport({ width: 1440, height: 960 });
  await page.waitForSelector(trialDock, { hidden: true });
  await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'));
  const stoppedTrial = await page.evaluate(async data => {
    const db = await import('/src/studio/projectStore.ts');
    const chat = await db.getChat(data.id, data.chat);
    return chat.messages.find(message => message.member === 'script_engineer' && message.task?.includes('PREVIEW_PROBE'))?.tools?.find(tool => tool.name === 'test_scene');
  }, created);
  assert.equal(stoppedTrial?.stageCheck.issues[0].message, '已停止本次试跑');
  console.log('PASS: drag and keyboard movement reposition the live trial preview, collapse keeps the same frame, and stop affects only the trial.');
  await send('@编剧 LONG_TOOL_PROBE 按职责继续检查');
  assert.equal(longTaskBatches, 20);
  const longTaskRecord = await page.evaluate(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    const rows = await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id));
    return rows.find(item => item.envelope?.objective.includes('LONG_TOOL_PROBE'));
  }, created);
  assert.equal(longTaskRecord.toolRounds, 20);
  assert.equal(longTaskRecord.state, 'completed');
  const archived = await page.evaluate(async id => { const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database(); return result(db.transaction('traceEvents').objectStore('traceEvents').get(id)); }, longTaskRecord.id);
  assert.equal(archived.type, 'task-trace'); assert.equal(archived.archive.tools.length, 60);
  assert.ok(longTaskRecord.bible);
  const completedCalls = await page.evaluate(async data => { const db = await import('/src/studio/projectStore.ts'); const chat = await db.getChat(data.projectId, data.chatId); return chat.messages.find(message => message.id === data.taskId)?.tools?.filter(tool => tool.name === 'read_skill' && tool.state === 'done').length; }, { projectId: created.id, chatId: created.chat, taskId: longTaskRecord.id });
  assert.equal(completedCalls, 60, 'Parallel tools were incorrectly counted as separate rounds');
  console.log('PASS: a member completed 20 tool rounds and archived all 60 tool calls.');
  await page.type('.studio-composer textarea', '@编剧 STOP_PROBE 请检查'); await page.click('button[aria-label="发送消息"]');
  await page.waitForFunction(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    return (await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id))).some(item => item.envelope?.objective.includes('STOP_PROBE') && item.state === 'running');
  }, {}, created);
  await page.waitForSelector('.studio-message-model[data-author="writer"] .studio-member-icon[data-motion="active"]');
  assert.equal(await page.$('.studio-team-actions .studio-member-icon[data-motion]'), null);
  await page.waitForSelector('.studio-conversation[data-working-role="writer"] .studio-working-chip[aria-current="true"] [data-member="writer"]');
  assert.equal(await page.$eval('.lucid-trail-head', node => getComputedStyle(node).animationPlayState), 'running');
  if (screenshots) await page.screenshot({ path: join(screenshots, 'avatar-running.png') });
  await page.click('button[aria-label="停止回复"]');
  await page.waitForFunction(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    return (await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id))).some(item => item.envelope?.objective.includes('STOP_PROBE') && item.state === 'cancelled');
  }, {}, created);
  await page.waitForFunction(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');return (await listRecoveryRuns(data.id,data.chat))[0]?.status==='paused';},{},created);
  const stoppedRound = await page.evaluate(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');return (await listRecoveryRuns(data.id,data.chat))[0];},created);
  assert.equal(stoppedRound.status,'paused');
  await page.waitForSelector('.lucid-composer-overlay[data-phase="idle"]');
  assert.equal(await page.$('.studio-working-chip[aria-current="true"]'), null);
  if(screenshots)await page.screenshot({path:join(screenshots,'g06-paused-run.png')});
  await page.reload();await page.waitForSelector('.studio-run-recovery button[aria-label="继续任务"]');
  const beforeResumeUsers=await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).getChat(data.id,data.chat)).messages.filter(message=>message.role==='user').length,created);
  await page.click('.studio-run-recovery button[aria-label="继续任务"]');
  await page.waitForFunction(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');const run=(await listRecoveryRuns(data.id,data.chat))[0];return run.attempt===2&&run.status==='running';},{},created);
  const rival=await browser.newPage();await rival.goto(url);await rival.waitForSelector('.studio-run-recovery button[aria-label="继续任务"]');
  await rival.click('.studio-run-recovery button[aria-label="继续任务"]');
  await rival.waitForFunction(()=>document.body.innerText.includes('另一个标签页'));
  assert.equal(await rival.evaluate(async data=>(await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id,data.chat))[0].attempt,created),2);
  await rival.close();
  await page.reload();await page.waitForSelector('.studio-run-recovery button[aria-label="继续任务"]');
  await page.click('.studio-run-recovery button[aria-label="继续任务"]');
  await page.waitForFunction(async data=>(await (await import('/src/studio/runRecovery.ts')).listRecoveryRuns(data.id,data.chat))[0].attempt===3,{timeout:10000},created);
  await page.click('button[aria-label="停止回复"]');
  await page.waitForFunction(()=>!document.querySelector('button[aria-label="停止回复"]'));
  assert.equal(await page.evaluate(async data=>(await (await import('/src/studio/projectStore.ts')).getChat(data.id,data.chat)).messages.filter(message=>message.role==='user').length,created),beforeResumeUsers,'Resume appended the user message twice');
  await page.waitForFunction(() => !document.querySelector('.studio-member-icon[data-motion]'));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto(url); await page.waitForSelector('.studio-team-bar');
  await page.click('.studio-roster-trigger'); await page.waitForSelector('.studio-members-dialog');
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.equal(await page.$$eval('.studio-members-list li', els => els.length), 8);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g01-seven-crew-mobile.png') });
  assert.deepEqual(errors, []);
  for (const reload of [false, true]) {
    const approval = await page.evaluate(async id => {
      const store = await import('/src/studio/projectStore.ts');
      await store.createProject({ stageId: 'win7', id, title: '原稿确认测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '{"op":"wait","ms":100}' });
      const [chat] = await store.listChats(id);
      return { id, chat: chat.id, episode: chat.episodeId };
    }, `local-manuscript-approval-${reload ? 'reload' : 'direct'}`);
    await page.goto(`${origin}/studio?story=${approval.id}&chat=${approval.chat}`);
    await page.waitForSelector('.studio-composer textarea');
    await send('APPROVAL_PROBE 帮我扩写本集。不要配乐。');
    const confirm = '.studio-finalization-card .studio-proposal-actions button';
    await page.waitForSelector(confirm);
    assert.match(await page.$eval(confirm, element => element.innerText), /定稿并继续/);
    // Hold the queue until navigation releases the lock. The answer must survive page teardown.
    if (reload) await page.evaluate(async data => {
      const { STUDIO_STORAGE_NAMESPACE } = await import('/src/branding.ts');
      await new Promise((resolve, reject) => {
        navigator.locks.request(`${STUDIO_STORAGE_NAMESPACE}:message-queue:${data.chat}`, () => {
          resolve();
          return new Promise(() => {});
        }).catch(reject);
      });
    }, approval);
    await page.click(confirm);
    if (reload) {
      await page.waitForFunction(async data => {
        const { getChat } = await import('/src/studio/projectStore.ts');
        return Boolean((await getChat(data.id, data.chat)).messageQueue?.items[0]?.manuscriptDecision);
      }, {}, approval);
      await page.reload();
    }
    await page.waitForFunction(async data => {
      const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
      const run = (await listRecoveryRuns(data.id, data.chat)).find(item => item.snapshot?.manuscriptDecision);
      return run && run.status !== 'running';
    }, { timeout: 25000 }, approval);
    const confirmed = await page.evaluate(async data => {
      const store = await import('/src/studio/projectStore.ts');
      const chat = await store.getChat(data.id, data.chat);
      const original = chat.messages.find(item => item.manuscriptProposal);
      const replay = await store.decideManuscriptProposal(data.id, data.chat, original.id, 'cut', original.manuscriptProposal);
      return { responses: chat.messages.filter(item => item.manuscriptDecision).map(item => item.manuscriptDecision),
        pending: replay.chat.messageQueue?.items.length, approved: original.manuscriptProposal.artifact,
        approvalId: replay.episode.manuscriptApprovalId, script: replay.episode.script,
        roles: chat.messages.filter(item => item.task).map(item => item.member),
        errors: chat.messages.flatMap(item => [item.failure, ...item.tools?.filter(tool => tool.state === 'error').map(tool => tool.detail) ?? []].filter(Boolean)),
        proposal: chat.messages.find(item => item.proposal)?.proposal };
    }, approval);
    assert.deepEqual(confirmed.responses, [{ action: 'cut', approvalId: confirmed.approvalId, artifact: confirmed.approved }]);
    assert.equal(confirmed.pending, 0);
    assert.deepEqual(confirmed.roles, ['script_engineer'], JSON.stringify(confirmed.errors));
    assert.equal(confirmed.proposal?.status, 'pending', JSON.stringify(confirmed.errors));
    assert.equal(confirmed.proposal?.script, proofScript);
    assert.equal(confirmed.script, '{"op":"wait","ms":100}');
    assert.deepEqual(errors, []);
    console.log(`PASS: one approval ${reload ? 'after a page reload' : 'in the same view'} continued to nine stage queries, compilation and a playable cut without waiting for QC, preserving both originals.`);
  }
  console.log('PASS: seven server role loops, read_skill, permission rejection, UI invites, manuscript and Bible delivery, durable tool round tracking, cancellation and mobile roster.');
} catch (error) {
  console.error(logs.slice(-2000));
  for (const page of await browser?.pages().catch(() => []) ?? []) {
    console.error(await page.evaluate(() => document.body.innerText.slice(-9000)).catch(() => 'Page unavailable'));
  }
  throw error;
} finally {
  releaseCrew();
  // Edge's updater can inherit the test browser's pipes after the browser exits.
  const child = browser?.process();
  await browser?.close();
  child?.stdout?.destroy();
  child?.stderr?.destroy();
  if (vite.exitCode === null && vite.signalCode === null) {
    const exited = once(vite, 'exit');
    vite.kill('SIGTERM');
    await exited;
  }
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
