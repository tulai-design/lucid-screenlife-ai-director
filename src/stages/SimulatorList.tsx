import { useEffect, useState } from 'react';
import { ArrowRight, Clapperboard, Compass, Monitor } from 'lucide-react';
import { BRAND_LOGO_DARK, PRODUCT_NAME } from '../branding';
import { STUDIO_PATH } from '../director/stageApi';
import { simulatorPath, STAGES } from './registry';
import './simulators.css';

export default function SimulatorList({ unavailable }: { unavailable: boolean }) {
  const [aura, setAura] = useState<string>(STAGES[0]?.cover ?? '');
  useEffect(() => { document.title = `模拟器 · ${PRODUCT_NAME}`; }, []);

  return (
    <div className="simulators">
      <div className="simulators-aura" style={aura ? { backgroundImage: `url(${aura})` } : undefined} aria-hidden="true" />
      <div className="simulators-shell">
        <aside className="simulators-sidebar" aria-label="主导航">
          <a href="/" className="simulators-logo" aria-label={`${PRODUCT_NAME} 首页`}>
            <img src={BRAND_LOGO_DARK} alt={PRODUCT_NAME} />
          </a>
          <nav className="simulators-nav">
            <div className="simulators-nav-group">
              <span className="simulators-nav-label">探索</span>
              <a href="/"><Compass size={17} aria-hidden="true" /><span>首页发现</span></a>
              <a href="/simulator" className="is-active" aria-current="page"><Monitor size={17} aria-hidden="true" /><span>模拟器</span></a>
            </div>
            <div className="simulators-nav-group">
              <span className="simulators-nav-label">创作</span>
              <a href={STUDIO_PATH}><Clapperboard size={17} aria-hidden="true" /><span>AI 导演台</span></a>
            </div>
          </nav>
        </aside>

        <div className="simulators-content">
          <header className="simulators-mobile-header">
            <a href="/" className="simulators-logo" aria-label={`${PRODUCT_NAME} 首页`}>
              <img src={BRAND_LOGO_DARK} alt={PRODUCT_NAME} />
            </a>
            <a href={STUDIO_PATH} className="simulators-mobile-cta">
              <Clapperboard size={15} aria-hidden="true" /><span>导演台</span>
            </a>
          </header>

          <main>
            <div className="simulators-heading">
              <h1>模拟器</h1>
              {unavailable && <p role="status">找不到这个舞台，请从下方选择。</p>}
            </div>
            <ul aria-label="可体验的舞台">
              {STAGES.map(stage => (
                <li key={stage.id}>
                  <a
                    href={simulatorPath(stage.id)}
                    className="simulator-card"
                    aria-label={`进入 ${stage.name} 舞台`}
                    onMouseEnter={() => setAura(stage.cover)}
                    onFocus={() => setAura(stage.cover)}
                  >
                    <div className="simulator-art">
                      <img src={stage.cover} alt="" width="1280" height="800" />
                    </div>
                    <div className="simulator-info">
                      <span className="simulator-category">{stage.category}</span>
                      <h2>{stage.name}</h2>
                      <p>{stage.description}</p>
                      <span className="simulator-enter">进入舞台<ArrowRight size={16} aria-hidden="true" /></span>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </main>
        </div>
      </div>
    </div>
  );
}
