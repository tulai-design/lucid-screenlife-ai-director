export type Messenger = 'wechat' | 'qq';
export type VideoApp = 'douyin' | 'bilibili';
export type Link = { from: VideoApp; index: number };
export type ChatMessage = { text: string; mine?: boolean; picture?: string; video?: Link; sender?: string };
export type Chat = {
  name: string; avatar: string; messages: ChatMessage[]; time: string; unread: number;
  group?: boolean; pinned?: boolean; muted?: boolean; starred?: boolean; draft?: string; due?: number; notified?: boolean;
};
export type Post = { author: string; text: string; picture?: string; time: string; liked?:boolean; replies: string[] };
export type Inbox = { current: string | null; chats: Chat[]; posts: Post[]; status?: string; saved?: ChatMessage[]; quiet?: boolean };
export type Reaction = {
  liked?: boolean; saved?: boolean; coin?: boolean; following?: boolean;
  comments?: string[]; votes?:string[]; bullets?: string[];
};
export type DirectMessage = { text:string; mine?:boolean };
export type Publication = { text:string; picture:string };
export type Feed = {
  history?: number[];
  later?: number[];
  inbox?: Record<number,DirectMessage[]>;
  published?: Publication[];
  index: number; reactions: Record<number,Reaction> };
export const clipFile = (id: number, ext = 'jpg') => '/iphone/clips/' + id + '.' + ext;
const sunset = clipFile(4119), cat = clipFile(22732), train = clipFile(3024), fire = clipFile(4157);
const pier = '/stories/autumn-camera-2010/assets/';
export const selfPhoto = pier + 'portrait-chenmo.webp';
const xia = pier + 'avatar_zhixia.jpg', aze = pier + 'avatar_aze.jpg';
const school = '/galgame/last-train/classroom.webp';

export const clips = [
  { id:4119, title:'在海边等一场日落，原来只需要九秒', author:'夏澄的相册', avatar:xia, plays:'32.6万', likes:28704, time:9, tag:'日落', sound:3, remark:'我也在等最后那束光。' },
  { id:22732, title:'谁把橘子种在了草地里？', author:'一颗小橘', avatar:cat, plays:'126.8万', likes:120963, time:9, tag:'猫咪日常', sound:0, remark:'它看过来的时候我心都化了！' },
  { id:4157, title:'海边的烟花，是夏天写给我们的信', author:'阿泽不加糖', avatar:aze, plays:'8.2万', likes:6280, time:12, tag:'夏日烟花', sound:1, remark:'上次看烟花，还是高中毕业那天。' },
  { id:3024, title:'把手机贴在车窗上，收获了一幅流动的画', author:'小江去旅行', avatar:train, plays:'17.1万', likes:19021, time:11, tag:'火车旅行', sound:2, remark:'好喜欢火车经过树荫的瞬间。' },
  { id:4332, title:'雨落在城市里，霓虹就有了倒影', author:'凌晨两点半', avatar:clipFile(4332), plays:'46.9万', likes:30244, time:12, tag:'城市夜景', sound:4, remark:'戴耳机听雨声太舒服了。' },
  { id:51500, title:'从空中看海，才知道浪花的形状', author:'海边照相馆', avatar:clipFile(51500), plays:'23.5万', likes:18450, time:12, tag:'航拍', sound:3, remark:'这一抹蓝，已经存下来做壁纸了。' },
  { id:1594, title:'沿着铁轨，一直走到太阳落山', author:'晚风放映室', avatar:sunset, plays:'2.7万', likes:3063, time:12, tag:'落日列车', sound:1, remark:'像是电影的最后一个镜头。' },
  { id:1926, title:'海鸟和小船，还有等你回来的我', author:'岛上来信', avatar:clipFile(1926), plays:'6.6万', likes:5922, time:10, tag:'海边散步', sound:0, remark:'等有空了，一起去海边吧。' },
];

function chat(name:string, avatar:string, time:string, text:string, unread=0, group=false):Chat {
  return {name, avatar, time, unread, group, messages:[{text}]};
}

export function makeInbox(app: Messenger): Inbox {
  const wechat = app === 'wechat';
  const chats = wechat ? [
    { ...chat('夏澄', xia, '09:40', '', 2), messages:[
      { text:'你现在还骑车吗？' }, { text:'骑啊，不过车已经换了两辆了。', mine:true },
      { text:'那就好。' }, { text:'今天下班，老地方见。' },
      { text:'栈桥？', mine:true }, { text:'嗯，记得带上相机。' }, { text:'这次别又只拍海。' },
    ] },
    chat('一家人',cat,'08:26','妈妈：周六都回来吃饭啊',0,true),
    chat('阿泽',aze,'昨天','那张合照的原图还有吗？'),
    chat('海边照相馆',clipFile(51500),'昨天','您送修的存储卡已修复，请到店领取。',1),
    chat('小江',train,'星期日','[图片]'),
    chat('班长',school,'星期六','行，那我先去订位置。'),
    chat('小满',fire,'星期五','晚安，明天见！'),
    chat('妈妈','/wallpapers/win7-nature.webp','星期三','出门记得带把伞。'),
    chat('王老师',sunset,'5月29日','好的，到学校门口给我打电话。'),
  ] : [
    { ...chat('高三（2）班',school,'09:39','',3,true), messages:[
      {sender:'班长',text:'十周年聚会定在周五，大家都来吧！'},
      {sender:'阿泽',text:'猜猜我从旧电脑里翻到了什么？'},
      {sender:'阿泽',picture:school,text:''},
      {sender:'夏澄',text:'这不是我们以前的教室吗！'},
      {sender:'小江',text:'靠窗倒数第二排，那是我的座位。'},
      {sender:'阿泽',text:'@张宁 你还记得这张照片吗？'},
    ] },
    chat('夏澄',xia,'09:36','我刚刚又登上了以前的 QQ。',1),
    chat('阿泽',aze,'昨天','快去看班群！'),
    chat('小江',train,'昨天','已经到站啦。'),
    chat('海鸥摄影社',clipFile(1926),'星期日','南风：今天的日落太好看了',0,true),
    chat('橘子汽水','/qq2010/head/12.png','星期六','等我回去就发给你。'),
    chat('晚风','/qq2010/head/18.png','星期五','那个相册居然还在！'),
    chat('班长',sunset,'星期四','十周年聚会，你来不来？'),
    chat('老同桌','/qq2010/head/15.png','星期三','回头聊！'),
  ];
  if (wechat) chats[4].messages = [{ text:'', picture:train }];
  return { current:null, chats, posts:[
    { author:'夏澄', text:wechat ? '每次看见这样的天空，都想骑车去海边。' : '空间里最早的一条说说，居然是十年前的今天。', picture:wechat ? sunset : school, time:'18分钟前', replies:[] },
    { author:'阿泽', text:'那年夏天。', picture:fire, time:'昨天', replies:['小江：我也在！'] },
    { author:'小江', text:'回家的路上。', picture:train, time:'昨天', replies:[] },
  ] };
}

export const unreadCount = (inbox:Inbox) => inbox.chats.reduce((sum,c) => sum+(c.muted?0:c.unread),0);
export const lastText = (c: Chat) => c.messages.at(-1)?.text || (c.messages.at(-1)?.video ? '[视频]' : '[图片]');
export function reply(c:Chat):ChatMessage {
  const sender = c.group ? (c.name==='一家人' ? '妈妈' : '阿泽') : undefined;
  const last = c.messages.at(-1);
  if (last?.video) return {sender,text:'看完了，下次我们也拍一个吧！'};
  if (last?.picture) return {sender,text:'拍得真好，原图也发我一份吧。'};
  const lines = c.name==='夏澄' ? ['那就说好了，五点半见。','我先去取照片，到了给你发消息。','好，待会儿见！'] :
    ['收到啦！','等我一下，马上回来。','回头聊～'];
  const n = c.messages.filter(m => m.mine).length;
  return { sender, text:lines[Math.max(0,n-1)%lines.length] };
}
