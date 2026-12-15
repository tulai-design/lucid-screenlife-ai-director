import { useEffect,useState } from 'react';
import { RotateCcw,CheckCircle2,CircleAlert,PauseCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DIRECTOR_TOOLS, isDirectorTool } from '../director/capabilities';
import { RUN_STAGE_LABELS,type RecoveryRun } from '../director/recoveryProtocol';
import type { ProjectMessage } from './projectStore';
import DiagnosticDetails from './DiagnosticDetails';
import { diagnosticSummary, toolDiagnosticSections } from './diagnosticPresentation';
import { listRecoveryRuns } from './runRecovery';
import { RUN_CHANGED, LEASE_MS } from './runFence';

export function useRecoveryRuns(projectId: string, chatId: string, active: boolean, refreshKey: number) {
  const [records, setRecords] = useState<RecoveryRun[]>([]);
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const update = () => { void listRecoveryRuns(projectId, chatId).then(rows => {
      if (!live) return;
      setRecords(rows);
      window.clearTimeout(timer);
      if (rows.some(row => row.status === 'background')) timer = window.setTimeout(update, LEASE_MS);
    }, () => {}); };
    update();
    window.addEventListener(RUN_CHANGED, update);
    return () => { live = false; window.clearTimeout(timer); window.removeEventListener(RUN_CHANGED, update); };
  }, [projectId, chatId, active, refreshKey]);
  return records;
}

export default function RunRecovery({record,active,messages,onResume}:{record?:RecoveryRun;active:boolean;messages:ProjectMessage[];onResume(run:RecoveryRun):void}) {
  if(!record||record.status==='completed'||record.status==='superseded')return null;
  const waiting=record.status==='waiting_approval';
  const failed = !active && record.status === 'failed';
  const title = failed ? '运行失败' : RUN_STAGE_LABELS[record.stage];
  const summary = waiting ? '等待群主确认原提案' : active ? '检查点已保存' : record.reason ? diagnosticSummary(record.reason) : '上次运行未完成，可从已保存交付继续';
  if (active && !waiting && record.status !== 'failed') {
    const previous = record.lastCompletedStage !== 'INIT' && record.lastCompletedStage !== record.stage
      ? `，上一步已完成${RUN_STAGE_LABELS[record.lastCompletedStage]}` : '';
    return <div className="studio-run-checkpoint" role="status" title={`${title} · ${summary}${previous}`}>
      <CheckCircle2 size={14} aria-hidden="true" />{title}<span className="sr-only">，{summary}{previous}</span>
    </div>;
  }
  const showDiagnostics = !active && !waiting && (failed || Boolean(record.reason && summary !== record.reason));
  const sections = showDiagnostics ? [
    ...(record.reason ? [{ title: '检查点记录', text: record.reason }] : []),
    ...messages.filter(message => message.roundId === record.id && message.role === 'assistant').flatMap(message => [
      ...(message.failure && message.failure !== record.reason ? [{ title: '成员回复失败', text: message.failure }] : []),
      ...(message.handoff?.outcome?.issues.length ? [{ title: '成员交付问题', text: JSON.stringify(message.handoff.outcome.issues, null, 2) }] : []),
      ...(message.modelRequests ?? []).filter(request => request.status === 'failed').map(request => ({ title: '模型请求失败（已脱敏）', text: JSON.stringify(request, null, 2) })),
      ...(message.tools ?? []).filter(tool => tool.state === 'error').flatMap(tool => {
        const name = isDirectorTool(tool.name) ? DIRECTOR_TOOLS[tool.name].name : tool.name;
        return toolDiagnosticSections(tool).map(section => ({ ...section, title: `${name} · ${section.title}` }));
      }),
    ]),
  ] : [];
  const Icon = waiting ? CheckCircle2 : failed ? CircleAlert : PauseCircle;
  return <div className="studio-run-recovery" data-run-status={record.status} data-run-active={active}>
    <Icon size={15} aria-hidden="true" />
    <span className="studio-run-recovery-body" role="status"><strong>{title}</strong><small className="studio-diagnostic-summary">{summary}</small></span>
    {record.lastCompletedStage !== 'INIT' && (failed || record.lastCompletedStage !== record.stage) && <span className="studio-run-last-stage">已完成：{RUN_STAGE_LABELS[record.lastCompletedStage]}</span>}
    <div className="studio-run-recovery-actions">
      {sections.length > 0 && <DiagnosticDetails title="运行失败诊断" summary={summary} sections={sections} />}
      {!active&&!waiting&&<Button size="xs" variant="ghost" aria-label="继续任务" onClick={()=>onResume(record)}><RotateCcw size={13}/>继续任务</Button>}
    </div>
  </div>;
}
