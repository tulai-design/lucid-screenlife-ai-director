import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUp, Check, ChevronLeft, Clapperboard, Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import LucidLogo from '../components/LucidLogo';
import { PRODUCT_NAME } from '../branding';
import { demoStudioPath } from './demoConfig';
import { INITIAL_STAGE_PROGRESS, type DirectorStageApi } from '../director/stageApi';
import { CrewPortrait } from './CrewPortrait';
import StageMonitor from './StageMonitor';
import { brief, demoCut, endings, lines, title, type Ending } from './demoStory';
import './theme.css';
import './studio.css';
import './StudioDemo.css';

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function DemoPlayer({ ending }: { ending: Ending }) {
  const [api, setApi] = useState<DirectorStageApi>();
  const [progress, setProgress] = useState(INITIAL_STAGE_PROGRESS);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const playing = progress.status === 'playing';
  const { elapsedMs = 0, durationMs = 0 } = progress;
  const done = durationMs > 0 && elapsedMs >= durationMs;
  const cut = useMemo(() => demoCut(ending), [ending]);
  const caption = cut.captions.get(progress.line);

  useEffect(() => {
    if (!api) return;
    const unsubscribe = api.subscribe(setProgress);
    let active = true;
    void api.run(cut.script).then(result => {
      if (active && result.status === 'failed') setFailure(result.message);
    });
    return () => { active = false; unsubscribe(); api.stop(); };
  }, [api, cut, attempt]);

  return <>
    <div className="demo-screen">
      <StageMonitor stageId="galgame" framing={{ preset: '16:9', stageScale: 'large' }} picking={false} onReady={setApi} onPick={() => {}} />
    </div>
    {!failure && <p className="demo-caption">{caption && <><strong>{caption.speaker}</strong>{caption.text}</>}</p>}
    {failure ? <div className="demo-controls" role="alert">
      <span>{failure}</span>
      <Button variant="secondary" onClick={() => { setFailure(''); setAttempt(n => n + 1); }}>重试</Button>
    </div> : <div className="demo-controls">
      <Button className="demo-play" disabled={!durationMs} onClick={() => playing ? api?.pause() : api?.resume()}>
        {playing ? <Pause /> : done ? <RotateCcw /> : <Play />}
        {!durationMs ? '加载中' : playing ? '暂停' : done ? '重播' : '继续'}
      </Button>
      <Progress aria-label="播放进度" value={durationMs ? elapsedMs / durationMs * 100 : 0} />
      <span>{clock(elapsedMs)} / {clock(durationMs)}</span>
    </div>}
  </>;
}

const steps = ['灵感', '剧本', '舞台'];
export default function StudioDemo() {
  const [step, setStep] = useState(0);
  const [ending, setEnding] = useState<Ending>('promise');
  const scene = useRef<HTMLElement>(null);
  const prompt = useRef<HTMLElement>(null);
  useEffect(() => { document.title = `导演台体验 · ${PRODUCT_NAME}`; }, []);
  useEffect(() => {
    if (step && matchMedia('(max-width: 850px)').matches) {
      (step === 2 ? scene : prompt).current?.scrollIntoView({ block: 'nearest' });
    }
  }, [step]);

  return <main className="studio-demo">
    <header className="demo-header">
      <LucidLogo className="studio-brand-link" />
      <span>导演台体验</span>
      <Button variant="ghost" disabled={!step} onClick={() => { setStep(0); setEnding('promise'); }}><RotateCcw />重新体验</Button>
      <Button asChild variant="secondary"><a href={step ? `${demoStudioPath}?ending=${ending}` : demoStudioPath}>自由体验 <ArrowRight /></a></Button>
    </header>
    <div className="demo-workspace">
      <section className="demo-conversation" ref={prompt} aria-label="示例对话">
        <ol className="demo-steps">{steps.map((name, i) => <li key={name} data-reached={step >= i} aria-current={step === i ? 'step' : undefined}>
          <span>{i < step ? <Check size={13} /> : i + 1}</span>{name}
        </li>)}</ol>
        <div className="demo-turn" key={step} aria-live="polite">
          <div className="demo-crew"><CrewPortrait role={step === 1 ? 'writer' : 'director'} />{step === 1 ? '编剧' : '导演'}</div>
          {step === 0 && <>
            <h1>先给我一句灵感。</h1>
            <p>试着把下面这段想法发给剧组。接下来，你来决定镜头里的两个人怎么告别。</p>
            <div className="demo-brief">
              <p>{brief}</p>
              <Button className="demo-primary" onClick={() => setStep(1)}>发送示例 <ArrowUp /></Button>
            </div>
          </>}
          {step === 1 && <>
            <h1>把最后一句留给她。</h1>
            <p>他嘴上说要留个纪念，镜头盖都忘了开。夏澄会怎么接这句话？</p>
          </>}
          {step === 2 && <>
            <h1>看看这一版。</h1>
            <p>{ending === 'promise' ? '说到「明天」时，镜头慢慢推近。让她红着脸，在花瓣里把话说完。' : '说到「明天」时，画面突然有了旧录像带的杂讯。仔细看她的表情。'}</p>
          </>}
        </div>
        {step > 0 && <>
          <div className="demo-choices" role="group" aria-label="选择结尾">
            {(Object.keys(endings) as Ending[]).map(key => <Button key={key} variant="ghost" aria-pressed={ending === key}
              onClick={() => setEnding(key)}>{ending === key && <Check />}{endings[key].label}</Button>)}
          </div>
          <div className="demo-actions">
            <Button variant="ghost" onClick={() => setStep(step - 1)}><ChevronLeft />{step === 1 ? '回到灵感' : '查看剧本'}</Button>
            {step === 1 && <Button className="demo-primary" onClick={() => setStep(2)}><Play />播放这一版</Button>}
          </div>
        </>}
        <small>预设对话 · 不调用 AI · 刷新后重置</small>
      </section>
      <section className="demo-scene" ref={scene} aria-label="示例作品">
        <div className="demo-scene-name"><Clapperboard />{title}<span>视觉小说</span></div>
        {step === 0 && <div className="demo-poster"><h2>下一班，<br />明天见</h2></div>}
        {step === 1 && <div className="demo-script">
          <h2>海边小站 · 黄昏</h2>
          <dl>{[...lines, { speaker: '夏澄', text: endings[ending].text }].map(({ speaker, text }, i) =>
            <div key={i}><dt>{speaker}</dt><dd>{text}</dd></div>)}</dl>
        </div>}
        {step === 2 && <DemoPlayer key={ending} ending={ending} />}
      </section>
    </div>
  </main>;
}
