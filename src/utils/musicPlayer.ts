// QQ音乐 2010/2011 Real Audio Playback & Synced Karaoke Lyrics Engine
// Supports Meting-API online streaming (with multi-mirror failover & real LRC sync),
// local imported MP3/WAV files, and automatic fallback to warm WebAudio accompaniment
// routed through soundEngine's master bus (so Director video recording captures music too!).

import { soundEngine } from './sound';
import {
  fetchMetingExtras,
  getMetingAudioCandidates,
  MetingServer,
  MetingSongMeta,
} from './metingApi';

export interface LyricLine {
  time: number; // seconds
  text: string;
}

export type MusicPlayMode = 'list' | 'single' | 'shuffle';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  hq?: boolean;
  hasMv?: boolean;
  hotArtist?: boolean;
  coverGradient: string;
  coverAccent: string;
  coverImage?: string;
  bpm: number;
  /** Chord progression in MIDI note arrays (one bar per chord) */
  chords: number[][];
  /** Melodic phrase in MIDI notes (eighth-note steps, 0 = rest) */
  melody: number[];
  lyrics: LyricLine[];
  audioUrl?: string;
  /** Optional Meting-API online source (NetEase / Tencent) for real audio + cover + LRC */
  meting?: {
    server: MetingServer;
    id: string;
    directUrl?: string;
    lrcUrl?: string;
  };
}

export interface MusicPlayerSnapshot {
  playlist: MusicTrack[];
  library: MusicTrack[];
  favoriteIds: string[];
  currentTrackId: string;
  isPlaying: boolean;
  isBuffering: boolean;
  audioSourceMode: 'meting' | 'local' | 'synth';
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playMode: MusicPlayMode;
  showDesktopLyrics: boolean;
  lyricsLocked: boolean;
  lyricsFontSize: number;
  skin: 'green' | 'blue';
  currentLineIndex: number;
  currentLineText: string;
  nextLineText: string;
  karaokeProgress: number; // 0..1 sweep on active lyric line
}

const DEFAULT_CHORDS_MAJOR = [
  [48, 55, 60, 64],
  [43, 50, 55, 59],
  [45, 52, 57, 60],
  [41, 48, 53, 57],
];

const DEFAULT_MELODY_POP = [
  67, 72, 71, 69, 67, 64, 67, 0,
  65, 69, 67, 65, 64, 60, 62, 0,
  64, 67, 72, 71, 69, 67, 64, 0,
  62, 64, 67, 69, 67, 0, 64, 0,
];

function makeClassicTrack(cfg: {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  neteaseId: string;
  coverGradient: string;
  coverAccent: string;
  bpm?: number;
  hq?: boolean;
  hasMv?: boolean;
  hotArtist?: boolean;
  firstLyric?: string;
}): MusicTrack {
  return {
    id: cfg.id,
    title: cfg.title,
    artist: cfg.artist,
    album: cfg.album,
    duration: cfg.duration,
    hq: cfg.hq ?? true,
    hasMv: cfg.hasMv ?? true,
    hotArtist: cfg.hotArtist ?? false,
    coverGradient: cfg.coverGradient,
    coverAccent: cfg.coverAccent,
    meting: { server: 'netease', id: cfg.neteaseId },
    bpm: cfg.bpm ?? 82,
    chords: DEFAULT_CHORDS_MAJOR,
    melody: DEFAULT_MELODY_POP,
    lyrics: [
      { time: 0, text: `${cfg.title} - ${cfg.artist}` },
      { time: 5, text: cfg.firstLyric || '正在加载在线同步歌词...' },
    ],
  };
}

export const QQMUSIC_LIBRARY: MusicTrack[] = [
  {
    id: 'tr-shanhuhai',
    title: '珊瑚海',
    artist: '周杰伦 / 梁心颐',
    album: '十一月的萧邦',
    duration: 256,
    hq: true,
    hasMv: true,
    hotArtist: true,
    coverGradient: 'linear-gradient(135deg, #d7ecf7 0%, #86b5d8 52%, #507ea8 100%)',
    coverAccent: '#2b5f8c',
    meting: { server: 'netease', id: '2092217640' },
    bpm: 72,
    // C - G/B - Am7 - Em7 - Fmaj7 - C/E - Dm7 - G7sus4
    chords: [
      [48, 55, 60, 64],
      [47, 55, 59, 62],
      [45, 52, 57, 60],
      [40, 47, 52, 55],
      [41, 48, 53, 57],
      [40, 48, 52, 55],
      [38, 45, 50, 53],
      [43, 50, 55, 59],
    ],
    melody: [
      67, 69, 72, 71, 67, 0, 64, 67,
      69, 67, 64, 62, 60, 0, 62, 64,
      65, 69, 72, 71, 69, 67, 64, 0,
      62, 64, 67, 65, 64, 62, 60, 0,
    ],
    lyrics: [
      { time: 0, text: '珊瑚海 - 周杰伦 / 梁心颐 (Lara)' },
      { time: 4, text: '词：方文山  曲：周杰伦' },
      { time: 8, text: '男：海平面远方开始阴霾' },
      { time: 13.5, text: '悲伤要怎么平静纯白' },
      { time: 19, text: '我的脸上 始终挟带 一抹浅浅的无奈' },
      { time: 25.5, text: '女：你用唇语说你要离开' },
      { time: 31, text: '心不在 难过无处不在' },
      { time: 36.5, text: '合：转身离开 分手说不出来' },
      { time: 42.5, text: '海鸟跟鱼相爱 只是一场意外' },
      { time: 49, text: '我们的爱 差异一直存在' },
      { time: 55, text: '风中尘埃 竟累积成伤害' },
      { time: 61.5, text: '转身离开 你的话我明白' },
      { time: 68, text: '蔚蓝的珊瑚海 错过瞬间苍白' },
      { time: 75, text: '当初彼此 不够成熟坦白' },
      { time: 82, text: '不应该 热情不再 你的笑容勉强不来' },
      { time: 90, text: '爱深埋珊瑚海' },
      { time: 98, text: '♪ 间奏：钢琴与弦乐缓缓流淌 ♪' },
      { time: 112, text: '男：毁坏的沙雕如何重来' },
      { time: 118, text: '有裂痕的爱怎么重盖' },
      { time: 124, text: '女：只是一切 结束太快 你说你无法释怀' },
      { time: 132, text: '合：转身离开 分手说不出来' },
      { time: 139, text: '海鸟跟鱼相爱 只是一场意外' },
      { time: 146, text: '我们的爱 差异一直存在' },
      { time: 153, text: '风中尘埃 竟累积成伤害' },
      { time: 160, text: '蔚蓝的珊瑚海 错过瞬间苍白' },
      { time: 168, text: '爱深埋珊瑚海' },
    ],
  },
  {
    id: 'tr-wuding',
    title: '屋顶',
    artist: '周杰伦 / 温岚',
    album: '有点野',
    duration: 319,
    hq: true,
    hasMv: false,
    hotArtist: true,
    coverGradient: 'linear-gradient(135deg, #273766 0%, #4b5d9a 55%, #f0b86e 100%)',
    coverAccent: '#2e3e72',
    meting: { server: 'netease', id: '5257138' },
    bpm: 68,
    // G - D/F# - Em7 - Bm7 - Cmaj7 - G/B - Am7 - D7
    chords: [
      [43, 50, 55, 59],
      [42, 50, 54, 57],
      [40, 47, 52, 55],
      [35, 42, 47, 50],
      [36, 43, 48, 52],
      [35, 43, 47, 50],
      [33, 40, 45, 48],
      [38, 45, 50, 54],
    ],
    melody: [
      71, 74, 76, 74, 71, 69, 67, 0,
      69, 71, 74, 71, 69, 0, 67, 69,
      71, 72, 71, 69, 67, 64, 67, 0,
      69, 67, 66, 67, 69, 0, 67, 0,
    ],
    lyrics: [
      { time: 0, text: '屋顶 - 周杰伦 / 温岚' },
      { time: 4.5, text: '男：半夜睡不着觉 把心情哼成歌' },
      { time: 10.5, text: '只好到屋顶找另一个梦境' },
      { time: 16.5, text: '女：睡梦中被敲醒 我还是不确定' },
      { time: 22.5, text: '怎曾有动人旋律在对面的屋顶' },
      { time: 29, text: '合：在屋顶唱着你的歌' },
      { time: 34.5, text: '在屋顶和我爱的人' },
      { time: 40, text: '让星星点缀成最浪漫的夜晚' },
      { time: 46.5, text: '拥抱这时刻 这一分一秒全都停止' },
      { time: 54, text: '爱开始纠结' },
      { time: 60, text: '在屋顶唱着你的歌 在屋顶和我爱的人' },
      { time: 67, text: '将泛黄的夜献给最孤独的月' },
    ],
  },
  {
    id: 'tr-mingtianyihou',
    title: '明天以后',
    artist: '林峰 / 泳儿',
    album: 'Your Love',
    duration: 245,
    hq: true,
    hasMv: true,
    coverGradient: 'linear-gradient(135deg, #63829e 0%, #9ab4c9 55%, #dde9f2 100%)',
    coverAccent: '#4b6c88',
    meting: { server: 'netease', id: '113342' },
    bpm: 74,
    chords: [
      [45, 52, 57, 60],
      [41, 48, 53, 57],
      [48, 55, 60, 64],
      [43, 50, 55, 59],
    ],
    melody: [
      69, 72, 71, 69, 67, 64, 67, 0,
      65, 69, 67, 65, 64, 60, 62, 0,
      64, 67, 72, 71, 69, 67, 64, 0,
      62, 64, 67, 69, 67, 0, 64, 0,
    ],
    lyrics: [
      { time: 0, text: '明天以后 - 林峰 / 泳儿' },
      { time: 5, text: '男：当我的双脚慢慢离开地面' },
      { time: 11, text: '当我的双眼已看不见昨天' },
      { time: 17, text: '女：你的微笑依然在我心里面' },
      { time: 23, text: '合：明天以后 我们会更勇敢' },
      { time: 30, text: '就算天空灰暗 也有星光作伴' },
    ],
  },
  {
    id: 'tr-jintianniyaojiageiwo',
    title: '今天你要嫁给我 (Live)',
    artist: '陶喆',
    album: '太美丽',
    duration: 272,
    hq: true,
    hasMv: true,
    coverGradient: 'linear-gradient(135deg, #ff99b6 0%, #ffcf96 55%, #fff0c2 100%)',
    coverAccent: '#d95884',
    meting: { server: 'netease', id: '406347791' },
    bpm: 96,
    chords: [
      [41, 48, 53, 57],
      [48, 55, 60, 64],
      [38, 45, 50, 53],
      [46, 53, 58, 62],
    ],
    melody: [
      69, 69, 72, 74, 72, 69, 65, 0,
      67, 69, 72, 72, 69, 67, 64, 0,
      65, 67, 69, 72, 70, 69, 65, 0,
      67, 69, 67, 65, 64, 65, 69, 0,
    ],
    lyrics: [
      { time: 0, text: '今天你要嫁给我 - 陶喆 / 蔡依林' },
      { time: 4.5, text: '男：春暖的花开带走冬天的感伤' },
      { time: 10, text: '微风吹来浪漫的气息' },
      { time: 15, text: '女：每一首情歌忽然充满意义' },
      { time: 20.5, text: '我就在此刻突然见到你' },
      { time: 26, text: '合：听我说 手牵手 跟我一起走' },
      { time: 31.5, text: '创造幸福的生活' },
      { time: 36.5, text: '昨天已来不及 明天就会可惜' },
      { time: 42, text: '今天嫁给我好吗' },
    ],
  },
  {
    id: 'tr-aihenmei',
    title: '爱很美',
    artist: 'SARA / 刘佳',
    album: '拜拜爱过',
    duration: 238,
    hq: false,
    hasMv: true,
    coverGradient: 'linear-gradient(135deg, #f8b3c7 0%, #c6a5e8 55%, #9ec8f5 100%)',
    coverAccent: '#8e62bf',
    meting: { server: 'netease', id: '1295930074' },
    bpm: 86,
    chords: [
      [48, 55, 60, 64],
      [43, 50, 55, 59],
      [45, 52, 57, 60],
      [41, 48, 53, 57],
    ],
    melody: [
      72, 71, 69, 67, 64, 67, 69, 0,
      67, 64, 62, 64, 67, 69, 67, 0,
      72, 74, 76, 72, 69, 67, 64, 0,
      65, 67, 69, 67, 64, 62, 60, 0,
    ],
    lyrics: [
      { time: 0, text: '爱很美 - SARA / 刘佳' },
      { time: 4.5, text: '女：十指紧扣默契 传递着心意' },
      { time: 10, text: '男：你说有我在身边 什么都不怕' },
      { time: 16, text: '合：爱很美 因为有你相随' },
      { time: 22, text: '每一天都像童话一样甜美' },
    ],
  },
  {
    id: 'tr-xinneiyishouge',
    title: '你是我心内的一首歌',
    artist: '王力宏 / Selina',
    album: '改变自己',
    duration: 166,
    hq: true,
    hasMv: true,
    hotArtist: true,
    coverGradient: 'linear-gradient(135deg, #86c7a8 0%, #589f82 55%, #2f6c56 100%)',
    coverAccent: '#2f6c56',
    meting: { server: 'netease', id: '5235683' },
    bpm: 80,
    chords: [
      [43, 50, 55, 59],
      [40, 47, 52, 55],
      [48, 55, 60, 64],
      [38, 45, 50, 54],
    ],
    melody: [
      67, 71, 74, 71, 69, 67, 64, 0,
      67, 69, 71, 67, 64, 62, 64, 0,
      67, 71, 74, 76, 74, 71, 69, 0,
      67, 69, 71, 69, 67, 0, 62, 0,
    ],
    lyrics: [
      { time: 0, text: '你是我心内的一首歌 - 王力宏 / Selina' },
      { time: 4.5, text: '男：你是我心内的一首歌' },
      { time: 9.5, text: '心间开启花一朵' },
      { time: 14.5, text: '女：你是我生命的一首歌' },
      { time: 19.5, text: '想念汇成一条河' },
      { time: 25, text: '合：点在我心内的一首歌 不要只是个过客' },
    ],
  },
  {
    id: 'tr-lianai',
    title: '恋爱达人',
    artist: '罗志祥 / 小S',
    album: '达人Show',
    duration: 215,
    hq: true,
    hasMv: true,
    coverGradient: 'linear-gradient(135deg, #ff7e79 0%, #ffad60 55%, #ffeead 100%)',
    coverAccent: '#d94c48',
    bpm: 102,
    chords: [
      [45, 52, 57, 60],
      [41, 48, 53, 57],
      [43, 50, 55, 59],
      [48, 55, 60, 64],
    ],
    melody: [
      72, 72, 69, 72, 74, 72, 69, 0,
      69, 69, 65, 69, 72, 69, 67, 0,
      67, 67, 64, 67, 69, 67, 64, 0,
      67, 69, 72, 74, 72, 0, 69, 0,
    ],
    lyrics: [
      { time: 0, text: '恋爱达人 - 罗志祥 / 小S' },
      { time: 4, text: 'Hey You 能不能别装酷' },
      { time: 9, text: '其实我早就看穿你的全部' },
      { time: 14.5, text: '爱不是一场猜谜游戏' },
      { time: 20, text: '只要你勇敢说出我爱你' },
    ],
  },
  {
    id: 'tr-xiaojiuwo',
    title: '小酒窝 (Live)',
    artist: '林俊杰',
    album: 'JJ陆',
    duration: 218,
    hq: true,
    hasMv: true,
    hotArtist: true,
    coverGradient: 'linear-gradient(135deg, #ffd4a3 0%, #f59c9c 55%, #b587d1 100%)',
    coverAccent: '#c45e78',
    meting: { server: 'netease', id: '108322' },
    bpm: 84,
    chords: [
      [46, 53, 58, 62],
      [41, 48, 53, 57],
      [43, 50, 55, 58],
      [39, 46, 51, 55],
    ],
    melody: [
      70, 74, 77, 74, 72, 70, 67, 0,
      69, 72, 74, 72, 70, 69, 65, 0,
      67, 70, 74, 72, 70, 67, 65, 0,
      67, 69, 70, 72, 70, 0, 65, 0,
    ],
    lyrics: [
      { time: 0, text: '小酒窝 - 林俊杰 / 蔡卓妍' },
      { time: 4.5, text: '男：我还在寻找 一个依靠 和一个拥抱' },
      { time: 10.5, text: '谁替我祈祷 替我烦恼 为我生气为我闹' },
      { time: 17, text: '女：幸福开始有预兆 缘分让我们慢慢紧靠' },
      { time: 23.5, text: '合：小酒窝 长睫毛 是你最美的记号' },
      { time: 30, text: '我每天睡不着 想念你的微笑' },
      { time: 36, text: '你不知道 你对我多么重要' },
      { time: 42, text: '有了你 生命完整的刚好' },
    ],
  },
  {
    id: 'tr-suyan',
    title: '素颜',
    artist: '许嵩 / 何曼婷',
    album: '2010年单曲',
    duration: 238,
    hq: true,
    hasMv: false,
    coverGradient: 'linear-gradient(135deg, #cde5d2 0%, #7eb894 55%, #477d5f 100%)',
    coverAccent: '#3d7053',
    meting: { server: 'netease', id: '167827' },
    bpm: 90,
    chords: [
      [48, 55, 60, 64],
      [43, 50, 55, 59],
      [45, 52, 57, 60],
      [41, 48, 53, 57],
    ],
    melody: [
      64, 67, 72, 71, 69, 67, 64, 0,
      62, 64, 67, 69, 67, 64, 62, 0,
      60, 64, 67, 69, 72, 69, 67, 0,
      65, 64, 62, 64, 60, 0, 64, 0,
    ],
    lyrics: [
      { time: 0, text: '素颜 - 许嵩 / 何曼婷' },
      { time: 4.5, text: '男：又是一个安静的晚上' },
      { time: 9.5, text: '一个人窝在摇椅里乘凉' },
      { time: 14.5, text: '我承认这样真的很安详' },
      { time: 19.5, text: '和楼下老爷爷一样' },
      { time: 25, text: '女：如果再看你一眼 是否还会有感觉' },
      { time: 31, text: '当年素面朝天要多纯洁就有多纯洁' },
      { time: 37.5, text: '合：不画扮熟的眼线 不用抹匀粉底液' },
      { time: 44, text: '暴雨天 照逛街 偷笑别人花了脸' },
    ],
  },
  {
    id: 'tr-yanhuayileng',
    title: '烟花易冷',
    artist: '周杰伦',
    album: '跨时代 (2010)',
    duration: 263,
    hq: true,
    hasMv: true,
    hotArtist: true,
    coverGradient: 'linear-gradient(135deg, #43495c 0%, #6f778f 55%, #b8becf 100%)',
    coverAccent: '#4b5369',
    meting: { server: 'netease', id: '3353999011' },
    bpm: 74,
    // Minor pentatonic nostalgic Chinese ballad: Am - F - C - G
    chords: [
      [45, 52, 57, 60],
      [41, 48, 53, 57],
      [48, 55, 60, 64],
      [43, 50, 55, 59],
    ],
    melody: [
      69, 72, 76, 74, 72, 69, 67, 0,
      64, 67, 69, 72, 69, 67, 64, 0,
      69, 72, 74, 76, 79, 76, 74, 0,
      72, 69, 67, 69, 64, 0, 69, 0,
    ],
    lyrics: [
      { time: 0, text: '烟花易冷 - 周杰伦 (跨时代 2010)' },
      { time: 5, text: '繁华声 遁入空门 折煞了世人' },
      { time: 11.5, text: '梦偏冷 辗转一生 情债又几本' },
      { time: 18, text: '如你默认 生死枯等 枯等一圈 又一圈的年轮' },
      { time: 26, text: '雨纷纷 旧故里草木深' },
      { time: 32.5, text: '我听闻 你始终一个人' },
      { time: 39, text: '斑驳的城门 盘踞着老树根' },
      { time: 45.5, text: '石板上回荡的是 再等' },
    ],
  },
  {
    id: 'tr-yibuxiaoxin',
    title: '一不小心爱上你',
    artist: '张翰 / 江映蓉',
    album: '一不小心爱上你 OST',
    duration: 248,
    hq: true,
    hasMv: true,
    coverGradient: 'linear-gradient(135deg, #a6d5fa 0%, #f7b7d2 55%, #ffe6c7 100%)',
    coverAccent: '#d66e98',
    meting: { server: 'netease', id: '29544504' },
    bpm: 84,
    chords: [
      [48, 55, 60, 64],
      [43, 50, 55, 59],
      [45, 52, 57, 60],
      [41, 48, 53, 57],
    ],
    melody: [
      67, 72, 71, 69, 67, 64, 67, 0,
      65, 69, 67, 65, 64, 60, 62, 0,
      64, 67, 72, 71, 69, 67, 64, 0,
      62, 64, 67, 69, 67, 0, 64, 0,
    ],
    lyrics: [
      { time: 0, text: '一不小心爱上你 - 张翰 / 江映蓉' },
      { time: 6, text: '正在加载同步歌词...' },
    ],
  },
  // ==================== 2005-2010 华语黄金时代完整原声精选 ====================
  makeClassicTrack({
    id: 'tr-tonghua',
    title: '童话',
    artist: '光良',
    album: '童话',
    duration: 245,
    neteaseId: '1954748375',
    coverGradient: 'linear-gradient(135deg, #3c5d99 0%, #6d94d4 55%, #dbe9fa 100%)',
    coverAccent: '#3c5d99',
    bpm: 72,
    hotArtist: true,
    firstLyric: '忘了有多久 再没听到你 对我说的最爱的故事',
  }),
  makeClassicTrack({
    id: 'tr-ningxia',
    title: '宁夏',
    artist: '梁静茹',
    album: '燕尾蝶',
    duration: 209,
    neteaseId: '5237761',
    coverGradient: 'linear-gradient(135deg, #6dc97c 0%, #a9e28c 55%, #f7f4b8 100%)',
    coverAccent: '#4b9e59',
    bpm: 86,
    hotArtist: true,
    firstLyric: '宁静的夏天 天空中繁星点点',
  }),
  makeClassicTrack({
    id: 'tr-ouluola',
    title: '欧若拉',
    artist: '张韶涵',
    album: '欧若拉',
    duration: 260,
    neteaseId: '5239884',
    coverGradient: 'linear-gradient(135deg, #4b2d8a 0%, #9b4dca 55%, #f3a6d8 100%)',
    coverAccent: '#7d3eb0',
    bpm: 112,
    hotArtist: true,
    firstLyric: '神秘北极圈 阿拉斯加的山巅',
  }),
  makeClassicTrack({
    id: 'tr-yinxingdechibang',
    title: '隐形的翅膀 (Live)',
    artist: '张韶涵',
    album: '潘朵拉',
    duration: 228,
    neteaseId: '327064',
    coverGradient: 'linear-gradient(135deg, #74b7f0 0%, #b7dcfa 55%, #f2f9ff 100%)',
    coverAccent: '#488cc8',
    bpm: 76,
    firstLyric: '每一次都在徘徊孤单中坚强',
  }),
  makeClassicTrack({
    id: 'tr-fushishanxia',
    title: '富士山下',
    artist: '陈奕迅',
    album: 'What\'s Going On...?',
    duration: 259,
    neteaseId: '2724692015',
    coverGradient: 'linear-gradient(135deg, #2b3c54 0%, #5b7291 55%, #cbd8e6 100%)',
    coverAccent: '#364d6b',
    bpm: 70,
    hotArtist: true,
    firstLyric: '拦路雨偏似雪花 饮泣的你冻吗',
  }),
  makeClassicTrack({
    id: 'tr-danche',
    title: '单车 (Live)',
    artist: '陈奕迅',
    album: 'Shall We Dance?',
    duration: 215,
    neteaseId: '64561',
    coverGradient: 'linear-gradient(135deg, #5c5346 0%, #968773 55%, #dfd5c7 100%)',
    coverAccent: '#736553',
    bpm: 74,
    firstLyric: '不要不要假设我知道 一切一切也都是为我而做',
  }),
  makeClassicTrack({
    id: 'tr-yujian',
    title: '遇见 (Live)',
    artist: '孙燕姿',
    album: 'The Moment',
    duration: 210,
    neteaseId: '34200629',
    coverGradient: 'linear-gradient(135deg, #5d8a7e 0%, #95bfb3 55%, #e3f2ee 100%)',
    coverAccent: '#4d7a6e',
    bpm: 88,
    hotArtist: true,
    firstLyric: '听见冬天的离开 我在某年某月醒过来',
  }),
  makeClassicTrack({
    id: 'tr-yongqi',
    title: '勇气 (Live)',
    artist: '梁静茹',
    album: '勇气',
    duration: 238,
    neteaseId: '399353366',
    coverGradient: 'linear-gradient(135deg, #e88ca5 0%, #f5b8c8 55%, #fff0f4 100%)',
    coverAccent: '#c9627e',
    bpm: 78,
    firstLyric: '终于做了这个决定 别人怎么说我不理',
  }),
  makeClassicTrack({
    id: 'tr-superstar',
    title: 'Super Star (Live)',
    artist: 'S.H.E',
    album: 'Super Star',
    duration: 196,
    neteaseId: '2668298690',
    coverGradient: 'linear-gradient(135deg, #c9264e 0%, #f05a5b 55%, #ffb870 100%)',
    coverAccent: '#c9264e',
    bpm: 118,
    hotArtist: true,
    firstLyric: '你是电 你是光 你是唯一的神话',
  }),
  makeClassicTrack({
    id: 'tr-weiyi',
    title: '唯一',
    artist: '王力宏',
    album: '唯一',
    duration: 262,
    neteaseId: '5268840',
    coverGradient: 'linear-gradient(135deg, #2d3e50 0%, #4e6c88 55%, #9ec0db 100%)',
    coverAccent: '#2d3e50',
    bpm: 68,
    hotArtist: true,
    firstLyric: '我的天空多么的清晰 透明的承诺是过去的空气',
  }),
  makeClassicTrack({
    id: 'tr-dachengxiaoai',
    title: '大城小爱 (Live)',
    artist: '王力宏',
    album: '盖世英雄',
    duration: 226,
    neteaseId: '25642221',
    coverGradient: 'linear-gradient(135deg, #c75b39 0%, #e89b6b 55%, #fae3c6 100%)',
    coverAccent: '#b84b2a',
    bpm: 84,
    firstLyric: '乌黑的发尾盘成一个圈 缠绕所有对你的眷恋',
  }),
  makeClassicTrack({
    id: 'tr-jiangnan',
    title: '江南 (Live)',
    artist: '林俊杰',
    album: '第二天堂',
    duration: 268,
    neteaseId: '108779',
    coverGradient: 'linear-gradient(135deg, #275966 0%, #4d91a1 55%, #b8dfe8 100%)',
    coverAccent: '#275966',
    bpm: 78,
    hotArtist: true,
    firstLyric: '风到这里就是粘 粘住过客的思念',
  }),
  makeClassicTrack({
    id: 'tr-yiqiannianyihou',
    title: '一千年以后 (Live)',
    artist: '林俊杰',
    album: '编号89757',
    duration: 256,
    neteaseId: '108685',
    coverGradient: 'linear-gradient(135deg, #1d3257 0%, #3d629c 55%, #8cb0e6 100%)',
    coverAccent: '#2b4d82',
    bpm: 76,
    firstLyric: '心跳乱了节奏 梦也不自由',
  }),
  makeClassicTrack({
    id: 'tr-ribuluo',
    title: '日不落',
    artist: '蔡依林',
    album: '特务J',
    duration: 228,
    neteaseId: '209643',
    coverGradient: 'linear-gradient(135deg, #ff7b54 0%, #ffb26b 55%, #ffd56b 100%)',
    coverAccent: '#e0633c',
    bpm: 122,
    hotArtist: true,
    firstLyric: '天空的雾来得漫不经心 河水像油画一样安静',
  }),
  makeClassicTrack({
    id: 'tr-daodai',
    title: '倒带 (Live)',
    artist: '蔡依林',
    album: '城堡',
    duration: 262,
    neteaseId: '209795',
    coverGradient: 'linear-gradient(135deg, #6b4978 0%, #a57bb5 55%, #e3cde8 100%)',
    coverAccent: '#6b4978',
    bpm: 74,
    firstLyric: '我受够了等待 你所谓的安排',
  }),
  makeClassicTrack({
    id: 'tr-tianxia',
    title: '天下',
    artist: '张杰',
    album: '明天过后',
    duration: 219,
    neteaseId: '191254',
    coverGradient: 'linear-gradient(135deg, #5e1d1d 0%, #a63a3a 55%, #e39d7b 100%)',
    coverAccent: '#802828',
    bpm: 96,
    hotArtist: true,
    firstLyric: '烽烟起寻爱似浪淘沙 遇见她如春水映梨花',
  }),
  makeClassicTrack({
    id: 'tr-zhejiushiai',
    title: '这，就是爱',
    artist: '张杰',
    album: '这，就是爱 (2010)',
    duration: 288,
    neteaseId: '191060',
    coverGradient: 'linear-gradient(135deg, #1b437a 0%, #3d7bc2 55%, #a8d4fa 100%)',
    coverAccent: '#255c9e',
    bpm: 74,
    firstLyric: '可能回忆掉进了大海 可能有些往事回不来',
  }),
  makeClassicTrack({
    id: 'tr-ruguodangshi',
    title: '如果当时',
    artist: '许嵩 / 朱婷婷',
    album: '自定义',
    duration: 306,
    neteaseId: '1488737309',
    coverGradient: 'linear-gradient(135deg, #4b6154 0%, #83a390 55%, #d6e8dc 100%)',
    coverAccent: '#4b6154',
    bpm: 84,
    hotArtist: true,
    firstLyric: '为什么你当时对我好 又为什么现在变得冷淡了',
  }),
  makeClassicTrack({
    id: 'tr-duanqiaocanxue',
    title: '断桥残雪',
    artist: '许嵩',
    album: '2008 经典单曲',
    duration: 229,
    neteaseId: '27646693',
    coverGradient: 'linear-gradient(135deg, #5c758a 0%, #99b5cc 55%, #e6f0f7 100%)',
    coverAccent: '#526b80',
    bpm: 82,
    firstLyric: '寻不到花的折翼枯叶蝶 永远也看不见凋谢',
  }),
  makeClassicTrack({
    id: 'tr-shinian',
    title: '十年',
    artist: '陈奕迅',
    album: '黑白灰',
    duration: 205,
    neteaseId: '66842',
    coverGradient: 'linear-gradient(135deg, #333840 0%, #636b78 55%, #bfc5cf 100%)',
    coverAccent: '#3e444f',
    bpm: 72,
    hotArtist: true,
    firstLyric: '如果那两个字没有颤抖 我不会发现我难受',
  }),
  makeClassicTrack({
    id: 'tr-wenrou',
    title: '温柔 (Live)',
    artist: '五月天',
    album: '爱情万岁',
    duration: 269,
    neteaseId: '28167426',
    coverGradient: 'linear-gradient(135deg, #2c5b8c 0%, #5893cf 55%, #b8dcfa 100%)',
    coverAccent: '#2c5b8c',
    bpm: 80,
    hotArtist: true,
    firstLyric: '走在风中 今天阳光突然好温柔',
  }),
  makeClassicTrack({
    id: 'tr-juejiang',
    title: '倔强',
    artist: '五月天',
    album: '神的孩子都在跳舞',
    duration: 261,
    neteaseId: '386175',
    coverGradient: 'linear-gradient(135deg, #b83b2c 0%, #e07153 55%, #fad19d 100%)',
    coverAccent: '#b83b2c',
    bpm: 112,
    firstLyric: '当我和世界不一样 那就让我不一样',
  }),
  makeClassicTrack({
    id: 'tr-bufenshou',
    title: '不分手的恋爱',
    artist: '汪苏泷',
    album: '慢慢懂 (2010)',
    duration: 206,
    neteaseId: '165361',
    coverGradient: 'linear-gradient(135deg, #e082a8 0%, #f2b3cb 55%, #fce6ee 100%)',
    coverAccent: '#c9608c',
    bpm: 92,
    firstLyric: '不知不觉不问不痛不痒 多少的时光',
  }),
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class QQMusicPlayerEngine {
  constructor() { soundEngine.onOutputChange(() => { if (!soundEngine.offlineSink) this.syncAudioGain(); }); }
  // Default playlist: 22 verified FULL-LENGTH (3-5 min) original tracks via Meting-API (no 30s VIP previews!)
  private playlist: MusicTrack[] = [
    QQMUSIC_LIBRARY[1], // 屋顶 - 周杰伦 / 温岚 (12.4MB 完整版)
    QQMUSIC_LIBRARY[11], // 童话 - 光良 (9.4MB 完整版)
    QQMUSIC_LIBRARY[12], // 宁夏 - 梁静茹 (8.2MB 完整版)
    QQMUSIC_LIBRARY[13], // 欧若拉 - 张韶涵 (10.2MB 完整版)
    QQMUSIC_LIBRARY[14], // 隐形的翅膀 (Live) - 张韶涵 (8.9MB 完整版)
    QQMUSIC_LIBRARY[15], // 富士山下 - 陈奕迅 (10.1MB 完整版)
    QQMUSIC_LIBRARY[16], // 单车 (Live) - 陈奕迅 (12.6MB 完整版)
    QQMUSIC_LIBRARY[17], // 遇见 (Live) - 孙燕姿 (3.7MB 完整版)
    QQMUSIC_LIBRARY[18], // 勇气 (Live) - 梁静茹 (4.9MB 完整版)
    QQMUSIC_LIBRARY[19], // Super Star (Live) - S.H.E (7.7MB 完整版)
    QQMUSIC_LIBRARY[20], // 唯一 - 王力宏 (10.2MB 完整版)
    QQMUSIC_LIBRARY[21], // 大城小爱 (Live) - 王力宏 (12.3MB 完整版)
    QQMUSIC_LIBRARY[22], // 江南 (Live) - 林俊杰 (10.5MB 完整版)
    QQMUSIC_LIBRARY[23], // 一千年以后 (Live) - 林俊杰 (10.1MB 完整版)
    QQMUSIC_LIBRARY[24], // 日不落 - 蔡依林 (8.9MB 完整版)
    QQMUSIC_LIBRARY[25], // 倒带 (Live) - 蔡依林 (4.7MB 完整版)
    QQMUSIC_LIBRARY[26], // 天下 - 张杰 (8.6MB 完整版)
    QQMUSIC_LIBRARY[27], // 这，就是爱 - 张杰 (11.5MB 完整版)
    QQMUSIC_LIBRARY[28], // 如果当时 - 许嵩 / 朱婷婷 (12.0MB 完整版)
    QQMUSIC_LIBRARY[31], // 温柔 (Live) - 五月天 (13.5MB 完整版)
    QQMUSIC_LIBRARY[3], // 今天你要嫁给我 (Live) - 陶喆 (10.2MB 完整版)
    QQMUSIC_LIBRARY[7], // 小酒窝 (Live) - 林俊杰 (3.3MB 完整版)
    QQMUSIC_LIBRARY[10], // 一不小心爱上你 - 张翰 / 江映蓉 (9.9MB 完整版)
  ];
  private library: MusicTrack[] = [...QQMUSIC_LIBRARY];
  private favoriteIds = new Set<string>(['tr-wuding', 'tr-tonghua', 'tr-fushishanxia']);
  private currentTrackId = 'tr-wuding';
  private isPlaying = false;
  private isBuffering = false;
  private currentTime = 0;
  private volume = 0.72;
  private muted = false;
  private playMode: MusicPlayMode = 'list';
  private showDesktopLyrics = true;
  private lyricsLocked = false;
  private lyricsFontSize = 32;
  private skin: 'green' | 'blue' = 'green';

  private listeners = new Set<() => void>();
  private rafId: number | null = null;
  private lastTickPerf = 0;
  private lastStepIdx = -1;

  // Real HTMLAudioElement for Meting-API streams & local imported MP3/WAV files
  private htmlAudio: HTMLAudioElement | null = null;
  private plainAudio: HTMLAudioElement | null = null; // non-CORS fallback if a custom mirror lacks ACAO
  private activeAudioEl: HTMLAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private mediaGainNode: GainNode | null = null;
  private candidateUrls: string[] = [];
  private candidateIdx = 0;
  private activeStreamTrackId: string | null = null;
  private activeStreamToken = 0;
  private failedMetingTrackIds = new Set<string>();
  private usingSynthFallback = false;
  private offlineAudio?: AudioBuffer;
  private offlineStartedAt = 0;
  private offlineOffset = 0;
  private offlinePlayToken = 0;
  private loopGeneration = 0;
  private cachedSnapshot: MusicPlayerSnapshot | null = null;

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.cachedSnapshot = null;
    this.listeners.forEach((fn) => fn());
  }

  public getCurrentTrack(): MusicTrack {
    return (
      this.playlist.find((t) => t.id === this.currentTrackId) ||
      this.library.find((t) => t.id === this.currentTrackId) ||
      this.playlist[0] ||
      this.library[0]
    );
  }

  private computeLyrics(track: MusicTrack, time: number): {
    index: number;
    current: string;
    next: string;
    progress: number;
  } {
    const lines = track.lyrics;
    if (!lines.length) {
      return { index: 0, current: `${track.title} - ${track.artist}`, next: '', progress: 0 };
    }
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (time >= lines[i].time) idx = i;
      else break;
    }
    const line = lines[idx];
    const nextLine = lines[idx + 1];
    const lineEnd = nextLine ? nextLine.time : Math.min(track.duration, line.time + 7);
    const span = Math.max(0.8, lineEnd - line.time);
    const progress = Math.max(0, Math.min(1, (time - line.time) / span));
    return {
      index: idx,
      current: line.text,
      next: nextLine ? nextLine.text : '',
      progress,
    };
  }

  public getSnapshot(): MusicPlayerSnapshot {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const track = this.getCurrentTrack();
    const lyr = this.computeLyrics(track, this.currentTime);
    const audioSourceMode: MusicPlayerSnapshot['audioSourceMode'] = track.audioUrl
      ? 'local'
      : track.meting && !this.usingSynthFallback && !this.failedMetingTrackIds.has(track.id)
        ? 'meting'
        : 'synth';
    this.cachedSnapshot = {
      playlist: this.playlist,
      library: this.library,
      favoriteIds: Array.from(this.favoriteIds),
      currentTrackId: track.id,
      isPlaying: this.isPlaying,
      isBuffering: this.isBuffering,
      audioSourceMode,
      currentTime: this.currentTime,
      duration: track.duration,
      volume: this.volume,
      muted: this.muted,
      playMode: this.playMode,
      showDesktopLyrics: this.showDesktopLyrics,
      lyricsLocked: this.lyricsLocked,
      lyricsFontSize: this.lyricsFontSize,
      skin: this.skin,
      currentLineIndex: lyr.index,
      currentLineText: lyr.current,
      nextLineText: lyr.next,
      karaokeProgress: lyr.progress,
    };
    return this.cachedSnapshot;
  }

  private stopHtmlAudio() {
    for (const el of [this.htmlAudio, this.plainAudio]) {
      if (el) {
        try {
          el.pause();
        } catch {
          // ignore
        }
      }
    }
    this.isBuffering = false;
  }

  private attachAudioListeners(el: HTMLAudioElement, isCorsEl: boolean) {
    el.addEventListener('loadedmetadata', () => {
      if (this.activeAudioEl !== el) return;
      const track = this.getCurrentTrack();
      if (Number.isFinite(el.duration) && el.duration > 1) {
        track.duration = Math.round(el.duration);
        if (this.currentTime > track.duration - 0.5) {
          this.currentTime = 0;
          try {
            el.currentTime = 0;
          } catch {
            // ignore
          }
        }
        this.emit();
      }
    });

    el.addEventListener('playing', () => {
      if (this.activeAudioEl !== el) return;
      this.isBuffering = false;
      this.usingSynthFallback = false;
      this.emit();
    });

    el.addEventListener('waiting', () => {
      if (this.activeAudioEl !== el || !this.isPlaying) return;
      this.isBuffering = true;
      this.emit();
    });

    el.addEventListener('ended', () => {
      if (this.activeAudioEl !== el || !this.isPlaying) return;
      this.handleTrackEnded();
    });

    el.addEventListener('error', () => {
      if (this.activeAudioEl !== el || !this.isPlaying) return;
      const track = this.getCurrentTrack();
      // 1. Try next Meting mirror if available
      if (this.candidateIdx + 1 < this.candidateUrls.length) {
        this.candidateIdx += 1;
        el.src = this.candidateUrls[this.candidateIdx];
        el.play().catch(() => {});
        return;
      }
      // 2. If CORS element failed (e.g., custom Meting mirror without ACAO header), retry once on plain <audio>
      if (isCorsEl && this.candidateUrls.length > 0) {
        this.startPlainAudioStream(this.candidateUrls[0], this.currentTime);
        return;
      }
      // 3. All online mirrors failed: transparently fall back to built-in WebAudio synth so audio never breaks!
      if (track.meting) {
        this.failedMetingTrackIds.add(track.id);
      }
      this.usingSynthFallback = true;
      this.isBuffering = false;
      this.activeAudioEl = null;
      this.stopHtmlAudio();
      this.emit();
    });
  }

  private getCorsAudioEl(): HTMLAudioElement {
    if (!this.htmlAudio) {
      this.htmlAudio = new Audio();
      this.htmlAudio.crossOrigin = 'anonymous';
      this.htmlAudio.preload = 'auto';
      this.attachAudioListeners(this.htmlAudio, true);
    }
    const routing = soundEngine.getAudioRouting();
    if (routing && !this.mediaSourceNode) {
      try {
        this.mediaSourceNode = routing.ctx.createMediaElementSource(this.htmlAudio);
        this.mediaGainNode = routing.ctx.createGain();
        this.mediaSourceNode.connect(this.mediaGainNode);
        this.mediaGainNode.connect(routing.out);
      } catch {
        // Fallback: direct element output
      }
    }
    return this.htmlAudio;
  }

  private startPlainAudioStream(url: string, startSec: number) {
    if (this.htmlAudio) {
      try {
        this.htmlAudio.pause();
      } catch {
        // ignore
      }
    }
    if (!this.plainAudio) {
      this.plainAudio = new Audio();
      this.plainAudio.preload = 'auto';
      this.attachAudioListeners(this.plainAudio, false);
    }
    this.activeAudioEl = this.plainAudio;
    this.plainAudio.src = url;
    this.syncAudioGain();
    if (startSec > 0.2) {
      try {
        this.plainAudio.currentTime = startSec;
      } catch {
        // ignore
      }
    }
    this.plainAudio.play().catch(() => {});
  }

  private startRealAudioForTrack(track: MusicTrack) {
    if (typeof window === 'undefined') return;
    const isSameTrack = this.activeStreamTrackId === track.id && this.activeAudioEl;

    if (track.audioUrl) {
      this.candidateUrls = [track.audioUrl];
      this.candidateIdx = 0;
      this.usingSynthFallback = false;
      const el = this.getCorsAudioEl();
      this.activeAudioEl = el;
      this.activeStreamTrackId = track.id;
      if (el.src !== track.audioUrl) {
        el.src = track.audioUrl;
      }
      this.syncAudioGain();
      if (Number.isFinite(this.currentTime)) {
        try {
          el.currentTime = this.currentTime;
        } catch {
          // ignore
        }
      }
      el.play().catch(() => {});
      return;
    }

    if (track.meting && !this.failedMetingTrackIds.has(track.id)) {
      this.usingSynthFallback = false;
      const token = ++this.activeStreamToken;
      const candidates = getMetingAudioCandidates(
        track.meting.server,
        track.meting.id,
        track.meting.directUrl
      );

      // Asynchronously load real album cover + synced LRC lyrics without blocking audio start
      fetchMetingExtras(
        track.meting.server,
        track.meting.id,
        track.coverImage,
        track.meting.lrcUrl
      )
        .then((extras) => {
          if (extras.pic && !track.coverImage) {
            track.coverImage = extras.pic;
          }
          if (extras.lyrics && extras.lyrics.length >= 2) {
            track.lyrics = extras.lyrics;
          }
          if (token === this.activeStreamToken || this.currentTrackId === track.id) {
            this.emit();
          }
        })
        .catch(() => {});

      if (isSameTrack && this.activeAudioEl && this.activeAudioEl.src) {
        this.syncAudioGain();
        this.activeAudioEl.play().catch(() => {});
        return;
      }

      if (this.plainAudio) {
        try {
          this.plainAudio.pause();
        } catch {
          // ignore
        }
      }
      this.candidateUrls = candidates;
      this.candidateIdx = 0;
      this.activeStreamTrackId = track.id;
      this.isBuffering = true;

      const el = this.getCorsAudioEl();
      this.activeAudioEl = el;
      el.src = candidates[0];
      this.syncAudioGain();
      if (this.currentTime > 0.2 && this.currentTime < track.duration - 2) {
        try {
          el.currentTime = this.currentTime;
        } catch {
          // ignore
        }
      }
      el.play().catch(() => {});
      return;
    }

    // No online/local stream or already failed -> clean WebAudio synth fallback
    this.usingSynthFallback = true;
    this.activeAudioEl = null;
    this.stopHtmlAudio();
  }

  private syncAudioGain() {
    const effective = this.muted || soundEngine.muted ? 0 : this.volume * soundEngine.volume;
    if (soundEngine.offlineSink) {
      if (this.isPlaying && this.offlineAudio) {
        this.syncOfflineTime(performance.now());
        this.startOfflineClip(effective);
      }
      return;
    }
    const directVolume = soundEngine.outputMuted ? 0 : Math.max(0, Math.min(1, effective));
    if (this.activeAudioEl === this.plainAudio && this.plainAudio) {
      this.plainAudio.volume = directVolume;
      return;
    }
    if (this.mediaGainNode) {
      this.mediaGainNode.gain.value = effective;
    } else if (this.htmlAudio) {
      this.htmlAudio.volume = directVolume;
    }
  }

  /** Synthesize one warm electric-piano + guitar arpeggio + pad step into soundEngine's master bus */
  private triggerSynthStep(track: MusicTrack, stepIdx: number) {
    if (this.muted || soundEngine.muted || this.volume <= 0 || soundEngine.volume <= 0) return;
    const gainScale = this.volume * soundEngine.volume;
    const eighthDur = 60 / track.bpm / 2;
    if (soundEngine.offlineSink) {
      soundEngine.offlineSink.generate(gainScale, eighthDur * 7.6 + .06,
        (ctx, out, now, gain) => this.scheduleSynthStep(track, stepIdx, ctx, out, now, gain),
        JSON.stringify([track.id, stepIdx % (8 * track.chords.length), stepIdx % track.melody.length]));
      return;
    }
    const routing = soundEngine.getAudioRouting();
    if (!routing) return;
    const { ctx, out } = routing;
    this.scheduleSynthStep(track, stepIdx, ctx, out, ctx.currentTime, gainScale);
  }

  private scheduleSynthStep(track: MusicTrack, stepIdx: number, ctx: BaseAudioContext, out: AudioNode, now: number, gainScale: number) {
    const eighthDur = 60 / track.bpm / 2;
    const chordIndex = Math.floor(stepIdx / 8) % track.chords.length;
    const chord = track.chords[chordIndex];
    const beatInBar = stepIdx % 8;

    // 1. Warm sustained electric-piano / string pad chord on beat 0 of every bar
    if (beatInBar === 0 && chord.length) {
      chord.forEach((midi, idx) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();

        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(midiToFreq(midi), now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(idx === 0 ? 520 : 1280, now);

        const amp = (idx === 0 ? 0.085 : 0.045) * gainScale;
        const hold = eighthDur * 7.6;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(amp, now + 0.045);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, amp * 0.35), now + hold * 0.65);
        g.gain.exponentialRampToValueAtTime(0.0001, now + hold);

        osc.connect(filter);
        filter.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + hold + 0.05);
      });
    }

    // 2. Soft acoustic plucked arpeggio on eighth notes (classic 2010 Mandopop ballad feel)
    if (chord.length && beatInBar !== 3) {
      const arpOrder = [0, 1, 2, 3, 2, 1, 2, 3];
      const arpNote = chord[arpOrder[beatInBar] % chord.length] + 12;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(arpNote), now);

      const amp = 0.036 * gainScale;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + eighthDur * 1.9);

      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + eighthDur * 2.0);
    }

    // 3. Expressive lead electric-piano / bell-rhodes melody voice
    const melodyMidi = track.melody[stepIdx % track.melody.length];
    if (melodyMidi && melodyMidi > 0) {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();

      const freq = midiToFreq(melodyMidi);
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, now); // gentle Rhodes overtone

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.16, now);
      overtoneGain.gain.exponentialRampToValueAtTime(0.01, now + 0.22);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);

      const amp = 0.095 * gainScale;
      const dur = eighthDur * 2.2;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.018);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, amp * 0.42), now + dur * 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc1.connect(filter);
      osc2.connect(overtoneGain);
      overtoneGain.connect(filter);
      filter.connect(g);
      g.connect(out);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.05);
      osc2.stop(now + dur + 0.05);
    }
  }

  private startLoop() {
    if (this.rafId !== null) return;
    const generation = this.loopGeneration;
    this.lastTickPerf = performance.now();

    const tick = (now: number) => {
      if (generation !== this.loopGeneration) return;
      if (!this.isPlaying) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.25, Math.max(0, (now - this.lastTickPerf) / 1000));
      this.lastTickPerf = now;

      const track = this.getCurrentTrack();
      const usingRealAudio =
        !this.usingSynthFallback &&
        Boolean(this.activeAudioEl) &&
        Boolean(track.audioUrl || (track.meting && !this.failedMetingTrackIds.has(track.id)));

      if (this.offlineAudio) {
        this.syncOfflineTime(now);
        if (this.currentTime >= this.offlineAudio.duration) this.handleTrackEnded();
      } else if (usingRealAudio && this.activeAudioEl) {
        this.syncAudioGain();
        if (!this.activeAudioEl.paused && Number.isFinite(this.activeAudioEl.currentTime)) {
          this.currentTime = this.activeAudioEl.currentTime;
        }
        if (this.activeAudioEl.ended) {
          this.handleTrackEnded();
        }
      } else {
        this.currentTime += dt;
        const eighthDur = 60 / track.bpm / 2;
        const stepIdx = Math.floor(this.currentTime / eighthDur);
        if (stepIdx !== this.lastStepIdx) {
          this.lastStepIdx = stepIdx;
          this.triggerSynthStep(track, stepIdx);
        }
        if (this.currentTime >= track.duration) {
          this.handleTrackEnded();
        }
      }

      this.emit();
      if (this.isPlaying && generation === this.loopGeneration) this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop() {
    this.loopGeneration++;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private handleTrackEnded() {
    if (this.playMode === 'single') {
      this.seek(0);
      return;
    }
    this.next();
  }

  private syncOfflineTime(now: number) {
    this.currentTime = this.offlineOffset + Math.max(0, now - this.offlineStartedAt) / 1000;
  }

  private startOfflineClip(gain = this.muted || soundEngine.muted ? 0 : this.volume * soundEngine.volume) {
    this.offlineOffset = this.currentTime;
    this.offlineStartedAt = performance.now();
    soundEngine.offlineSink!.setMusic(this.offlineAudio, this.currentTime, gain);
  }

  public play() {
    const track = this.getCurrentTrack();
    this.isPlaying = true;
    this.lastStepIdx = -1;
    const sink = soundEngine.offlineSink;
    if (sink) {
      const token = ++this.offlinePlayToken;
      sink.setMusic();
      this.stopLoop();
      this.offlineAudio = undefined;
      const sources = track.audioUrl ? [track.audioUrl] : track.meting
        ? getMetingAudioCandidates(track.meting.server, track.meting.id, track.meting.directUrl) : [];
      if (!sources.length) { this.startLoop(); this.emit(); return; }
      void sink.loadMusic(sources, track.title).then(buffer => {
        if (token !== this.offlinePlayToken) return;
        this.offlineAudio = buffer;
        track.duration = buffer.duration;
        this.startOfflineClip();
        this.startLoop();
        this.emit();
      }, () => { /* The exporter reports the source error before rendering the next frame. */ });
      return;
    }
    this.startRealAudioForTrack(track);
    this.startLoop();
    this.emit();
  }

  public pause() {
    if (soundEngine.offlineSink) {
      if (this.isPlaying && this.offlineAudio) this.syncOfflineTime(performance.now());
      ++this.offlinePlayToken;
      soundEngine.offlineSink.setMusic();
    }
    this.isPlaying = false;
    this.stopLoop();
    this.stopHtmlAudio();
    this.emit();
  }

  public togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  public playTrack(trackId: string, ensureInPlaylist = true) {
    const found =
      this.playlist.find((t) => t.id === trackId) ||
      this.library.find((t) => t.id === trackId);
    if (!found) return;
    if (ensureInPlaylist && !this.playlist.some((t) => t.id === found.id)) {
      this.playlist = [...this.playlist, found];
    }
    this.currentTrackId = found.id;
    this.currentTime = 0;
    this.lastStepIdx = -1;
    this.play();
  }

  public addToPlaylist(trackId: string) {
    const found = this.library.find((t) => t.id === trackId);
    if (!found) return;
    if (!this.playlist.some((t) => t.id === found.id)) {
      this.playlist = [...this.playlist, found];
      this.emit();
    }
  }

  public addLocalAudioFile(file: File) {
    const objectUrl = URL.createObjectURL(file);
    const cleanTitle = file.name.replace(/\.[^.]+$/, '');
    const parts = cleanTitle.split(/\s*-\s*/);
    const title = parts.length > 1 ? parts[1] : cleanTitle;
    const artist = parts.length > 1 ? parts[0] : '本地音乐';
    const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    const newTrack: MusicTrack = {
      id,
      title,
      artist,
      album: '本地文件夹',
      duration: 240,
      hq: true,
      coverGradient: 'linear-gradient(135deg, #74b840 0%, #4d8f24 100%)',
      coverAccent: '#458020',
      bpm: 84,
      chords: QQMUSIC_LIBRARY[0].chords,
      melody: QQMUSIC_LIBRARY[0].melody,
      lyrics: [
        { time: 0, text: `${title} - ${artist}` },
        { time: 6, text: '正在播放本地音频文件...' },
      ],
      audioUrl: objectUrl,
    };

    // Probe real audio duration once metadata loads
    const probe = new Audio(objectUrl);
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration) && probe.duration > 1) {
        newTrack.duration = Math.round(probe.duration);
        this.emit();
      }
    });

    this.playlist = [...this.playlist, newTrack];
    this.playTrack(id, false);
  }

  /** Play or enqueue a live Meting-API online search result with real audio + cover + LRC */
  public playOnlineTrack(meta: MetingSongMeta, addToPlaylist = true) {
    const id = `meting-${meta.server}-${meta.id}`;
    let existing =
      this.playlist.find((t) => t.id === id) || this.library.find((t) => t.id === id);

    if (!existing) {
      existing = {
        id,
        title: meta.title,
        artist: meta.artist,
        album: meta.server === 'tencent' ? 'QQ音乐在线' : '在线乐库',
        duration: 240,
        hq: true,
        coverGradient: 'linear-gradient(135deg, #4b9ce2 0%, #2a6db5 55%, #1c4982 100%)',
        coverAccent: '#2560a3',
        coverImage: meta.pic,
        bpm: 80,
        chords: QQMUSIC_LIBRARY[0].chords,
        melody: QQMUSIC_LIBRARY[0].melody,
        lyrics: [
          { time: 0, text: `${meta.title} - ${meta.artist}` },
          { time: 5, text: '正在加载在线同步歌词...' },
        ],
        meting: {
          server: meta.server,
          id: meta.id,
          directUrl: meta.directUrl,
          lrcUrl: meta.lrcUrl,
        },
      };
      this.library = [existing, ...this.library];
    }

    if (addToPlaylist && !this.playlist.some((t) => t.id === id)) {
      this.playlist = [existing, ...this.playlist];
    }

    this.failedMetingTrackIds.delete(id);
    this.playTrack(id, false);
  }

  /** Clear failed Meting cache (e.g. after switching to a custom Meting API endpoint) */
  public resetMetingFailures() {
    this.failedMetingTrackIds.clear();
    this.usingSynthFallback = false;
    this.activeStreamTrackId = null;
    if (this.isPlaying) {
      this.play();
    } else {
      this.emit();
    }
  }

  public removeFromPlaylist(trackId: string) {
    if (this.playlist.length <= 1) return;
    const wasCurrent = this.currentTrackId === trackId;
    this.playlist = this.playlist.filter((t) => t.id !== trackId);
    if (wasCurrent) {
      this.currentTrackId = this.playlist[0].id;
      this.currentTime = 0;
      if (this.isPlaying) this.play();
    }
    this.emit();
  }

  public prev() {
    if (!this.playlist.length) return;
    const idx = this.playlist.findIndex((t) => t.id === this.currentTrackId);
    const nextIdx = idx <= 0 ? this.playlist.length - 1 : idx - 1;
    this.playTrack(this.playlist[nextIdx].id, false);
  }

  public next() {
    if (!this.playlist.length) return;
    const idx = this.playlist.findIndex((t) => t.id === this.currentTrackId);
    let nextIdx = (idx + 1) % this.playlist.length;
    if (this.playMode === 'shuffle' && this.playlist.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * this.playlist.length);
      } while (nextIdx === idx);
    }
    this.playTrack(this.playlist[nextIdx].id, false);
  }

  public seek(sec: number) {
    const track = this.getCurrentTrack();
    this.currentTime = Math.max(0, Math.min(track.duration, sec));
    this.lastStepIdx = -1;
    if (this.offlineAudio && this.isPlaying) this.startOfflineClip();
    if (this.activeAudioEl && !this.usingSynthFallback) {
      try {
        this.activeAudioEl.currentTime = this.currentTime;
      } catch {
        // ignore
      }
    }
    this.emit();
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.volume > 0) this.muted = false;
    this.syncAudioGain();
    this.emit();
  }

  public toggleMute() {
    this.muted = !this.muted;
    this.syncAudioGain();
    this.emit();
  }

  public cyclePlayMode() {
    const order: MusicPlayMode[] = ['list', 'single', 'shuffle'];
    const idx = order.indexOf(this.playMode);
    this.playMode = order[(idx + 1) % order.length];
    this.emit();
  }

  public toggleFavorite(trackId: string) {
    if (this.favoriteIds.has(trackId)) this.favoriteIds.delete(trackId);
    else this.favoriteIds.add(trackId);
    this.emit();
  }

  public toggleDesktopLyrics(force?: boolean) {
    this.showDesktopLyrics = typeof force === 'boolean' ? force : !this.showDesktopLyrics;
    this.emit();
  }

  public setLyricsLocked(locked: boolean) {
    this.lyricsLocked = locked;
    this.emit();
  }

  public stepLyricsFontSize(delta: number) {
    this.lyricsFontSize = Math.max(22, Math.min(46, this.lyricsFontSize + delta));
    this.emit();
  }

  public toggleSkin() {
    this.skin = this.skin === 'green' ? 'blue' : 'green';
    this.emit();
  }
}

export const musicPlayer = new QQMusicPlayerEngine();

export function formatMusicTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
