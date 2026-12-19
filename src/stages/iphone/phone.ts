import { makeInbox, reply, type ChatMessage, type Feed, type Inbox, type Messenger, type Post, type VideoApp } from './social.ts';

export const apps = {
  facetime: 'FaceTime 通话', calendar: '日历', photos: '照片', camera: '相机',
  mail: '邮件', notes: '备忘录', reminders: '提醒事项', clock: '时钟',
  books: '图书', tv: '视频', podcasts: '播客', appstore: 'App Store',
  maps: '地图', health: '健康', wallet: '钱包', settings: '设置',
  douyin: '抖音', bilibili: '哔哩哔哩', qq: 'QQ', wechat: '微信',
  weather: '天气', calculator: '计算器', contacts: '通讯录', files: '文件',
  findmy: '查找', house: '家庭', memos: '语音备忘录',
  phone: '电话', safari: 'Safari', messages: '信息', music: '音乐',
};
export type App = keyof typeof apps;
export const grid = Object.keys(apps) as App[];
export const dock = grid.slice(-4);
export const backgrounds = { pink: '粉色', night: '深色', azure: '天蓝色', ultramarine: '群青色' };
export const wallpaper = (id: keyof typeof backgrounds) => '/iphone/wallpapers/' + id + '.jpg';
const pier = '/stories/autumn-camera-2010/assets/';
const summer = '/galgame/last-train/';
export const photos = [
  pier + 'zhanqiao_dusk.jpg', summer + 'station.webp', summer + 'rain-road.jpg',
  summer + 'rooftop.jpg', summer + 'classroom.webp', summer + 'hallway-sunset.jpg',
  summer + 'platform.webp', '/wallpapers/win7-nature.webp', '/wallpapers/win7-landscape.webp',
];
export const songs = [
  { title: '夏末晴空', artist: '放学后的钢琴曲', src: summer + 'piano.mp3', art: photos[4] },
  { title: '骑车去看日落吧', artist: '天台乐队', src: summer + 'bgm-sunset.mp3', art: photos[3] },
  { title: '晚风', artist: '天台乐队', src: summer + 'bgm-upbeat.mp3', art: photos[1] },
  { title: '第 01 期 · 青岛的海浪', artist: '城市声音采集计划', src: pier + 'pier-surf.mp3', art: photos[0] },
  { title: '雨夜', artist: '环境录音', src: summer + 'rain.mp3', art: photos[2] },
];
export const hero = '夏澄';
export const avatars: Record<string, string> = {
  [hero]: pier + 'avatar_zhixia.jpg', 阿泽: pier + 'avatar_aze.jpg', 小江: photos[1], 妈妈: photos[7],
};
export const pad = (n: number) => String(n).padStart(2, '0');
export const hm = (date: Date) => pad(date.getHours()) + ':' + pad(date.getMinutes());
export const weekdays = '日一二三四五六';
export const duration = (s: number) => pad(Math.floor(s / 60)) + ':' + pad(s % 60);
export type Message = { text: string; mine?: boolean; picture?: string };
type Thread = { name: string; time: string; unread?: boolean; messages: Message[] };
const conversations: Thread[] = [
  { name: hero, time: '09:41', unread: true, messages: [
    { text: '你还留着高中那部相机吗？' }, { text: '留着呢。就是有张卡读不出来了。', mine: true },
    { text: '上周拿去修，竟然修好了。', mine: true }, { text: '拍的什么呀' },
    { text: '海边，散步的人，还有一只抢面包的海鸥。', mine: true },
    { text: '就这些？' }, { text: '再往后翻一张。' }, { text: '最后一张照片，你看了吗？' },
  ] },
  { name: '妈妈', time: '08:13', messages: [{ text: '钥匙放在门口鞋柜上了' }, { text: '早饭在锅里，记得热一下。' }] },
  { name: '阿泽', time: '昨天', messages: [{ text: '周五有空吗？' }, { text: '给你留了靠窗的位置。' }] },
  { name: '小江', time: '昨天', messages: [{ text: '出站往左走，我在老地方。' }] },
  { name: '中国移动', time: '周日', messages: [{ text: '【话费提醒】您的套餐剩余流量充足。' }] },
  { name: '菜鸟驿站', time: '周六', messages: [{ text: '您的包裹已到店，请凭取件码 3-2-0917 取件。' }] },
  { name: '班长', time: '周五', messages: [{ text: '十周年聚会的照片发到班群啦。' }] },
  { name: '王老师', time: '周三', messages: [{ text: '老教学楼还在。常回来看看。' }] },
];
export const contacts = conversations.map(t => t.name);
type Panel = 'search' | 'control' | 'switcher' | 'notifications' | null;
type Call = { name: string; phase: 'incoming' | 'dialing' | 'active'; start: number; expanded: boolean; muted: boolean; speaker: boolean };
type Preference = 'airplane' | 'wifi' | 'bluetooth' | 'cellular' | 'dark' | 'flash' | 'silent' | 'battery' | 'focus';
export type Settings = Record<Preference, boolean> & {
  wall: keyof typeof backgrounds; brightness: number; volume: number;
};
export interface Phone {
  app: App | null;
  recent: App[];
  page: number;
  locked: boolean;
  panel: Panel;
  prefs: Settings;
  thread: string | null;
  threads: Thread[];
  drafts: Record<string, string>;
  banner: { app: Messenger | 'messages'; name:string } | null;
  inboxes: Record<Messenger,Inbox>;
  feeds: Record<VideoApp,Feed>;
  call: Call | null;
  calls: { name: string; time: string; missed?: boolean }[];
  gallery: string[];
  photo: string | null;
  favorites: string[];
  notes: string[];
  reminders: { text: string; done: boolean }[];
  song: number;
  source: 'music' | 'podcasts' | 'memos';
  playing: boolean;
  alarm: number | null;
}
export const initialPhone: Phone = {
  app: null, recent: [], page: 0, locked: false, panel: null,
  prefs: { wall: 'pink', wifi: true, cellular: true, bluetooth: true, dark: false, flash: false, airplane: false,
    silent: false, focus: false, battery: false, volume: .35, brightness: 1 },
  thread: null, threads: conversations, drafts: {}, banner: null, call: null,
  inboxes: { wechat:makeInbox('wechat'), qq:makeInbox('qq') },
  feeds: { douyin:{index:0,reactions:{}}, bilibili:{index:-1,reactions:{}} },
  calls: [{ name: '阿泽', time: '昨天' }, { name: '小江', time: '周日', missed: true }],
  gallery: photos, photo: null, favorites: [],
  notes: ['青岛\n\n6 月 10 日  17:30\n栈桥，老地方。\n\n带相机。上次忘了买电池。', '打包清单\n充电线，读卡器，两卷胶片。'],
  reminders: [{ text: '去修理店拿相机', done: true }, { text: '给夏澄回电话', done: false }],
  song: 0, source: 'music', playing: false, alarm: null,
};
type Action =
  | { type: 'open'; app: App }
  | { type:'inbox'; app:Messenger; value:Partial<Pick<Inbox,'status'|'saved'|'quiet'>> }
  | { type:'contact'; app:Messenger; name:string; value:Partial<Pick<Inbox['chats'][number],'muted'|'pinned'|'starred'>> }
  | { type:'chat'; app:Messenger; name:string|null }
  | { type:'compose'; app:Messenger; name:string; draft:string }
  | { type:'chatSend'; app:Messenger; name:string; message:ChatMessage; now:number; time:string }
  | { type:'chatReply'; app:Messenger; name:string; time:string }
  | { type:'posts'; app:Messenger; posts:Post[] }
  | { type:'feed'; app:VideoApp; value:Partial<Feed> }
  | { type: 'home' | 'lock' | 'unlock' | 'minimize' | 'expand' | 'mute' | 'speaker' }
  | { type: 'setting'; key: Preference }
  | { type: 'prefs'; value: Partial<Settings> }
  | { type: 'patch'; value: Partial<Pick<Phone, 'panel' | 'page' | 'recent' | 'banner' | 'photo' | 'favorites' | 'notes' | 'reminders' | 'song' | 'source' | 'playing' | 'alarm'>> }
  | { type: 'thread'; name: string | null }
  | { type: 'read'; names: string[] }
  | { type: 'draft'; name: string; value: string }
  | { type: 'send' | 'receive'; name: string; message: Message; time: string }
  | { type: 'call'; name: string; incoming?: boolean; now: number }
  | { type: 'answer'; now: number }
  | { type: 'hangup'; time: string }
  | { type: 'capture'; src: string };

function open(s: Phone, app: App): Phone {
  return { ...s, app, locked: false, panel: null, banner: null, recent: [app, ...s.recent.filter(id => id !== app)] };
}
function updateInbox(s:Phone, app:Messenger, patch:Partial<Inbox>):Phone {
  return { ...s, inboxes:{ ...s.inboxes, [app]:{ ...s.inboxes[app], ...patch } } };
}
export function reducePhone(s: Phone, a: Action): Phone {
  switch (a.type) {
    case 'feed': return { ...s, feeds:{ ...s.feeds, [a.app]:{...s.feeds[a.app],...a.value} } };
    case 'inbox': return updateInbox(s,a.app,a.value);
    case 'contact': return updateInbox(s,a.app,{
      chats:s.inboxes[a.app].chats.map(c=>c.name===a.name ? {...c,...a.value,notified:a.value.muted?false:c.notified} : c),
    });
    case 'posts': return updateInbox(s,a.app,{posts:a.posts});
    case 'chat': {
      const chats = s.inboxes[a.app].chats.map(c => c.name === a.name ? {...c, unread:0, notified:false} : c);
      return updateInbox(open(s,a.app),a.app,{current:a.name,chats});
    }
    case 'compose': return updateInbox(s,a.app,{
      chats:s.inboxes[a.app].chats.map(c=>c.name===a.name ? {...c,draft:a.draft} : c),
    });
    case 'chatSend': case 'chatReply': {
      const {app,name,time} = a;
      const {chats,current} = s.inboxes[app];
      const c = chats.find(item => item.name===name);
      if (!c || (a.type==='chatReply' && !c.due)) return s;
      const mine = a.type==='chatSend';
      const visible = !s.locked && !s.panel && !s.call?.expanded && s.app===app && current===name;
      const message = mine ? {...a.message,mine:true} : reply(c);
      const next = { ...c, time, messages:[...c.messages,message], unread:mine || visible ? 0 : c.unread+1,
        notified:!mine && !visible && !c.muted && !s.inboxes[app].quiet, due:mine ? a.now+2700 : undefined, draft:mine ? '' : c.draft };
      const updated = updateInbox(s,app,{chats:[next,...chats.filter(item=>item!==c)]});
      return next.notified && !s.locked && !s.prefs.focus ? {...updated,banner:{app,name}} : updated;
    }
    case 'open': return open(s, a.app);
    case 'home': return { ...s, locked: false, panel: null, app: null, banner: null, page: s.app ? s.page : 0 };
    case 'lock': return { ...s, locked: true, panel: null, banner: null };
    case 'unlock': {
      const next = { ...s, locked: false, panel: null };
      return s.app === 'messages' && s.thread ? reducePhone(next, { type: 'read', names: [s.thread] }) : next;
    }
    case 'setting': {
      const prefs = { ...s.prefs, [a.key]: !s.prefs[a.key] };
      if (a.key === 'airplane') {
        prefs.wifi = !prefs.airplane;
        prefs.cellular = !prefs.airplane;
      }
      if (a.key === 'cellular' && prefs.cellular) prefs.airplane = false;
      return { ...s, prefs };
    }
    case 'prefs': return { ...s, prefs: { ...s.prefs, ...a.value } };
    case 'patch': return { ...s, ...a.value };
    case 'read': return { ...s, threads: s.threads.map(t => a.names.includes(t.name) ? { ...t, unread: false } : t) };
    case 'thread': {
      const next = open(s, 'messages');
      const threads = next.threads.map(t => t.name === a.name ? { ...t, unread: false } : t);
      if (a.name && !threads.some(t => t.name === a.name)) threads.unshift({ name: a.name, time: '', messages: [] });
      return { ...next, threads, thread: a.name };
    }
    case 'draft': return { ...s, drafts: { ...s.drafts, [a.name]: a.value } };
    case 'send': case 'receive': {
      const mine = a.type === 'send';
      const old = s.threads.find(t => t.name === a.name);
      const visible = !s.locked && !s.call?.expanded && !s.panel && s.app === 'messages' && s.thread === a.name;
      const thread = { name: a.name, time: a.time, unread: !mine && !visible,
        messages: [...(old?.messages ?? []), { ...a.message, mine }] };
      return { ...s, threads: [thread, ...s.threads.filter(t => t.name !== a.name)],
        drafts: mine ? { ...s.drafts, [a.name]: '' } : s.drafts,
        banner: !visible && !mine && !s.locked && !s.prefs.focus ? {app:'messages',name:a.name} : null };
    }
    case 'call':
      if (s.call || !a.name) return s;
      return { ...s, playing: false, panel: null, banner: null, call: {
        name: a.name, phase: a.incoming ? 'incoming' : 'dialing', start: a.now,
        expanded: !a.incoming || s.locked, speaker: false, muted: false,
      } };
    case 'answer': return s.call ? { ...s, call: { ...s.call, phase: 'active', expanded: true, start: a.now } } : s;
    case 'expand': case 'minimize': case 'mute': case 'speaker': {
      const c = s.call;
      if (!c) return s;
      if (a.type === 'mute') return { ...s, call: { ...c, muted: !c.muted } };
      if (a.type === 'speaker') return { ...s, call: { ...c, speaker: !c.speaker } };
      return { ...s, call: { ...c, expanded: a.type === 'expand' } };
    }
    case 'hangup': return s.call ? { ...s, call: null,
      calls: [{ name: s.call.name, time: a.time, missed: s.call.phase === 'incoming' }, ...s.calls] } : s;
    case 'capture': return { ...s, gallery: [a.src + '#capture-' + s.gallery.length, ...s.gallery] };
  }
}

export type Device = { state: Phone; dispatch: (action: Action) => void; date: Date; now: number; player: React.RefObject<HTMLAudioElement | null>; preview?:boolean; tools?:HTMLElement|null };
