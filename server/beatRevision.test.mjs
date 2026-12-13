import assert from 'node:assert/strict';
import test from 'node:test';
import { locateBeat, checkBeatEdits, checkBeatResult } from '../src/director/beatRevision.ts';
import { candidateBeat, evidenceLayout, stageStepLocation } from '../src/director/stageEvidence.ts';

const play = (id, volume) => JSON.stringify({op:'audio.play', id, src:id+'.wav', volume});
const pause = '{"op":"wait","ms":900}';
const script = ['// Scene 01 / Beat 01', pause, '// Scene 02 / Beat 01', play('cough',0.35), play('music',0.2), pause, '// Beat 02', pause].join('\n');
const execution = { stageId: 'win7' };
const parent = { execution, script, lineMap: [2,4,5,6,8].map(line => ({lines:{start:line,end:line},beat:{sceneId:line===2?'Scene 01':'Scene 02',beatId:line===8?'Beat 02':'Beat 01'}})) };
const request = '第二场偷登 QQ，咳嗽声响一点，停顿多半秒';
test('scene setup mapped to the default beat stays outside an explicitly marked first beat', () => {
  const script = ['// ===== Scene 02 =====', '{"op":"qq.login"}', pause, '// ===== Beat 01 =====',
    '// Scene 02 / Beat 01', play('cough', 0.35), pause, '// Beat 02', pause].join('\n');
  const steps = [2, 3, 6, 7, 9].map(line => ({ line }));
  const layout = evidenceLayout(script, steps);
  const lineMap = steps.map(({ line }) => ({
    beat: candidateBeat(stageStepLocation(layout, line)), lines: { start: line, end: line },
  }));
  const range = locateBeat({ execution, script, lineMap }, request);
  assert.deepEqual([range.start, range.end, range.volumeLine, range.waitLine], [6, 7, 6, 7]);
  assert.throws(() => checkBeatEdits(range, [{ startLine: 3, deleteCount: 1 }]));
  assert.throws(() => locateBeat({ execution, script, lineMap: lineMap.filter(row => row.lines.start !== 6) }, '第二场第一拍改一处'));
  assert.throws(() => locateBeat({ execution, script: script.replace('Beat 02', 'Beat 01'), lineMap }, request));
});
test('pin just the cough and its wait to parent lines, preserve other sounds and identical waits', () => {
  const range = locateBeat(parent,request);
  const next = script.replace('0.35','0.55').replace('900}\n// Beat','1400}\n// Beat');
  assert.equal(checkBeatResult(script,next,range).changes.length,2);
  for (const bad of [next.replace('0.55','0.1'),next.replace('900','100'),next.replace('0.2','0.8'),next.replace('1400','1500'),next.replace('Beat 02','Beat 03'),next+'\n'+pause,next.replace('cough.wav','new.wav')]) {
    assert.throws(()=>checkBeatResult(script,bad,range));
  }
  for (const [startLine,deleteCount] of [[3,0],[6,2],[7,0],[2,1]]) assert.throws(()=>checkBeatEdits(range,[{startLine,deleteCount}]));
});
test('ambiguous, missing and unmapped targets stop before a trial', () => {
  for (const text of ['第二场声音响一点','第二场停顿多半秒','第三场第一拍','第二场第三拍','第二场音轨 ID: missing 响一点']) assert.throws(()=>locateBeat(parent,text));
  assert.throws(()=>locateBeat({...parent,script:script.replaceAll('cough','other')},request));
  assert.throws(()=>locateBeat({...parent,script:script.replace('Scene 02 / Beat 01','无标记')},request));
  const range = locateBeat(parent,'第二场第二拍改一处');
  assert.throws(()=>checkBeatResult(script,script.replace('900','100'),range));
});

test('a fixed-level effect cannot pretend to be an adjustable track', () => {
  const fixed = script.replace(play('cough',0.35), '{"op":"audio.sfx","sound":"ding"}');
  assert.throws(() => locateBeat({...parent,script:fixed},'第二场音轨 ID: missing 响一点'), /独立音轨/);
  assert.throws(() => locateBeat({...parent,script:fixed},'第二场第一拍 ding 响一点'), /独立音轨|独立音量/);
});
