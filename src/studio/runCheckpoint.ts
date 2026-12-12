import type { ProductionArtifact } from '../director/artifactProtocol.ts';
import { artifactRef } from '../director/artifactProtocol.ts';
import { CREW_TEMPLATES } from '../director/crewProtocol.ts';
import { type RecoveryRun } from '../director/recoveryProtocol.ts';
import { result } from './workspaceDatabase.ts';

/** This is called in the artifact's write transaction: no saved artifact without its checkpoint. */
export async function checkpointArtifact(tx:IDBTransaction,artifact:ProductionArtifact) {
  if(!artifact.runId)return;
  const store=tx.objectStore('productionRuns'),run=await result<RecoveryRun|undefined>(store.get(artifact.runId));
  if(!run)return; // Owner imports and standalone schema tests need no running model session.
  const lineage=artifact.kind==='script_candidate'?['script_candidate','script_check','qc_report']:artifact.kind==='script_check'?['script_check','qc_report']:artifact.kind==='qc_report'?['qc_report']:[];
  const outputs=[...run.outputs.filter(ref=>ref.id!==artifact.id&&!lineage.includes(ref.kind)),artifactRef(artifact)];
  if (run.status === 'background') {
    await result(store.put({ ...run, outputs, revision: run.revision + 1, updatedAt: Date.now() }));
    return;
  }
  const kinds=new Set(outputs.map(ref=>ref.kind)),template=CREW_TEMPLATES[run.template];
  let stage=run.lastCompletedStage;
  if(artifact.kind==='manuscript')stage='MANUSCRIPT_SAVED';
  const soundReady=!template.preparation.includes('sound_designer' as never)||kinds.has('audio_cue');
  const imagesReady=!template.preparation.includes('art_director' as never)||kinds.has('asset');
  if(soundReady&&imagesReady&&(artifact.kind==='audio_cue'||artifact.kind==='asset'))stage='ASSETS_READY';
  if(artifact.kind==='storyboard')stage='STORYBOARD_READY';
  if(artifact.kind==='script_check'&&artifact.body.status==='passed'&&artifact.body.coverage==='full')stage='SCRIPT_CHECKED';
  if(artifact.kind==='qc_report')stage=artifact.body.review.verdict==='PASS'?'QC_PASSED':'SCRIPT_CHECKED';
  if(artifact.kind==='script_candidate')stage=template.needsStoryboard?'STORYBOARD_READY':'ASSETS_READY';
  const failed=artifact.kind==='qc_report'&&artifact.body.review.verdict==='REVISE'||artifact.kind==='script_check'&&artifact.body.status!=='passed';
  await result(store.put({...run,outputs,stage,lastCompletedStage:failed?run.lastCompletedStage:stage,revision:run.revision+1,updatedAt:Date.now()}));
}
