import { QQ2010SkinInfo, QQEmoticon, QQFriend, QQGroup, QQMessage, QQUserProfile } from '../types/qq';

// Official QQ 2010 Pure Color Themes (CustomizeSkinUnit/1..8.png) + 8 Image Skins (Res/SkinMgr/Skins/)
export const QQ2010_SKINS: QQ2010SkinInfo[] = [
  // Default classic QQ 2010 pure sky-blue theme (clrFrom = 0xff1ea9e0)
  {
    id: 'color_1',
    name: '经典海蓝',
    kind: 'color',
    darkText: false,
    accent: '#1EA9E0',
    gradient: 'linear-gradient(180deg, #56CBF9 0%, #24B4EB 38%, #16AFEA 100%)',
    swatch: '/qq2010/ui/skinportal/colors/1.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_2',
    name: '薰衣草紫',
    kind: 'color',
    darkText: false,
    accent: '#7D3DA6',
    gradient: 'linear-gradient(180deg, #9C67C1 0%, #8143AB 40%, #6C2892 100%)',
    swatch: '/qq2010/ui/skinportal/colors/2.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_3',
    name: '中国红',
    kind: 'color',
    darkText: false,
    accent: '#A41D0E',
    gradient: 'linear-gradient(180deg, #BC2817 0%, #A41E0F 40%, #8C1507 100%)',
    swatch: '/qq2010/ui/skinportal/colors/3.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_4',
    name: '活力橙',
    kind: 'color',
    darkText: false,
    accent: '#BE5015',
    gradient: 'linear-gradient(180deg, #D86221 0%, #BD4F14 40%, #A23E09 100%)',
    swatch: '/qq2010/ui/skinportal/colors/4.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_5',
    name: '明媚黄',
    kind: 'color',
    darkText: true,
    accent: '#E8AE11',
    gradient: 'linear-gradient(180deg, #FFD35B 0%, #F4C031 45%, #E8AE11 100%)',
    swatch: '/qq2010/ui/skinportal/colors/5.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_6',
    name: '清新绿',
    kind: 'color',
    darkText: true,
    accent: '#88A958',
    gradient: 'linear-gradient(180deg, #B6D28D 0%, #9EBD70 45%, #88A958 100%)',
    swatch: '/qq2010/ui/skinportal/colors/6.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_7',
    name: '炫酷黑',
    kind: 'color',
    darkText: false,
    accent: '#23283F',
    gradient: 'linear-gradient(180deg, #343957 0%, #20243C 45%, #0F1225 100%)',
    swatch: '/qq2010/ui/skinportal/colors/7.png',
    headerOverlay: 'transparent',
  },
  {
    id: 'color_8',
    name: '经典灰蓝',
    kind: 'color',
    darkText: false,
    accent: '#5B859A',
    gradient: 'linear-gradient(180deg, #ABC6D4 0%, #7FA2B5 45%, #5B859A 100%)',
    swatch: '/qq2010/ui/skinportal/colors/8.png',
    headerOverlay: 'transparent',
  },
  // 8 Official Image Skins
  { id: '1.45_9', name: '蓝天白云', kind: 'image', darkText: true, accent: '#22B6E7', headerOverlay: 'transparent' },
  { id: '1.45_6', name: '飘雪', kind: 'image', darkText: false, accent: '#1F639D', headerOverlay: 'transparent' },
  { id: '1.45_4', name: '山水', kind: 'image', darkText: true, accent: '#C6B392', headerOverlay: 'transparent' },
  { id: '1.45_5', name: '花朵', kind: 'image', darkText: false, accent: '#3694C9', headerOverlay: 'transparent' },
  { id: '1.45_10', name: '浮光魅影', kind: 'image', darkText: false, accent: '#3A2348', headerOverlay: 'transparent' },
  { id: '1.45_1', name: '风车', kind: 'image', darkText: false, accent: '#E55B24', headerOverlay: 'transparent' },
  { id: '1.45_2', name: '音乐', kind: 'image', darkText: true, accent: '#E8A825', headerOverlay: 'transparent' },
  { id: '1.45_3', name: '豹纹', kind: 'image', darkText: false, accent: '#8C6239', headerOverlay: 'transparent' },
];

export const DEFAULT_USER_PROFILE: QQUserProfile = {
  qqNumber: '88482010',
  nickname: '淡定的路人甲',
  signature: '神马都是浮云，今晚记得帮我收QQ农场的菜',
  avatarId: 1, // Real classic winking QQ penguin (/qq2010/head/1.png)
  status: 'online',
  level: 35, // 2 Suns, 0 Moons, 3 Stars!
  activeDays: 1088,
  isVip: true,
  vipLevel: 4,
  qqShowOutfit: 'blue-street',
};

export const INITIAL_QQ_FRIENDS: QQFriend[] = [
  {
    id: 'f-1',
    qqNumber: '520131488',
    nickname: '哥只是个传说',
    signature: '不要迷恋哥，哥只是个传说。刚装完Win7旗舰版，真给力！',
    avatarId: 100, // Real Monkey King / classic head
    status: 'online',
    group: '我的好友',
    level: 38,
    isVip: true,
    vipLevel: 5,
    hasQZoneUpdate: true,
    personality: 'emo',
    qqShowOutfit: 'emo-prince',
    unreadCount: 0,
  },
  {
    id: 'f-2',
    qqNumber: '39481022',
    nickname: '柠檬草的味道',
    signature: '刚看完《盗梦空间》，最后陀螺到底停没停啊？顺便别偷我农场白萝卜！',
    avatarId: 20, // Real anime pink-hair girl
    status: 'online',
    group: '我的好友',
    level: 26,
    hasQZoneUpdate: true,
    personality: 'qzone',
    qqShowOutfit: 'sweet-pink',
    unreadCount: 0,
  },
  {
    id: 'f-3',
    qqNumber: '66778899',
    nickname: '网吧五连坐',
    signature: 'CF沙漠灰/DNF刷悲鸣缺1！不给力啊老湿，速度上线！',
    avatarId: 2, // Real iconic green QQ dinosaur!
    status: 'qme',
    group: '我的好友',
    level: 33,
    isVip: true,
    vipLevel: 6,
    personality: 'gamer',
    qqShowOutfit: 'cyber-gamer',
    unreadCount: 0,
  },
  {
    id: 'f-4',
    qqNumber: '20100501',
    nickname: '犀利哥的小迷弟',
    signature: '爱穿混搭风衣，也爱网吧通宵；我不是犀利哥，我是凡客。',
    avatarId: 15,
    status: 'online',
    group: '我的好友',
    level: 21,
    hasQZoneUpdate: true,
    personality: 'olympic',
    qqShowOutfit: 'olympic-2008',
    unreadCount: 0,
  },
  {
    id: 'f-5',
    qqNumber: '10242048',
    nickname: '神马都是浮云',
    signature: '360和QQ打起来了，我做了一个非常艰难的决定：卸载瑞星小狮子',
    avatarId: 10, // Real classic chef boy!
    status: 'busy',
    group: '我的好友',
    level: 42,
    personality: 'coder',
    qqShowOutfit: 'coder-cool',
    unreadCount: 0,
  },
  {
    id: 'f-6',
    qqNumber: '77482910',
    nickname: '凤姐征婚审核办',
    signature: '往前推三百年，往后推三百年，没人能偷走我QQ农场的菜[微笑]',
    avatarId: 25,
    status: 'away',
    group: '我的好友',
    level: 17,
    personality: 'chill',
    qqShowOutfit: 'blue-rose',
    unreadCount: 0,
  },
  {
    id: 'f-7',
    qqNumber: '10000',
    nickname: '腾讯QQ客服',
    signature: '欢迎使用腾讯QQ 2010正式版！点右上角画板图标即可免费换肤！',
    avatarId: 1,
    status: 'online',
    group: '我的好友',
    level: 64,
    isVip: true,
    vipLevel: 6,
    personality: 'kefu',
    qqShowOutfit: 'qq-star',
    unreadCount: 0,
  },
  {
    id: 'f-8',
    qqNumber: '48291033',
    nickname: '贾君鹏快回家',
    signature: '你妈妈喊你回家吃饭！蒜你狠豆你玩，食堂又涨价了真杯具',
    avatarId: 35, // Real walrus!
    status: 'offline',
    group: '我的好友',
    level: 14,
    personality: 'chill',
    qqShowOutfit: 'blue-street',
    unreadCount: 0,
  },
  {
    id: 'f-9',
    qqNumber: '51902381',
    nickname: '班长-李明',
    signature: '周末同学聚会，大家记得在群里报名，你懂的！',
    avatarId: 5,
    status: 'online',
    group: '同学录',
    level: 23,
    personality: 'chill',
    qqShowOutfit: 'coder-cool',
    unreadCount: 0,
  },
  {
    id: 'f-10',
    qqNumber: '62091844',
    nickname: '苏晴',
    signature: '单曲循环周杰伦《烟花易冷》中，上海世博会排队排哭了',
    avatarId: 18,
    status: 'online',
    group: '同学录',
    level: 24,
    hasQZoneUpdate: true,
    personality: 'qzone',
    qqShowOutfit: 'angel-crown',
    unreadCount: 0,
  },
  {
    id: 'f-11',
    qqNumber: '90817263',
    nickname: '阿强（体育委员）',
    signature: '植物大战僵尸无尽版终于过50波了，给力！',
    avatarId: 40,
    status: 'offline',
    group: '同学录',
    level: 13,
    personality: 'gamer',
    qqShowOutfit: 'cyber-gamer',
    unreadCount: 0,
  },
  {
    id: 'f-12',
    qqNumber: '123456789',
    nickname: '路过打酱油',
    signature: '围观群众，路过打个酱油',
    avatarId: 50,
    status: 'offline',
    group: '陌生人',
    level: 6,
    personality: 'chill',
    qqShowOutfit: 'blue-street',
    unreadCount: 0,
  },
];

export const INITIAL_QQ_GROUPS: QQGroup[] = [
  {
    id: 'g-1',
    groupNumber: '20100208',
    name: '10级计算机二班',
    notice: '【群公告】周末同学聚会地点定在学校后门烧烤摊，收到请回复1！记得互相帮QQ农场除草浇水、互踩空间哦~',
    groupIcon: '/qq2010/group/normal_group_40.png',
    onlineCount: 21,
    totalCount: 45,
    unreadCount: 0,
    members: [
      { nickname: '班长-李明', qqNumber: '51902381', avatarId: 5, role: 'owner', online: true },
      { nickname: '淡定的路人甲', qqNumber: '88482010', avatarId: 1, role: 'admin', online: true },
      { nickname: '柠檬草的味道', qqNumber: '39481022', avatarId: 20, role: 'member', online: true },
      { nickname: '神马都是浮云', qqNumber: '10242048', avatarId: 10, role: 'member', online: true },
      { nickname: '苏晴', qqNumber: '62091844', avatarId: 18, role: 'member', online: true },
      { nickname: '贾君鹏快回家', qqNumber: '48291033', avatarId: 35, role: 'member', online: false },
    ],
  },
  {
    id: 'g-2',
    groupNumber: '55667788',
    name: 'DNF/CF/浩方魔兽开黑群',
    notice: '【群公告】今晚8点准时上线！CF运输船对狙、DNF组队刷远古图、浩方澄海3C！不许掉线！',
    groupIcon: '/qq2010/group/super_group_40.png',
    onlineCount: 16,
    totalCount: 50,
    unreadCount: 0,
    members: [
      { nickname: '网吧五连坐', qqNumber: '66778899', avatarId: 2, role: 'owner', online: true },
      { nickname: '淡定的路人甲', qqNumber: '88482010', avatarId: 1, role: 'member', online: true },
      { nickname: '哥只是个传说', qqNumber: '520131488', avatarId: 100, role: 'admin', online: true },
      { nickname: '阿强（体育委员）', qqNumber: '90817263', avatarId: 40, role: 'member', online: false },
    ],
  },
  {
    id: 'g-3',
    groupNumber: '52099988',
    name: 'QQ农场偷菜 & 空间互踩群',
    notice: '【群公告】晚上12点菜熟了记得叫大家！进群天天互踩QQ空间刷人气~',
    groupIcon: '/qq2010/group/vip_group_40.png',
    onlineCount: 11,
    totalCount: 30,
    unreadCount: 0,
    members: [
      { nickname: '哥只是个传说', qqNumber: '520131488', avatarId: 100, role: 'owner', online: true },
      { nickname: '柠檬草的味道', qqNumber: '39481022', avatarId: 20, role: 'admin', online: true },
      { nickname: '凤姐征婚审核办', qqNumber: '77482910', avatarId: 25, role: 'member', online: true },
    ],
  },
];

export const INITIAL_MESSAGES: Record<string, QQMessage[]> = {
  'f-2': [
    {
      id: 'm-init-1',
      senderId: 'f-2',
      senderName: '柠檬草的味道',
      content: '哈喽~ 在吗？[微笑] 我刚升级了 QQ 2010 换了“花朵”皮肤超好看！快去帮我踩踩空间，顺便别偷我农场刚种的玫瑰哦[调皮][玫瑰]',
      timestamp: '14:12:18',
      type: 'text',
    },
  ],
  'f-3': [
    {
      id: 'm-init-2',
      senderId: 'f-3',
      senderName: '网吧五连坐',
      content: '兄弟在不在！！刚换了 Win7 电脑不卡了，快来打 CF 沙漠灰或者 DNF 刷机械牛！[呲牙]',
      timestamp: '14:15:03',
      type: 'text',
    },
  ],
  'f-7': [
    {
      id: 'm-init-3',
      senderId: 'f-7',
      senderName: '腾讯QQ客服',
      content: '欢迎使用腾讯 QQ2010 正式版！[微笑]\n点击主面板右上角的更改外观图标可自由切换色彩与皮肤，祝您使用愉快！[强]',
      timestamp: '14:10:00',
      type: 'text',
    },
  ],
  'g-1': [
    {
      id: 'm-g1-1',
      senderId: 'f-9',
      senderName: '班长-李明',
      content: '大家都在挂 QQ 等级吗？QQ2010 的换肤功能真好用，我换了“山水”水墨皮肤[呲牙]',
      timestamp: '14:02:12',
      type: 'text',
    },
    {
      id: 'm-g1-2',
      senderId: 'f-10',
      senderName: '同桌的你',
      content: '在呢在呢，一边听许嵩《素颜》一边在 Win7 桌面上挂 QQ[微笑]',
      timestamp: '14:05:45',
      type: 'text',
    },
  ],
  'g-2': [
    {
      id: 'm-g2-1',
      senderId: 'f-3',
      senderName: '网吧五连坐',
      content: '有没有人上线啊，CF 运输船房间建好了，密码 2010！[酷]',
      timestamp: '14:16:20',
      type: 'text',
    },
  ],
};

// 60 REAL Official Animated QQ 2010 GIF Emoticons (mapped directly to /qq2010/face/{id}.gif)!
export const CLASSIC_QQ_EMOTICONS: QQEmoticon[] = [
  { id: 0, code: '[微笑]', label: '微笑' },
  { id: 1, code: '[撇嘴]', label: '撇嘴' },
  { id: 2, code: '[色]', label: '色' },
  { id: 3, code: '[发呆]', label: '发呆' },
  { id: 4, code: '[得意]', label: '得意' },
  { id: 5, code: '[流泪]', label: '流泪' },
  { id: 6, code: '[害羞]', label: '害羞' },
  { id: 7, code: '[闭嘴]', label: '闭嘴' },
  { id: 8, code: '[睡]', label: '睡' },
  { id: 9, code: '[大哭]', label: '大哭' },
  { id: 10, code: '[尴尬]', label: '尴尬' },
  { id: 11, code: '[发怒]', label: '发怒' },
  { id: 12, code: '[调皮]', label: '调皮' },
  { id: 13, code: '[呲牙]', label: '呲牙' },
  { id: 14, code: '[惊讶]', label: '惊讶' },
  { id: 15, code: '[难过]', label: '难过' },
  { id: 16, code: '[酷]', label: '酷' },
  { id: 17, code: '[冷汗]', label: '冷汗' },
  { id: 18, code: '[抓狂]', label: '抓狂' },
  { id: 19, code: '[吐]', label: '吐' },
  { id: 20, code: '[偷笑]', label: '偷笑' },
  { id: 21, code: '[可爱]', label: '可爱' },
  { id: 22, code: '[白眼]', label: '白眼' },
  { id: 23, code: '[傲慢]', label: '傲慢' },
  { id: 24, code: '[饥饿]', label: '饥饿' },
  { id: 25, code: '[困]', label: '困' },
  { id: 26, code: '[惊恐]', label: '惊恐' },
  { id: 27, code: '[流汗]', label: '流汗' },
  { id: 28, code: '[憨笑]', label: '憨笑' },
  { id: 29, code: '[大兵]', label: '大兵' },
  { id: 30, code: '[奋斗]', label: '奋斗' },
  { id: 31, code: '[咒骂]', label: '咒骂' },
  { id: 32, code: '[疑问]', label: '疑问' },
  { id: 33, code: '[嘘]', label: '嘘' },
  { id: 34, code: '[晕]', label: '晕' },
  { id: 36, code: '[衰]', label: '衰' },
  { id: 37, code: '[骷髅]', label: '骷髅' },
  { id: 38, code: '[敲打]', label: '敲打' },
  { id: 39, code: '[再见]', label: '再见' },
  { id: 40, code: '[擦汗]', label: '擦汗' },
  { id: 41, code: '[抠鼻]', label: '抠鼻' },
  { id: 42, code: '[鼓掌]', label: '鼓掌' },
  { id: 44, code: '[坏笑]', label: '坏笑' },
  { id: 48, code: '[鄙视]', label: '鄙视' },
  { id: 49, code: '[委屈]', label: '委屈' },
  { id: 50, code: '[快哭了]', label: '快哭了' },
  { id: 51, code: '[阴险]', label: '阴险' },
  { id: 52, code: '[亲亲]', label: '亲亲' },
  { id: 55, code: '[菜刀]', label: '菜刀' },
  { id: 56, code: '[西瓜]', label: '西瓜' },
  { id: 57, code: '[啤酒]', label: '啤酒' },
  { id: 60, code: '[咖啡]', label: '咖啡' },
  { id: 62, code: '[猪头]', label: '猪头' },
  { id: 63, code: '[玫瑰]', label: '玫瑰' },
  { id: 66, code: '[爱心]', label: '爱心' },
  { id: 67, code: '[心碎]', label: '心碎' },
  { id: 70, code: '[炸弹]', label: '炸弹' },
  { id: 79, code: '[强]', label: '强' },
  { id: 80, code: '[弱]', label: '弱' },
  { id: 82, code: '[胜利]', label: '胜利' },
];

export const EMOTICON_BY_CODE = new Map(CLASSIC_QQ_EMOTICONS.map((e) => [e.code, e]));

export function formatTimeNow(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function generateNostalgicReply(
  friend: QQFriend,
  userText: string,
  isNudge = false
): { text: string; nudgeBack?: boolean } {
  if (isNudge) {
    const nudgeReplies: Record<QQFriend['personality'], string[]> = {
      emo: ['别抖了，震碎了哥寂寞的心...[心碎]', '怎么了兄弟，哥一直在屏幕前听《素颜》[酷]'],
      gamer: ['别抖别抖！我正残血反杀呢差点按错键[抓狂][菜刀]', '来了来了！刚切回 Win7 桌面，这就进房间！[呲牙]'],
      qzone: ['呀！吓我一跳[惊讶] 我正在偷好友农场里的草莓呢~[害羞]', '在呢在呢，别抖啦，快去帮我踩空间！[调皮]'],
      olympic: ['我在呢！刚在整理去上海世博会拍的照片[呲牙]', '收到！QQ 2010 这抖动特效真带劲[强]'],
      coder: ['稍等，刚在调试 Windows 7 Aero 主题...[流汗]', '收到，马上回你[微笑]'],
      kefu: ['您好！QQ2010 在线客服为您服务，请问有什么可以帮您？[微笑]'],
      chill: ['在呢在呢，差点把冰红茶震洒了[流汗]', '干嘛呀抖我~ [偷笑]'],
    };
    const pool = nudgeReplies[friend.personality];
    return {
      text: pool[Math.floor(Math.random() * pool.length)],
      nudgeBack: Math.random() < 0.35 && friend.personality !== 'kefu',
    };
  }

  const lower = userText.toLowerCase();

  if (lower.includes('在吗') || lower.includes('在么') || lower.includes('在不在') || lower.includes('你好') || lower.includes('hi')) {
    const greetings: Record<QQFriend['personality'], string> = {
      emo: '在的，45度角仰望天空，顺便挂个QQ双太阳...[酷]',
      gamer: '在！！速来开黑！CF 还是 DNF？就差你一个了[呲牙]',
      qzone: '在呀~ [微笑] 你今天怎么这么晚才上线呀，快去踩我的空间，别偷我菜哦！[玫瑰]',
      olympic: '在呢！你好呀~ 你换 QQ 2010 的“飘雪”皮肤了吗？超好看[微笑]',
      coder: '在的，Windows 7 旗舰版配 QQ 2010 简直绝配，有事直说~[微笑]',
      kefu: '您好！腾讯QQ 2010客服很高兴为您服务！请问有什么可以帮您？[微笑]',
      chill: '在呢！刚打开电脑收完农场菜[呲牙]',
    };
    return { text: greetings[friend.personality] };
  }

  if (lower.includes('空间') || lower.includes('踩') || lower.includes('农场') || lower.includes('偷菜')) {
    return { text: '必须互踩！我刚在空间放了周杰伦《烟花易冷》当背景音乐，农场牧场记得帮我喂草哦[呲牙][玫瑰]' };
  }

  if (lower.includes('皮肤') || lower.includes('换肤') || lower.includes('win7')) {
    return { text: '点 QQ 主面板右上角的更改外观图标就能换色和换皮肤，挺好看的[强][酷]' };
  }

  const poolByPersonality: Record<QQFriend['personality'], string[]> = {
    emo: [
      '峩啲迣界，伱芣懂...[心碎] 不过兄弟你说得很有道理！',
      '刚才空间又被盗号发广告了，还好我绑了 QQ 令牌[流汗]',
      '哥不是在挂 QQ，哥是在挂一种青春[酷]',
      '刚听完许嵩《灰色头像》，眼泪差点掉下来...[难过]',
    ],
    gamer: [
      '哈哈哈哈太真实了！晚上网吧通宵走起，老板来桶老坛酸菜面！[呲牙]',
      '我刚升到 VIP6 红名，排在好友列表最前面是不是很帅[得意]',
      'DNF 凯丽又碎了我一把+12武器，心碎了[大哭][炸弹]',
      '等我这把推完高地就找你聊！[强]',
    ],
    qzone: [
      '嗯呐~ [微笑] 对了你有好看的 QQ 秀吗？我想换一套新的[害羞]',
      '哈哈你真逗[偷笑] 记得帮我喂一下 QQ 宠物企鹅哦，它又饿啦！',
      '这些小黄脸表情真可爱[爱心][玫瑰]',
      '真的假的呀[惊讶] 那待会儿我也去试试！',
    ],
    olympic: [
      '2010 年上海世博会真的超热闹，中国馆排队排了好久[流汗][微笑]',
      '哈哈太棒了！今年夏天真的超级难忘[呲牙]',
      'Win7 配 QQ2010，这画面简直 1:1 穿越回 2010 年！[强][爱心]',
    ],
    coder: [
      'Windows 7 SP1 确实是一代神作，Aero 毛玻璃特效百看不厌[强]',
      '刚用千千静听放了首《青花瓷》，继续折腾电脑去[微笑]',
      'QQ 2010 的资源文件原汁原味还原出来太震撼了[鼓掌]',
    ],
    kefu: [
      '感谢您的反馈！QQ 2010 正式版为您提供全新换肤、动态表情和流畅聊天体验。[微笑]',
      '温馨提示：请妥善保管您的 QQ 密码，祝您在 Windows 7 桌面玩得愉快！[玫瑰]',
    ],
    chill: [
      '哈哈是呀！点右下角显示桌面条还能一键 Aero Peek 呢[微笑]',
      '对了你 QQ 几个太阳了？我再挂几天就升皇冠啦[呲牙]',
      '哈哈哈哈笑死我了[憨笑][强]',
      '一会儿去吃烧烤喝啤酒不？[啤酒]',
    ],
  };

  const replies = poolByPersonality[friend.personality];
  return { text: replies[Math.floor(Math.random() * replies.length)] };
}

export function generateGroupReply(group: QQGroup, userText: string): { senderName: string; senderId: string; text: string } {
  const activeMembers = group.members.filter((m) => m.online && m.qqNumber !== '88482010');
  const speaker = activeMembers[Math.floor(Math.random() * activeMembers.length)] || {
    nickname: '群友热心人',
    qqNumber: '11223344',
  };

  const lines = [
    `@★冰封の记忆★ 顶一个！说得太有道理了[强]`,
    `冒泡冒泡~ 刚才去收 QQ 农场的西瓜了[西瓜][呲牙]`,
    `哈哈哈哈大家晚上上线一起开黑啊，别忘了互踩空间！[微笑]`,
    `收到！话说大家 QQ2010 用的哪套皮肤？“飘雪”超好看[鼓掌]`,
    `路过刷个存在感，顺便挂 QQ 等级[偷笑]`,
  ];

  if (userText.includes('1')) {
    return { senderName: speaker.nickname, senderId: speaker.qqNumber, text: '我也报个名，+1！不见不散！[呲牙]' };
  }

  return {
    senderName: speaker.nickname,
    senderId: speaker.qqNumber,
    text: lines[Math.floor(Math.random() * lines.length)],
  };
}
