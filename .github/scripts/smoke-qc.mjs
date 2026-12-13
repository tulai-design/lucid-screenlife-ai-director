import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { launch } from 'puppeteer-core';
const temp = await mkdtemp(join(tmpdir(), 'lucid-qc-'));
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
  for (let i=0; !await fetch(origin).then(r=>r.ok).catch(()=>false); i++) { if(i>100) throw Error(logs); await new Promise(resolve=>setTimeout(resolve,100)); }
  browser = await launch({ executablePath: process.env.CREW_BROWSER || '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless:true, pipe:true, args:['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage(); await page.setViewport({width:1440,height:960});
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${origin}/studio`); await page.waitForSelector('.studio-chat-welcome');
  const results = await page.evaluate(async () => {
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const stageBinding = (await import('/src/stages/registry.ts')).stageBinding('win7');
    const trial = async script => {
      const report = await checkStagePlayback({stageBinding,checkId:crypto.randomUUID(),script,mode:'playback'}, {baseUrl:null,library:new Map(),preset:'16:9',stageScale:'normal'}, AbortSignal.timeout(30000));
      if(report.status!=='passed') throw Error(JSON.stringify(report)); return report;
    };
    const rows = (...steps) => ['// Scene 01 / Beat 01',...steps.map(step=>JSON.stringify(step))].join('\n');
    const badScript = rows({op:'subtitle',text:'你是谁',duration:150,blocking:true});
    const goodScript = rows({op:'subtitle',text:'你是谁',duration:1800,blocking:true});
    const bad = await trial(badScript), good = await trial(goodScript);
    const motion = await trial(rows({op:'scene',phase:'desktop',resetCamera:true},{op:'camera.focus',x:600,y:350,zoom:1.3,duration:40},{op:'camera.reset',duration:40},{op:'camera.focus',x:600,y:350,zoom:1.3,duration:40},{op:'wait',ms:200}));
    const audio = await trial('// Scene 01 / Beat 01\n// Event cue\n'+JSON.stringify({op:'wait',ms:0})+'\n'+JSON.stringify({op:'audio.sfx',sound:'ding',triggerEventId:'cue'})+'\n'+JSON.stringify({op:'wait',ms:700}));
    const delayed = await trial('// Scene 01 / Beat 01\n// Event cue\n'+JSON.stringify({op:'wait',ms:500})+'\n'+JSON.stringify({op:'audio.sfx',sound:'ding',triggerEventId:'cue'})+'\n'+JSON.stringify({op:'wait',ms:500}));
    // Move an actual Notepad window under the central subtitle using existing director actions.
    const overlap = await trial(rows({op:'scene',phase:'desktop',clearWindows:true},{op:'os.open',appId:'notepad',payload:{content:'正文',title:'正文'}},{op:'cursor.drag',from:'window:notepad.titlebar',to:{x:1110,y:500},duration:100},{op:'subtitle',text:'字幕覆盖正文的安全区域',position:'center',duration:1500},{op:'wait',ms:1700}));
    return {bad,good,motion,audio,delayed,overlap,badScript,goodScript};
  });
  assert.equal(results.bad.audit.rules.reading.status,'fail',JSON.stringify(results.bad.audit));
  assert.equal(results.good.audit.rules.reading.status,'pass',JSON.stringify(results.good.audit));
  assert.equal(results.motion.audit.rules.motion.status,'fail',JSON.stringify(results.motion.audit));
  assert.ok(results.audio.evidence.observation.sounds.length,JSON.stringify(results.audio));
  assert.equal(results.audio.audit.rules.audio_sync.status,'pass',JSON.stringify(results.audio.audit));
  assert.equal(results.delayed.audit.rules.audio_sync.status,'fail',JSON.stringify(results.delayed.audit));
  assert.equal(results.overlap.audit.rules.occlusion.status,'fail',JSON.stringify(results.overlap.evidence.observation));
  console.log('Runtime observations:',JSON.stringify({reading:results.good.audit.rules.reading.status,motion:results.motion.audit.rules.motion.status,audio:results.audio.audit.rules.audio_sync.status,overlap:results.overlap.audit.rules.occlusion.status}));
  // Deliver both cuts first. A late advisory review belongs only to the exact older check.
  const applied = await page.evaluate(async ({ badScript, bad, goodScript, good }) => {
    const store = await import('/src/studio/projectStore.ts');
    const { saveArtifact } = await import('/src/studio/artifactStore.ts');
    const { persistCandidate, persistTrial, persistReview, artifactCandidates } = await import('/src/studio/productionArtifacts.ts');
    const { buildCandidateReview } = await import('/src/director/candidateReview.ts');
    const { artifactRef } = await import('/src/director/artifactProtocol.ts');
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const stageBinding = (await import('/src/stages/registry.ts')).stageBinding('win7');
    const silent = await checkStagePlayback({ stageBinding, checkId: crypto.randomUUID(), script: badScript, mode: 'validation' },
      { ...bad.evidence.framing, baseUrl: null, library: new Map() }, AbortSignal.timeout(15000));
    const outcomes = [];
    for (const report of [silent, bad]) {
      const projectId = 'local-' + crypto.randomUUID();
      await store.createProject({ stageId: 'win7', id: projectId, title: '迟到的审片', description: '', baseUrl: null, bundledAssets: [], updatedAt: Date.now() });
      const [episode] = await store.listEpisodes(projectId), [chat] = await store.listChats(projectId);
      const scope = { projectId, episodeId: episode.id, chatId: chat.id, runId: crypto.randomUUID(), taskId: crypto.randomUUID(), actor: 'owner' };
      const manuscript = { title: '字幕片段', text: '你是谁' };
      const source = await saveArtifact(scope, { kind: 'manuscript', shootingSource: true, summary: manuscript.title,
        body: { title: manuscript.title, markdown: manuscript.text, scenes: [] }, idempotencyKey: crypto.randomUUID() });
      const saveCut = async (id, script, trial, inputs = []) => {
        const task = { ...scope, actor: 'script_engineer', taskId: crypto.randomUUID() };
        const ref = await persistCandidate(task, script, id, trial.evidence.framing, artifactRef(source), inputs, episode.revision);
        return persistTrial(task, script, id, trial, artifactRef(source), inputs, ref);
      };
      const checkId = crypto.randomUUID(), secondId = crypto.randomUUID();
      const first = await saveCut(checkId, badScript, report);
      await saveCut(secondId, goodScript, good, [first.candidate]);
      const review = await buildCandidateReview({ explanation: '第一版阅读时间需要复核' },
        { evidence: report.evidence, checkId, manuscript, scenes: ['Scene 01'] });
      await persistReview({ ...scope, actor: 'qc_reviewer', taskId: crypto.randomUUID() }, review, first);
      const candidates = await artifactCandidates(projectId, episode.id);
      const messages = [checkId, secondId].map(id => {
        const candidate = candidates.find(c => c.checkId === id);
        return { id: crypto.randomUUID(), role: 'assistant', member: 'director', text: '',
          proposal: { ...store.reviewedCandidate(episode, candidate), roughCut: true } };
      });
      await store.updateChat(projectId, chat.id, current => ({ ...current, messages }));
      const [v1, v2] = messages.map(m => m.proposal);
      if (v1.qcReview?.checkId !== checkId || v2.qcReview || v2.artifacts.qc) throw Error('迟到的报告与候选版本不一致');
      const saved = await store.applyChatProposal(projectId, chat.id, messages[0].id, 'applied');
      if (saved.episode.script !== badScript) throw Error('未按作者选择应用第一版');
      outcomes.push(v1.qcReview.rules.reading);
    }
    return outcomes;
  }, results);
  assert.deepEqual(applied, ['unavailable', 'fail']);
  console.log('PASS: missing samples and short reading time remain advisory, limited to the reviewed cut.');
  const storage = await page.evaluate(async ({bad,good,badScript,goodScript}) => {
    const store = await import('/src/studio/projectStore.ts');
    const artifacts = await import('/src/studio/artifactStore.ts');
    const { persistTrial,persistReview } = await import('/src/studio/productionArtifacts.ts');
    const { beginHandoff,checkpointHandoff } = await import('/src/studio/handoffStore.ts');
    const { artifactRef } = await import('/src/director/artifactProtocol.ts');
    const { hashContract,PRODUCTION_PROTOCOL,ARTIFACT_SCHEMA_VERSION } = await import('/src/director/productionContract.ts');
    const { database,result } = await import('/src/studio/workspaceDatabase.ts');
    const { checkStagePlayback } = await import('/src/studio/checkStagePlayback.ts');
    const stageBinding = (await import('/src/stages/registry.ts')).stageBinding('win7');
    const { manuscriptMarkdown } = await import('/src/director/artifactValidation.ts');
    const assert=(value,message)=>{if(!value)throw Error(message);};
    const projectId='local-g05-repairs'; await store.createProject({ stageId: 'win7',id:projectId,title:'两轮定点返工',description:'',baseUrl:null,bundledAssets:[],updatedAt:Date.now()});
    const [ep]=await store.listEpisodes(projectId), [chat]=await store.listChats(projectId);
    const scope={projectId,episodeId:ep.id,chatId:chat.id,runId:crypto.randomUUID(),taskId:crypto.randomUUID(),actor:'writer'};
    const body={title:'字幕片段',scenes:[{id:'Scene 01',title:'开场',timeAnchor:'深夜',objective:'展示短字幕',hook:'结束',beats:[{id:'Beat 01',visualIntent:'桌面',emotion:'平静',screenAction:'显示字幕',dialogue:[],subtext:'静默',triggers:['开场'],pacing:'留够阅读时间'}]}]};
    const ms=await artifacts.saveArtifact(scope,{kind:'manuscript',body,summary:body.title,idempotencyKey:crypto.randomUUID()});
    await store.selectEpisodeManuscript(projectId,ep.id,ms.id);
    const manuscript=artifactRef(ms), manuscriptHash=await hashContract({title:body.title,text:manuscriptMarkdown('win7', body)});
    const review = async (taskScope, script, report) => {
      const checkId=crypto.randomUUID();
      const refs=await persistTrial(taskScope,script,checkId,report,manuscript);
      const audit=report.audit;
      const qc=await persistReview({...taskScope,taskId:crypto.randomUUID(),actor:'qc_reviewer'},{checkId,ruleVersion:audit.ruleVersion,auditHash:report.auditHash,candidateHash:report.evidence.sourceHash,manuscriptHash,verdict:audit.verdict,findings:audit.issues,rules:Object.fromEntries(Object.entries(audit.rules).map(([key,value])=>[key,value.status])),explanation:'实际播放证据',preserve:[]},refs);
      return {...refs,qc:artifactRef(qc)};
    };
    let refs=await review({...scope,taskId:crypto.randomUUID(),actor:'script_engineer'},badScript,bad);
    const startRepair=async (index, locked=manuscript, priorRefs=refs)=>{
      const taskScope={...scope,runId:crypto.randomUUID(),taskId:crypto.randomUUID(),actor:'script_engineer'};
      const record={id:taskScope.taskId,projectId,key:await hashContract({repair:index,task:taskScope.taskId}),permissionHash:await hashContract({engineer:true}),template:'dialogue',purpose:'produce',state:'running',toolRounds:0,softReminderIssued:false,outputArtifacts:[],updatedAt:Date.now(),envelope:{protocolVersion:PRODUCTION_PROTOCOL,chatId:scope.chatId,creativeIntent:'',doNotDo:[],projectId,episodeId:ep.id,runId:taskScope.runId,taskId:taskScope.taskId,attempt:1,targetRole:'script_engineer',stage:'STORYBOARD_READY',sceneScope:['Scene 01'],objective:`修复第 ${index} 轮`,inputArtifacts:[locked,priorRefs.candidate,priorRefs.check,priorRefs.qc].map(ref=>({...ref,summary:ref.kind})),constraints:[],expectedOutput:'artifact_ref',outputSchemaVersion:ARTIFACT_SCHEMA_VERSION,idempotencyKey:crypto.randomUUID(),permissionRevision:1,execution:{stageId:'win7',framing:bad.evidence.framing,engineVersion:bad.evidence.engineVersion,capabilityVersion:'win7-capabilities/2',seed:0}}};
      const started=await beginHandoff(taskScope,record); return {taskScope,started};
    };
    for(let index=1;index<=2;index++){
      const {taskScope,started}=await startRepair(index);
      assert(started.record.repair.findings[0].beat.sceneId==='Scene 01','Repair did not receive precise findings');
      const script=badScript.replace('150',String(150+index*100));
      const report=await checkStagePlayback({stageBinding,checkId:crypto.randomUUID(),script,mode:'playback'},{baseUrl:null,library:new Map(),preset:'16:9',stageScale:'normal'},AbortSignal.timeout(15000));
      await persistTrial(taskScope,script,crypto.randomUUID(),report,manuscript); // Intermediate local check must not spend another repair round.
      const nextRefs=await review(taskScope,script,report); refs=nextRefs;
    }
    let blocked=false;try{await startRepair(3);}catch(error){blocked=error.message.includes('两轮');}
    assert(blocked,'Changing run/task IDs bypassed two-repair limit');
    const alternate = await persistTrial({...scope,taskId:crypto.randomUUID(),actor:'director'},goodScript,crypto.randomUUID(),good,manuscript);
    assert(alternate.candidate.id !== refs.candidate.id, 'Independent cuts must not consume a repair attempt');
    // A separate explicitly confirmed manuscript revision forms a new production branch.
    const updated=await artifacts.saveArtifact(scope,{kind:'manuscript',previous:manuscript,body:{...body,title:'重新确认的片段'},summary:'重新确认',idempotencyKey:crypto.randomUUID()});
    await store.selectEpisodeManuscript(projectId,ep.id,updated.id);
    const newScope={...scope,runId:crypto.randomUUID(),taskId:crypto.randomUUID(),actor:'script_engineer'};
    const firstCheck=crypto.randomUUID(); const branchRefs=await persistTrial(newScope,badScript,firstCheck,bad,artifactRef(updated));
    const branchHash=await hashContract({title:updated.body.title,text:manuscriptMarkdown(updated.stageId, updated.body)});
    const branchQc=await persistReview({...newScope,actor:'qc_reviewer',taskId:crypto.randomUUID()},{checkId:firstCheck,ruleVersion:bad.audit.ruleVersion,auditHash:bad.auditHash,candidateHash:bad.evidence.sourceHash,manuscriptHash:branchHash,verdict:'REVISE',findings:bad.audit.issues,rules:Object.fromEntries(Object.entries(bad.audit.rules).map(([key,value])=>[key,value.status])),explanation:'需要延长阅读',preserve:[{beat:{sceneId:'Scene 01',beatId:'Beat 01'},description:'保留字幕原文'}]},branchRefs);
    branchRefs.qc=artifactRef(branchQc);
    const {taskScope:trialScope,started:repairTask}=await startRepair(1,artifactRef(updated),branchRefs);
    assert(repairTask.record.repair.preserve[0].description==='保留字幕原文','Repair lost review highlights');
    const checkId=crypto.randomUUID();
    const finalRefs=await persistTrial(trialScope,goodScript,checkId,good,artifactRef(updated));
    const audit=good.audit;
    const validReview={checkId,ruleVersion:audit.ruleVersion,auditHash:good.auditHash,candidateHash:good.evidence.sourceHash,manuscriptHash:await hashContract({title:updated.body.title,text:manuscriptMarkdown(updated.stageId, updated.body)}),verdict:audit.verdict,findings:audit.issues,rules:Object.fromEntries(Object.entries(audit.rules).map(([key,value])=>[key,value.status])),explanation:'留足阅读时间',preserve:[]};
    const reviewScope={...trialScope,actor:'qc_reviewer',taskId:crypto.randomUUID()};
    const { record: startedQc } = await beginHandoff(reviewScope, {
      ...repairTask.record, id: reviewScope.taskId, key: await hashContract({ review: reviewScope.taskId }), repair: undefined,
      envelope: { ...repairTask.record.envelope, targetRole: 'qc_reviewer', objective: (await import('/src/director/creativeBrief.ts')).QC_OBJECTIVE, taskId: reviewScope.taskId, idempotencyKey: reviewScope.taskId, stage:'SCRIPT_CHECKED',
        inputArtifacts: [artifactRef(updated), finalRefs.candidate, finalRefs.check].map(ref => ({ ...ref, summary: ref.kind })), expectedOutput: 'qc_report' },
    });
    const replayId=crypto.randomUUID();
    const replayedRefs=await persistTrial(reviewScope,goodScript,replayId,good,artifactRef(updated),[],finalRefs.candidate);
    assert(replayedRefs.candidate.id===finalRefs.candidate.id,'QC playback duplicated the candidate');
    const qc=await persistReview(reviewScope,{ ...validReview, checkId:replayId },replayedRefs);
    const done = await checkpointHandoff(reviewScope, { toolRounds: 0, softReminderIssued: false, outcome: {
      protocolVersion: PRODUCTION_PROTOCOL, projectId, episodeId: ep.id, runId: reviewScope.runId, taskId: reviewScope.taskId,
      targetRole: 'qc_reviewer', attempt: startedQc.envelope.attempt, status: 'DONE', summary: '完成复验并保存报告', issues: [],
      outputArtifacts: [replayedRefs.check, artifactRef(qc)],
    } });
    assert(done.state==='completed','QC review and playback receipt were not checkpointed to the same task');
    finalRefs.check=replayedRefs.check; finalRefs.qc=artifactRef(qc);
    validReview.checkId=replayId;
    const proposal=store.reviewedCandidate(await store.getEpisodeForExport(projectId,ep.id),{checkId:replayId,script:goodScript,report:good,framing:good.evidence.framing,qcReview:validReview,artifacts:finalRefs});
    const messageId=crypto.randomUUID();await store.updateChat(projectId,chat.id,current=>({...current,messages:[...current.messages,{id:messageId,role:'assistant',member:'director',text:'请审阅',proposal}]}));
    const changedScript=goodScript+'\n'+JSON.stringify({op:'wait',ms:10});
    const changedReport=await checkStagePlayback({stageBinding,checkId:crypto.randomUUID(),script:changedScript,mode:'playback'},{baseUrl:null,library:new Map(),preset:'16:9',stageScale:'normal'},AbortSignal.timeout(15000));
    await persistTrial({...scope,taskId:crypto.randomUUID(),actor:'script_engineer'},changedScript,crypto.randomUUID(),changedReport,artifactRef(updated));
    // A new candidate does not displace the version the user explicitly chose.
    await store.applyChatProposal(projectId,chat.id,messageId,'applied');
    const saved=await store.getEpisodeForExport(projectId,ep.id);
    return {blocked,applied:saved.script===goodScript,projectId,chatId:chat.id};
  },results);
  assert.equal(storage.applied,true);
  await page.evaluate(async ({storage,results}) => {
    const store = await import('/src/studio/projectStore.ts');
    const { listArtifacts } = await import('/src/studio/artifactStore.ts');
    const report = (await listArtifacts(storage.projectId)).find(item => item.ref.kind === 'qc_report' && item.status === 'current');
    const summary = '镜头、字幕与音画同步待复验 · ' + 'long_unbroken_evidence_token_'.repeat(14);
    await store.updateChat(storage.projectId,storage.chatId,chat=>({...chat,members:['script_engineer'],messages:[...chat.messages,{
      id:crypto.randomUUID(),role:'assistant',member:'script_engineer',text:'试跑已完成，阅读停留需要修复。',
      artifactDeliveries:[{ ref: report.ref, summary }],
      tools:[{id:'qc-preview',name:'test_scene',state:'done',stageCheckId:crypto.randomUUID(),stageCheck:results.bad,stageCheckSnapshot:{script:results.badScript,framing:results.bad.evidence.framing},detail:'阅读停留不足'}],
    }]}));
  },{storage,results});
  await page.goto(`${origin}/studio?story=${storage.projectId}&chat=${storage.chatId}`);
  await page.waitForSelector('button[aria-label="查看脚本的工作详情"]');
  await page.click('button[aria-label="查看脚本的工作详情"]');
  await page.waitForSelector('.studio-check-evidence');
  assert.ok(await page.evaluate(()=>document.body.innerText.includes('量化审片需修复或补充证据')));
  const fitsWorkbench = () => page.$eval('.studio-work-details', panel => {
    const { left, right } = panel.getBoundingClientRect();
    const rows = ['.studio-artifact-chip', '[data-test-results-header]', '[data-test-results-error]'].map(selector => panel.querySelector(selector));
    return panel.scrollWidth <= panel.clientWidth + 1 && rows.every(row => {
      if (!row) return false;
      const bounds = row.getBoundingClientRect();
      return bounds.left >= left - 1 && bounds.right <= right + 1 && row.scrollWidth <= row.clientWidth + 1;
    });
  });
  assert.equal(await fitsWorkbench(), true, 'Long QC artifacts and evidence should fit the desktop workbench');
  if(screenshots)await page.screenshot({path:join(screenshots,'g05-quantitative-qc.png')});
  await page.setViewport({ width: 390, height: 844 });
  await page.waitForSelector('.studio-live-drawer .studio-work-details');
  assert.equal(await fitsWorkbench(), true, 'Long QC artifacts and evidence should fit the mobile workbench');
  await page.click('.studio-work-details .studio-artifact-chip');
  await page.waitForSelector('.studio-artifact-document');

  assert.deepEqual(errors,[]);
  console.log('PASS: real subtitle/motion/occlusion/audio sampling, deterministic QC, two scoped repairs, independent cuts and explicit version choice, renewed approval branch and final application.');
} catch(error){console.error(logs.slice(-3000));throw error;}
finally{await browser?.close();vite.kill('SIGTERM');await once(vite,'exit').catch(()=>{});await rm(temp,{recursive:true,force:true});}
