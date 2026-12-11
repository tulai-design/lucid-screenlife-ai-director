import AITestResults, { type TestCase } from '@/components/kokonutui/ai-test-results';
import { Button } from '@/components/ui/button';
import type { StageCheckReport } from '../director/stageCheckProtocol';
import { STAGE_SCALE_LABELS, type StageFraming } from '../director/stageApi';

export default function StageCheckResult({ id, report, label, framing, onOpenLine, onReview, reviewDisabled }: {
  id: string;
  report: StageCheckReport;
  label?: string;
  framing?: StageFraming;
  onOpenLine?(line: number): void;
  onReview?(): Promise<void>;
  reviewDisabled?: boolean;
}) {
  const lineAction = (line?: number) => line && onOpenLine
    ? <Button variant="ghost" size="xs" className="studio-check-line" aria-label={`查看剧本第 ${line} 行`} onClick={() => onOpenLine(line)}>
      查看 L{line}
    </Button> : undefined;
  const summary = report.status === 'passed' ? `通过 · ${report.checkedSteps} 步`
    : report.status === 'unavailable' ? '未能完成试跑' : `发现 ${report.issues.length || 1} 个问题`;
  const tests: TestCase[] = report.status === 'passed'
    ? [{ name: `已检查 ${report.checkedSteps} 步`, status: 'pass', action: lineAction(report.throughLine) }]
    : report.issues.length
      ? report.issues.map((issue, index) => ({
        id: String(index), name: issue.line > 0 ? `第 ${issue.line} 行` : '舞台检查',
        status: report.status === 'unavailable' ? 'skip' : 'fail',
        error: { message: issue.target ? `${issue.message} · ${issue.target}` : issue.message },
        action: lineAction(issue.line),
      }))
      : [{
        name: summary, status: report.status === 'unavailable' ? 'skip' : 'fail',
        action: lineAction(report.failedAtLine),
      }];

  const displayName = [label ?? '剧本检查结果', framing && `${framing.preset} · ${STAGE_SCALE_LABELS[framing.stageScale ?? 'normal']}`].filter(Boolean).join(' · ');
  return <div className="studio-stage-check-card"><AITestResults className="studio-stage-check-result" command="场次试跑" summary={summary} openSuites={report.status === 'passed' && Boolean(onOpenLine)}
    suites={[{ id, name: displayName, tests }]} />
    {report.evidence && <div className="studio-check-evidence">
      <p>{report.evidence.coverage === 'full' ? '全稿' : '局部'}验证 · {report.evidence.sceneStates.length} 场状态 · {report.evidence.mode === 'validation' ? '加速静音试跑，未验证真实音画同步' : '播放采样'}</p>
      {report.evidence.sceneStates.map((scene, index) => <div key={index}>
        <strong>{scene.sceneId} · L{scene.line}</strong><p>窗口 {scene.world.windows.map(window => window.title).join('、') || '无'} · 镜头 {scene.camera.scale.toFixed(2)}× · {scene.world.clock.time ?? '系统时间'}</p>
        <p>声音 {scene.audioTracks.map(track => `${track.trackId}${track.mode === 'validation_silent' ? '（静音验证）' : ''}`).join('、') || '无自定义轨道'}</p>
      </div>)}
    </div>}
    {onReview && <div className="studio-checked-candidate-actions"><Button size="xs" variant="outline" disabled={reviewDisabled} onClick={() => void onReview()}>审阅此版</Button></div>}
  </div>;
}
