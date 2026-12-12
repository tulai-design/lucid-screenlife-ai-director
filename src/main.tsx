import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { OFFLINE_STAGE_PATH, SIMULATOR_PATH, STAGE_PATH, STUDIO_PATH } from './director/stageApi';
import { STUDIO_LOGIN_PATH } from './director/studioAuth';
import { REPLAY_PATH, WORK_PATH } from './portfolio/publication';
import { initUmamiAnalytics } from './utils/umami';

const path = window.location.pathname.replace(/\/+$/, '');
const params = new URLSearchParams(location.search);
// Only wrap standalone story playback. The embedded desktop and free simulator run App directly.
const standaloneStory = path === SIMULATOR_PATH && window.parent === window
  && params.get('story') && params.get('autoplay') === '1' && params.get('hud') === '0';
const Root = path === STUDIO_LOGIN_PATH ? lazy(() => import('./studio/StudioLogin'))
  : path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`) ? lazy(() => import('./studio/StudioPage'))
  : standaloneStory || path.startsWith(`${REPLAY_PATH}/`) ? lazy(() => import('./portfolio/ReplayPlayer'))
  : !path || path === WORK_PATH || path.startsWith(`${WORK_PATH}/`) ? lazy(() => import('./portfolio/Portfolio')) : lazy(() => import('./App'));
if (path !== STAGE_PATH && path !== STUDIO_LOGIN_PATH) initUmamiAnalytics();

const root = document.getElementById('root')!;
function mount() {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <Suspense fallback={null}><Root /></Suspense>
    </React.StrictMode>,
  );
}
if (window.parent !== window && `${path}${location.search}` === OFFLINE_STAGE_PATH) {
  void import('./director/offlineStage').then(({ createOfflineStage }) => {
    window.__LUCID_OFFLINE_STAGE__ = createOfflineStage(root);
    mount();
  });
} else mount();
