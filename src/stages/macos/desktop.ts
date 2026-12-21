export const apps = {
  finder: '访达',
  safari: 'Safari 浏览器',
  messages: '信息',
  mail: '邮件',
  photos: '照片',
  facetime: 'FaceTime 通话',
  calendar: '日历',
  notes: '备忘录',
  music: '音乐',
  settings: '系统设置',
  wechat: '微信',
  feishu: '飞书',
  preview: '预览',
};
export type App = keyof typeof apps;
export const appIds = Object.keys(apps) as App[];
type DockItem = App | 'apps' | 'downloads' | 'trash';
export const icon = (id: DockItem | 'folder') => '/macos/icons/' + id + '.png';
const pinned: DockItem[] = [
  'finder',
  'apps',
  'safari',
  'messages',
  'mail',
  'photos',
  'facetime',
  'calendar',
  'notes',
  'music',
  'settings',
];

// Keep minimize targets and popovers aligned when Preview appears or the screen narrows.
export function dockLayout(screenWidth: number, preview: boolean) {
  const groups: DockItem[][] = [
    pinned,
    preview ? ['wechat', 'feishu', 'preview'] : ['wechat', 'feishu'],
    ['downloads', 'trash'],
  ];
  const inset = 8;
  const gap = 26;
  const fixed = 2 * inset + (groups.length - 1) * gap;
  const count = groups.flat().length;
  const pitch = Math.min(58, Math.floor((screenWidth - fixed - 16) / count));
  const width = count * pitch + fixed;
  let x = inset - width / 2 + pitch / 2;
  const tiles = groups.flatMap((group, i) =>
    group.map((id, j) => {
      const divider = i > 0 && j === 0;
      if (divider) x += gap;
      const tile = { id, x, divider };
      x += pitch;
      return tile;
    }),
  );
  return { tiles, width, pitch, gap };
}

export const wallpapers = ['/macos/tahoe.jpg', '/macos/tahoe-dark.jpg', '/wallpapers/win7-nature.webp'];
export const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
export const hour = (d: Date) => pad(d.getHours()) + ':' + pad(d.getMinutes());
export const elapsed = (seconds: number) => pad(seconds / 60) + ':' + pad(seconds % 60);
export const weekdays = '日一二三四五六';
export const baseTime = new Date(2025, 9, 21, 16, 32).getTime();
const pier = '/stories/autumn-camera-2010/assets/';
const summer = '/galgame/last-train/';
export const self = pier + 'portrait-chenmo.webp';
export const people = {
  夏澄: pier + 'avatar_zhixia.jpg',
  阿泽: pier + 'avatar_aze.jpg',
  小江: '/iphone/clips/3024.jpg',
  班长: summer + 'classroom.webp',
  妈妈: '/wallpapers/win7-nature.webp',
  海边照相馆: '/iphone/clips/51500.jpg',
  张宁: self,
  小满: '/qq2010/head/12.png',
};
export const photos = [
  { name: '栈桥的傍晚.jpg', src: pier + 'zhanqiao_dusk.jpg' },
  { name: '高三二班.webp', src: summer + 'classroom.webp' },
  { name: '雨后的街道.jpg', src: summer + 'rain-road.jpg' },
  { name: '站台.webp', src: summer + 'station.webp' },
  { name: '天台.jpg', src: summer + 'rooftop.jpg' },
  { name: '走廊.webp', src: summer + 'hallway-sunset.jpg' },
  { name: '海边日落.jpg', src: '/iphone/clips/4119.jpg' },
  { name: '橘子.jpg', src: '/iphone/clips/22732.jpg' },
  { name: '夏日烟花.jpg', src: '/iphone/clips/4157.jpg' },
  { name: '末班车.webp', src: summer + 'platform.webp' },
  { name: '浪花.jpg', src: '/iphone/clips/51500.jpg' },
  { name: '列车.jpg', src: '/iphone/clips/3024.jpg' },
];
export const songs = [
  { title: '夏末晴空', artist: '放学后的钢琴曲', art: 1, src: summer + 'piano.mp3' },
  { title: '骑车去看日落吧', artist: '天台乐队', art: 4, src: summer + 'bgm-sunset.mp3' },
  { title: '晚风', artist: '天台乐队', art: 3, src: summer + 'bgm-upbeat.mp3' },
  { title: '栈桥的海浪', artist: '城市声音采集计划', art: 0, src: pier + 'pier-surf.mp3' },
  { title: '雨夜', artist: '环境录音', art: 2, src: summer + 'rain.mp3' },
];
export type Rect = { x: number; y: number; w: number; h: number };
export type Size = { width: number; height: number };
export type WindowState = Rect & { id: App; mini?: boolean; zoom?: boolean };
const defaultSize: Record<App, [number, number]> = {
  finder: [850, 530],
  safari: [1060, 680],
  wechat: [900, 624],
  feishu: [1120, 714],
  music: [1008, 667],
  facetime: [928, 610],
  notes: [875, 565],
  calendar: [930, 635],
  preview: [762, 546],
  photos: [940, 628],
  mail: [1020, 648],
  settings: [790, 580],
  messages: [820, 580],
};
export function fit(rect: Rect, area: Size): Rect {
  const w = Math.min(area.width, Math.max(668, rect.w));
  const h = Math.min(area.height - 112, Math.max(418, rect.h));
  return {
    w,
    h,
    x: Math.max(0, Math.min(area.width - w, rect.x)),
    y: Math.max(27, Math.min(area.height - 85 - h, rect.y)),
  };
}
export type WindowAction =
  | { type: 'open'; id: App; area: Size }
  | { type: 'focus' | 'close' | 'zoom' | 'minimize'; id: App }
  | { type: 'arrange'; id: App; rect: Rect }
  | { type: 'desktop' };

export function windows(state: WindowState[], a: WindowAction): WindowState[] {
  if (a.type === 'desktop') return state.map((win) => ({ ...win, mini: true }));
  const found = state.find((w) => w.id === a.id);
  const rest = state.filter((w) => w.id !== a.id);
  if (a.type === 'open' && !found) {
    const [w, h] = defaultSize[a.id];
    const offset = [0, 36, -44, 64, -66][state.length % 5];
    const pos = fit(
      { w, h, x: (a.area.width - w) / 2 + offset, y: (a.area.height - 65 - h) / 2 + offset * 0.5 },
      a.area,
    );
    return [...rest, { id: a.id, ...pos }];
  }
  if (!found) return state;
  switch (a.type) {
    case 'close':
      return rest;
    case 'minimize':
      return [...rest, { ...found, mini: true }];
    case 'zoom':
      return [...rest, { ...found, zoom: !found.zoom, mini: false }];
    case 'arrange':
      return [...rest, { ...found, ...a.rect }];
    default:
      return state.at(-1) === found && !found.mini ? state : [...rest, { ...found, mini: false }];
  }
}

export type IM = 'wechat' | 'feishu' | 'messages';
export type Item = {
  text: string;
  mine?: boolean;
  photo?: number;
  link?: 'notes' | 'calendar' | 'safari';
  sender?: string;
};
export type Thread = {
  name: string;
  avatar: string;
  time: string;
  items: Item[];
  unread?: number;
  draft?: string;
  team?: boolean;
};
const me = (text: string): Item => ({ text, mine: true });
const line = (text: string): Item => ({ text });
function chat(name: keyof typeof people, time: string, text: string): Thread {
  return { name, avatar: people[name], time, items: [line(text)] };
}
export function conversations(): Record<IM, Thread[]> {
  return {
    wechat: [
      {
        ...chat('夏澄', '16:31', ''),
        items: [
          line('这张照片你还有印象吗？'),
          { text: '', photo: 0 },
          me('栈桥？那年夏天我们骑车去的。'),
          line('嗯，照片修好了。'),
          line('今天五点半，老地方见？'),
          me('好，我带上相机。'),
          line('这次别又只拍海。'),
        ],
      },
      {
        ...chat('阿泽', '16:20', '旧电脑里翻到的，还有一整盘。'),
        unread: 2,
        items: [{ text: '', photo: 1 }, line('旧电脑里翻到的，还有一整盘。')],
      },
      chat('海边照相馆', '15:48', '您送修的存储卡已修复，请到店领取。'),
      chat('妈妈', '12:01', '周末记得回家吃饭。'),
      chat('小江', '昨天', '已经到站了。'),
      chat('班长', '昨天', '我把地址发到群里啦。'),
      chat('小满', '星期六', '哈哈哈哈哈'),
    ],
    feishu: [
      {
        name: '秋日影像计划',
        team: true,
        avatar: photos[6].src,
        time: '16:28',
        items: [
          { text: '傍晚的外景定在栈桥，17:30 集合。', sender: '小江' },
          me('天气看过了，今天适合拍日落。'),
          { text: '栈桥外景 · 拍摄清单', link: 'notes', sender: '阿泽' },
          { text: '外景拍摄 · 17:30 – 19:00', link: 'calendar', sender: '夏澄' },
          { text: '张宁，今天能带上那台旧相机吗？', sender: '夏澄' },
        ],
      },
      { ...chat('夏澄', '15:52', '脚本我更新到云文档了。'), unread: 1 },
      chat('小江', '14:15', '素材都传好了，记得备份。'),
      chat('阿泽', '12:30', '收到。'),
      { ...chat('小满', '昨天', '我看完了，最后那段好喜欢！'), unread: 1 },
    ],
    messages: [
      {
        ...chat('夏澄', '16:25', ''),
        items: [
          line('你还留着高中那部相机吗？'),
          me('留着呢，就是有张卡读不出来了。'),
          line('我找到一家可以修的店。'),
          { text: '海边照相馆 · 营业时间', link: 'safari' },
        ],
      },
      chat('妈妈', '昨天', '路上小心。'),
      chat('阿泽', '星期一', '今晚几点？'),
    ],
  };
}
export const initialNotes = [
  '栈桥外景 · 拍摄清单\n\n10 月 21 日　星期二\n17:30 栈桥南侧集合\n\n☑ 联系夏澄，确认集合时间\n☐ 取回修好的存储卡\n☐ 带上旧相机和备用电池\n☐ 录 30 秒海浪的声音\n\n最后一个镜头，拍人。',
  '照片背面\n\n那时候总觉得，以后有的是机会再回来。\n\n2010 年 8 月，青岛。',
  '周末采购\n\n咖啡豆\n牛奶\n橘子\n相纸',
];
export const replies = ['好，我知道啦。', '对了，记得把那张照片带上。', '那就一会儿见！'];
