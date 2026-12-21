import test from 'node:test';
import assert from 'node:assert/strict';
import { quantitativeQc } from '../src/director/quantitativeQc.ts';
import { buildCandidateReview, needsPlaybackEvidence, qcReportDraftSchema, validateCandidateReview } from '../src/director/candidateReview.ts';
import { hashContract } from '../src/director/productionContract.ts';
import { validateCoreDialogue, validateRepairSource } from '../src/director/repairProtocol.ts';
import { artifactRef } from '../src/director/artifactProtocol.ts';
import { fixtureReport } from './fixtures/stageEvidence.mjs';
import { finalFixture } from './fixtures/productionContracts.mjs';

const script = '// Scene 01 / Beat 01\n{"op":"wait","ms":10000}';
const camera = { scale: 1, x: 0, y: 0 }, location = { line: 2, sceneId: 'Scene 01', beatId: 'Beat 01' };
const bounds = { x: 50, y: 50, width: 100, height: 30 };
const text = (value, anchor = 'notepad.textarea', box = bounds) => ({ anchor, text: value, bounds: box, obscured: false });
const sample = (atMs, texts = [], subtitle = null) => ({ ...location, atMs, texts, subtitle, camera });
async function evidence(change = {}) {
  const report = await fixtureReport(script);
  return { ...report.evidence, mode: 'playback', limitations: [], observation: {
    clock: 'performance', durationMs: 10000, maxSampleGapMs: 0, complete: true, unobservedMedia: false, viewport: { width: 1000, height: 800 },
    samples: [sample(0)], motions: [], sounds: [], events: (change.sounds ?? []).filter(sound=>sound.triggerMs !== null).map((sound,index)=>({...location,id:sound.triggerId,atMs:sound.triggerMs})), ...change,
  } };
}
test('reading uses visible intervals for subtitles and drafts, not total wait duration', async () => {
  const bad = quantitativeQc(await evidence({ samples: [sample(0), sample(9000, [], text('你是谁','subtitle')), sample(9500)] }));
  assert.equal(bad.rules.reading.status, 'fail'); assert.equal(bad.issues[0].minimumMs, 1200);
  const good = quantitativeQc(await evidence({ samples: [sample(0, [text('你是谁')]), sample(1200)] }));
  assert.equal(good.rules.reading.status, 'pass');
  const draft = quantitativeQc(await evidence({ samples: [sample(0,[text('不能说的真话')]), sample(200,[text('不能说')]), sample(300,[text('不能')]), sample(400)] }));
  assert.equal(draft.issues.filter(issue => issue.rule === 'reading').length, 1, 'Each backspace was wrongly counted as a new message');
});
test('typing must leave the completed text readable, and sending the same text continues its exposure', async () => {
  const typing = quantitativeQc(await evidence({ samples: [sample(0,[text('你')]), sample(9000,[text('你是谁')]), sample(9300)] }));
  assert.equal(typing.rules.reading.status, 'fail');
  const input = text('你好','qq.chat.input:lin');
  const bubble = { ...text('你好', 'qq.msg:hello'), continuedFrom: input.anchor };
  const sent = quantitativeQc(await evidence({ samples: [sample(0,[input]), sample(600,[bubble]), sample(1300)] }));
  assert.equal(sent.rules.reading.status, 'pass');
  assert.equal(sent.evidence.filter(item => item.description.includes('你好')).length, 1);
  for (const continuedFrom of [undefined, 'qq.chat.input:other']) {
    const unrelated = quantitativeQc(await evidence({ samples: [sample(0,[input]), sample(600,[{ ...bubble, continuedFrom }]), sample(1300)] }));
    assert.equal(unrelated.rules.reading.status, 'fail');
  }
  const gap = quantitativeQc(await evidence({ samples: [sample(0,[input]), sample(500), sample(600,[bubble]), sample(1300)] }));
  assert.equal(gap.rules.reading.status, 'fail');
});
test('a stable page can be read before the next line is added to the same visible document', async () => {
  const line = '早上在茶馆见。';
  const doc = (value, instanceId = 'page') => ({ ...text(value), instanceId });
  const check = async (samples, extra = {}) => quantitativeQc(await evidence({ samples, ...extra }));
  const start = sample(0, [doc(line)]);
  const append = sample(2400, [doc(line + '\n好。')]);
  const end = sample(3600);
  const full = await check([start, append, end]);
  assert.equal(full.rules.reading.status, 'pass');
  assert.deepEqual(full.evidence.filter(item => item.description.includes('可见')).map(item => item.interval),
    [{ startMs: 0, endMs: 2400 }, { startMs: 2400, endMs: 3600 }]);
  assert.match(full.evidence[1].description, /新增行「好。」/);
  const two = await check([start, append, sample(3600, [doc(line + '\n好。\n回头见。')]), sample(5100)]);
  assert.equal(two.rules.reading.status, 'pass');
  for (const frames of [
    [start, sample(2400, [doc(line + '好。')]), end],
    [start, sample(2400, [doc(line + '\n好。', 'other')]), end],
    [start, sample(2300), append, end],
    [start, sample(2100, [{ ...doc(line), obscured: true }]), append, end],
    [start, sample(600, [doc(line + '\n好。')]), sample(1900)],
    [start, append, sample(3000)],
    [start, { ...append, sceneId: 'Scene 02' }, end],
  ]) assert.notEqual((await check(frames)).rules.reading.status, 'pass');
});
test('sampling uncertainty, hidden text and partial evidence cannot become PASS', async () => {
  const frames = { samples: [sample(0,[text('你是谁')]), sample(1200)], maxSampleGapMs: 60 };
  assert.equal(quantitativeQc(await evidence(frames)).rules.reading.status, 'unavailable');
  assert.equal(quantitativeQc(await evidence({ ...frames, maxSampleGapMs: 500 })).rules.reading.status, 'unavailable');
  assert.equal(quantitativeQc(await evidence({ samples: [sample(0,[{...text('你是谁'),obscured:true}])]})).rules.reading.status, 'unavailable');
  const partial = await evidence({ samples: [sample(0,[text('你是谁')])] }); partial.coverage = 'partial'; partial.limitations = ['partial_coverage'];
  assert.equal(quantitativeQc(partial).rules.reading.status, 'unavailable');
});
test('a covered message needs one uninterrupted reading of that instance, scene and text', async () => {
  const message = { ...text('你好', 'qq.msg:1'), instanceId:'first' };
  const hidden = { ...message, obscured:true };
  const status = async samples => quantitativeQc(await evidence({ samples })).rules.reading.status;
  assert.equal(await status([sample(0,[hidden]),sample(150,[message]),sample(1500,[hidden])]), 'pass');
  assert.equal(await status([sample(0,[message]),sample(600,[hidden]),sample(1000,[message]),sample(1600)]), 'fail');
  for (const different of [{ instanceId: 'next' }, { text: '再见' }, { anchor: 'qq.msg:2' }]) {
    assert.equal(await status([sample(0,[message]),sample(1500,[{ ...hidden, ...different }])]), 'unavailable');
  }
  assert.equal(await status([sample(0,[message]),{ ...sample(1500,[hidden]),sceneId:'Scene 02' }]), 'unavailable');
  assert.equal(await status([sample(0,[message]),sample(600,[{...message,instanceId:'next'}]),sample(1200)]), 'fail');
  assert.equal(await status([sample(0,[message,{ ...hidden, instanceId:'second' }]),sample(1500)]), 'unavailable');
});
test('large camera moves use the half-open six second rolling window and viewport distance', async () => {
  const move = atMs => ({ ...location, atMs, from: camera, to: { ...camera, scale: 1.25 } });
  const bad = quantitativeQc(await evidence({ motions: [move(0),move(2000),move(5999)] }));
  assert.equal(bad.rules.motion.status, 'fail');
  assert.equal(quantitativeQc(await evidence({ motions: [move(0),move(2000),move(6000)] })).rules.motion.status, 'pass');
  const pan = atMs => ({ ...location, atMs, from: camera, to: { ...camera, x: Math.hypot(1000,800)/2 } });
  assert.equal(quantitativeQc(await evidence({ motions: [pan(0),pan(1000),pan(2000)] })).rules.motion.status, 'fail');
});
test('occlusion requires simultaneous visibility and measured geometry, not shared bottom alignment', async () => {
  const caption = text('字幕','subtitle',{ x:140,y:50,width:100,height:30 });
  assert.equal(quantitativeQc(await evidence({ samples: [sample(0,[text('正文')],caption),sample(2000)] })).rules.occlusion.status, 'fail');
  assert.equal(quantitativeQc(await evidence({ samples: [sample(0,[text('正文')]),sample(2000,[],caption),sample(4000)] })).rules.occlusion.status, 'pass');
  assert.equal(quantitativeQc(await evidence({ samples: [sample(0,[text('正文')],{...caption,bounds:{...caption.bounds,x:141}}),sample(2000)] })).rules.occlusion.status, 'pass');
});
test('audio must be actually started and fall within 0–300ms of the triggering call', async () => {
  const sound = startMs => ({ ...location, source:'ding', triggerId:'cue', triggerMs:1000, startMs, running:true });
  for (const onset of [999,1301]) assert.equal(quantitativeQc(await evidence({ sounds: [sound(onset)] })).rules.audio_sync.status, 'fail');
  for (const onset of [1000,1300]) assert.equal(quantitativeQc(await evidence({ sounds: [sound(onset)] })).rules.audio_sync.status, 'pass');
  assert.equal(quantitativeQc(await evidence({ sounds: [{...sound(null),running:false}] })).rules.audio_sync.status, 'unavailable');
});
test('model review cannot forge a pass, remove numeric findings, or reuse a different audit hash', async () => {
  const observed = await evidence({ samples:[sample(0,[text('不足的停留')]),sample(200)] });
  const audit = quantitativeQc(observed), checkId = crypto.randomUUID(), manuscript = { title:'定稿',text:'正文' };
  const review = { checkId, ruleVersion:audit.ruleVersion, auditHash:await hashContract(audit), candidateHash:observed.sourceHash, manuscriptHash:await hashContract(manuscript), verdict:audit.verdict,
    findings:audit.issues, rules:Object.fromEntries(Object.entries(audit.rules).map(([rule,value])=>[rule,value.status])), explanation:'依据实际采样',preserve:[] };
  const context = { checkId, script, evidence:observed, manuscript };
  await validateCandidateReview(review,context);
  await assert.rejects(validateCandidateReview({...review, verdict:'PASS',findings:[],rules:{...review.rules,reading:'pass'}},context));
  await assert.rejects(validateCandidateReview({...review,auditHash:'sha256:'+'a'.repeat(64)},context));
  await assert.rejects(validateCandidateReview({...review,findings:review.findings.map(issue=>({...issue,evidenceIds:[crypto.randomUUID()]}))},context));
});
test('review drafts bind the actual playback findings, with missing samples routed to playback', async () => {
  const observed = await evidence({
    samples: [sample(0, [text('真实播放样本')]), sample(3000)], maxSampleGapMs: 28033,
    sounds: [{ ...location, source: 'ding', triggerId: 'cue', triggerMs: 1000, startMs: 1879, running: true }],
  });
  const checkId = crypto.randomUUID(), manuscript = { title: '定稿', text: '正文' };
  const context = { checkId, script, evidence: observed, manuscript, scenes: ['Scene 01'] };
  const review = await buildCandidateReview({ explanation: '请在前台复验。' }, context);
  assert.equal(review.verdict, 'REVISE');
  assert.equal(review.rules.reading, 'unavailable');
  assert.equal(review.rules.audio_sync, 'fail');
  assert.match(review.findings.find(item => item.rule === 'audio_sync').message, /879 ms/);
  assert.equal(needsPlaybackEvidence(review, observed), true);
  await validateCandidateReview(review, context);
  assert.equal(qcReportDraftSchema.safeParse({ explanation: '说明', verdict: 'PASS', auditHash: review.auditHash }).success, false);
});
test('targeted repair preserves other beats and confirmed dialogue while rebuilding source mapping', async () => {
  const fixture = await finalFixture();
  const original = '// Scene 01 / Beat 01\n{"op":"wait","ms":100}\n// Beat 02\n{"op":"wait","ms":500}';
  const assignment = { candidate:artifactRef(fixture.candidate), review:artifactRef(fixture.qc), sceneScope:['Scene 01'], findings:[{beat:{sceneId:'Scene 01',beatId:'Beat 01'}}],preserve:[] };
  const manuscript = structuredClone(fixture.manuscript); manuscript.body.scenes[0].beats[0].dialogue=[];
  assert.doesNotThrow(()=>validateRepairSource(original,original.replace('100','2000'),assignment,manuscript));
  assert.throws(()=>validateRepairSource(original,original.replace('500','2000'),assignment,manuscript),/未指派/);
  assert.throws(()=>validateRepairSource(original,original,assignment,fixture.manuscript),/对白/);
});

test('missing audio association and malformed event references cannot be marked synchronized', async () => {
  const observed = await evidence({ sounds: [{ ...location, source:'track',triggerId:null,triggerMs:null,startMs:500,running:true }] });
  const audit = quantitativeQc(observed);
  assert.equal(audit.rules.audio_sync.status,'unavailable');
  assert.ok(audit.issues.some(issue=>issue.rule==='capability' && issue.severity==='P0'));
});
test('deliberate scene silence covers automatic interface sounds only', async () => {
  const muted = { ...location, source:'app', triggerId:'ui:0', triggerMs:10, startMs:null, running:false, sceneMuted:true };
  const cue = { ...location, source:'ding', triggerId:'ding', triggerMs:800, startMs:850, running:true };
  const status = async sounds => quantitativeQc(await evidence({ sounds })).rules.audio_sync.status;
  assert.equal(await status([muted]), 'not_applicable');
  assert.equal(await status([muted, cue]), 'pass');
  assert.equal(await status([{ ...muted, sceneMuted:undefined }, cue]), 'unavailable');
  assert.equal(await status([{ ...muted, triggerId:'arrival' }, cue]), 'unavailable');
  assert.equal(await status([muted, { ...cue, startMs:1400 }]), 'fail');
});
test('core dialogue must occur in actual script text fields, not comments or app identifiers', async () => {
  const fixture = await finalFixture(); const manuscript=structuredClone(fixture.manuscript);
  manuscript.body.scenes[0].beats[0].dialogue=[{characterId:'lin',text:'notepad',delivery:'sent'}];
  assert.throws(()=>validateCoreDialogue('// notepad\n{"op":"os.open","appId":"notepad"}',manuscript),/对白/);
  assert.throws(()=>validateCoreDialogue('{"op":"type","text":"notepad"}',manuscript),/对白/);
  assert.doesNotThrow(()=>validateCoreDialogue('{"op":"qq.incoming","from":"lin","text":"notepad"}',manuscript));
});

test('a visibility gap is not counted as readable exposure even when the same text returns', async () => {
  const audit=quantitativeQc(await evidence({samples:[sample(0,[text('你好')]),sample(700),sample(750,[text('你好')]),sample(1450)]}));
  assert.equal(audit.rules.reading.status,'fail');
});


test('a full step-only silent playback remains unverified without recommending a futile repeat', async () => {
  const observed = await evidence();
  delete observed.observation;
  observed.limitations = ['sampling_not_continuous', 'audio_not_observed', 'speaker_output_not_measured'];
  observed.steps[0].declaredSubtitle = { text: '明天见' };
  const result = quantitativeQc(observed);
  assert.equal(result.verdict, 'REVISE');
  assert.equal(result.rules.occlusion.status, 'unavailable');
  assert.match(result.rules.occlusion.reason, /人工核对/);
  const review = { rules: { occlusion: 'unavailable' }, findings: [] };
  assert.equal(needsPlaybackEvidence(review, observed), false);
  assert.equal(needsPlaybackEvidence(review, { ...observed, mode: 'validation' }), true);
});
