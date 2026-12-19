import assert from 'node:assert/strict';
import { test } from 'node:test';
import { access } from 'node:fs/promises';
import { initialPhone, reducePhone, hero, grid, photos, backgrounds, wallpaper, songs, avatars } from '../src/stages/iphone/phone.ts';

test('iPhone notification opens the correct conversation, keeps drafts and clears only its unread status', () => {
  const name = '阿泽';
  const draft = reducePhone(initialPhone, {type:'draft', name, value:'晚点到'});
  const locked = reducePhone(draft, {type:'lock'});
  const next = reducePhone(locked, {type:'receive', name, time:'09:44', message:{text:'到哪里了？'}});
  assert.equal(next.banner, null);
  assert.equal(next.threads[0].unread, true);
  const reading = reducePhone(next, {type:'thread', name});
  assert.equal(reading.locked, false);
  assert.equal(reading.app, 'messages');
  assert.equal(reading.thread, name);
  assert.equal(reading.drafts[name], '晚点到');
  assert.deepEqual(reading.threads.filter(t=>t.unread).map(t=>t.name), [hero]);
  const sent = reducePhone(reading, {type:'send', name, time:'09:45',message:{text:reading.drafts[name]}});
  assert.equal(sent.drafts[name], '');
  assert.equal(sent.threads[0].messages.at(-1).mine, true);
  assert.equal(sent.banner, null);
  assert.equal(initialPhone.threads[0].name, hero);
});

test('iPhone call starts its clock on answer, survives a switch to Photos, logs missed calls', () => {
  const ring = reducePhone(initialPhone, {type:'call', name:hero, incoming:true, now:1000});
  assert.equal(ring.call.expanded, false);
  const answered = reducePhone(ring, {type:'answer', now:6000});
  const mini = reducePhone(answered, {type:'minimize'});
  const gallery = reducePhone(mini, {type:'open',app:'photos'});
  assert.equal(gallery.call.start, 6000);
  assert.equal(gallery.call.phase, 'active');
  const ended = reducePhone(gallery, {type:'hangup',time:'10:00'});
  assert.equal(ended.app,'photos');
  assert.equal(ended.call,null);
  assert.equal(ended.calls[0].missed,false);
  assert.equal(reducePhone(ring, {type:'hangup', time:'09:59'}).calls[0].missed,true);
});

test('iPhone assets are available locally without fetching web resources at runtime', async () => {
  const media = [...photos, ...Object.values(avatars), ...Object.keys(backgrounds).map(wallpaper), ...songs.flatMap(s => [s.src,s.art])];
  const icons = grid.filter(k => k !== 'clock' && k !== 'calendar').map(k =>
    '/iphone/icons/' + k + (['appstore','facetime'].includes(k) ? '.svg' : '.png'));
  for (const asset of [...media, ...icons]) await access(new URL('../public'+asset, import.meta.url));
});

test('iPhone pinyin supports manual composition, partial selection and scripted text', async () => {
  const { choices, typingFrames } = await import('../src/stages/iphone/typing.ts');
  assert.deepEqual(choices('nihao')[0],{text:'你好',used:5});
  assert.deepEqual(choices('nihaowo')[0],{text:'你好',used:5});
  assert.equal(choices('xiacheng')[0].text,'夏澄');
  const line = '我到了，今天 17:30 见！🌊';
  const plan = typingFrames(line);
  assert.equal(plan.at(-1).text,line);
  assert.equal(plan.at(-1).code,'');
  assert.ok(plan.some(f => f.candidates.includes('今天')));
  assert.ok(plan.every(f => f.hold>0 && f.key));
  assert.deepEqual(typingFrames(line),plan);
});

test('iPhone chat drafts, unread counts, shares and lock notifications stay in their own app', () => {
  const name='夏澄';
  const qq=reducePhone(initialPhone,{type:'compose',app:'qq',name,draft:'留在 QQ'});
  const start=reducePhone(qq,{type:'chat',app:'wechat',name});
  const sent=reducePhone(start,{type:'chatSend',app:'wechat',name,time:'09:41',now:200,message:{text:'',video:{from:'douyin',index:1}}});
  const locked=reducePhone(sent,{type:'lock'});
  const updated=reducePhone(locked,{type:'chatReply',name,app:'wechat',time:'09:42'});
  assert.equal(updated.banner,null);
  assert.equal(updated.inboxes.wechat.chats[0].unread,1);
  assert.ok(updated.inboxes.wechat.chats[0].notified);
  assert.deepEqual(updated.inboxes.wechat.chats[0].messages.at(-2).video,{from:'douyin',index:1});
  assert.equal(updated.inboxes.qq.chats.find(c=>c.name===name).draft,'留在 QQ');
  assert.equal(updated.threads,initialPhone.threads);
  assert.equal(reducePhone(updated,{type:'chatReply',name,app:'wechat',time:'09:42'}),updated);
  const opened=reducePhone(updated,{type:'chat',app:'wechat',name});
  assert.equal(opened.inboxes.wechat.chats[0].unread,0);
  assert.equal(opened.locked,false);
  assert.equal(opened.app,'wechat');
});

test('iPhone feed media are locally available and reactions are isolated by app', async () => {
  const {clipFile,clips}=await import('../src/stages/iphone/social.ts');
  for (const clip of clips) {
    for (const path of [clip.avatar,clipFile(clip.id),clipFile(clip.id,'mp4')]) {
      await access(new URL('../public'+path,import.meta.url));
    }
  }
  const next=reducePhone(initialPhone,{type:'feed',app:'bilibili',value:{index:0,reactions:{0:{bullets:['来了！']}}}});
  assert.deepEqual(next.feeds.bilibili.reactions[0].bullets,['来了！']);
  assert.deepEqual(next.feeds.douyin.reactions,{});
});

test('muted chats receive replies without a badge, banner or lock screen alert', async () => {
  const {unreadCount}=await import('../src/stages/iphone/social.ts');
  const name='夏澄',app='qq';
  const mute=reducePhone(initialPhone,{type:'contact',name,app,value:{muted:true,pinned:true}});
  const send=reducePhone(mute,{type:'chatSend',app,name,message:{text:'收到'},now:0,time:'09:41'});
  const received=reducePhone(send,{type:'chatReply',app,name,time:'09:42'});
  assert.equal(received.banner,null);
  assert.equal(received.inboxes.qq.chats[0].notified,false);
  assert.equal(received.inboxes.qq.chats[0].unread,1);
  assert.equal(received.inboxes.qq.chats[0].pinned,true);
  assert.equal(unreadCount(received.inboxes.qq),unreadCount(send.inboxes.qq));
  assert.equal(received.inboxes.wechat,initialPhone.inboxes.wechat);
});
