import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';
const temp = await mkdtemp(join(tmpdir(), 'lucid-recovery-'));
const reserve = createServer(); reserve.listen(0, '127.0.0.1'); await once(reserve, 'listening');
const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
const screenshots = process.env.CREW_SCREENSHOT_DIR;
if (screenshots) await mkdir(screenshots, { recursive: true });
const origin = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  env: { ...process.env, DIRECTOR_AI_CONFIG_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = ''; vite.stdout.on('data', value => { logs += value; }); vite.stderr.on('data', value => { logs += value; });
let browser;
try {
  for(let i=0;!await fetch(origin).then(r=>r.ok).catch(()=>false);i++){if(i>100)throw Error(logs);await new Promise(resolve=>setTimeout(resolve,100));}
  browser=await launch({executablePath:process.env.CREW_BROWSER||'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',headless:true,pipe:true});
  const page=await browser.newPage();await page.setViewport({width:1440,height:960});await page.goto(`${origin}/studio`);await page.waitForSelector('.studio-chat-welcome');
  const checkpoint=await page.evaluate(async()=>{
    const db=await import('/src/studio/projectStore.ts'),art=await import('/src/studio/artifactStore.ts');
    const {claimRun,settleRun,fenceFor}=await import('/src/studio/runRecovery.ts');
    const {withProductionLock}=await import('/src/studio/runFence.ts');
    const {artifactRef}=await import('/src/director/artifactProtocol.ts');
    const {PRODUCTION_PROTOCOL}=await import('/src/director/productionContract.ts');
    const projectId='local-recovery-checkpoints';await db.createProject({ stageId: 'win7',id:projectId,title:'恢复验收',description:'',baseUrl:null,bundledAssets:[],updatedAt:Date.now()});
    const [episode]=await db.listEpisodes(projectId),[chat]=await db.listChats(projectId);
    const runId=crypto.randomUUID();const input={stageBinding:(await import('/src/stages/registry.ts')).stageBinding('win7'),chatId:chat.id,creativeBrief:{creativeIntent:'留出停顿',doNotDo:['不要配乐']},protocolVersion:PRODUCTION_PROTOCOL,artifactScope:{projectId,episodeId:episode.id,runId},profileId:'fixture',title:'恢复验收',script:'',assets:[],artifacts:[],messages:[{role:'user',text:'制作片段'}],stageFraming:{preset:'16:9',stageScale:'normal'},episode:{number:1,title:episode.title,summary:''},team:{members:['writer'],mentions:[],roles:{}}};
    const manuscriptBody={title:'静默',scenes:[{id:'Scene 01',title:'等待',timeAnchor:'深夜',objective:'保持静默',hook:'结束',beats:[{id:'Beat 01',visualIntent:'桌面',emotion:'平静',screenAction:'等待',dialogue:[],subtext:'静默',triggers:['开场'],pacing:'两秒'}]}]};
    return withProductionLock(projectId,episode.id,new AbortController().signal,async owned=>{
      const run=await claimRun(input,chat.id,owned),fence=fenceFor(run),taskId=crypto.randomUUID();
      const scope={projectId,episodeId:episode.id,chatId:chat.id,runId,taskId,actor:'writer',fence};
      const request={kind:'manuscript',body:manuscriptBody,summary:'静默原稿',idempotencyKey:crypto.randomUUID()};
      const manuscript=await art.saveArtifact(scope,request);
      const {database,result}=await import('/src/studio/workspaceDatabase.ts');const databaseHandle=await database();
      const saved=await result(databaseHandle.transaction('productionRuns').objectStore('productionRuns').get(runId));
      if(saved.stage!=='MANUSCRIPT_SAVED'||saved.outputs[0].id!==manuscript.id)throw Error('Artifact and run checkpoint were not committed together');
      // Crash injection: leave the run marked running and its lease untouched.
      return {input,chatId:chat.id,projectId,episodeId:episode.id,runId,scope,request,manuscript:artifactRef(manuscript)};
    });
  });
  await page.reload();await page.waitForSelector('.studio-chat-welcome');
  const second=await page.evaluate(async state=>{
    const {claimRun,fenceFor,settleRun}=await import('/src/studio/runRecovery.ts');
    const {withProductionLock}=await import('/src/studio/runFence.ts');
    const art=await import('/src/studio/artifactStore.ts');const db=await import('/src/studio/projectStore.ts');
    return withProductionLock(state.projectId,state.episodeId,new AbortController().signal,async owned=>{
      const staleRun = { ...state.input, stageBinding: { ...state.input.stageBinding, capabilityVersion: 'retired' } };
      const denied = await claimRun(staleRun, state.chatId, owned, state.runId).then(() => false, error => /舞台/.test(error.message));
      if (!denied) throw Error('Resume accepted a stale stage version');
      const changed = { ...state.input, creativeBrief: { ...state.input.creativeBrief, doNotDo: ['不要提示音'] } };
      const blocked = await claimRun(changed,state.chatId,owned,state.runId).then(() => false, error => /创作要求/.test(error.message));
      if (!blocked) throw Error('Resume silently changed the creative brief');
      const run=await claimRun(state.input,state.chatId,owned,state.runId),fence=fenceFor(run);
      if (run.snapshot.creativeBrief.doNotDo.join() !== '不要配乐') throw Error('Lost original exclusions');
      if(run.attempt!==2)throw Error('Attempt did not advance');
      let late=false;try{await art.saveArtifact(state.scope,state.request);}catch{late=true;}if(!late)throw Error('Old epoch wrote after recovery');
      const retry=await art.saveArtifact({...state.scope,fence},state.request);
      if(retry.id!==state.manuscript.id||retry.revision!==1)throw Error('Lost receipt caused duplicate manuscript');
      await settleRun(fence,'paused','simulated network failure');
      await db.selectEpisodeManuscript(state.projectId,state.episodeId,retry.id);
      let stale=false;try{await claimRun({...state.input,episode:{...state.input.episode,manuscript:{title:retry.body.title,text:'changed',artifact:state.manuscript}}},state.chatId,owned,state.runId);}catch{stale=true;}
      if(!stale)throw Error('Changed approval resumed old branch');
      return {attempt:run.attempt};
    });
  },checkpoint);
  assert.equal(second.attempt,2);
  const trialPoint=await page.evaluate(async state=>{
    const db=await import('/src/studio/projectStore.ts');const {artifactRef}=await import('/src/director/artifactProtocol.ts');
    const {claimRun,fenceFor,settleRun}=await import('/src/studio/runRecovery.ts');const {withProductionLock}=await import('/src/studio/runFence.ts');
    const {persistTrial,persistReview}=await import('/src/studio/productionArtifacts.ts');const {checkStagePlayback}=await import('/src/studio/checkStagePlayback.ts');
    const stageBinding = (await import('/src/stages/registry.ts')).stageBinding('win7');
    const {hashContract}=await import('/src/director/productionContract.ts');const {manuscriptMarkdown}=await import('/src/director/artifactValidation.ts');
    const {readArtifact}=await import('/src/studio/artifactStore.ts');
    const ms=await readArtifact({...state.scope,actor:'owner'},state.manuscript);const ep=await db.getEpisodeForExport(state.projectId,state.episodeId);
    const runId=crypto.randomUUID(),input={...state.input,artifactScope:{...state.input.artifactScope,runId},artifacts:[{ref:state.manuscript,summary:'原稿'}],episode:{...state.input.episode,manuscript:{title:ms.body.title,text:manuscriptMarkdown(ms.stageId, ms.body),artifact:state.manuscript},sceneIds:['Scene 01']}};
    return withProductionLock(state.projectId,state.episodeId,new AbortController().signal,async owned=>{
      const run=await claimRun(input,state.chatId,owned),fence=fenceFor(run),taskId=crypto.randomUUID();
      const script='// Scene 01 / Beat 01\n{"op":"wait","ms":100}';const checkId=crypto.randomUUID();
      const report=await checkStagePlayback({stageBinding,checkId,script},{baseUrl:null,library:new Map(),preset:'16:9',stageScale:'normal'},AbortSignal.timeout(10000));
      const scope={...state.scope,runId,taskId,actor:'script_engineer',fence};
      const refs=await persistTrial(scope,script,checkId,report,state.manuscript);
      await settleRun(fence,'failed','502 after trial persistence');
      return {input,scope,refs,report,checkId,script,ep,manuscriptHash:await hashContract({title:ms.body.title,text:manuscriptMarkdown(ms.stageId, ms.body)})};
    });
  },checkpoint);
  await page.reload();await page.waitForSelector('.studio-chat-welcome');
  const qcPoint=await page.evaluate(async({state,point})=>{
    const {claimRun,fenceFor,settleRun}=await import('/src/studio/runRecovery.ts');const {withProductionLock}=await import('/src/studio/runFence.ts');
    const {persistReview}=await import('/src/studio/productionArtifacts.ts');const {artifactRef}=await import('/src/director/artifactProtocol.ts');
    return withProductionLock(state.projectId,state.episodeId,new AbortController().signal,async owned=>{
      const run=await claimRun(point.input,state.chatId,owned,point.input.artifactScope.runId);if(run.stage!=='SCRIPT_CHECKED')throw Error('Trial checkpoint lost');
      const fence=fenceFor(run),audit=point.report.audit;
      const review={ruleVersion:audit.ruleVersion,auditHash:point.report.auditHash,checkId:point.checkId,candidateHash:point.report.evidence.sourceHash,manuscriptHash:point.manuscriptHash,verdict:'PASS',findings:[],rules:Object.fromEntries(Object.entries(audit.rules).map(([id,rule])=>[id,rule.status])),explanation:'静默等待',preserve:[]};
      const qc=await persistReview({...point.scope,actor:'qc_reviewer',taskId:crypto.randomUUID(),fence},review,point.refs);
      // Another interruption after QC persisted, before final proposal.
      return {review,refs:{...point.refs,qc:artifactRef(qc)},fence};
    });
  },{state:checkpoint,point:trialPoint});
  await page.reload();await page.waitForSelector('.studio-chat-welcome');
  await page.evaluate(async({state,point,qc})=>{
    const db=await import('/src/studio/projectStore.ts');const {claimRun,fenceFor,settleRun,listRecoveryRuns}=await import('/src/studio/runRecovery.ts');const {withProductionLock}=await import('/src/studio/runFence.ts');
    const {durableReceipt}=await import('/src/studio/workspaceReceipts.ts');
    await withProductionLock(state.projectId,state.episodeId,new AbortController().signal,async owned=>{
      const run=await claimRun(point.input,state.chatId,owned,point.input.artifactScope.runId);if(run.stage!=='QC_PASSED')throw Error('QC checkpoint lost');
      const fence=fenceFor(run);let executions=0;const binding={...fence,taskId:crypto.randomUUID(),taskAttempt:1,idempotencyKey:'fixture'};
      const execute=async()=>{executions++;return {saved:true};};
      await durableReceipt(binding,{command:'fixture'},execute);await durableReceipt(binding,{command:'fixture'},execute);if(executions!==1)throw Error('Duplicate receipt re-executed side effect');
      const proposal=db.reviewedCandidate(await db.getEpisodeForExport(state.projectId,state.episodeId),{checkId:point.checkId,script:point.script,report:point.report,framing:point.report.evidence.framing,qcReview:qc.review,artifacts:qc.refs});
      await db.updateChat(state.projectId,state.chatId,chat=>({...chat,messages:[...chat.messages,{id:crypto.randomUUID(),roundId:run.id,role:'assistant',member:'director',text:'请确认',proposal}]}));
      await settleRun(fence,'completed');
      if((await listRecoveryRuns(state.projectId,state.chatId))[0].status!=='waiting_approval')throw Error('Pending approval incorrectly completed');
      let blocked=false;try{await claimRun(point.input,state.chatId,owned,run.id);}catch{blocked=true;}if(!blocked)throw Error('Recovery replayed pending approval');
    });
  },{state:checkpoint,point:trialPoint,qc:qcPoint});
  const fallback=await page.evaluate(async state=>{
    const {claimRun,fenceFor,settleRun}=await import('/src/studio/runRecovery.ts');const db=await import('/src/studio/projectStore.ts');
    const other=await db.createEpisode(state.projectId,'fallback','');
    const input={...state.input,chatId:other.chat.id,artifactScope:{projectId:state.projectId,episodeId:other.episode.id,runId:crypto.randomUUID()}};
    const first=await claimRun(input,other.chat.id,false);let rejected=false;
    try{await claimRun({...input,artifactScope:{...input.artifactScope,runId:crypto.randomUUID()}},other.chat.id,false);}catch{rejected=true;}
    await settleRun(fenceFor(first),'paused');return rejected;
  },checkpoint);
  assert.equal(fallback,true);
  console.log('PASS: three durable interruption points, reload recovery, stale epoch/approval rejection, idempotent receipt, pending approval and no-Web-Locks lease exclusion.');
} catch(error){console.error(logs.slice(-2000));throw error;}
finally{await browser?.close();vite.kill('SIGTERM');await once(vite,'exit').catch(()=>{});await rm(temp,{recursive:true,force:true});}
