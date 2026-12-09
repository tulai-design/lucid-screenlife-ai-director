// QQ音乐 2010/2011 Real Audio Playback & Synced Karaoke Lyrics Engine
// Supports both real MP3/WAV audio (via URL or user-imported local file) and
// warm WebAudio electric-piano + guitar arpeggio + pad accompaniment routed
// through soundEngine's master bus (so Director video recording captures music too!).

import { soundEngine } from './sound';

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
}

export interface MusicPlayerSnapshot {
  playlist: MusicTrack[];
  library: MusicTrack[];
  favoriteIds: string[];
  currentTrackId: string;
  isPlaying: boolean;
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
    title: '今天你要嫁给我',
    artist: '陶喆 / 蔡依林',
    album: '太美丽',
    duration: 272,
    hq: true,
    hasMv: true,
    coverGradient: 'linear-gradient(135deg, #ff99b6 0%, #ffcf96 55%, #fff0c2 100%)',
    coverAccent: '#d95884',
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
    title: '小酒窝(对唱)',
    artist: '林俊杰 / 蔡卓妍',
    album: 'JJ陆',
    duration: 218,
    hq: true,
    hasMv: true,
    hotArtist: true,
    coverGradient: 'linear-gradient(135deg, #ffd4a3 0%, #f59c9c 55%, #b587d1 100%)',
    coverAccent: '#c45e78',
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
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class QQMusicPlayerEngine {
  private playlist: MusicTrack[] = [
    QQMUSIC_LIBRARY[0], // 珊瑚海 - matches screenshot!
    QQMUSIC_LIBRARY[1], // 屋顶
    QQMUSIC_LIBRARY[3], // 今天你要嫁给我
    QQMUSIC_LIBRARY[7], // 小酒窝(对唱)
    QQMUSIC_LIBRARY[8], // 素颜
    QQMUSIC_LIBRARY[9], // 烟花易冷
  ];
  private library: MusicTrack[] = [...QQMUSIC_LIBRARY];
  private favoriteIds = new Set<string>(['tr-shanhuhai', 'tr-suyan']);
  private currentTrackId = 'tr-shanhuhai';
  private isPlaying = false;
  private currentTime = 10; // Starts at 00:10 ("男：海平面远方开始阴霾") just like screenshot!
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

  // Optional real HTMLAudioElement for custom MP3 URLs / local imported files
  private htmlAudio: HTMLAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private mediaGainNode: GainNode | null = null;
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
    this.cachedSnapshot = {
      playlist: this.playlist,
      library: this.library,
      favoriteIds: Array.from(this.favoriteIds),
      currentTrackId: track.id,
      isPlaying: this.isPlaying,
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
    if (this.htmlAudio) {
      try {
        this.htmlAudio.pause();
      } catch {
        // ignore
      }
    }
  }

  private ensureHtmlAudio(track: MusicTrack) {
    if (!track.audioUrl || typeof window === 'undefined') return;
    if (!this.htmlAudio) {
      this.htmlAudio = new Audio();
      this.htmlAudio.crossOrigin = 'anonymous';
    }
    if (this.htmlAudio.src !== track.audioUrl) {
      this.htmlAudio.src = track.audioUrl;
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
    this.syncAudioGain();
  }

  private syncAudioGain() {
    const effective = this.muted || soundEngine.muted ? 0 : this.volume * soundEngine.volume;
    if (this.mediaGainNode) {
      this.mediaGainNode.gain.value = effective;
    } else if (this.htmlAudio) {
      this.htmlAudio.volume = Math.max(0, Math.min(1, effective));
    }
  }

  /** Synthesize one warm electric-piano + guitar arpeggio + pad step into soundEngine's master bus */
  private triggerSynthStep(track: MusicTrack, stepIdx: number) {
    if (this.muted || soundEngine.muted || this.volume <= 0 || soundEngine.volume <= 0) return;
    const routing = soundEngine.getAudioRouting();
    if (!routing) return;
    const { ctx, out } = routing;
    const now = ctx.currentTime;
    const gainScale = this.volume * soundEngine.volume;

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
    this.lastTickPerf = performance.now();

    const tick = (now: number) => {
      if (!this.isPlaying) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.25, Math.max(0, (now - this.lastTickPerf) / 1000));
      this.lastTickPerf = now;

      const track = this.getCurrentTrack();
      if (track.audioUrl && this.htmlAudio) {
        this.syncAudioGain();
        this.currentTime = this.htmlAudio.currentTime || this.currentTime + dt;
        if (this.htmlAudio.ended || this.currentTime >= track.duration) {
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
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop() {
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

  public play() {
    const track = this.getCurrentTrack();
    this.isPlaying = true;
    this.lastStepIdx = -1;
    if (track.audioUrl) {
      this.ensureHtmlAudio(track);
      if (this.htmlAudio) {
        this.htmlAudio.currentTime = this.currentTime;
        this.htmlAudio.play().catch(() => {});
      }
    } else {
      this.stopHtmlAudio();
    }
    this.startLoop();
    this.emit();
  }

  public pause() {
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
    if (track.audioUrl && this.htmlAudio) {
      this.htmlAudio.currentTime = this.currentTime;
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
