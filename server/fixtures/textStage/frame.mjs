import { startStageCheckFrame } from '../../../src/director/stageCheckFrame.ts';
import { STAGE_EVIDENCE_VERSION } from '../../../src/director/stageEvidence.ts';
import { stageBinding } from '../../../src/stages/registry.ts';
import { parseDirectorScript } from './adapters.mjs';
import { text } from './manifests.mjs';

const binding = stageBinding(sessionStorage.getItem('wrong-stage') ? 'win7' : text.id);
const camera = { x: 0, y: 0, scale: 1 };
let notify;
const api = {
  ...binding,
  subscribe(listener) { notify = listener; return () => { notify = undefined; }; },
  async run(script, { evidence }) {
    const samples = [];
    for (const { line, step } of parseDirectorScript(script).steps) {
      document.body.textContent = step.text;
      const index = samples.length;
      notify({ line, stepIndex: index });
      const bounds = { x: 0, y: 0, width: document.body.clientWidth, height: document.body.clientHeight };
      samples.push({ line, op: step.op, sceneId: 'Scene 01', beatId: 'Beat 01', startMs: index * 1000, endMs: (index + 1) * 1000,
        timing: 'exact', elapsedWallMs: 0, beforeCamera: camera, afterCamera: camera, subtitleBounds: null, declaredSubtitle: null,
        beforeText: [], visibleText: [{ anchor: 'page', text: document.body.textContent, bounds }],
        subtitle: { visible: false, text: '', position: 'bottom' }, audioEvents: [] });
    }
    const { sourceHash, framing, coverage, totalSteps } = evidence;
    return { status: 'completed', evidence: {
      version: STAGE_EVIDENCE_VERSION, ...binding, sourceHash, framing, mode: 'validation', coverage, totalSteps,
      steps: samples, sceneStates: [{ sceneId: 'Scene 01', beatId: 'Beat 01', line: samples.at(-1).line, logicalTimeMs: samples.at(-1).endMs,
        candidateHash: sourceHash, world: { paragraph: document.body.textContent }, camera, audioTracks: [] }],
      limitations: ['accelerated_timing', 'audio_not_observed', 'sampling_not_continuous'],
    } };
  },
};
startStageCheckFrame(api, {});
