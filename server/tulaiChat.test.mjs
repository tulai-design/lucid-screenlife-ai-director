import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chatMessages, createTulaiChat, invocation, resumeToolHistory, tulaiRoute } from './tulaiChat.ts';
import { chatTerms, CreditPause, maxTurnUnits, tierTerms, rateText, tokenPriceRows } from '../src/director/tulai.ts';
import { streamReply } from './agentModelLoop.ts';

const tier = { id: 'tier-3', tier: '轻快', deliveryVersion: 2, rate: { mode: 'meter', units: 30, unit: '千 Token',
  expected: 1000, minimum: 1, cap: 100 }, chat: { tools: true, stream: true, maxOutput: 1024, context: 32_000 } };
const input = [{ role: 'user', content: '塔顶有什么？' }];
const tools = [{type:'function',function:{name:'read_note',description:'读取笔记',parameters:{type:'object',additionalProperties:false,properties:{},required:undefined}}}];
const suggest = { id: 'call_0', name: 'read_note', arguments: {} };
test('恢复的工具结果只交给原成员与原档位，工具权限变化时不继续', () => {
  const target = randomUUID();
  const checkpoint = { target, tierId: tier.id, order: randomUUID(), text: null,
    calls: [{ id: 'call_0', name: 'read_note', args: '{}', result: '灯塔' }] };
  const provider = { id: tier.id, invokeTulai() { assert.fail('不得发起调用'); } };
  const allowed = new Set(['read_note']);
  const messages = [];
  resumeToolHistory(checkpoint, 'director', provider, messages, allowed);
  resumeToolHistory(checkpoint, target, { id: tier.id }, messages, allowed);
  assert.throws(() => resumeToolHistory(checkpoint, target, { ...provider, id: 'tier-4' }, messages, allowed), /档位/);
  assert.throws(() => resumeToolHistory(checkpoint, target, provider, messages, new Set()), /工具/);
  assert.deepEqual(messages, []);
  resumeToolHistory(checkpoint, target, provider, messages, allowed);
  assert.deepEqual(messages.map(row => row.role), ['assistant', 'tool', 'user']);
  assert.deepEqual(messages[1], { role: 'tool', tool_call_id: 'call_0', content: '灯塔' });
});

function site(efforts, rate = tier.rate) {
  const state = { count:0, confirms:0, events:[], status:[], actions:[], requests:[] };
  const session = {
    identity:{tasks:true,uid:'100001',available:500,sharedUnits:100,exclusiveUnits:400,expiresAt:Date.now()+300000},
    lifetime:new AbortController(),
    client:{
      async tasks({action,id}) {
        state.actions.push(action);
        if (action === 'services') return {productId:'lucid',items:[
          {kind:'chat',available:true,...tier,rate,chat:{...tier.chat,...(efforts && {efforts}),...(state.vision && {vision:true})}},
          {kind:'chat',available:false,...tier,id:'tier-4'},
          {kind:'rewrite',available:true,...tier,id:'tier-5'},
          {kind:'chat',available:true,...tier,id:'tier-6',chat:{...tier.chat,tools:false}},
        ]};
        if (action === 'balance') return { productId: 'lucid', available: session.identity.available, held: 0,
          sharedUnits: 0, exclusiveUnits: session.identity.available, pendingChat: false, ...state.balance };
        if (action === 'list') return {tasks:[{...state.row,refundedAt:null,text:'private'}, {...state.row,productId:'other'}, {...state.row,kind:'rewrite'}]};
        assert.equal(id,state.row.id);
        return state.row;
      },
      async quoteChat(request){
        state.count++;
        state.requests.push(request);
        const {turnId,turnLimit,requestKey,serviceId} = request;
        const available = session.identity.available;
        const quote = {id:randomUUID(), productId:'lucid', requestKey,uid:'100001',available,reservation:request.reservation,
          kind:'chat',tier:tier.tier,rate,units:rate.mode === 'fixed' ? rate.units : Math.min(available,rate.cap),deliveryVersion:2,serviceId,turnId,turnLimit,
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
      async streamChat({ id, received, onText, onReasoning, receivedReasoning, onProgress }){
        if(state.progress) for(const item of state.progress)onProgress(item);
        if(state.thinking){
          assert.equal(receivedReasoning,received?'查阅灯塔记录':'');
          if(!received){onReasoning('查阅');onReasoning('灯塔记录');}
        }
        state.status.push({id,received});
        assert.equal(id,state.row.id);
        if(state.partial && !received){onText('一');throw Error('STREAM_INTERRUPTED');}
        if(!state.suggest) onText(received?'盏灯':'一盏灯');
        const charged = Math.min(12, state.row.units);
        state.row = {...state.row,status:'delivered',available:true,canCancel:false,charged,
          turn:{...state.row.turn,charged,remaining:state.row.turn.limit-charged},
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
  assert.throws(()=>chatMessages([{role:'user',content:[{type:'image_url',image_url:{url:'data:image/jpeg;base64,AA=='}}]}]),/视觉理解/);
  assert.throws(()=>chatMessages([...input,{role:'system',content:'late'}]),/位置/);
});

const photo = url => ({type:'image_url',image_url:{url}});
const look = [{role:'user',content:[{type:'text',text:'图中有什么？'},photo('data:image/jpeg;base64,QUJDRA==')]}];

test('hosted image parts pass through a tool call in order without entering receipts or timings',async()=>{
  const {chat,state,signal,send}=site(['low']);
  state.vision=true;
  const [selected]=await chat.list();
  assert.equal(selected.chat.vision,true);
  const terms=chatTerms([{tulai:selected}],selected.id);
  const provider=(await chat.prepare(selected.id,{},terms,send,signal)).get(selected.id);
  const log=[];
  const trace={member:'director',step:0,emit:event=>log.push(event),idleSeconds:15,id:'a'};
  state.suggest=suggest;
  const model={...provider,reasoningEffort:'low'};
  const first=await streamReply(model,look,signal,trace,'',tools);
  state.suggest=undefined;
  await streamReply(model,[...look,{role:'assistant',content:null,tool_calls:first.toolCalls},
    {role:'tool',content:'灯',tool_call_id:suggest.id}],signal,{...trace,step:1},'',tools);
  assert.equal(state.confirms,2);
  for(const request of state.requests){
    assert.equal(request.reasoningEffort,'low');
    assert.deepEqual(request.messages[0],{role:'user',content:[{type:'text',text:'图中有什么？'},
      {type:'image',mimeType:'image/jpeg',data:'QUJDRA=='}]});
  }
  assert.equal(state.requests[1].messages.at(-1).callId,suggest.id);
  assert.doesNotMatch(JSON.stringify([log,state.events]),/QUJDRA==|data:image/);
});

test('hosted text-only tiers and invalid references cannot quote or submit, lost responses stay distinct from rejected photos',async()=>{
  const {state,session,signal,send}=site();
  const call=invocation(session,tier,randomUUID(),300,send);
  await assert.rejects(call(look,tools,signal,()=>{}),/视觉理解/);
  const visual=invocation(session,{...tier,chat:{...tier.chat,vision:true}},randomUUID(),300,send);
  for(const url of ['https://example.org/file.jpg','data:image/gif;base64,AAAA','data:image/webp;base64,123',
    'data:image/png;base64,','data:image/png;base64,A!?C']){
    await assert.rejects(visual([{role:'user',content:[photo(url)]}],tools,signal,()=>{}),/图片无法读取/);
  }
  await assert.rejects(visual([{role:'user',content:Array(7).fill(look[0].content[1])}],tools,signal,()=>{}),/图片过多/);
  assert.equal(state.count,0);
  session.client.confirmChat=async()=>{throw Error('INVALID_CHAT_IMAGE')};
  await assert.rejects(visual(look,tools,signal,()=>{}),/图片无法读取/);
  assert.equal(state.count,1);
  assert.deepEqual(state.actions,[]);
  assert.deepEqual(state.events,[]);
});

test('hosted effort stays with a tool turn, unsupported levels are refused before quoting, and timings contain no generated text',async()=>{
  const {chat,state,signal,send}=site(['low','medium','high']);
  const [selected]=await chat.list();
  const terms=chatTerms([{tulai:selected}],selected.id);
  const provider=(await chat.prepare(selected.id,{},terms,send,signal)).get(selected.id);
  assert.deepEqual(selected.chat.efforts,['low','medium','high']);
  await assert.rejects(provider.invokeTulai(input,tools,signal,()=>{},undefined,'max'),/不支持所选思考强度/);
  assert.equal(state.count,0);
  const log=[];
  const trace={member:'director',step:0,emit:event=>log.push(event),idleSeconds:15,id:'a'};
  const high={...provider,reasoningEffort:'high'};
  state.thinking=true;
  state.progress=[{phase:'response',elapsedMs:10},{phase:'tool',elapsedMs:21}];
  state.suggest=suggest;
  const first=await streamReply(high,input,signal,trace,'',tools);
  state.suggest=undefined;
  state.progress=[{phase:'response',elapsedMs:12},{phase:'text',firstMs:25,lastMs:55,chunks:4}];
  await streamReply(high,[...input,{role:'assistant',content:null,tool_calls:first.toolCalls},
    {role:'tool',content:'灯',tool_call_id:suggest.id}],signal,{...trace,step:1},'',tools);
  assert.deepEqual(state.requests.map(r=>r.reasoningEffort),['high','high']);
  assert.equal(state.requests[0].turnId,state.requests[1].turnId);
  const usage=log.filter(e=>e.type==='context-usage'&&e.usage.status==='complete').map(e=>e.usage);
  assert.equal(usage[0].stream.toolMs,21);
  assert.equal(usage[1].stream.responseMs,12);
  assert.equal(usage[1].stream.textChunks,1);
  assert.deepEqual(usage[1].stream.upstream,{firstMs:25,lastMs:55,chunks:4});
  assert.ok(usage[1].stream.firstReasoningMs>=0);
  assert.doesNotMatch(JSON.stringify(usage),/灯塔|一盏灯/);
});

test('sending uses the selected tier and the same wallet snapshot for all tool steps without a review',async()=>{
  const {session,chat,state,signal,send} = site();
  assert.deepEqual(await chat.list(),[tier]);
  const terms = chatTerms([{tulai:tier}],tier.id);
  await assert.rejects(chat.prepare(tier.id,{writer:{profileId:'tier-4'}},terms,send,signal),/重新选择/);
  const provider = (await chat.prepare(tier.id,{},terms,send,signal)).get(tier.id);
  assert.equal(state.count,0);
  assert.deepEqual(state.events,[]);
  const log = [];
  const trace={member:'director',step:1,emit:e=>log.push(e),idleSeconds:15,id:'abc'};
  state.suggest = suggest;
  const result=await streamReply(provider,input,signal,trace,'',tools);
  assert.equal(result.toolCalls[0].function.arguments,'{}');
  assert.equal(Object.hasOwn(state.requests[0].tools[0].parameters,'required'),false);
  state.suggest = null;
  session.identity.available = 488;
  await streamReply(provider,[...input,{role:'assistant',content:null,tool_calls:result.toolCalls},
    {role:'tool',content:'灯',tool_call_id:suggest.id}],signal,trace,'',tools);
  assert.equal(state.requests[1].turnId,state.requests[0].turnId);
  assert.equal(state.requests[1].turnLimit,500);
  assert.ok(state.requests.every(row=>!Object.hasOwn(row,'reasoningEffort')));
  assert.notEqual(state.requests[0].requestKey,state.requests[1].requestKey);
  assert.equal(log.find(e=>e.type==='text-delta').delta,'一盏灯');
  const usage=log.filter(e=>e.type==='context-usage').map(e=>e.usage);
  assert.deepEqual(usage.map(e=>e.status),['streaming','complete','streaming','complete']);
  assert.equal(usage[0].requestKey,usage[1].requestKey);
  assert.notEqual(usage[0].requestKey,usage[2].requestKey);
  assert.ok(usage.every(row=>!Object.hasOwn(row,'tulai')));
  assert.equal(state.events.at(-1).charged,12);
  assert.ok(!log.some(e=>e.type==='model-request'));
  const report=await chat.receipts();
  assert.equal(report.items.length,1);
  assert.equal(report.sharedUnits,100);
  assert.equal(report.available,488);
  assert.doesNotMatch(JSON.stringify(report),/private/);
  session.lifetime.abort();
  await assert.rejects(provider.invokeTulai(input,tools,signal,()=>{}));
  assert.equal(state.count,2);
});

test('hosted reasoning is separate, closes on text or tools and resumes without duplication',async()=>{
  for(const member of ['director','writer']){
    const {chat,signal,send,state}=site();
    const terms=chatTerms([{tulai:tier}],tier.id);
    const provider=(await chat.prepare(tier.id,{},terms,send,signal)).get(tier.id);
    const events=[];
    const trace={member,step:1,emit:e=>events.push(e),idleSeconds:15,id:'test'};
    state.thinking=true;
    state.partial=true;
    const answer=await streamReply(provider,input,signal,trace,'',tools);
    assert.equal(answer.content,'一盏灯');
    assert.equal(state.confirms,1);
    const kind=member==='director'?'text-delta':'member-text';
    assert.deepEqual(events.filter(e=>e.type!=='context-usage').map(e=>[e.type,e.delta]),[
      ['reasoning-delta','查阅'],['reasoning-delta','灯塔记录'],['reasoning-end',undefined],[kind,'一'],[kind,'盏灯'],
    ]);
    state.suggest=suggest;
    state.partial=false;
    events.length=0;
    const suggestion=await streamReply(provider,input,signal,trace,'',tools);
    assert.equal(suggestion.toolCalls[0].function.name,'read_note');
    assert.equal(events.filter(e=>e.type==='reasoning-end').length,1);
    assert.doesNotMatch(JSON.stringify([state.requests,answer,suggestion]),/查阅|灯塔记录/);
  }
});

test('hosted routes separate static tools and tier lists from private receipts and operations',()=>{
  for (const path of ['/tools','/config']) {
    assert.equal(tulaiRoute('GET',path),'catalog');
    assert.equal(tulaiRoute('PUT',path),undefined);
  }
  for (const name of ['stage-check','workspace-receipt','manuscript-save']) {
    assert.equal(tulaiRoute('POST','/'+name+'/'+randomUUID()),'verified');
  }
  assert.equal(tulaiRoute('GET','/receipts'),'verified');
  assert.equal(tulaiRoute('POST','/review/'+randomUUID()),undefined);
  assert.equal(tulaiRoute('POST','/models'),undefined);
  assert.equal(tulaiRoute('POST','/run/extra'),undefined);
});

test('a crew shares the account snapshot across selected tiers, regardless of role order or repeated assignments',async()=>{
  const {chat,session,state,send,signal}=site();
  const other={...tier,id:'tier-7'};
  const last={...tier,id:'tier-8'};
  const list=session.client.tasks;
  session.client.tasks=async request=>{
    if(request.action!=='services')return list(request);
    return {productId:'lucid',items:[tier,other,last].map(data=>({kind:'chat',available:true,...data}))};
  };
  const roles={writer:{profileId:other.id},editor:{profileId:last.id},director:{profileId:'unselected'}};
  const terms=chatTerms([last,tier,other].map(tulai=>({tulai})),tier.id,
    {editor:roles.editor,writer:roles.writer,art_director:roles.writer});
  assert.deepEqual(terms.map(item=>item.id),[tier.id,other.id,last.id]);
  const providers=await chat.prepare(tier.id,roles,terms,send,signal);
  await providers.get(tier.id).invokeTulai(input,tools,signal,()=>{});
  await providers.get(other.id).invokeTulai(input,tools,signal,()=>{});
  assert.equal(state.requests[0].turnId,state.requests[1].turnId);
  assert.equal(state.requests[0].turnLimit,state.requests[1].turnLimit);
  assert.notEqual(state.requests[0].serviceId,state.requests[1].serviceId);
  assert.equal(state.events.filter(row=>row.type==='tulai-receipt'&&row.status==='delivered').length,2);
});

test('missing, stale and cross-tier terms stop before a quote, even if a queued message is replayed',async()=>{
  const {chat,state,send,signal}=site();
  for (const mismatch of [undefined,[],[{...tierTerms(tier),id:'tier-4'}],
    [{...tierTerms(tier),rate:{...tier.rate,units:31}}],[{...tierTerms(tier),deliveryVersion:5}],
    [{...tierTerms(tier),tier:'专业'}],[{...tierTerms(tier),available:10_000}]]) {
    await assert.rejects(chat.prepare(tier.id,{},mismatch,send,signal),/变化/);
  }
  assert.equal(state.count,0);
  assert.deepEqual(state.events,[]);
});

test('low funds pause once without an order, and a user retry reads the replenished balance',async()=>{
  const {session,chat,state,send,signal}=site();
  const prepare=()=>chat.prepare(tier.id,undefined,[tierTerms(tier)],send,signal);
  session.identity.available=0;
  await assert.rejects(prepare(),CreditPause);
  assert.deepEqual(state.events,[{type:'tulai-paused',reason:'credits',tierId:tier.id}]);
  assert.equal(state.count,0);
  session.identity.available=100;
  await (await prepare()).get(tier.id).invokeTulai(input,undefined,signal,()=>{});
  assert.equal(state.requests[0].turnLimit,100);
  session.identity.available=maxTurnUnits+10;
  await (await prepare()).get(tier.id).invokeTulai(input,undefined,signal,()=>{});
  assert.equal(state.requests[1].turnLimit,maxTurnUnits);
  session.lifetime.abort();
  await assert.rejects(prepare(),{name:'AbortError'});
  assert.equal(state.confirms,2);
});

test('a changed wallet between steps stops the agent instead of requesting another turn',async()=>{
  for (const failure of ['CREDITS_LOW','TURN_LIMIT_EXCEEDED','remaining','concurrent']) {
    const {session,state,run}=site();
    const quote=session.client.quoteChat;
    session.client.quoteChat=async request=>{
      const row=await quote(request);
      if(failure==='remaining') return {...row,turn:{...state.row.turn,remaining:3}};
      if(failure==='concurrent') return {...row,available:0};
      throw Error(failure);
    };
    await assert.rejects(run(),CreditPause);
    assert.equal(state.count,1);
    assert.equal(state.confirms,0);
    assert.deepEqual(state.events,[{type:'tulai-paused',reason:'credits',tierId:tier.id}]);
  }
});

test('loss of funds at confirmation pauses without retrying the charge or streaming',async()=>{
  const {session,state,run}=site();
  session.client.confirmChat=async()=>{state.confirms++;throw Error('CREDITS_LOW');};
  await assert.rejects(run(),CreditPause);
  assert.deepEqual(state.events.map(event=>event.type),['tulai-paused']);
  assert.equal(state.count,1);
  assert.equal(state.confirms,1);
  assert.deepEqual(state.status,[]);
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

test('one remaining tenth keeps the chosen effort and completes the response, an empty wallet waits for user action', async () => {
  const {session,state,chat,signal,send}=site(['high']);
  session.identity.available=1;
  const provider=(await chat.prepare(tier.id,undefined,[tierTerms(tier)],send,signal)).get(tier.id);
  const seen=[];
  const delivered=await provider.invokeTulai(input,tools,signal,s=>seen.push(s),undefined,'high');
  assert.deepEqual(seen,['一盏灯']);
  assert.equal(delivered.charged,1);
  assert.equal(state.requests[0].turnLimit,1);
  assert.equal(state.requests[0].reservation,'balance-v1');
  assert.equal(state.requests[0].reasoningEffort,'high');
  assert.equal(state.requests[0].maxOutput,undefined);
  session.identity.available=0;
  await assert.rejects(chat.prepare(tier.id,undefined,[tierTerms(tier)],send,signal),CreditPause);
  assert.equal(state.confirms,1);
});

test('waiting reads balances only, stops on logout, and never converts a stale or unconfirmed charge into a second submission', async () => {
  for (const step of ['quote','confirm']) {
    const {session,state,run}=site();
    const method = step === 'quote' ? 'quoteChat' : 'confirmChat';
    const submit = session.client[method];
    let attempts=0;
    session.client[method]=async args=>{
      if (!attempts++) throw Object.assign(Error(step === 'quote' ? 'CREDITS_PENDING' : 'RESERVATION_CHANGED'),{status:409});
      return submit(args);
    };
    await run();
    assert.equal(state.confirms,1);
    assert.equal(state.actions.filter(a=>a==='balance').length,1);
    assert.deepEqual(state.events.map(e=>e.status),['pending','delivered']);
    if(step==='confirm')assert.notEqual(state.requests[0].requestKey,state.requests[1].requestKey);
  }
  const {session,state,run}=site();
  session.identity.available=0;
  state.balance={pendingChat:true,held:100};
  session.client.quoteChat=async()=>{throw Object.assign(Error('CREDITS_PENDING'),{status:409})};
  const blocked=run();
  setTimeout(()=>session.lifetime.abort(),20);
  await assert.rejects(blocked,{name:'AbortError'});
  assert.equal(state.confirms,0);
  assert.deepEqual(state.actions,['balance']);
  assert.deepEqual(state.events,[]);
});

test('a receipt must keep the accepted reservation and a changed quote cannot invent a discount',async()=>{
  for (const change of ['units','receipt','marker','charge']) {
    const {session,state,run}=site();
    if(change==='units')state.override={units:1};
    if(change==='marker')state.override={reservation:undefined};
    if(change==='receipt'||change==='charge'){
      const stream=session.client.streamChat;
      session.client.streamChat=async args=>({...await stream(args),...(change==='receipt'?{units:80}:{charged:101})});
    }
    await assert.rejects(run(),/变化/);
    assert.equal(state.confirms,change==='receipt'||change==='charge'?1:0);
    assert.ok(!state.events.some(e=>e.status==='delivered'));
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

test('split tariffs keep full precision and recheck even a changed cached rate before confirmation', async () => {
  const rate = { mode:'tokens', minimum:1, cap:100, expectedInput:900, expectedOutput:100,
    bands:[{above:'0', rates:{input:'250', output:'1200', cached:'0.00000123'}},
      {above:'10000', rates:{input:'1000', output:'2000', cached:'500'}}] };
  const {chat, state, signal, send} = site(undefined, rate);
  const [selected] = await chat.list();
  assert.deepEqual(selected.rate, rate);
  assert.equal(rateText(selected.rate), '输入 0.25 · 输出 1.2 积分 / 千 Token · 分档');
  assert.deepEqual(tokenPriceRows(selected.rate), [
    {label:'基础价', prices:['输入 0.25','输出 1.2','缓存读取 0.00000000123']},
    {label:'输入超过 10,000 Token', prices:['输入 1','输出 2','缓存读取 0.5']},
  ]);
  const terms = chatTerms([{tulai:selected}], selected.id);
  const provider = (await chat.prepare(selected.id, {}, terms, send, signal)).get(selected.id);
  await provider.invokeTulai(input, tools, signal, () => {});
  assert.equal(state.confirms,1);
  const changed = structuredClone(rate);
  changed.bands[1].rates.cached = '600';
  await assert.rejects(chat.prepare(selected.id,{},[{...terms[0],rate:changed}],send,signal), /变化/);
  state.override = { rate:changed };
  await assert.rejects(provider.invokeTulai(input,tools,signal,()=>{}), /变化/);
  assert.equal(state.confirms,1);
});

test('图来对话只提议同一目录中开放的单项能力，模型看不到渠道、价格或档位 ID', async () => {
  const { session, chat, signal, send, state } = site();
  const item = { id:'tier-8',available:true,rate:{mode:'fixed',units:3},deliveryVersion:1,tier:'sample',spec:'test' };
  const tasks = session.client.tasks;
  session.client.tasks = async request => {
    const response = await tasks(request);
    if (request.action === 'services') response.items.push(
      {...item,kind:'video'},{...item,kind:'speech',available:false},{...item,kind:'portrait',panels:3},
      {...item,kind:'portrait',editing:true},{...item,kind:'portrait',editing:true,batch:true},
      {...item,kind:'sound',rate:{mode:'meter',units:3,unit:'百字'}});
    return response;
  };
  const provider = (await chat.prepare(tier.id,{},chatTerms([{tulai:tier}],tier.id),send,signal)).get(tier.id);
  assert.deepEqual(provider.tulaiMedia,['video','edit']);
  assert.deepEqual(state.actions,['services']);
});
