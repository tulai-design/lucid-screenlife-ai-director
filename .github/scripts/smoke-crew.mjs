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
const delayedCrew = new Promise(resolve => { releaseCrew = resolve; });
const cutScript = '// Scene 01 / Beat 01\n{"op":"camera.creep","deltaZoom":0.1,"duration":600}\n{"op":"audio.play","src":"/sounds/qq2010/msg.wav"}\n{"op":"wait","ms":900}';
let longTaskBatches = 0;
const proofScript = fixture.candidate.body.script;
const proofId = fixture.check.body.checkId;
const lockedManuscript = { title: fixture.manuscript.body.title, text: manuscriptMarkdown(fixture.manuscript.body), artifact: artifactRef(fixture.manuscript) };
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
  const role = roles[index] ?? 'director';
  const last = body.messages.at(-1);
  const tools = body.tools ?? [];
  let call;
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
        tool(member, 'delegate_to_member', { member, objective: `ROUGH_CUT_PROBE ${revision ? '慢半秒' : '开拍'}`, purpose: member === 'cinematographer' ? 'consult' : 'produce' }));
    } else if (role === 'script_engineer' && last.role === 'user') {
      assert.ok(last.content.includes('骑车去看日落'));
      if (revision) assert.ok(tools.some(tool => tool.function.name === 'read_script'));
      calls = [tool('trial', 'test_scene', revision ? { edits: [{ startLine: 4, deleteCount: 1, replacement: '{"op":"wait","ms":1400}' }] } : { candidate: cutScript })];
    } else if (role === 'cinematographer' || role === 'qc_reviewer') {
      waitingCrew.add(role);
      await delayedCrew;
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
    call = { id: 'proposal', type: 'function', function: { name: 'propose_script_edits', arguments: JSON.stringify({ summary: '送审等待片段', checkId: proofId }) } };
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
      call = { id: 'read-locked-script', type: 'function', function: { name: 'read_script', arguments: '{"startLine":2,"endLine":2}' } };
    }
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
  cwd: process.cwd(), env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp, DIRECTOR_AI_MODEL: 'crew-test', DIRECTOR_AI_PROTOCOL: 'chat-completions',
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
  const base = { protocolVersion: protocol, runFence:{projectId:fixture.projectId,episodeId:fixture.episodeId,runId:fixture.runId,attempt:1,token:'10000000-0000-4000-8000-000000000099'}, artifactScope: { projectId: fixture.projectId, episodeId: fixture.episodeId, runId: fixture.runId }, artifacts: fixtures.map(artifact => ({ ref: artifactRef(artifact), summary: artifact.summary })), profileId: 'environment', title: '制作组测试', script: '', assets: [], messages: [{ role: 'user', text: '请所有已点名成员按职责给出简短建议。' }],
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
  const sourceEvents = await collect(await request({ ...base, script: proofScript, manuscriptStorage: true,
    messages: [{ role: 'user', text: 'LOCKED_SOURCE_PROBE 让编剧核对当前剧本。' }],
    team: { members: ['writer'], mentions: [], roles: {} },
  }));
  const sourceHandoff = sourceEvents.find(event => event.type === 'handoff' && event.record.outcome)?.record;
  assert.match(sourceHandoff?.envelope.episodeScriptHash ?? '', /^sha256:/);
  assert.equal(sourceHandoff?.outcome.status, 'DONE');
  const lockedRead = sourceEvents.find(event => event.type === 'tool' && event.tool.name === 'read_script' && event.tool.state === 'done');
  assert.equal(JSON.parse(lockedRead?.tool.trace.output).lines, `2: ${proofScript.split('\n')[1]}`);
  const resumed = await collect(await request({ ...base, script: proofScript, manuscriptStorage: true,
    messages: [{ role: 'user', text: '定稿了' }], team: { members: ['writer'], mentions: [], roles: {} },
    recovery: { tasks: [sourceHandoff], outputs: [] },
  }));
  assert.ok(resumed.some(event => event.type === 'handoff' && event.record.id === sourceHandoff.id && event.record.outcome?.status === 'DONE'));
  console.log('PASS: writer can read the explicitly locked episode script by original line number.');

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

  for (const reviewed of [false, true]) {
    const proposalResponse = await request({ ...base, messages: [{ role: 'user', text: 'SUBMIT_GATED 请提交候选' }], team: { members: [], mentions: [], roles: {} },
      scriptCandidates: [{ ...proofCandidate, ...(reviewed ? { qcReview: proofReview, artifacts: { ...proofCandidate.artifacts, qc: artifactRef(fixture.qc) } } : {}) }] });
    const result = await collect(proposalResponse);
    assert.equal(result.some(event => event.type === 'message-end' && event.proposal), true, JSON.stringify(result));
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
    await db.createProject({ id, title: '七人制作组', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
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
  assert.equal(await page.$('.studio-starter-card .studio-member-icon[data-motion]'), null);
  const faceSelector = '.studio-welcome-stack .studio-member-icon > svg > g > g';
  const portrait = await page.$eval('.studio-welcome-stack .studio-member-icon', element => { const rect = element.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; });
  await page.mouse.move(portrait.x + 150, portrait.y + 60);
  await page.waitForFunction(selector => parseFloat(document.querySelector(selector).style.translate) > 1, {}, faceSelector);
  await page.mouse.move(portrait.x - 150, portrait.y - 60);
  await page.waitForFunction(selector => parseFloat(document.querySelector(selector).style.translate) < -1, {}, faceSelector);
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.waitForFunction(() => !document.querySelector('.studio-member-icon[data-motion]'));
  assert.equal(await page.$eval(faceSelector, element => element.style.translate), '');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.waitForSelector('.studio-welcome-stack .studio-member-icon[data-motion="active"]');
  await page.click('button[aria-label="邀请剧组成员"]'); await page.waitForSelector('.studio-members-dialog');
  assert.equal(await page.$('.studio-members-dialog .studio-member-icon[data-motion]'), null);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.studio-members-dialog'));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'avatar-welcome.png') });

  for (const role of roles) {
    await page.click(`.studio-starter-card[data-role=${role}]`);
    await page.waitForFunction(count => document.querySelector('.studio-welcome-roster')?.textContent.includes(`${count} 位 AI`), {}, roles.indexOf(role) + 2);
    await page.$eval('.studio-composer textarea', el => { el.focus(); el.select(); }); await page.keyboard.press('Backspace');
  }
  assert.equal(await page.$('button[aria-label="邀请剧组成员"]'), null);
  assert.equal(await page.$eval('.studio-welcome-overflow', el => el.textContent), '+2');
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
  await page.click('.studio-role-dialog [role=tab]:nth-child(2)');
  await page.waitForSelector('[aria-label="授权工具 设置发布封面和图片标题"]');
  assert.equal(await page.$('[aria-label="授权工具 提交剧本提案"]'), null);
  await page.keyboard.press('Escape');
  await page.goto(`${origin}/studio/skills?story=${created.id}`); await page.waitForSelector('.studio-skill-list');
  assert.equal(await page.$$eval('.studio-skill-list li', els => els.length), 10);
  await page.goto(url); await page.waitForSelector('.studio-composer textarea');
  const send = async text => {
    await page.type('.studio-composer textarea', text); await page.click('button[aria-label="发送消息"]');
    await page.waitForFunction(() => Boolean(document.querySelector('button[aria-label="停止回复"]')));
    await page.waitForFunction(() => !document.querySelector('button[aria-label="停止回复"]'), { timeout: 25000 });
  };
  const solo = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const { ROLE_SETTINGS_KEY } = await import('/src/studio/roleSettings.ts');
    const { selectedRoleTools } = await import('/src/director/capabilities.ts');
    const id = 'local-solo-cut-probe';
    await store.createProject({ id, title: '单人制作', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    const before = localStorage.getItem(ROLE_SETTINGS_KEY);
    localStorage.setItem(ROLE_SETTINGS_KEY, JSON.stringify({ director: { toolIds: selectedRoleTools('director').filter(id => id !== 'delegate_to_member') } }));
    return { id, chat: chat.id, episode: chat.episodeId, before };
  });
  await page.goto(`${origin}/studio?story=${solo.id}&chat=${solo.chat}`);
  await page.waitForSelector('.studio-composer textarea');
  const story = 'SOLO_CUT_PROBE 她离开站台时收到了一条消息。';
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
    return (await readArtifact(scope, candidate.body.manuscript)).body.markdown;
  }, solo);
  assert.equal(sourceText, story);
  console.log('PASS: solo director uses the pasted story across two turns without delegating or claiming approval.');
  const rough = await page.evaluate(async () => {
    const store = await import('/src/studio/projectStore.ts');
    const id = 'local-rough-cut-probe';
    await store.createProject({ id, title: '日落', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '' });
    const [chat] = await store.listChats(id);
    return { id, chat: chat.id, episode: chat.episodeId };
  });
  const roughUrl = `${origin}/studio?story=${rough.id}&chat=${rough.chat}`;
  let playedCutAudio = false;
  await page.exposeFunction('recordCutAudio', () => { playedCutAudio = true; });
  await page.evaluateOnNewDocument(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (this.context.state === 'running' && this.buffer?.duration > 0) window.recordCutAudio();
      return result;
    };
  });
  await page.goto(roughUrl);
  await page.waitForSelector('.studio-composer textarea');
  await send('ROUGH_CUT_PROBE 骑车去看日落。她收到一条消息。照这个拍出来。');
  const cuts = () => page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    return (await store.getChat(data.id, data.chat)).messages.filter(message => message.proposal?.roughCut).map(item => item.proposal.script);
  }, rough);
  assert.deepEqual(await cuts(), [cutScript]);
  assert.match(await page.$eval('.studio-proposal', element => element.innerText), /播放粗剪/);
  playedCutAudio = false;
  await page.click('.studio-proposal .studio-proposal-actions button');
  await page.waitForSelector('.studio-workbench-back', { visible: true });
  for (let i = 0; i < 80 && !playedCutAudio; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(playedCutAudio, 'Playing a rough cut should start unmuted audio');
  await page.click('.studio-workbench-back');
  await page.waitForSelector('.studio-composer textarea', { visible: true });
  await page.waitForFunction(async data => {
    const { getChat } = await import('/src/studio/projectStore.ts');
    return Boolean((await getChat(data.id, data.chat)).previewedCutId);
  }, {}, rough);
  await send('停顿再慢半秒。');
  const second = cutScript.replace('900', '1400');
  assert.deepEqual(await cuts(), [cutScript, second]);
  assert.ok(waitingCrew.has('cinematographer') && waitingCrew.has('qc_reviewer'), 'Slow specialists did not start');
  releaseCrew();
  await page.waitForFunction(async data => {
    const { listRecoveryRuns } = await import('/src/studio/runRecovery.ts');
    return (await listRecoveryRuns(data.id, data.chat)).every(row => row.status === 'completed');
  }, {}, rough);
  waitingCrew.clear();
  await page.reload();
  await page.waitForSelector('.studio-proposal');
  assert.deepEqual(await cuts(), [cutScript, second]);
  await page.evaluate(async data => {
    const store = await import('/src/studio/projectStore.ts');
    const chat = await store.getChat(data.id, data.chat);
    const [first, second] = chat.messages.filter(message => message.proposal?.roughCut);
    const episode = await store.getEpisodeForExport(data.id, data.episode);
    if (chat.previewedCutId) throw Error('A new cut must supersede the preceding playback selection');
    if (episode.script || episode.selectedManuscriptId) throw Error('A preview overwrote the episode');
    const { readArtifact } = await import('/src/studio/artifactStore.ts');
    const scope = { projectId: data.id, episodeId: data.episode, actor: 'owner' };
    const a = await readArtifact(scope, first.proposal.artifacts.candidate), b = await readArtifact(scope, second.proposal.artifacts.candidate);
    if (a.body.manuscript.id !== b.body.manuscript.id) throw Error('Revision lost its story');
    const result = await store.applyChatProposal(data.id, data.chat, second.id, 'applied');
    if (result.episode.script !== second.proposal.script) throw Error('Applied the wrong cut');
    let stale = false;
    try { await store.applyChatProposal(data.id, data.chat, first.id, 'applied'); } catch { stale = true; }
    if (!stale) throw Error('Old base was applied');
  }, rough);
  console.log('PASS: unapproved story to v1 and a 500ms v2 while both camera and QC are blocked, then refresh, apply v2 and reject stale v1.');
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
  if (screenshots) await page.screenshot({ path: join(screenshots, 'avatar-running.png') });
  await page.click('button[aria-label="停止回复"]');
  await page.waitForFunction(async data => {
    const { database, result } = await import('/src/studio/workspaceDatabase.ts'); const db = await database();
    return (await result(db.transaction('taskAttempts').objectStore('taskAttempts').index('projectId').getAll(data.id))).some(item => item.envelope?.objective.includes('STOP_PROBE') && item.state === 'cancelled');
  }, {}, created);
  await page.waitForFunction(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');return (await listRecoveryRuns(data.id,data.chat))[0]?.status==='paused';},{},created);
  const stoppedRound = await page.evaluate(async data=>{const {listRecoveryRuns}=await import('/src/studio/runRecovery.ts');return (await listRecoveryRuns(data.id,data.chat))[0];},created);
  assert.equal(stoppedRound.status,'paused');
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
      await store.createProject({ id, title: '原稿确认测试', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: '{"op":"wait","ms":100}' });
      const [chat] = await store.listChats(id);
      return { id, chat: chat.id, episode: chat.episodeId };
    }, `local-manuscript-approval-${reload ? 'reload' : 'direct'}`);
    await page.goto(`${origin}/studio?story=${approval.id}&chat=${approval.chat}`);
    await page.waitForSelector('.studio-composer textarea');
    await send('APPROVAL_PROBE 帮我扩写本集。');
    const confirm = '.studio-finalization-card .studio-proposal-actions button';
    await page.waitForSelector(confirm);
    assert.match(await page.$eval(confirm, element => element.innerText), /确认定稿并继续制作/);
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
      const replay = await store.decideManuscriptProposal(data.id, data.chat, original.id, 'applied');
      return { responses: chat.messages.filter(item => item.manuscriptDecision).map(item => item.manuscriptDecision),
        pending: replay.chat.messageQueue?.items.length, approved: original.manuscriptProposal.artifact,
        approvalId: replay.episode.manuscriptApprovalId, script: replay.episode.script,
        roles: chat.messages.filter(item => item.task).map(item => item.member),
        errors: chat.messages.flatMap(item => [item.failure, ...item.tools?.filter(tool => tool.state === 'error').map(tool => tool.detail) ?? []].filter(Boolean)),
        proposal: chat.messages.find(item => item.proposal)?.proposal };
    }, approval);
    assert.deepEqual(confirmed.responses, [{ approvalId: confirmed.approvalId, artifact: confirmed.approved }]);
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
  console.error(logs.slice(-2000)); if(browser)for(const page of await browser.pages())console.error((await page.evaluate(()=>document.body.innerText)).slice(-9000)); throw error;
} finally {
  releaseCrew();
  await browser?.close();
  if (vite.exitCode === null && vite.signalCode === null) {
    const exited = once(vite, 'exit');
    vite.kill('SIGTERM');
    await exited;
  }
  await new Promise(resolve => provider.close(resolve));
  await rm(temp, { recursive: true, force: true });
}
