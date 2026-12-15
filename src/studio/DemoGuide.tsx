import { ArrowUp, Check, Clapperboard, Play, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { guide } from './demoFlow';
import './DemoGuide.css';

interface Props {
  step: number;
  open: boolean;
  busy: boolean;
  draft: string;
  onToggle(): void;
  onFill(text: string): void;
  onWatch(): void;
}

export default function DemoGuide({ step, open, busy, draft, onToggle, onFill, onWatch }: Props) {
  const current = guide[step];
  if (!open) return <Button type="button" className="demo-guide-start" variant="ghost" size="sm" onClick={onToggle}>
    <Clapperboard />{!step ? '跟着拍一部短片' : current ? '继续操作引导' : '查看两版粗剪'}
    {current && <span>{step ? `${step + 1} / ${guide.length}` : `${guide.length} 步体验`}</span>}
  </Button>;
  return <div className="demo-guide" role="group" aria-label="导演台操作引导" data-step={current?.id ?? 'done'}>
    <span className="demo-guide-progress" aria-hidden="true">
      {guide.map((item, index) => <i key={item.id} data-state={index === step ? 'current' : index < step ? 'done' : undefined} />)}
    </span>
    <span className="demo-guide-label" aria-live="polite">
      {current ? <><small>{step + 1} / {guide.length}</small>{current.label}</> : <><Check />两版粗剪已就绪</>}
    </span>
    {busy ? <span className="demo-guide-hint">剧组正在接力…</span> : !current ?
      <Button type="button" variant="ghost" size="sm" onClick={onWatch}><Play />看悬疑版</Button> :
      draft.trim() ? <span className="demo-guide-hint">{draft.trim() === current.prompt ? '点发送继续' : '自由输入中'} <ArrowUp /></span> :
      <Button type="button" variant="ghost" size="sm" onClick={() => onFill(current.prompt)}><RotateCcw />填入示例</Button>}
    <Button type="button" variant="ghost" size="icon-sm" aria-label="退出操作引导" title="退出操作引导" onClick={onToggle}><X /></Button>
  </div>;
}
