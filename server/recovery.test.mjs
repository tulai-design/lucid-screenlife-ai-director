import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,rm,readFile,readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReceiptBindings } from './receiptBindings.ts';
import { providerTasks } from './providerTasks.ts';
import { id } from './fixtures/productionContracts.mjs';

const fence={projectId:'local-recovery',episodeId:'episode:local-recovery:1',runId:id(1),attempt:2,token:id(2)};
test('receipts bind run, epoch, task attempt and idempotency key; closed epochs cannot finish',()=>{
  const bindings=new ReceiptBindings(),events=[];const channel=bindings.scope(fence,event=>events.push(event));
  channel.emit({type:'workspace-request',id:id(3),requestId:id(4),command:{name:'inspect_workspace'}});
  const binding=events[0].binding;
  for(const patch of [{attempt:1},{token:id(8)},{projectId:'local-other'},{taskId:id(9)},{taskAttempt:2},{idempotencyKey:id(6)}])assert.equal(bindings.unwrap(id(4),{binding:{...binding,...patch},result:{detail:'ok',output:{}}}).status,'invalid');
  assert.equal(bindings.unwrap(id(4),{binding,result:{detail:'ok',output:{}}}).status,'ok');
  channel.close();assert.equal(bindings.unwrap(id(4),{binding,result:{detail:'ok',output:{}}}).status,'missing');
});
test('provider submission is durable before browser loss; a new process queries the same paid task',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'lucid-provider-journal-'));
  const identity={projectId:fence.projectId,episodeId:fence.episodeId,runId:fence.runId,taskId:id(3),actor:'art_director'};
  const settings={image:{baseUrl:'https://api.apimart.ai/v1',apiKey:'fixture-secret',model:'gpt-image-2.6-ext',version:'flare',resolution:'1K'}};
  let posts=0,queries=0;const events=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(init.method==='POST'){posts++;return Response.json({data:[{task_id:'task_fixture',status:'submitted'}]});}
    if(String(url).includes('/tasks/')){queries++;return Response.json({data:{status:'completed',result:{images:[{url:['https://getapib.org/f/test.png']}]}}});}
    return new Response(Uint8Array.of(137,80,78,71,13,10,26,10,1,2));
  });
  try{
    await assert.rejects(providerTasks(directory).generate(settings,{prompt:'fixture'},identity,new AbortController().signal,()=>{},async record=>{events.push(record.state);if(record.state==='submitted')throw Error('browser disconnected');}),/disconnected/);
    assert.equal(posts,1);assert.deepEqual(events,['submitting','submitted']);
    const journal=await providerTasks(directory).list(identity);assert.equal(journal[0].providerTaskId,'task_fixture');
    const raw=await readFile(join(directory,(await readdir(directory)).find(name=>name.endsWith('.json'))),'utf8');assert.doesNotMatch(raw,/fixture-secret/);
    const recovered=await providerTasks(directory).generate(settings,{prompt:'fixture'},identity,new AbortController().signal,()=>{},async()=>{},true);
    assert.equal(recovered.taskId,'task_fixture');assert.equal(posts,1);assert.equal(queries,1);
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('unknown POST outcomes remain quarantined and never trigger an automatic paid retry',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'lucid-provider-unknown-'));let posts=0;
  t.mock.method(globalThis,'fetch',async()=>{posts++;throw Error('network lost after send');});
  const identity={projectId:fence.projectId,episodeId:fence.episodeId,runId:fence.runId,taskId:id(3),actor:'director'};
  const settings={image:{baseUrl:'https://api.apimart.ai/v1',apiKey:'',model:'image',version:'flare',resolution:'1K'}};
  try{
    await assert.rejects(providerTasks(directory).generate(settings,{prompt:'fixture'},identity,new AbortController().signal,()=>{},async()=>{}));
    await assert.rejects(providerTasks(directory).generate(settings,{prompt:'fixture'},identity,new AbortController().signal,()=>{},async()=>{},true),/待核对/);
    assert.equal(posts,1);assert.equal((await providerTasks(directory).list(identity))[0].state,'unknown');
  }finally{await rm(directory,{recursive:true,force:true});}
});
