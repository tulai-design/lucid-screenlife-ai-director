import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Clapperboard } from 'lucide-react';
import { BRAND_LOGO_DARK, PRODUCT_NAME } from '../branding';
import { Button } from '../components/ui/button';
import { STUDIO_PATH } from '../director/stageApi';
import { simulatorPath, STAGES } from './registry';
import './simulators.css';

export default function SimulatorList({ unavailable }: { unavailable: boolean }) {
  useEffect(() => { document.title = `模拟器 · ${PRODUCT_NAME}`; }, []);
  return (
    <div className="simulators">
      <header className="simulators-header">
        <Button asChild variant="ghost" className="simulators-brand">
          <a href="/" aria-label={`${PRODUCT_NAME} 首页`}><img src={BRAND_LOGO_DARK} alt={PRODUCT_NAME} /></a>
        </Button>
        <nav aria-label="主导航">
          <Button asChild variant="ghost"><a href="/"><ArrowLeft size={16} aria-hidden="true" />返回首页</a></Button>
          <Button asChild variant="outline"><a href={STUDIO_PATH}><Clapperboard size={16} aria-hidden="true" />AI 导演台</a></Button>
        </nav>
      </header>
      <main>
        <h1>模拟器</h1>
        {unavailable && <p role="status">找不到这个舞台，请从下方选择。</p>}
        <ul aria-label="可体验的舞台">
          {STAGES.map(stage => (
            <li key={stage.id}>
              <Button asChild variant="ghost" className="simulator-entry">
                <a href={simulatorPath(stage.id)} aria-label={`进入 ${stage.name} 舞台`}>
                  <div className="simulator-art"><img src={stage.cover} alt="" width="1280" height="800" /></div>
                  <div className="simulator-info">
                    <span className="simulator-category">{stage.category}</span>
                    <h2>{stage.name}</h2>
                    <p>{stage.description}</p>
                    <span className="simulator-enter">进入舞台<ArrowRight size={18} aria-hidden="true" /></span>
                  </div>
                </a>
              </Button>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
