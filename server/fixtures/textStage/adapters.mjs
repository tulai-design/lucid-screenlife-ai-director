import { z } from 'zod';
import { productionAdapters as installed } from '../../../src/stages/installed/adapters.ts';
import { text } from './manifests.mjs';

const operation = z.strictObject({ op: z.literal('page.show'), text: z.string().min(1) });
export function parseDirectorScript(script) {
  const steps = [], errors = [];
  script.split('\n').forEach((source, index) => {
    if (!source.trim() || source.startsWith('//')) return;
    try { steps.push({ line: index + 1, step: operation.parse(JSON.parse(source)) }); }
    catch { errors.push({ line: index + 1, message: '无效段落' }); }
  });
  return { steps, errors };
}
export const productionAdapters = [...installed, {
  ...text, parseDirectorScript, referencedAssets: () => [], visitMedia() {},
  review: { hasReading: () => true, hasCameraMotion: () => false, hasInterfaceSound: () => false, continuesReading: () => false },
  candidateIssues(script, manuscript) {
    const { steps, errors } = parseDirectorScript(script);
    const lines = manuscript.body.scenes.flatMap(scene => scene.beats.flatMap(beat => beat.dialogue.map(row => row.text)));
    return errors.length || lines.join('\n') !== steps.map(({ step }) => step.text).join('\n')
      ? [{ code: 'INVALID_CONTRACT', path: ['script'], message: '段落与原稿不一致' }] : [];
  },
}];
