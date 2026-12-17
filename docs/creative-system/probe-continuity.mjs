// Adapted from .github/scripts/smoke-artifacts.mjs. Local, isolated, no model calls.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';
import { manuscriptBody, execution } from '../../server/fixtures/productionContracts.mjs';

const temp = await mkdtemp(join(tmpdir(), 'lucid-continuity-'));
const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', value => { logs += value; }); vite.stderr.on('data', value => { logs += value; });
let browser;
try {
  for (let i = 0; !await fetch(origin).then(r => r.ok).catch(() => false); i++) { if (i > 100) throw new Error(logs); await new Promise(resolve => setTimeout(resolve, 100)); }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, pipe: true });
  const page = await browser.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1440, height: 960 }); await page.goto(`${origin}/studio`);
  const report = await page.evaluate(async ({ manuscriptBody, execution }) => {
    const db = await import('/src/studio/projectStore.ts');
    const { saveArtifact } = await import('/src/studio/artifactStore.ts');
    const { prepareProjectBible } = await import('/src/studio/projectBible.ts');
    const { readEpisode } = await import('/src/studio/seriesActions.ts');
    const uid = () => crypto.randomUUID();
    const results = [];
    for (const format of ['markdown', 'objective', 'action']) {
      const prose = format === 'markdown';
      const projectId = 'local-' + uid();
      await db.createProject({ stageId: 'win7', id: projectId, title: '跨集取材', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
      const project = await db.getProject(projectId);
      const [episode] = await db.listEpisodes(projectId);
      const [chat] = await db.listChats(projectId);
      const scope = { projectId, episodeId: episode.id, chatId: chat.id, taskId: uid(), runId: uid(), actor: 'writer' };
      const title = '没有发出去的消息';
      const fact = '张宁删了草稿，夏澄没看过。';
      const body = prose ? { title, markdown: fact, scenes: [] } : structuredClone(manuscriptBody);
      if (!prose) {
        body.title = title;
        const scene = body.scenes[0];
        Object.assign(scene, { title: '雪夜', timeAnchor: '22:08', objective: format === 'objective' ? fact : '表现张宁的犹豫', hook: '夏澄回信' });
        Object.assign(scene.beats[0], { visualIntent: '聊天框', screenAction: format === 'action' ? fact : '张宁逐字退格',
          dialogue: [{ characterId: 'zhang', text: '今天别出门了。', delivery: 'sent' }], triggers: ['回信'] });
      }
      const saved = await saveArtifact(scope, { kind: 'manuscript', body, summary: title, idempotencyKey: uid() });
      await db.selectEpisodeManuscript(projectId, episode.id, saved.id);
      const first = await db.getEpisodeForExport(projectId, episode.id);
      const one = await prepareProjectBible(project, first, chat.id, uid(), execution.framing);
      const next = await db.createEpisode(projectId, '楼下', '');
      const two = await prepareProjectBible(project, next.episode, next.chat.id, uid(), execution.framing);
      const read = await readEpisode(project, first, { episodeNumber: 1, view: 'manuscript' }, execution.framing, uid());
      results.push({ format, approved: one.approved,
        facts1: one.bible?.body.facts.length, facts2: two.bible?.body.facts.length,
        auto: two.bible?.body.facts.some(row => row.text.includes(fact)) ?? false,
        direct: read.status === 'approved' && JSON.stringify(read).includes(fact) });
    }
    return results;
  }, { manuscriptBody, execution });
  console.table(report);
  assert.deepEqual(errors, []);
  assert.ok(report.every(row => row.approved && row.direct), 'Approved text must remain readable');
  assert.ok(report[1].auto, 'Scene objective control missing');
} finally {
  await browser?.close();
  if (vite.exitCode === null && vite.signalCode === null) {
    const exited = once(vite, 'exit');
    vite.kill('SIGTERM');
    await exited;
  }
  await rm(temp, { force: true, recursive: true });
}
