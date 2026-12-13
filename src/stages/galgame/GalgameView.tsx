import { lazy } from 'react';
import type { StageProps } from '../registry';
const Player = lazy(() => import('./GalgameStage'));
const Director = lazy(() => import('./DirectorStage'));
export default function GalgameView({ mode }: StageProps) {
  return mode === 'simulator' ? <Player /> : <Director mode={mode} />;
}
