import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mediaTasks } from '../../server/mediaGeneration.ts';
import { generationRequest } from '../../src/director/mediaGeneration.ts';
import { directorConfigDirectory } from '../../server/directorConfigDirectory.ts';
import { toolUpstreamDiagnostic } from '../../server/directorToolServices.ts';

const args = process.argv.slice(2);
assert.ok(args.length <= 2 && args.every(arg => arg === '--submit' || arg === '--resume' || arg.startsWith('--only=')), 'Usage: accept-apimart-live.mjs [--submit|--resume] [--only=happywan|MiniMax-H3|seedance-2.5|suno|seed-audio-1.5]');
const submit = args.includes('--submit');
const resume = args.includes('--resume');
assert.ok(!(submit && resume), 'Choose either --submit or --resume.');
const only = args.find(arg => arg.startsWith('--only='))?.slice(7);
const directory = resolve(process.env.LUCID_ACCEPTANCE_DIR || '.local/g08-live-acceptance');
const cases = [
  { model: 'suno', input: { kind: 'music', request: { model: 'suno', version: 'v6-mini', custom: true, instrumental: true,
    prompt: 'Short gentle piano melody, a simple calm ending.', title: 'API acceptance piano', style: 'minimal solo piano', audio_format: 'mp3' } } },
  { model: 'seed-audio-1.5', input: { kind: 'sound', plannedSeconds: 3, request: { model: 'seed-audio-1.5', task_type: 'generate',
    prompt: 'A three second quiet room soundscape. [0s:1s] One soft wooden knock. [1s:3s] Quiet room ambience, no music and no speech. End after three seconds.', output_format: 'wav' } } },
  ...[['happywan', '480P', 2], ['MiniMax-H3', '768P', 4], ['seedance-2.5', '480p', 4]].map(([model, resolution, duration]) => ({
    model, input: { kind: 'video', request: { model, resolution, duration, aspect_ratio: '16:9',
      prompt: 'A stationary wide shot of a small blue ceramic cup on a plain wooden table. Soft daylight. The cup stays still. No people, no text, no camera movement.' } },
  })),
].filter(item => !only || item.model === only);
assert.ok(cases.length, 'Unknown model filter');
console.log(JSON.stringify({ mode: resume ? 'resume' : submit ? 'live' : 'plan', directory, cases: cases.map(item => ({ model: item.model, ...generationRequest(item.input) })) }, null, 2));
if (!submit && !resume) process.exit(0);
for (const program of ['ffprobe', 'ffmpeg']) execFileSync(program, ['-version'], { stdio: 'ignore' });
const config = JSON.parse(await readFile(join(directorConfigDirectory(), 'tool-settings.json'), 'utf8'));
assert.ok(config.image?.apiKey, 'Configure APIMart in Studio before submitting.');
const connection = { baseUrl: config.image.baseUrl, apiKey: config.image.apiKey };
await mkdir(directory, { recursive: true, mode: 0o700 });
const statePath = join(directory, 'acceptance.json');
let state;
try { state = JSON.parse(await readFile(statePath, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT' || resume) throw error; state = { createdAt: new Date().toISOString(), runId: randomUUID(), cases: {} }; }
async function save() { const path = statePath + '.tmp'; await writeFile(path, JSON.stringify(state, null, 2), { mode: 0o600 }); await rename(path, statePath); }
await save();
const service = mediaTasks(join(directory, 'operations'), 8000);
const abort = new AbortController();
process.once('SIGINT', () => abort.abort());
process.once('SIGTERM', () => abort.abort());
for (const item of cases) {
  abort.signal.throwIfAborted();
  if (state.cases[item.model]?.status === 'verified') { console.log(item.model + ': already verified, skipped'); continue; }
  if (resume && !state.cases[item.model]?.operation?.providerTaskId) {
    console.error(item.model + ': no saved provider task ID');
    process.exitCode = 1;
    continue;
  }
  const record = state.cases[item.model] ??= { taskId: randomUUID(), input: item.input, startedAt: new Date().toISOString(), estimate: generationRequest(item.input).quote };
  assert.deepEqual(record.input, item.input, 'The persisted acceptance request changed; use a separate acceptance directory for a deliberately new paid test');
  assert.ok(!record.operation || record.operation.baseUrl === connection.baseUrl, 'The configured APIMart endpoint changed. Restore the original endpoint before resuming.');
  await save();
  const started = Date.now();
  try {
    let last = '';
    const files = await service.generate(connection, item.input, { projectId: 'local-g08-live-acceptance', episodeId: 'episode:local-g08-live-acceptance:1',
      runId: state.runId, taskId: record.taskId, actor: item.input.kind === 'video' ? 'art_director' : 'sound_designer' }, abort.signal,
      message => { if (last !== message) { console.log(item.model + ': ' + message); last = message; } }, async operation => {
        record.operation = operation; record.status = operation.state; await save();
        console.log(JSON.stringify({ model: item.model, status: operation.state, taskId: operation.providerTaskId }));
      }, resume || Boolean(record.operation));
    record.files = [];
    for (const [index, media] of files.entries()) {
      const extension = media.type === 'audio/mpeg' ? 'mp3' : media.type === 'audio/mp4' ? 'm4a' : media.type.split('/')[1];
      const path = join(directory, item.model + '-' + (index + 1) + '.' + extension);
      await writeFile(path, Buffer.from(media.base64, 'base64'), { mode: 0o600 });
      const metadata = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,duration:format=duration,size', '-of', 'json', path], { encoding: 'utf8' }));
      assert.ok(metadata.streams.some(stream => stream.codec_type === (item.input.kind === 'video' ? 'video' : 'audio')), 'Missing expected media stream');
      assert.ok(Number(metadata.format.duration) > 0, 'Invalid media duration');
      execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', path, '-f', 'null', '-'], { timeout: 120000 });
      record.files.push({ path, resultIndex: media.resultIndex, providerTaskId: media.providerTaskId, metadata });
    }
    record.cost = files[0]?.cost; record.credits = files[0]?.credits;
    record.elapsedMs = Date.now() - started; record.resumed = resume; record.status = 'verified'; record.endedAt = new Date().toISOString();
    await save();
    console.log(JSON.stringify({ model: item.model, status: 'verified', files: record.files.length, cost: record.cost, credits: record.credits, elapsedMs: record.elapsedMs }));
  } catch (error) {
    record.status = 'needs-review'; record.error = error instanceof Error ? error.message.split(connection.apiKey).join('[redacted]') : 'Acceptance failed';
    record.diagnostic = toolUpstreamDiagnostic(error); record.endedAt = new Date().toISOString();
    await save(); console.error(JSON.stringify({ model: item.model, status: record.status, error: record.error }));
    process.exitCode = 1;
    if (abort.signal.aborted) break;
  }
}
