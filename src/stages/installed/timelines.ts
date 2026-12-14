import type { OpenTimeline } from '../../director/editTimeline.ts';
import type { ProductionStageId } from '../registry.ts';

// A stage opts in with a time projection. The studio owns the editor and its revision history.
export const timelines: Partial<Record<ProductionStageId, OpenTimeline>> = {
  win7: async () => (await import('../win7/director/editing.ts')).desktopTimeline,
  galgame: async (resolved, signal) => (await import('../galgame/cut/editing.ts')).openCutTimeline(resolved, signal),
};
