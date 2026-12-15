import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from 'puppeteer-core';
import { createServer } from 'vite';

const temp = await mkdtemp(join(tmpdir(), 'lucid-galgame-'));
process.env.DIRECTOR_AI_CONFIG_DIR = temp;
const screenshots = process.env.CREW_SCREENSHOT_DIR;
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, cacheDir: join(temp, 'vite') });
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.evaluateOnNewDocument(() => {
    const play = HTMLMediaElement.prototype.play;
    window.buses = [];
    window.strikes = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext && Math.abs(this.buffer?.duration - .036) < .001) window.strikes++;
      return start.apply(this, args);
    };
    const AudioBus = window.AudioContext;
    window.AudioContext = class extends AudioBus {
      constructor(...args) { super(...args); window.buses.push(this); }
    };
    window.played = [];
    HTMLMediaElement.prototype.play = function () {
      window.played.push(this);
      return play.call(this);
    };
  });
  const at = node => page.waitForSelector(`.vn[data-node="${node}"]`);
  const click = label => page.click(`.vn [aria-label="${label}"]`);
  const pick = id => page.click(`[data-option="${id}"]`);
  const next = () => page.click('.vn-forward');
  const shot = async file => {
    if (!screenshots) return;
    await mkdir(screenshots, { recursive: true });
    await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
    await page.screenshot({ path: join(screenshots, `galgame-${file}.png`) });
  };
  await page.setViewport({ width: 1366, height: 768 });
  await page.goto(origin + 'simulator');
  await page.waitForSelector('a[href="/simulator/galgame"]');
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.includes('GalgameStage.tsx'))), false);
  await Promise.all([page.waitForNavigation(), page.click('a[href="/simulator/galgame"]')]);
  await at('title');
  assert.equal(await page.evaluate(() => !!window.__SIM_DIRECTOR__), false);
  await page.waitForFunction(() => document.getAnimations().every(a => a.effect.getTiming().iterations === Infinity || a.playState === 'finished'));
  await shot('title');
  await click('演出鉴赏');
  await shot('gallery');
  assert.equal(await page.$$eval('[data-clip]', els => els.length), 11);
  // The production view has its own clock, clean viewport and audio, independent of the gallery player's progress.
  const gameState = () => page.evaluate(() => JSON.stringify(localStorage));
  const initialState = await gameState();
  await click('剪辑预览');
  const control = name => page.click(`.cut-review [aria-label="${name}"]`);
  const screen = node => page.waitForFunction(node => document.querySelector('.cut-picture iframe')?.contentDocument
    ?.querySelector('.vn')?.dataset.node === `reel.${node}`, {}, node);
  const seekCut = async (ms, duration = 34000) => {
    const rect = await page.$eval('.cut-seek', s => s.getBoundingClientRect().toJSON());
    await page.mouse.click(rect.x + rect.width * ms / duration, rect.y + rect.height / 2);
    await page.waitForFunction(ms => {
      const cut = document.querySelector('.cut-review');
      const delta = Number(cut.dataset.time) - ms;
      return delta >= -50 && delta < (cut.dataset.playing === 'true' ? 350 : 50);
    }, {}, ms);
  };
  const still = () => page.$eval('.cut-picture iframe', frame => {
    const doc = frame.contentDocument;
    return { camera: doc.defaultView.getComputedStyle(doc.querySelector('.vn-camera')).transform,
      face: doc.querySelector('.vn-actor')?.src.split('/').pop().split('?')[0],
      canvas: doc.querySelector('canvas')?.toDataURL(), text: doc.querySelector('.vn-dialogue p')?.innerText };
  });
  await screen('title');
  assert.equal(await page.$$eval('[data-beat]', items => items.length), 9);
  assert.deepEqual(await page.$eval('.cut-picture iframe', el => [el.contentWindow.innerWidth, el.contentWindow.innerHeight,
    el.contentDocument.querySelectorAll('button, nav, .vn-bar, .vn-header, .vn-next').length]), [1280, 720, 0]);
  await shot('cut-cover');
  await control('开始试映');
  await screen('message');
  await page.waitForFunction(() => window.played.some(source => source.src.includes('bell.mp3')));
  await control('暂停');
  await page.waitForSelector('.cut-review[data-playing=false]');
  assert.ok(await page.evaluate(() => window.played.every(a => a.paused)));
  const frozen = await still();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.deepEqual(await still(), frozen);
  await seekCut(8500); await screen('ask');
  const early = await still();
  assert.equal(early.face, 'xia.webp');
  await seekCut(11000);
  const late = await still();
  assert.equal(late.face, 'smile.webp');
  assert.notEqual(early.camera, late.camera);
  await seekCut(8500);
  assert.deepEqual(await still(), early, 'reverse seek restores completed camera motion and deterministic particles');
  await seekCut(12000); await screen('static');
  const compareAt = await page.$eval('.cut-review', el => el.dataset.time);
  await page.click('.cut-header [role=group] button:last-child'); await screen('ask');
  assert.equal(await page.$eval('.cut-review', el => el.dataset.time), compareAt);
  assert.equal((await still()).face, 'smile.webp');
  assert.ok(await page.$('.cut-slider input[max="34500"]'));
  await shot('cut-compare');
  await page.setViewport({ width: 390, height: 844 }); await shot('cut-phone');
  await page.setViewport({ width: 820, height: 390 }); await shot('cut-landscape');
  assert.ok(await page.$eval('.cut-picture iframe', f => f.contentWindow.innerWidth === 1280 && f.getBoundingClientRect().height > 200));
  await page.setViewport({ width: 1366, height: 768 });
  await control('下一幕'); await screen('static');
  await control('上一幕'); await screen('ask');
  await control('从改动处播放');
  await page.waitForFunction(() => window.played.some(a => a.src.includes('piano.mp3') && a.currentTime >= 8 && !a.paused));
  await control('静音');
  assert.ok(await page.evaluate(() => window.played.filter(a => !a.paused).every(a => a.muted)));
  await control('开启声音');
  await seekCut(18000, 34500); await screen('minute');
  await page.waitForSelector('.cut-review[data-playing=true]');
  assert.equal(await page.evaluate(() => window.played.filter(a => !a.loop).length), 1, 'seeking skips earlier one-shots');
  await page.click('[data-beat="reel.minute"]');
  await page.waitForFunction(() => window.played.filter(a => !a.loop).length === 2);
  await seekCut(34000, 34500);
  await page.waitForSelector('[aria-label=从头播放]'); await screen('letter');
  assert.equal(await page.$eval('.cut-review', el => el.dataset.time), '34500');
  assert.ok(await page.evaluate(() => window.played.every(a => a.paused)));
  await control('从头播放'); await screen('title');
  await control('返回鉴赏'); await page.waitForSelector('.vn-gallery');
  await page.waitForFunction(() => window.buses.every(bus => bus.state === 'closed') && window.played.every(a => a.paused));
  assert.equal(await gameState(), initialState);
  await page.evaluate(() => { window.buses = []; window.played = []; });
  await click('番外试映'); await at('reel.title');
  assert.equal(await page.$eval('[aria-label=连播]', el => el.getAttribute('aria-pressed')), 'true');
  await click('连播');
  for (const node of ['message','ask','static','tock','minute','promise','reply','letter']) {
    await click('下一幕'); await at(`reel.${node}`);
  }
  await click('返回鉴赏');
  await page.evaluate(() => { window.played = []; });
  await click('特效图鉴');
  assert.equal(await page.$$eval('[data-group]', nodes => nodes.length), 9);
  const audition = async (group, code) => {
    await page.click(`[data-group="${group}"]`);
    await page.click(`[data-preset="${code}"]`);
    await at(`preview.${code}`);
  };
  const painted = () => page.waitForFunction(() => {
    const canvas = document.querySelector('.vn-surface');
    return canvas && canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(x => x);
  });
  await shot('atlas');
  await audition('环境', 'particle.petals'); await painted(); await shot('petals');
  await click('重播'); await painted(); await click('返回鉴赏');
  assert.ok(await page.$('[data-group=环境][aria-pressed=true]'));
  await audition('转场', 'transition.rule'); await painted();
  await click('显示完整台词');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('.vn-surface');
    return document.querySelector('[data-snap=true]') && !canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some(x=>x);
  });
  await click('返回鉴赏');
  await audition('文字', 'cue.sync');
  await page.waitForSelector('.vn-scene[data-shock] .vn-actor[src*=smile]');
  assert.equal(await page.evaluate(() => window.played.filter(el => !el.loop).length), 1);
  await click('重播'); await click('显示完整台词');
  assert.ok(await page.$('.vn-actor[src*=smile]'));
  assert.equal(await page.evaluate(() => window.played.filter(el => !el.loop).length), 1);
  await click('返回鉴赏');
  await audition('声音', 'audio.radio');
  await page.waitForFunction(() => window.buses.length === 1 && window.buses[0].state === 'running');
  await click('设置'); await page.waitForFunction(() => window.buses[0].state === 'suspended');
  await click('关闭面板'); await page.waitForFunction(() => window.buses[0].state === 'running');
  await click('返回鉴赏');
  await audition('声音', 'audio.tape');
  await page.waitForFunction(() => window.played.some(a => a.loop && !a.paused && a.playbackRate < .5));
  await click('返回鉴赏');
  await audition('界面', 'choice.timer');
  assert.ok(await page.$('[data-option=locked]:disabled'));
  await pick('board'); await at('preview.choice.timer.board');
  await click('重播'); await at('preview.choice.timer'); await click('设置');
  await new Promise(resolve => setTimeout(resolve, 350));
  await click('关闭面板'); await at('preview.choice.timer.stay');
  await click('返回鉴赏');
  assert.ok(await page.$eval('[data-preset="choice.timer"][aria-current=true]', el => {
    const rect = el.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight;
  }));
  await page.click('.vn-play-all [data-slot=button]');
  await click('全部连播'); await at('opening');
  await page.waitForFunction(() => window.buses[0].state === 'running');
  await at('breeze'); await click('连播');
  assert.equal(await page.$eval('[aria-label=连播]', el => el.getAttribute('aria-pressed')), 'false');
  await page.waitForSelector('.vn-dialogue');
  await click('显示完整台词');
  await page.waitForSelector('.vn-dialogue rt');
  await shot('novel');
  await click('下一幕'); await at('invite');
  await page.keyboard.press('Escape'); await click('关闭面板');
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.includes('galgame'))), false);
  assert.ok(await page.evaluate(() => window.played.every(source => source.paused)));
  await page.evaluate(() => { window.played = []; });
  assert.equal(await page.evaluate(() => window.strikes), 0);
  const keySetting = enabled => page.click(`.vn-settings [aria-label="打字音"] button:${enabled ? 'last' : 'first'}-child`);
  await click('设置'); await keySetting(true); await click('关闭面板');
  await page.reload(); await at('title');
  await page.click('.vn-menu-item.is-primary');
  await at('opening');
  await page.waitForFunction(() => window.strikes >= 1);
  await click('显示完整台词');
  assert.equal(await page.$eval('.vn-dialogue p', el => el.textContent), '同桌，借我一下橡皮。');
  await page.waitForFunction(() => new Set(window.played.filter(audio => audio.loop && !audio.paused && audio.currentTime > 0)).size === 2);
  const filled = await page.evaluate(() => window.strikes);
  assert.ok(filled < 5, 'Completing the line fired every remaining key');
  await click('设置'); await keySetting(false); await click('关闭面板');
  await shot('dialogue');
  assert.equal(await page.evaluate(() => window.strikes), filled);
  await click('快进'); await at('opening');
  await page.waitForFunction(() => document.querySelector('.vn-notice')?.textContent.includes('尚未读过'));
  await click('快速存档');
  assert.ok(await page.$('[data-file=quick][aria-pressed=true]'));
  await page.click('.vn-confirm');
  await click('隐藏界面'); await click('显示界面'); await at('opening');
  await click('设置'); await page.click('.vn-settings [aria-label=全局静音] button:last-child');
  assert.ok(await page.evaluate(() => window.played.every(audio => audio.muted)));
  await page.click('.vn-settings [aria-label=全局静音] button:first-child'); await click('关闭面板');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.keyboard.press('ArrowRight');
  await at('breeze');
  await click('快速读档'); await at('breeze');
  await page.click('.vn-confirm'); await at('opening');
  await click('快进'); await at('breeze');
  assert.equal(await page.$eval('[aria-label=快进]', el => el.getAttribute('aria-pressed')), 'false');
  await next(); await next();
  await at('choice_room');
  await click('存档');
  await page.click('[data-file="01"]');
  await shot('save');
  await page.click('.vn-confirm');
  await click('读档'); await page.click('[data-file="01"]');
  await click('锁定存档');
  await click('关闭面板'); await click('存档'); await page.click('[data-file="01"]');
  assert.ok(await page.$eval('.vn-confirm', button => button.disabled));
  await click('关闭面板');
  await pick('go_together');
  await at('walk_out');
  await next(); await next(); await next();
  await at('final_choice');
  assert.ok(await page.$eval('[data-option="promise_forever"]', button => button.disabled && button.textContent.includes('还没有把信交给夏澄')));
  await shot('locked');
  await pick('promise_tomorrow'); await next();
  await at('sweet_end');
  // Return from ending A to the common decision. Restoring the classroom choice must not ring the bell again.
  await click('回退'); await page.click('[data-history=choice_room]');
  await at('sweet_end'); await shot('history');
  await page.click('.vn-confirm');
  await at('choice_room');
  assert.match(await page.$eval('[data-option="go_together"]', el => el.textContent), /已选过/);
  assert.equal(await page.evaluate(() => new Set(window.played.filter(audio => !audio.loop)).size), 1);
  await page.keyboard.press('2'); await at('letter_react');
  await next(); await next(); await next();
  await at('final_choice');
  assert.equal(await page.$eval('[data-option="promise_forever"]', button => button.disabled), false);
  await pick('promise_forever'); await next(); await next();
  await at('true_end');
  await click('查看路线');
  await page.click('[data-route="choice_room/go_together|final_choice"]');
  await shot('routes'); await page.click('.vn-confirm'); await at('final_choice');
  assert.ok(await page.$eval('[data-option=promise_forever]', el => el.disabled));
  await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
  await page.reload(); await at('title');
  await shot('phone-title');
  await page.tap('[aria-label=演出鉴赏]'); await page.tap('[aria-label=特效图鉴]');
  await page.tap('[data-group=文字]'); await shot('phone-atlas');
  await page.tap('[data-preset="lettering.cipher"]'); await at('preview.lettering.cipher');
  assert.ok(await page.$('.vn[data-snap=true] [aria-label=下一句]'));
  await page.tap('[aria-label=返回鉴赏]'); await page.tap('[aria-label=关闭面板]');
  await page.tap('[aria-label=读取存档]');
  await page.tap('[data-file="01"]');
  await shot('phone-load');
  await page.tap('.vn-confirm'); await at('choice_room');
  await page.waitForFunction(() => new Set(window.played.filter(audio => audio.loop && !audio.paused && audio.currentTime > 0)).size === 2);
  assert.equal(await page.evaluate(() => window.played.some(audio => !audio.loop)), false);
  await shot('phone');
  await page.tap('[data-option="hand_letter"]'); await at('letter_react');
  await page.tap('.vn-forward'); await page.tap('.vn-forward'); await page.tap('.vn-forward');
  await at('final_choice');
  await page.tap('[data-option="promise_tomorrow"]'); await at('pencil_reply');
  await page.tap('.vn-forward'); await at('sweet_end');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('lucid:galgame:1:last-train:endings'))), ['sweet_end', 'true_end']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.tap('.vn-menu-item.is-primary'); await at('opening');
  await shot('phone-dialogue');
  await page.tap('.vn-bar [aria-label=读档]'); await page.tap('[data-file="01"]');
  await at('opening'); await page.tap('.vn-confirm'); await at('choice_room');
  await page.tap('[aria-label=路线图]');
  assert.equal(await page.$$eval('[data-route$=sweet_end]', els => els.length), 2);
  await page.tap('[data-route="choice_room/hand_letter|final_choice/promise_tomorrow|sweet_end"]');
  await shot('phone-routes');
  await page.tap('.vn-confirm'); await at('sweet_end');
  await page.setViewport({ width: 820, height: 390, hasTouch: true, isMobile: true });
  await page.tap('[aria-label=设置]'); await shot('landscape-settings');
  await page.focus('.vn-settings [aria-label=背景音乐]');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.$eval('.vn-settings output', el => el.textContent), '45%');
  await page.tap('[aria-label=关闭面板]');
  await page.tap('[aria-label=读档]'); await page.tap('[data-file=auto]');
  await shot('landscape-load'); await page.tap('.vn-confirm'); await at('final_choice');
  await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  // Exercise voice interruption and overlapping effects with an alternate, local-only script.
  const alternateManifest = JSON.parse(await readFile(new URL('../../public/galgame/last-train/manifest.json', import.meta.url), 'utf8'));
  alternateManifest.entry = 'station';
  delete alternateManifest.afterEnding;
  delete alternateManifest.reel;
  alternateManifest.theme = { accent: '#aabbcc', ink: '#372134', paper: '#fefefe', font: 'sans', corners: 'soft', dialogue: 'full' };
  let alternate = true, voiceReview = false;
  page.on('request', req => {
    if (voiceReview && req.url().endsWith('/reel.jsonl')) return req.respond({ status: 200, contentType: 'text/plain', body: [
      { id: 'reel.start', op: 'bg.show', asset: 'station.night' },
      { id: 'music', op: 'audio.play', track: 'bgm', asset: 'rain' },
      { id: 'reel.ask', op: 'say', text: '试音', voice: 'piano' },
      { id: 'end', op: 'end', text: '试音完成' },
    ].map(step => JSON.stringify(step)).join('\n') });
    if (voiceReview && req.url().endsWith('/reel.timing.json')) return req.respond({ status: 200, contentType: 'application/json', body: '{}' });
    if (voiceReview) return req.continue();
    if (alternate && req.url().endsWith('/manifest.json')) return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(alternateManifest) });
    if (alternate && req.url().endsWith('/main.jsonl')) return req.respond({ status: 200, contentType: 'text/plain', body: [
      { id: 'station', op: 'audio.play', asset: 'piano', track: 'bgm' },
      { id: 'rain', op: 'audio.play', asset: 'rain', track: 'bgs' },
      { id: 'bell1', op: 'audio.play', asset: 'bell', track: 'se' },
      { id: 'bell2', op: 'audio.play', asset: 'bell', track: 'se' },
      { id: 'line', op: 'say', text: '试音', voice: 'piano' },
      { id: 'stop', op: 'audio.stop', track: 'bgm' },
      { id: 'done', op: 'end', text: '已结束' },
    ].map(step => JSON.stringify(step)).join('\n') });
    if (req.url().includes('/xia.webp')) return req.abort();
    return req.continue();
  });
  await page.reload(); await at('title');
  await page.tap('[aria-label=读取存档]'); await page.tap('[data-file="01"]');
  await page.waitForFunction(() => document.querySelector('.vn-preview')?.textContent.includes('版本不匹配'));
  assert.ok(await page.$eval('.vn-confirm', button => button.disabled));
  await page.tap('[aria-label=关闭面板]');
  await at('title');
  await page.tap('.vn-menu-item.is-primary'); await at('line');
  assert.equal(await page.$eval('.vn[data-box=full]', el => getComputedStyle(el).getPropertyValue('--gold')), '#aabbcc');
  assert.equal(await page.$eval('.vn-dialogue', el => el.offsetWidth === el.parentElement.offsetWidth), true);
  await page.waitForFunction(() => window.played.filter(el => !el.paused && el.currentTime > 0).length === 5);
  assert.ok(await page.evaluate(() => Math.abs(window.played[0].volume - .45 * .42) < .001));
  // Exercise the editor calculation against the actual duration of the voice-track test file.
  const measured = await page.evaluate(async () => {
    const { loadWork } = await import('/src/stages/galgame/work.ts');
    const { compileTimeline, sampleTimeline } = await import('/src/stages/galgame/engine/timeline.ts');
    const { story } = await loadWork('/galgame/last-train', new AbortController().signal);
    const voiceMs = Math.ceil(window.played[4].duration * 1000);
    const cut = await compileTimeline(story, { line: { holdMs: 500 } }, new Map([[story.manifest.assets.piano.sha256, voiceMs]]));
    return { voiceMs, end: cut.durationMs, before: sampleTimeline(cut, voiceMs - 1).voiceOffsetMs,
      playingDuringHold: sampleTimeline(cut, voiceMs).voiceOffsetMs !== undefined, sounds: cut.sounds.map(sound => sound.asset) };
  });
  assert.equal(measured.end, measured.voiceMs + 500);
  assert.equal(measured.before, measured.voiceMs - 1);
  assert.equal(measured.playingDuringHold, false);
  assert.deepEqual(measured.sounds, ['bell', 'bell']);
  await page.tap('[aria-label=自动]');
  await page.waitForFunction(() => window.played[4].currentTime > 1.7);
  await at('line');
  await page.tap('.vn-forward'); await at('done');
  assert.ok(await page.evaluate(() => window.played[0].paused && !window.played[1].paused && window.played[4].paused));
  alternate = false;
  // Open the direct link with existing saves and non-default preferences. The cut must not read either.
  voiceReview = true;
  await page.evaluateOnNewDocument(() => {
    const get = Storage.prototype.getItem;
    window.gameReads = [];
    Storage.prototype.getItem = function (key) {
      if (key.startsWith('lucid:galgame:')) window.gameReads.push(key);
      return get.call(this, key);
    };
  });
  await page.evaluate(() => history.replaceState(null, '', '#cut'));
  await page.reload(); await screen('ask');
  await page.tap('.cut-header [role=group] button:last-child');
  const length = measured.voiceMs + 500;
  await page.waitForSelector(`.cut-slider input[max="${length}"]`);
  await seekCut(12000, length);
  await page.tap('.cut-play');
  await page.waitForFunction(() => window.played.some(a => !a.loop && a.currentTime >= 11.9 && a.currentTime < 14 && !a.paused));
  assert.ok(await page.evaluate(() => window.played.some(a => a.loop && Math.abs(a.volume - .5 * .42) < .001)));
  await page.tap('[aria-label=暂停]');
  await seekCut(measured.voiceMs + 200, length);
  await page.tap('.cut-play');
  await page.waitForSelector('[aria-label=从头播放]');
  assert.equal(await page.evaluate(() => window.played.filter(a => !a.loop).length), 1, 'hold after speech never restarts the voice');
  assert.deepEqual(await page.evaluate(() => window.gameReads), []);
  await page.tap('[aria-label=返回鉴赏]');
  voiceReview = false;
  await page.reload(); await at('title');
  assert.ok(await page.$('.vn-bg[src*=station]'));
  assert.equal(await page.$('.vn-actor'), null);
  await page.tap('.vn-menu-item.is-primary'); await at('opening');
  await page.waitForSelector('.vn-missing');
  await page.tap('.vn-forward'); await at('breeze');
  await page.tap('.vn-home'); await page.tap('.vn-menu-item.is-primary'); await at('breeze');
  await page.tap('.vn-home');
  await Promise.all([page.waitForNavigation(), page.tap('.vn-back')]);
  await page.waitForSelector('a[href="/simulator/win7"]');
  assert.deepEqual(errors, []);
  console.log(`PASS: two cuts, pause, reverse seek, clean frame, audio cues and restart, measured voice-track timing (${measured.voiceMs} ms + 500 ms hold), atlas, transitions, cues, timed choices, Web Audio, gallery, typewriter, four audio channels, single bell, A → rewind → B → reload → C, touch, missing artwork and exit.`);
} finally {
  // Edge's updater can inherit the test browser's pipes after the browser exits.
  const child = browser?.process();
  await browser?.close();
  child?.stdout?.destroy();
  child?.stderr?.destroy();
  await server.close();
  await rm(temp, { recursive: true, force: true });
}
