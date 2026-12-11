import { useEffect,useState } from 'react';
import { RotateCcw,CheckCircle2,PauseCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RUN_STAGE_LABELS,type RecoveryRun } from '../director/recoveryProtocol';
import { listRecoveryRuns } from './runRecovery';
import { RUN_CHANGED } from './runFence';

export default function RunRecovery({projectId,chatId,active,refreshKey,onResume}:{projectId:string;chatId:string;active:boolean;refreshKey:number;onResume(run:RecoveryRun):void}) {
  const [record,setRecord]=useState<RecoveryRun>();
  useEffect(()=>{
    let live=true;const update=()=>{void listRecoveryRuns(projectId,chatId).then(rows=>{if(live)setRecord(rows[0]);},()=>{});};
    update();window.addEventListener(RUN_CHANGED,update);
    return()=>{live=false;window.removeEventListener(RUN_CHANGED,update);};
  },[projectId,chatId,active,refreshKey]);
  if(!record||record.status==='completed'||record.status==='superseded')return null;
  const waiting=record.status==='waiting_approval';
  return <div className="studio-run-recovery" role="status" data-run-status={record.status}>
    {waiting?<CheckCircle2 size={15}/>:<PauseCircle size={15}/>}
    <span><strong>{RUN_STAGE_LABELS[record.stage]}</strong><small>{waiting?'等待群主确认原提案':active?'检查点已保存':record.reason||'上次运行未完成，可从已保存交付继续'}</small></span>
    {record.lastCompletedStage!==record.stage&&<span className="studio-run-last-stage">已完成：{RUN_STAGE_LABELS[record.lastCompletedStage]}</span>}
    {!active&&!waiting&&<Button size="xs" variant="ghost" onClick={()=>onResume(record)}><RotateCcw size={13}/>继续任务</Button>}
  </div>;
}
