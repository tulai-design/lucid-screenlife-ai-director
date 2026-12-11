import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { STAGE_PATH, STUDIO_PATH } from './director/stageApi';
import { STUDIO_LOGIN_PATH } from './director/studioAuth';
import { REPLAY_PATH, WORK_PATH } from './portfolio/publication';
import { initUmamiAnalytics } from './utils/umami';

const path = window.location.pathname.replace(/\/+$/, '');
const Root = path === STUDIO_LOGIN_PATH ? lazy(() => import('./studio/StudioLogin'))
  : path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`) ? lazy(() => import('./studio/StudioPage'))
  : path.startsWith(`${REPLAY_PATH}/`) ? lazy(() => import('./portfolio/ReplayPlayer'))
  : !path || path === WORK_PATH || path.startsWith(`${WORK_PATH}/`) ? lazy(() => import('./portfolio/Portfolio')) : lazy(() => import('./App'));
if (path !== STAGE_PATH && path !== STUDIO_LOGIN_PATH) initUmamiAnalytics();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}><Root /></Suspense>
  </React.StrictMode>
);
