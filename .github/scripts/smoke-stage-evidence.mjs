import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';
const temp = await mkdtemp(join(tmpdir(), 'lucid-evidence-'));
const reserve = createServer(); reserve.listen(0, '127.0.0.1'); await once(reserve, 'listening');
const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
const screenshots = process.env.CREW_SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', value => { logs += value; }); vite.stderr.on('data', value => { logs += value; });
let browser;
try {
  for (let i = 0; !await fetch(origin).then(r => r.ok).catch(() => false); i++) { if (i > 100) throw new Error(logs); await new Promise(r => setTimeout(r, 100)); }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 960 });
  await page.goto(origin);
  const gallery = '.cinema-sidebar a[href="/simulator"]';
  await page.waitForSelector(gallery, { visible: true });
  await page.setViewport({ width: 1280, height: 500 });
  await page.waitForSelector('.cinema-home-stack');
  await page.keyboard.press('End');
  await page.waitForFunction(() => {
    const main = document.querySelector('.cinema-main');
    return main.scrollTop > 0 && main.scrollTop + main.clientHeight >= main.scrollHeight - 1;
  });
  assert.deepEqual(await page.evaluate(() => {
    const sidebar = document.querySelector('.cinema-sidebar');
    const main = document.querySelector('.cinema-main');
    const positions = () => [window.scrollY, sidebar.scrollTop, main.scrollTop];
    main.scrollTop = 132;
    const right = positions();
    sidebar.scrollTop = 65;
    const left = positions();
    sidebar.scrollTop = main.scrollTop = 0;
    return [right, left];
  }), [[0, 0, 132], [0, 65, 132]], 'Each side of the cinema must scroll independently');
  await page.setViewport({ width: 1440, height: 960 });
  const sidebar = () => page.$$eval('.cinema-nav-groups :is(button, a)', items =>
    items.map(item => [item.querySelector('span')?.textContent, item.offsetLeft, item.offsetTop, item.offsetWidth]));
  const homeNav = await sidebar();
  await Promise.all([page.waitForNavigation(), page.click(gallery)]);
  const entry = '[aria-label="可体验的舞台"] a[href="/simulator/win7"]';
  await page.waitForSelector(entry);
  assert.equal(page.url(), `${origin}/simulator`);
  assert.deepEqual(await sidebar(), homeNav);
  assert.equal(await page.$eval(gallery, link => link.getAttribute('aria-current')), 'page');
  await page.click('.cinema-sidebar-search');
  await page.waitForSelector('.cinema-search-dialog input:focus', { visible: true });
  assert.equal(await page.$eval('.cinema-search-dialog input', el => getComputedStyle(el).outlineStyle), 'none');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  await page.waitForSelector('.cinema-search-dialog button:focus-visible');
  await page.keyboard.press('Tab');
  await page.waitForSelector('.cinema-search-dialog input:focus');
  await page.keyboard.press('Tab');
  await page.waitForSelector('.cinema-search-close:focus-visible');
  assert.notEqual(await page.$eval('.cinema-search-close', el => getComputedStyle(el).boxShadow), 'none');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.cinema-search-dialog', { hidden: true });
  await page.waitForSelector('.cinema-sidebar-search:focus');
  await page.click('.cinema-nav-group:first-child button:nth-of-type(2)');
  await page.waitForSelector('.cinema-root[data-view="home"]');
  assert.equal(new URL(page.url()).searchParams.get('tab'), 'catalog');
  await page.goBack();
  await page.waitForSelector(entry);
  assert.equal(await page.evaluate(() => !!window.__SIM_DIRECTOR__), false);
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(item => item.name.includes('/win7/Win7Stage.tsx'))), false);
  await page.setViewport({ width: 375, height: 812 });
  await page.waitForSelector('.cinema-mobile-pill a[aria-current="page"][href="/simulator"]', { visible: true });
  assert.equal(await page.$$eval('.cinema-mobile-pill :is(a, button)', items => new Set(items.map(item => item.offsetTop)).size), 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await Promise.all([page.waitForNavigation(), page.click(entry)]);
  await page.waitForFunction(() => window.__SIM_DIRECTOR__?.stageId === 'win7');
  const back = '.director-launcher a[href="/simulator"]';
  await page.waitForSelector(back, { visible: true });
  await Promise.all([page.waitForNavigation(), page.click(back)]);
  await page.waitForSelector(entry);
  await page.setViewport({ width: 1440, height: 960 });
  await page.goto(`${origin}/simulator/unknown`);
  await page.waitForSelector('.simulators [role="status"]');
  assert.equal(await page.evaluate(() => !!window.__SIM_DIRECTOR__), false);
  await page.goto(`${origin}/simulator/win7?story=autumn-camera-2010&autoplay=1&hud=0`);
  await page.waitForFunction(() => document.querySelector('.cinema-simulator-iframe')?.contentWindow?.__SIM_DIRECTOR__?.getStatus() === 'playing');
  assert.equal(page.frames().length, 2);
  await page.goto(`${origin}/studio`);
  await page.waitForSelector('.studio-chat-welcome');
  const result = await page.evaluate(async () => {
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const stageBinding = (await import('/src/stages/registry.ts')).stageBinding('win7');
    const { hashContract } = await import('/src/director/productionContract.ts');
    const { completeStageCheck } = await import('/src/director/scriptDelivery.ts');
    const { stageEvidenceSchema } = await import('/src/director/stageEvidence.ts');
    const imageId = crypto.randomUUID(), audioId = crypto.randomUUID();
    const image = await (await fetch('/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg')).blob();
    const pcm = new ArrayBuffer(44 + 1600);
    const view = new DataView(pcm);
    const label = (offset, value) => [...value].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
    label(0, 'RIFF'); view.setUint32(4, pcm.byteLength - 8, true); label(8, 'WAVE'); label(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true); view.setUint32(28, 16000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    label(36, 'data'); view.setUint32(40, 1600, true);
    const audio = new Blob([pcm], { type: 'audio/wav' });
    const library = new Map([[imageId, { id: imageId, name: 'wall.jpg', type: 'image/jpeg', file: image }], [audioId, { id: audioId, name: 'rain.wav', type: 'audio/wav', file: audio }]]);
    const script = ['// ===== Scene 01 =====', '// Beat 01',
      { op: 'scene', phase: 'desktop', clearWindows: true, wallpaperUrl: `asset:${imageId}` },
      { op: 'os.config', clockTime: '02:07' },
      { op: 'os.open', appId: 'notepad', payload: { title: '402房租明细.txt', content: '' } },
      { op: 'type', target: 'notepad.textarea', text: '402', cps: 20, ime: false },
      { op: 'audio.play', id: 'rain', src: `asset:${audioId}`, loop: true, volume: .25 },
      { op: 'camera.focus', target: 'window:notepad', zoom: 1.35, duration: 300 },
      { op: 'wait', ms: 3600 },
      '// ===== Scene 02 =====',
      { op: 'os.config', clockTime: '02:08' },
      { op: 'audio.stop', id: 'rain' },
      { op: 'camera.reset', duration: 300 },
      { op: 'wait', ms: 800 },
    ].map(row => typeof row === 'string' ? row : JSON.stringify(row)).join('\n');
    const context = { baseUrl: null, library, preset: '16:9', stageScale: 'large' };
    const { STAGE_CAPABILITIES } = await import('/src/stages/win7/director/stageCapabilities.ts');
    // Each scene starts with an empty desktop. A coordinate ripple alone cannot open a window.
    const launches = [
      ['desktop.icon:qq-music', 'qq-music'], ['desktop.icon:qq', 'qq-login'],
      ['desktop.icon:notepad', 'notepad'], ['desktop.file:diary', 'notepad'],
    ];
    const launchScript = launches.flatMap(([target, appId], i) => [
      `// Scene 0${i + 1} / Beat 01`,
      { op: 'scene', phase: 'desktop', clearWindows: true },
      { op: 'os.config', autoStartQQ: false, autoLoginQQ: false },
      ...(target === 'desktop.file:diary' ? [{ op: 'os.desktop.addFile', id: 'diary', label: '今天.txt', content: '日落' }] : []),
      { op: 'cursor.dblclick', target, duration: 100 },
      { op: 'camera.focus', target: appId === 'qq-login' ? 'qq.login.submit' : `window:${appId}`, zoom: 1.2, duration: 100 },
    ]).map(row => typeof row === 'string' ? row : JSON.stringify(row)).join('\n');
    const launched = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), mode: 'playback', script: launchScript }, context, AbortSignal.timeout(30000));
    if (launched.status !== 'passed') throw Error(JSON.stringify(launched.issues));
    for (const [i, [target, appId]] of launches.entries()) {
      const windows = launched.evidence.sceneStates[i].world.windows;
      if (windows.length !== 1 || windows[0].appId !== appId || (target === 'desktop.file:diary' && !windows[0].title.includes('今天.txt'))) {
        throw Error(`${target} 打开的窗口不符 ${JSON.stringify(windows)}`);
      }
    }
    const search = ['{"op":"scene","phase":"desktop","clearWindows":true}',
      '{"op":"os.desktop.addFile","id":"diary","label":"今天.txt","content":"日落"}',
      '{"op":"os.desktop.addFile","id":"diary","label":"明天.txt","content":"日落"}',
      STAGE_CAPABILITIES.ie6.example].join('\n');
    const actions = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: search }, context, AbortSignal.timeout(50000));
    if (actions.status !== 'passed') throw Error(JSON.stringify(actions.issues));
    const map = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: JSON.stringify({ op: 'os.open', appId: 'ie6', payload: { url: 'https://map.baidu.com/' } }) }, context, AbortSignal.timeout(50000));
    if (!map.issues.some(issue => issue.code === 'stage' && issue.message.includes('ie.search'))) throw Error('外部网页应提示模拟搜索能力限制');
    const mismatch = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: JSON.stringify({ op: 'video.play', id: 'video', src: `asset:${imageId}` }) }, context, AbortSignal.timeout(50000));
    if (!mismatch.issues.some(issue => issue.code === 'asset' && issue.message.includes('video'))) throw Error('图片被当成了视频');
    const check = { stageBinding, checkId: crypto.randomUUID(), script };
    const full = await checkStagePlayback(check, context, AbortSignal.timeout(50000));
    const partial = await checkStagePlayback({ ...check, checkId: crypto.randomUUID(), throughLine: 9 }, context, AbortSignal.timeout(50000));
    const alignments = { ...context, manuscript: { scenes: [{ id: 'Scene 001', beats: [{ id: 'Beat 001' }] }] } };
    const checkFrame = 'iframe.studio-stage-check-frame';
    let createdForRejectedTrial = false;
    const iframeObserver = new MutationObserver(records => {
      createdForRejectedTrial ||= records.some(record => [...record.addedNodes].some(node => node instanceof Element && node.querySelector(checkFrame)));
    });
    iframeObserver.observe(document.body, { childList: true });
    const unaligned = await checkStagePlayback({ ...check, checkId: crypto.randomUUID(), mode: 'playback' }, alignments, AbortSignal.timeout(15000));
    iframeObserver.disconnect();
    const playbackScript = ['// Scene 001 / Beat 001', '// Event rain-start',
      '{"op":"wait","ms":0}', JSON.stringify({ op: 'audio.play', src: `asset:${audioId}`, loop: true, triggerEventId: 'rain-start' }),
      '{"op":"audio.sfx","sound":"qq-msg"}', '{"op":"wait","ms":1800}'].join('\n');
    const playing = checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: playbackScript, mode: 'playback' }, alignments, AbortSignal.timeout(15000));
    const until = performance.now() + 10000;
    let runningFrame;
    while (performance.now() < until) {
      runningFrame = document.querySelector(checkFrame)?.contentWindow;
      if (runningFrame?.__SIM_DIRECTOR__?.getStatus() === 'playing') break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    const hiddenAudio = await runningFrame.eval('import("/src/stages/win7/utils/sound.ts")');
    const outputGain = hiddenAudio.soundEngine.getAudioRouting().out.gain.value;
    const playback = await playing;
    const playbackFrameRemoved = !document.querySelector(checkFrame);
    // In an inert preview frame the browser can leave activeElement on BODY.
    // Explicit typing and Enter must still address the same conversation.
    const keyboardScript = [
      { op: 'scene', phase: 'desktop', clearWindows: true },
      { op: 'qq.friends', friends: ['one', 'two'].map(id => ({ id, nickname: id, status: 'online' })) },
      { op: 'qq.login' }, { op: 'wait', ms: 250 },
      { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'one', targetType: 'friend' } },
      { op: 'wait', ms: 280 },
      { op: 'type', target: 'qq.chat.input:one', text: 'send', cps: 30, ime: false, noCursor: true },
      { op: 'wait', ms: 150 }, { op: 'key', key: 'Enter' }, { op: 'wait', ms: 200 },
      { op: 'type', target: 'qq.chat.input:one', text: 'draft', cps: 30, ime: false, noCursor: true },
      { op: 'os.open', appId: 'qq-chat', payload: { targetId: 'two', targetType: 'friend' } },
      { op: 'wait', ms: 250 }, { op: 'key', key: 'Enter' }, { op: 'wait', ms: 250 },
    ].map(step => JSON.stringify(step)).join('\n');
    const keyboard = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: keyboardScript, mode: 'playback' }, context, AbortSignal.timeout(15000));
    if (keyboard.status !== 'passed') throw Error(JSON.stringify(keyboard.issues));
    const messages = keyboard.evidence.observation.samples.at(-1).texts;
    if (!messages.some(item => item.text === 'send' && item.continuedFrom === 'qq.chat.input:one') ||
      !messages.some(item => item.text === 'draft' && item.anchor === 'qq.chat.input:one') ||
      messages.some(item => item.text === 'draft' && item.continuedFrom)) throw Error(JSON.stringify(messages));
    const { soundEngine: studioAudio } = await import('/src/stages/win7/utils/sound.ts');
    // A decoded 100 ms one-shot may still be fading during accelerated validation.
    const oneShot = { op: 'audio.play', id: 'room', src: `asset:${audioId}` };
    const adjust = { op: 'audio.volume', id: 'room', volume: .35, duration: 20 };
    const validateSound = async (pass, ...ops) => {
      const result = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), mode: 'validation',
        script: ops.map(op => JSON.stringify(op)).join('\n') }, context, AbortSignal.timeout(15000));
      if (pass ? result.status !== 'passed' : result.status !== 'failed' || !result.issues.some(issue => issue.message.includes('音轨不存在或已结束'))) {
        throw Error(JSON.stringify({ ops, status: result.status, issues: result.issues }));
      }
      return result.evidence;
    };
    const faded = await validateSound(true, oneShot, { op: 'wait', ms: 35 }, adjust);
    if (faded.sceneStates.at(-1).audioTracks[0]?.volume !== .35) throw Error('非循环音轨淡变未保留');
    await validateSound(false, oneShot, { op: 'wait', ms: 120 }, adjust);
    await validateSound(false, { ...oneShot, wait: true }, adjust);
    await validateSound(false, oneShot, { op: 'audio.stop', id: 'room' }, adjust);
    await validateSound(true, oneShot, { ...oneShot, loop: true }, { op: 'wait', ms: 120 }, adjust);
    library.set(audioId, { id: audioId, name: 'broken.wav', type: 'audio/wav', file: new Blob([new Uint8Array(10)], { type: 'audio/wav' }) });
    const brokenAudio = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: JSON.stringify({ op: 'audio.play', src: `asset:${audioId}`, loop: true }) }, context, AbortSignal.timeout(15000));
    return { full, partial, brokenAudio, unaligned, createdForRejectedTrial, outputGain, playback, playbackFrameRemoved, studioOutputMuted: studioAudio.outputMuted,
      complete: completeStageCheck(script, full), partialComplete: completeStageCheck(script, partial), sourceHash: await hashContract(script),
      schema: full.evidence && stageEvidenceSchema.safeParse(full.evidence), imageId, script };
  });
  assert.equal(result.full.status, 'passed', JSON.stringify(result.full));
  assert.equal(result.unaligned.status, 'failed');
  assert.equal(result.unaligned.issues[0].code, 'line_map');
  assert.equal(result.unaligned.failedAtLine, 3);
  assert.equal(result.createdForRejectedTrial, false);
  assert.equal(result.playback.status, 'passed', JSON.stringify(result.playback));
  assert.equal(result.outputGain, 0);
  assert.equal(result.studioOutputMuted, false);
  assert.equal(result.playbackFrameRemoved, true);
  const sounds = result.playback.evidence.observation.sounds;
  assert.ok(sounds.some(sound => sound.source === 'qq-msg' && sound.running && sound.startMs !== null), JSON.stringify(sounds));
  assert.ok(sounds.some(sound => sound.triggerId === 'rain-start' && sound.running && sound.startMs !== null), JSON.stringify(sounds));
  assert.equal(result.brokenAudio.status, 'failed', JSON.stringify(result.brokenAudio));
  assert.ok(result.brokenAudio.issues.some(issue => issue.message.includes('解码')));
  assert.equal(result.schema.success, true, JSON.stringify(result.schema));
  assert.equal(result.complete, true);
  assert.equal(result.partialComplete, false);
  const evidence = result.full.evidence;
  assert.equal(evidence.sourceHash, result.sourceHash);
  assert.equal(evidence.sceneStates.length, 2);
  const [first, second] = evidence.sceneStates;
  assert.equal(first.world.clock.time, '02:07'); assert.equal(second.world.clock.time, '02:08');
  assert.equal(first.world.wallpaperRef, `asset:${result.imageId}`);
  assert.ok(first.world.windows.some(win => win.title === '402房租明细.txt' && win.instanceId === first.world.focusedWindowId));
  assert.equal(first.camera.scale, 1.35); assert.equal(second.camera.scale, 1);
  assert.equal(first.audioTracks[0].trackId, 'rain'); assert.equal(first.audioTracks[0].mode, 'validation_silent');
  assert.equal(second.audioTracks.length, 0);
  assert.ok(evidence.steps.some(step => step.visibleText.some(sample => sample.text.includes('402'))));
  const wait = evidence.steps.find(step => step.op === 'wait');
  assert.equal(wait.endMs - wait.startMs, 3600); assert.ok(wait.elapsedWallMs < 1500, JSON.stringify(wait));
  assert.equal(result.partial.evidence.coverage, 'partial');
  const application = await page.evaluate(async () => {
    const db = await import('/src/studio/projectStore.ts');
    const { hashContract } = await import('/src/director/productionContract.ts');
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const stageBinding = (await import('/src/stages/registry.ts')).stageBinding('win7');
    const { reviewedCandidate } = db;
    const projectId = 'local-g02-application';
    await db.createProject({ stageId: 'win7', id: projectId, title: 'G02', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
    const [episode] = await db.listEpisodes(projectId); const [chat] = await db.listChats(projectId);
    const writerMessage = crypto.randomUUID();
    await db.updateChat(projectId, chat.id, value => ({ ...value, messages: [{ id: writerMessage, member: 'writer', role: 'assistant', text: '定稿' }] }));
    const manuscript = await db.saveAgentManuscript(projectId, chat.id, writerMessage, crypto.randomUUID(), { idempotencyKey: crypto.randomUUID(), title: '静默', scenes: [{ id: 'Scene 01', title: '等待', timeAnchor: '深夜', objective: '保持静默', hook: '结束', beats: [{ id: 'Beat 01', visualIntent: '桌面', emotion: '平静', screenAction: '保持空白等待。', dialogue: [], subtext: '空白', triggers: ['等待'], pacing: '等待 3.6 秒' }] }] });
    await db.selectEpisodeManuscript(projectId, episode.id, manuscript.id);
    const current = await db.getEpisodeForExport(projectId, episode.id);
    const candidateScript = '// Scene 01 / Beat 01\n{"op":"wait","ms":3600}';
    const checkId = crypto.randomUUID();
    const framing = { preset: '16:9', stageScale: 'large' };
    const report = await checkStagePlayback({ stageBinding, checkId, script: candidateScript }, { baseUrl: null, library: new Map(), ...framing }, AbortSignal.timeout(15000));
    if (report.status !== 'passed') throw Error(JSON.stringify(report));
    const { quantitativeQc } = await import('/src/director/quantitativeQc.ts');
    const audit = quantitativeQc(report.evidence);
    const qcReview = { ruleVersion: audit.ruleVersion, auditHash: await hashContract(audit), checkId, candidateHash: await hashContract(candidateScript), manuscriptHash: await hashContract({ title: manuscript.title, text: manuscript.text }),
      verdict: 'PASS', findings: [], rules: { reading: 'not_applicable', motion: 'not_applicable', occlusion: 'not_applicable', audio_sync: 'not_applicable' }, explanation: '仅含静默等待的测试', preserve: [] };
    const { persistTrial, persistReview } = await import('/src/studio/productionArtifacts.ts');
    const { artifactRef } = await import('/src/director/artifactProtocol.ts');
    const scope = { projectId, episodeId: episode.id, chatId: chat.id, runId: crypto.randomUUID(), taskId: crypto.randomUUID(), actor: 'script_engineer' };
    const artifacts = await persistTrial(scope, candidateScript, checkId, report, manuscript.artifact);
    const qc = await persistReview({ ...scope, taskId: crypto.randomUUID(), actor: 'qc_reviewer' }, qcReview, artifacts);
    artifacts.qc = artifactRef(qc);
    const proposal = reviewedCandidate(current, { checkId, script: candidateScript, report, framing, qcReview, artifacts });
    const messageId = crypto.randomUUID();
    await db.updateChat(projectId, chat.id, value => ({ ...value, messages: [...value.messages, { id: messageId, role: 'assistant', member: 'director', text: '', proposal: { ...proposal, checkId: crypto.randomUUID() } }] }));
    let blocked = false;
    try { await db.applyChatProposal(projectId, chat.id, messageId, 'applied'); } catch { blocked = true; }
    if (!blocked) throw Error('Mismatched proof was applied');
    await db.updateChat(projectId, chat.id, value => ({ ...value, messages: value.messages.map(message => message.id === messageId ? { ...message, proposal } : message) }));
    await db.applyChatProposal(projectId, chat.id, messageId, 'applied');
    const saved = await db.getEpisodeForExport(projectId, episode.id);
    return { blocked, matches: saved.script === candidateScript, revision: saved.revision };
  });
  const inspection = await page.evaluate(async result => {
    const db = await import('/src/studio/projectStore.ts');
    const projectId = 'local-g02-evidence-display';
    await db.createProject({ stageId: 'win7', id: projectId, title: '场末状态验收', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() }, { script: result.script.replaceAll(`asset:${result.imageId}`, '/stories/autumn-camera-2010/assets/zhanqiao_dusk.jpg').split('\n').filter(line => !line.includes('"op":"audio.')).join('\n') });
    const [chat] = await db.listChats(projectId);
    await db.updateChat(projectId, chat.id, current => ({ ...current, members: ['script_engineer'], messages: [
      { id: crypto.randomUUID(), role: 'user', text: '试跑两场，核对桌面和声音状态。' },
      { id: crypto.randomUUID(), role: 'assistant', member: 'script_engineer', text: '两场执行通过。实际音画同步尚未测量。', tools: [{ id: 'trial', name: 'test_scene', state: 'done', stageCheckId: crypto.randomUUID(), stageCheck: result.full, stageCheckSnapshot: { script: result.script, framing: result.full.evidence.framing }, detail: '全稿试跑完成' }] },
    ] }));
    return { projectId, chatId: chat.id };
  }, result);
  await page.goto(`${origin}/studio?story=${inspection.projectId}&chat=${inspection.chatId}`);
  await page.waitForSelector('button[aria-label="查看脚本的工作详情"]');
  await page.click('button[aria-label="查看脚本的工作详情"]');
  await page.waitForSelector('.studio-check-evidence');
  await page.$eval('.studio-check-evidence', el => el.scrollIntoView({ block: 'center' }));
  if (screenshots) await page.screenshot({ path: join(screenshots, 'g02-stage-evidence.png') });
  assert.equal(application.blocked, true); assert.equal(application.matches, true); assert.equal(application.revision, 1);
  assert.equal(evidence.steps[0].beatId, 'Beat 01');
  await page.goto(`${origin}/studio?story=${inspection.projectId}&chat=${inspection.chatId}&view=stage`);
  await page.waitForSelector('button[aria-label="试跑Scene 01"]');
  await page.click('button[aria-label="试跑Scene 01"]');
  await page.waitForSelector('.studio-stage-check-dock[data-preview="expanded"]');
  assert.equal(await page.$eval('.studio-stage-check-frame', frame => frame.src), `${origin}/stage/win7?mode=check`);
  assert.match(await page.$eval('.studio-stage-check-toolbar', element => element.textContent), /Scene 01快速试跑 · 静音/);
  await page.click('.studio-stage-check-dock button[title="停止试跑"]');
  await page.waitForSelector('.studio-stage-check-dock', { hidden: true });
  assert.deepEqual(errors, []);
  console.log('PASS: simulator navigation, bundled playback, desktop shortcut and file launches, real stage evidence, silent playback with observed audio nodes, Scene/Beat preflight and manual trial preview.');
} catch (error) { console.error(logs.slice(-3000)); throw error; }
finally {
  // Edge's updater can inherit the test browser's pipes after the browser exits.
  const child = browser?.process();
  await browser?.close();
  child?.stdout?.destroy();
  child?.stderr?.destroy();
  vite.kill('SIGTERM');
  await once(vite, 'exit').catch(() => {});
  await rm(temp, { force: true, recursive: true });
}
