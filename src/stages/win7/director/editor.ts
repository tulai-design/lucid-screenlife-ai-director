import type { parseDirectorScript } from './parser.ts';

type Step = ReturnType<typeof parseDirectorScript>['steps'][number]['step'];
export function editorFields(step: Step) {
  const selectableTarget = (
    'target' in step || ['type', 'cursor.click', 'cursor.dblclick', 'cursor.move', 'cursor.hover', 'camera.focus', 'camera.fit'].includes(step.op)
  );
  const target = 'target' in step && typeof step.target === 'string' ? step.target : '';
  const selectedOp = step.op;
  const durationKey = selectedOp === 'wait' ? 'ms' : (
    'duration' in step || ['camera.focus', 'camera.fit', 'camera.macro', 'camera.reset', 'cursor.move', 'subtitle'].includes(step.op)
  ) ? 'duration' : null;
  const editableZoom = ('zoom' in step || selectedOp === 'camera.focus' || selectedOp === 'camera.macro' || selectedOp === 'camera.cut');
  return { selectableTarget, target, durationKey, editableZoom } as const;
}
