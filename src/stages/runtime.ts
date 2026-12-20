import { lazy, type ComponentType } from 'react';
import type { StageId, StageProps } from './registry';
import type { OfflineStage } from '../director/offlineStage';

interface StageRuntime {
  View: ComponentType<StageProps>;
  prepareOffline?(root: HTMLElement): Promise<OfflineStage>;
}

// Keep browser code out of the registry used by the server and the selector.
export const runtimes: Record<StageId, StageRuntime> = {
  macos: { View: lazy(() => import('./macos/MacStage')) },
  iphone: { View: lazy(() => import('./iphone/IPhoneStage')) },
  galgame: {
    View: lazy(() => import('./galgame/GalgameView')),
    async prepareOffline() {
      const { createOfflineCut } = await import('./galgame/cut/offline');
      return createOfflineCut();
    },
  },
  win7: {
    View: lazy(() => import('./win7/Win7Stage')),
    async prepareOffline(root) {
      const [{ createOfflineStage }, { soundEngine }] = await Promise.all([
        import('../director/offlineStage'), import('./win7/utils/sound'),
      ]);
      return createOfflineStage(root, soundEngine);
    },
  },
};
