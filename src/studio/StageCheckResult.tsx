import { contractsFor } from '../stages/contracts.ts';
import AITestResults, { type TestCase } from '@/components/kokonutui/ai-test-results';
import { CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogClose } from '@/components/ui/dialog';
import type { StageCheckPurpose, StageCheckReport } from '../director/stageCheckProtocol';
import { STAGE_SCALE_LABELS, type StageFraming } from '../director/stageApi';
import DiagnosticDetails from './DiagnosticDetails';
import { stageFailureSummary } from './diagnosticPresentation';
import { QC_RULES } from '../director/qcProtocol';

export default function StageCheckResult({ id, report, label, framing, purpose, onOpenLine, onReview, reviewDisabled }: {
  id: string;
  report: StageCheckReport;
  label?: string;
  framing?: StageFraming;
  purpose?: StageCheckPurpose;
  onOpenLine?(line: number): void;
  onReview?(): Promise<void>;
  reviewDisabled?: boolean;
}) {
  const lineAction = (line?: number) => line && onOpenLine
    ? <Button variant="ghost" size="xs" className="studio-check-line" aria-label={`查看剧本第 ${line} 行`} onClick={() => onOpenLine(line)}>
      查看 L{line}
    </Button> : undefined;
  const probe = purpose === 'probe';
  const displayName = [label ?? (probe ? '临时片段检查结果' : '剧本检查结果'), framing && `${framing.preset} · ${STAGE_SCALE_LABELS[framing.stageScale ?? 'normal']}`].filter(Boolean).join(' · ');
  const observation = report.evidence?.observation;
  const sampling = report.evidence?.mode === 'validation' ? '加速验证只检查执行，请真实播放后复验'
    : observation && observation.maxSampleGapMs > QC_RULES.maxSampleGapMs
      ? `最大采样间隔 ${observation.maxSampleGapMs} ms，超过 ${QC_RULES.maxSampleGapMs} ms。请在导演台前台复验。`
      : observation && !observation.complete ? '真实播放采样未完整保存，请在导演台前台复验。' : undefined;
  const rules = { reading: '阅读停留', motion: '镜头节奏', occlusion: '字幕遮挡', audio_sync: '音画同步' };
  const auditTests: TestCase[] = report.audit ? Object.entries(report.audit.rules).map(([key, result]) => {
    const issue = report.audit!.issues.find(issue => issue.rule === key);
    return { id: key, name: rules[key as keyof typeof rules], status: result.status === 'pass' ? 'pass' : result.status === 'fail' ? 'fail' : 'skip',
      ...(issue && { error: { message: `${issue.beat.sceneId} · ${issue.beat.beatId} · ${issue.message}` }, action: lineAction(issue.lines.start) }),
      ...(result.status === 'unavailable' && { error: { message: result.reason.startsWith('缺少完整真实播放采样') && sampling ? sampling : result.reason } }) };
  }) : [];
  const auditSuites = report.audit ? [{ id: `${id}:qc`, name: report.audit.verdict === 'PASS' ? '量化审片通过' : '量化审片需修复或补充证据', tests: auditTests }] : [];
  const stage = report.evidence && contractsFor(report.evidence.stageId);
  const evidence = stage && report.evidence && <div className="studio-check-evidence">
      <p>{probe ? '仅用于诊断' : report.evidence.coverage === 'full' ? '全稿验证' : '局部验证'} · {report.evidence.sceneStates.length} 场状态 · {report.evidence.mode === 'validation' ? '加速静音试跑，未验证真实音画同步' : report.evidence.limitations.includes('audio_not_observed') ? '按实际时长播放 · 未采样声音' : '实际播放采样 · 音频节点时序'}</p>
      {report.evidence.sceneStates.map((scene, index) => <div key={index}>
        <strong>{scene.sceneId} · L{scene.line}</strong><p>{stage.summarizeWorld(scene.world)} · 镜头 {scene.camera.scale.toFixed(2)}×</p>
        <p>声音 {scene.audioTracks.map(track => `${track.trackId}${track.mode === 'validation_silent' ? '（静音验证）' : ''}`).join('、') || '无自定义轨道'}</p>
        {Boolean(scene.videoTracks?.length) && <p>视频 {scene.videoTracks!.map(track => `${track.id} · ${track.currentTime.toFixed(1)} 秒${track.paused ? ' · 已暂停' : ''}`).join('、')}</p>}
      </div>)}
    </div>;

  if (report.status !== 'passed') {
    const state = `${probe ? '临时' : ''}${report.status === 'unavailable' ? '试跑未完成' : '试跑未通过'}`;
    const summary = stageFailureSummary(report);
    const lines = [...new Set([report.failedAtLine, ...report.issues.map(issue => issue.line)].filter((line): line is number => typeof line === 'number' && line > 0))];
    const { status, checkedSteps, throughLine, failedAtLine, issues, audit } = report;
    return <section className="studio-stage-check-card studio-check-failure" aria-label={state}>
      <CircleAlert size={16} aria-hidden="true" />
      <div className="studio-check-failure-body">
        <div className="studio-check-failure-heading"><strong>{state}</strong><small>{displayName}</small></div>
        <p className="studio-diagnostic-summary">{summary}</p>
      </div>
      <div className="studio-check-failure-actions">
        {issues.length > 1 && <span className="studio-check-issue-count">{issues.length} 条诊断</span>}
        {lineAction(lines[0])}
        <DiagnosticDetails title={`${state} · ${label ?? '场次试跑'}`} summary={summary} label="查看全部诊断"
          sections={[{ title: '试跑回执', text: JSON.stringify({ status, checkedSteps, throughLine, failedAtLine, issues, audit }, null, 2) }]}>
          {onOpenLine && lines.length > 1 && <div className="studio-diagnostic-lines" aria-label="定位剧本行">
            {lines.map(line => <DialogClose asChild key={line}>{lineAction(line)}</DialogClose>)}
          </div>}
          {evidence}
        </DiagnosticDetails>
      </div>
    </section>;
  }

  const summary = report.audit?.verdict === 'REVISE' ? '执行通过 · 量化检查待处理' : `执行通过 · ${report.checkedSteps} 步`;
  return <div className="studio-stage-check-card"><AITestResults className="studio-stage-check-result" command={probe ? '临时试跑' : '场次试跑'} summary={summary} openSuites={Boolean(onOpenLine)}
    suites={[{ id, name: displayName, tests: [{ name: `已检查 ${report.checkedSteps} 步`, status: 'pass', action: lineAction(report.throughLine) }] }, ...auditSuites]} />
    {evidence}
    {onReview && <div className="studio-checked-candidate-actions"><Button size="xs" variant="outline" disabled={reviewDisabled} onClick={() => void onReview()}>审阅此版</Button></div>}
  </div>;
}
