import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { STAGE_PATH, STUDIO_PATH } from './director/stageApi';
import { initUmamiAnalytics } from './utils/umami';

const path = window.location.pathname.replace(/\/$/, '');
const Root = path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`) ? lazy(() => import('./studio/StudioPage')) : lazy(() => import('./App'));
if (path !== STAGE_PATH) initUmamiAnalytics();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}><Root /></Suspense>
  </React.StrictMode>
);
