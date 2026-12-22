import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chatMessages, createTulaiChat, invocation, tulaiRoute } from './tulaiChat.ts';
import { streamReply } from './agentModelLoop.ts';

const tier = { id: 'tier-3', tier: '轻快', deliveryVersion: 2, rate: { mode: 'meter', units: 30, unit: '千 Token',
  expected: 1000, minimum: 1, cap: 100 }, chat: { tools: true, stream: true, maxOutput: 1024, context: 32_000 } };
const input = [{ role: 'user', content: '塔顶有什么？' }];
const tools = [{type:'function',function:{name:'read_note',description:'读取笔记',parameters:{type:'object',additionalProperties:false,properties:{},required:undefined}}}];
const suggest = { id: 'call_0', name: 'read_note', arguments: {} };
function site() {
  const state = { count:0, confirms:0, events:[], status:[], actions:[], requests:[] };
  const session = {
    identity:{tasks:true,uid:'100001',available:500,expiresAt:Date.now()+300000},
    lifetime:new AbortController(),
    client:{
      async tasks({action,id}) {
        state.actions.push(action);
        if (action === 'services') return {productId:'lucid',items:[
          {kind:'chat',available:true,...tier},
          {kind:'chat',available:false,...tier,id:'tier-4'},
          {kind:'rewrite',available:true,...tier,id:'tier-5'},
          {kind:'chat',available:true,...tier,id:'tier-6',chat:{...tier.chat,tools:false}},
        ]};
        if (action === 'list') return {tasks:[{...state.row,refundedAt:null,text:'private'}, {...state.row,productId:'other'}, {...state.row,kind:'rewrite'}]};
        assert.equal(id,state.row.id);
        return state.row;
      },
      async quoteChat(request){
        state.count++;
        state.requests.push(request);
        const {turnId,turnLimit,requestKey,serviceId} = request;
        const quote = {id:randomUUID(), productId:'lucid', requestKey,uid:'100001',available:500,
          kind:'chat',tier:tier.tier,rate:tier.rate,units:100,deliveryVersion:2,serviceId,turnId,turnLimit,
          turn:{id:turnId,limit:turnLimit,charged:0,remaining:turnLimit,held:0},expiresAt:new Date(Date.now()+60000).toISOString()};
        state.row = {...quote,available:false,canCancel:true,charged:0,status:'queued'};
        return {...quote,...state.override};
      },
      async confirmChat(request){
        state.confirms++;
        assert.equal(request.quoteId,state.row.id);
        if (state.lost) throw TypeError('no response');
        return state.row;
      },
      async streamChat({ id, received, onText }){
        state.status.push({id,received});
        assert.equal(id,state.row.id);
        if(state.partial && !received){onText('一');throw Error('STREAM_INTERRUPTED');}
        if(!state.suggest) onText(received?'盏灯':'一盏灯');
        state.row = {...state.row,status:'delivered',available:true,canCancel:false,charged:12,
          turn:{...state.row.turn,charged:12,remaining:state.row.turn.limit-12},
          text:state.suggest?null:'一盏灯',finishReason:state.suggest?'tool_calls':'stop',toolCalls:state.suggest?[state.suggest]:undefined};
        return state.row;
      },
    },
  };
  const send = e => state.events.push(e);
  const signal = new AbortController().signal;
  const call = invocation(session,tier,randomUUID(),300,send);
  return {session,chat:createTulaiChat(session),state,send,signal,run:()=>call(input,tools,signal,()=>{})};
}

test('text projection combines system blocks, preserves tool results and rejects unsupported image input',()=>{
  const result = chatMessages([{role:'system',content:'创意',cacheable:true},{role:'system',content:'约定'},
    {role:'user',content:[{type:'text',text:'灯塔'}]},
    {role:'assistant',content:null,reasoning:'hidden',tool_calls:[{id:suggest.id,type:'function',function:{name:suggest.name,arguments:'{}'}}]},
    {role:'tool',tool_call_id:suggest.id,content:'没有灯'}]);
  assert.deepEqual(result,[{role:'system',content:'创意\n\n约定'},{role:'user',content:'灯塔'},
    {role:'assistant',content:null,toolCalls:[suggest]},{role:'tool',callId:suggest.id,content:'没有灯'}]);
  assert.throws(()=>chatMessages([{role:'user',content:[{type:'image_url',image_url:{url:'data:image/jpeg;base64,AA=='}}]}]),/移除图片/);
  assert.throws(()=>chatMessages([...input,{role:'system',content:'late'}]),/位置/);
});

test('one consent is bound to the issuing session, exact director and participating tiers',async()=>{
  const {session,chat,state,signal,send} = site();
  assert.deepEqual(await chat.list(),[tier]);
  await assert.rejects(chat.prepare(tier.id,{writer:{profileId:'tier-4'}},'chat',send,signal),/重新选择/);
  const ready = Promise.withResolvers();
  const waiting = chat.prepare(tier.id,{},'chat',ready.resolve,signal);
  const review = await ready.promise;
  assert.deepEqual(review.tiers,[tier]);
  assert.throws(()=>site().chat.decide(review.id,{limit:200}),/失效/);
  for(const limit of [-1,50,101.5,'101',501]) assert.throws(()=>chat.decide(review.id,{limit}),/上限/);
  chat.decide(review.id,{limit:150});
  assert.throws(()=>chat.decide(review.id,{limit:150}),/失效/);
  const provider = (await waiting).get(tier.id);
  assert.equal(state.count,0);
  const log = [];
  const trace={member:'director',step:1,emit:e=>log.push(e),idleSeconds:15,id:'abc'};
  state.suggest = suggest;
  const result=await streamReply(provider,input,signal,trace,'',tools);
  assert.equal(result.toolCalls[0].function.arguments,'{}');
  assert.equal(Object.hasOwn(state.requests[0].tools[0].parameters,'required'),false);
  state.suggest = null;
  await streamReply(provider,[...input,{role:'assistant',content:null,tool_calls:result.toolCalls},
    {role:'tool',content:'灯',tool_call_id:suggest.id}],signal,trace,'',tools);
  assert.equal(state.requests[1].turnId,state.requests[0].turnId);
  assert.equal(state.requests[1].turnLimit,150);
  assert.notEqual(state.requests[0].requestKey,state.requests[1].requestKey);
  assert.equal(log.find(e=>e.type==='text-delta').delta,'一盏灯');
  const usage=log.filter(e=>e.type==='context-usage').map(e=>e.usage);
  assert.deepEqual(usage.map(e=>e.status),['streaming','complete','streaming','complete']);
  assert.equal(usage[0].requestKey,usage[1].requestKey);
  assert.notEqual(usage[0].requestKey,usage[2].requestKey);
  assert.deepEqual(usage[3].tulai,{order:state.row.id,units:12});
  assert.ok(!log.some(e=>e.type==='model-request'));
  const report=await chat.receipts();
  assert.equal(report.items.length,1);
  assert.doesNotMatch(JSON.stringify(report),/private/);
  session.lifetime.abort();
  await assert.rejects(provider.tulai(input,tools,signal,()=>{}));
  assert.equal(state.count,2);
});

test('hosted routes separate static tools and tier lists from private receipts and operations',()=>{
  for (const path of ['/tools','/config']) {
    assert.equal(tulaiRoute('GET',path),'catalog');
    assert.equal(tulaiRoute('PUT',path),undefined);
  }
  for (const name of ['stage-check','workspace-receipt','manuscript-save','review']) {
    assert.equal(tulaiRoute('POST','/'+name+'/'+randomUUID()),'verified');
  }
  assert.equal(tulaiRoute('GET','/receipts'),'verified');
  assert.equal(tulaiRoute('POST','/models'),undefined);
  assert.equal(tulaiRoute('POST','/run/extra'),undefined);
});

test('a summary permits only its quoted cap, and ending a session discards pending reviews',async()=>{
  const {session,chat,state,signal}=site();
  const ready=Promise.withResolvers();
  const waiting=chat.prepare(tier.id,undefined,'summary',ready.resolve,signal);
  const review=await ready.promise;
  assert.throws(()=>chat.decide(review.id,{limit:200}),/上限/);
  session.lifetime.abort();
  await assert.rejects(waiting,{name:'AbortError'});
  assert.throws(()=>chat.decide(review.id,{limit:100}),/失效/);
  assert.equal(state.count,0);
});

test('declining a review and closing a pending stream never place an order',async()=>{
  const {chat,state}=site();
  const stop=new AbortController();
  await assert.rejects(chat.prepare(tier.id,undefined,'summary',review=>chat.decide(review.id,{limit:0}),stop.signal),/取消/);
  let review;
  await assert.rejects(chat.prepare(tier.id,{},'chat',event=>{review=event;stop.abort();},stop.signal));
  assert.throws(()=>chat.decide(review.id,{limit:100}),/失效/);
  assert.equal(state.count,0);
});

test('declines changed prices, cross-account quotes, unavailable credit and stale turns before submitting',async()=>{
  for (const override of [{rate:{...tier.rate,units:31}},{serviceId:'tier-55'},{tier:'标准'},{expiresAt:'expired'},
    {productId:'cueline'},{uid:'someone else'},{deliveryVersion:3},{available:99},{turnLimit:800},{units:102},{requestKey:'new'}]){
    const {state,run}=site();
    state.override=override;
    await assert.rejects(run(),/核对|变化|不足/);
    assert.equal(state.confirms,0);
  }
});

test('confirm response loss uses original order, partial stream resumes only the missing text',async()=>{
  const {state,run}=site();
  state.partial=true;
  state.lost=true;
  await run();
  assert.equal(state.confirms,1);
  assert.equal(state.count,1);
  assert.deepEqual(state.actions,['details']);
  assert.deepEqual(state.status,[{id:state.row.id,received:''},{id:state.row.id,received:'一'}]);
  assert.deepEqual(state.events.map(e=>e.status),['pending','delivered']);
});

test('a tool outside the allowed definitions is never passed to a local executor',async()=>{
  const {state,run}=site();
  state.suggest={...suggest,name:'unexpected'};
  await assert.rejects(run(),/停止执行/);
  assert.equal(state.confirms,1);
});
