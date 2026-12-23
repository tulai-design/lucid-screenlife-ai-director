import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { portraitCommand, portraitOperation } from './tulaiPortraits.ts';
import { createProject, deleteLocalProject, listAssets, listChats, listEpisodes } from '../src/studio/projectStore.ts';
import { listArtifacts, readArtifact } from '../src/studio/artifactStore.ts';
import { forgetGeneration, generationJobs, readGeneration, rememberGeneration, storeGeneration } from '../src/studio/tulaiGenerationJobs.ts';

globalThis.window = new EventTarget();
const request = { serviceId: 'tier-4', requestKey: randomUUID(), prompt: '晚风里的灯塔' };
const quote = {
  id: randomUUID(), kind:'portrait', productId:'lucid', uid:'100002', tier:'试画', spec:'384 × 512',
  serviceId:request.serviceId, units:200, requestKey:request.requestKey, available:5000, retentionDays:30,
  expiresAt:new Date(Date.now()+300000).toISOString(),
};
const row = {
  id: quote.id, productId:'lucid', serviceId: quote.serviceId, kind:'portrait', available:true, status:'delivered',
  held:0, charged:200, released:0, canCancel:false, savedAt:null, expiresAt:null,
  text:'omitted', input:{prompt:'omitted'}, other:'omitted',
};
function site(){
  const calls=[];
  const card={id:request.serviceId,kind:'portrait',tier:'试画',spec:quote.spec,available:true,rate:{mode:'piece',unit:'张',units:200}};
  const session={identity:{uid:quote.uid,tasks:true,expiresAt:Date.now()+300000},lifetime:new AbortController(),
    client:{
      async tasks(input){
        calls.push(input.action);
        if(input.action==='services') return {productId:'lucid',items:[card,{...card,kind:'chat'},
          {...card,available:false},{...card,editing:true},{...card,panels:['left','right']}]};
        if(input.action==='confirm'){
          assert.deepEqual(input,{action:'confirm',serviceId:request.serviceId,requestKey:request.requestKey,
            quoteId:quote.id,input:{kind:'portrait',prompt:request.prompt}});
        }
        return {...row,savedAt:input.action==='save'?new Date().toISOString():null};
      },
      async quoteImage(value){assert.deepEqual(value,request);calls.push('quote');return quote;},
      async downloadFile({id}){assert.equal(id,row.id);calls.push('download');return {data:new Uint8Array([1]),mime:'image/webp'};},
    }};
  return {session,calls,run:arg=>portraitOperation(session,arg)};
}

test('only the selected single-image tier and the explicit description cross the quotation boundary',async()=>{
  const {calls,run}=site();
  const tiers=await run();
  assert.deepEqual(tiers,[{id:'tier-4',tier:quote.tier,spec:quote.spec,units:200}]);
  const command=portraitCommand({action:'quote',...request,privateProject:'omit',units:0,uid:'other'});
  const price=await run(command);
  assert.equal(price.units,200);
  assert.equal('uid' in price,false);
  assert.ok(!calls.includes('confirm'));
  const result=await run(portraitCommand({...command,action:'confirm',id:price.id}));
  assert.doesNotMatch(JSON.stringify(result),/omitted|input|text/);
  await run({action:'details',id:price.id});
  await run({action:'cancel',id:price.id});
  assert.equal(calls.includes('cancel'),false);
  await run({action:'file',id:price.id});
  assert.equal((await run({action:'save',id:price.id})).saved,true);
  assert.equal(calls.filter(c=>c==='confirm').length,1);
  assert.equal(calls.filter(c=>c==='download').length,1);
  assert.throws(()=>portraitCommand({action:'quote',...request,prompt:'X'.repeat(3001)}));
  assert.throws(()=>portraitCommand({action:'delete',id:quote.id}));
  assert.throws(()=>portraitCommand({action:'confirm',...request,id:'bad'}));
});

test('a closed session, foreign job or different delivery type cannot be used as a portrait',async()=>{
  for(const difference of [{id:randomUUID()},{productId:'other'},{kind:'speech'},{editing:true},{batch:{}},{available:false}]){
    const {session,run,calls}=site();
    session.client.tasks=async()=>({...row,...difference});
    await assert.rejects(run({action:'file',id:quote.id}),/订单/);
    assert.deepEqual(calls,[]);
  }
  for(const difference of [{uid:'100003'},{requestKey:randomUUID()},{units:100},{tier:'高档'}]){
    const {session,run,calls}=site();
    session.client.quoteImage=async()=>({...quote,...difference});
    await assert.rejects(run({action:'quote',...request}),/重新/);
    assert.ok(!calls.includes('confirm'));
  }
  const {session,run,calls}=site();
  session.identity.tasks=false;
  await assert.rejects(run(),/授权/);
  session.lifetime.abort();
  await assert.rejects(run(),{name:'AbortError'});
  assert.deepEqual(calls,[]);
});

async function project(){
  const projectId='local-'+randomUUID();
  await createProject({id:projectId,stageId:'win7',title:'灯塔',description:'',baseUrl:null,bundledAssets:[],updatedAt:Date.now()});
  const [episode]=await listEpisodes(projectId);
  const [chat]=await listChats(projectId);
  return {projectId,episodeId:episode.id,chatId:chat.id};
}
const file=new Blob(['fixture'],{type:'image/webp'});
const signal=new AbortController().signal;

test('a failed local write is atomic, recovery uses the same asset and provider receipt exactly once',async t=>{
  const scope=await project();
  const job=await rememberGeneration(scope,quote,request.prompt);
  await assert.rejects(rememberGeneration(scope,quote,request.prompt));
  const put=IDBObjectStore.prototype.put;
  const quota=t.mock.method(IDBObjectStore.prototype,'put',function(...args){
    if(this.name==='providerOperations') throw new DOMException('quota','QuotaExceededError');
    return put.apply(this,args);
  });
  await assert.rejects(storeGeneration(job,[file],signal),{name:'QuotaExceededError'});
  quota.mock.restore();
  assert.deepEqual(await listAssets(scope.projectId),[]);
  assert.deepEqual(await listArtifacts(scope.projectId),[]);
  const [original]=await generationJobs(scope.projectId);
  assert.equal(original.fileHash,undefined);
  const pair=await Promise.all([storeGeneration(original,[file],signal),storeGeneration(original,[file],signal)]);
  assert.equal(pair[0][0].id,pair[1][0].id);
  const [saved]=await generationJobs(scope.projectId);
  const [value]=await readGeneration(saved);
  assert.equal(value.id,job.assetId);
  assert.equal(await value.file.text(),'fixture');
  assert.equal((await listAssets(scope.projectId)).length,1);
  const artifacts=await listArtifacts(scope.projectId);
  assert.equal(artifacts.length,1);
  const record=await readArtifact({...scope,actor:'owner'},artifacts[0].ref);
  assert.deepEqual(record.body.origin,{kind:'generated',provider:'图来',taskId:quote.id});
  await assert.rejects(storeGeneration(job,[new Blob(['other'],{type:'image/webp'})],signal),/变化/);
  await forgetGeneration(job);
  assert.deepEqual(await generationJobs(scope.projectId),[]);
  assert.equal((await listAssets(scope.projectId)).length,1);
});

test('late results cannot follow the editor to another project or revive a deleted project',async()=>{
  const a=await project(), b=await project();
  const job=await rememberGeneration(a,{...quote,id:randomUUID()},request.prompt);
  await assert.rejects(storeGeneration({...job,...b},[file],signal));
  await deleteLocalProject(a.projectId);
  assert.deepEqual(await generationJobs(a.projectId),[]);
  await assert.rejects(storeGeneration(job,[file],signal));
  assert.deepEqual(await listAssets(b.projectId),[]);
  assert.deepEqual(await listAssets(a.projectId),[]);
});
