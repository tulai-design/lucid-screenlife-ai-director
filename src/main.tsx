import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { SUPPORT_PATH } from './branding';
import { demoWorkspace, studioDemoEnabled, tulaiWorkspace } from './studio/demoConfig';
import { STUDIO_DEMO_PATH, STUDIO_PATH } from './director/stageApi';
import { STUDIO_LOGIN_PATH } from './director/studioAuth';
import { REPLAY_PATH } from './portfolio/publication';
import { BUNDLED_STORY_STAGE, isStoryPlayback, resolveStage } from './stages/registry';
import { runtimes } from './stages/runtime';
import { initUmamiAnalytics } from './utils/umami';

const path = window.location.pathname.replace(/\/+$/, '');
const params = new URLSearchParams(location.search);
const demoRoute = path === STUDIO_DEMO_PATH || path.startsWith(`${STUDIO_DEMO_PATH}/`);
const stage = resolveStage(path, params);
const standaloneStory = stage?.mode === 'simulator' && stage.id === BUNDLED_STORY_STAGE.id && window.parent === window && isStoryPlayback(params);
const Login = lazy(() => import('./studio/StudioLogin'));
const Demo = lazy(() => import('./studio/StudioDemo'));
const Studio = lazy(() => import('./studio/StudioPage'));
const Replay = lazy(() => import('./portfolio/ReplayPlayer'));
const SupportPage = lazy(() => import('./support/SupportPage'));
const Portfolio = lazy(() => import('./portfolio/Portfolio'));

function Root({ retry }: { retry: boolean }) {
  if (retry) return <Login retry />;
  if (demoWorkspace) return <Studio />;
  if (demoRoute && studioDemoEnabled) return <Demo />;
  if (path === SUPPORT_PATH) return <SupportPage />;
  if (path === STUDIO_LOGIN_PATH) return <Login />;
  if (path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`)) return <Studio />;
  if (standaloneStory || path.startsWith(`${REPLAY_PATH}/`)) return <Replay />;
  if (stage) {
    const View = runtimes[stage.id].View;
    return <View mode={stage.mode} />;
  }
  return <Portfolio />;
}

if ((!stage || stage.mode === 'simulator') && path !== STUDIO_LOGIN_PATH && !demoRoute) initUmamiAnalytics();

async function mount() {
  const root = document.getElementById('root')!;
  let app: ReactDOM.Root | undefined;
  let retry = false;
  if (tulaiWorkspace && path !== STUDIO_LOGIN_PATH) {
    try {
      const { openTulai } = await import('./studio/tulaiSession');
      if (!await openTulai(() => app?.unmount())) return;
    } catch { retry = true; }
  }
  if (window.parent !== window && stage?.mode === 'offline-export') {
    const prepare = runtimes[stage.id].prepareOffline;
    if (!prepare) throw new Error('该舞台暂不支持浏览器导出');
    window.__LUCID_OFFLINE_STAGE__ = await prepare(root);
  }
  app = ReactDOM.createRoot(root);
  app.render(
    <React.StrictMode>
      <Suspense fallback={null}><Root retry={retry} /></Suspense>
    </React.StrictMode>,
  );
}
if (demoRoute && !studioDemoEnabled) location.replace('/');
else void mount();
