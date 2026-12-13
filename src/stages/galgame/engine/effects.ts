/** Serializable preset ids. The compiler, renderer labels and audition menu share this table. */
export const presets = {
  camera: { push: '缓慢推近', pull: '缓慢拉远', crash: '急速推近', pan: '横摇', tilt: '纵摇', dutch: '倾斜构图',
    handheld: '手持微晃', walk: '步态颠簸', fall: '倒地旋转' },
  transition: { cross: '交叉溶解', black: '淡入黑场', white: '淡入白场', wipe: '横向擦除', down: '纵向擦除',
    blinds: '百叶窗', clock: '时钟扫过', iris: '圆形虹膜', diagonal: '对角线切换', slide: '推移', shutter: '快门', blink: '眨眼开合', sand: '砂砾溶解', ink: '水墨晕染',
    rule: '灰度遮罩', rip: '撕纸', zip: '拉链', page: '书页翻转' },
  effect: { shake: '水平震动', vertical: '垂直震动', quake: '多向剧震', headlights: '车灯掠过',
    white: '白闪', red: '红闪', blackout: '黑闪', invert: '反色冲击', fade: '黑幕淡入' },
  atmosphere: { memory: '旧照片', mono: '黑白', sunset: '黄昏暖调', night: '深夜蓝调', vignette: '暗角',
    blur: '全景失焦', mist: '背景虚化', focus: '前景虚化', film: '胶片颗粒', crt: '扫描线', letterbox: '宽银幕',
    rgb: '色散', glitch: '信号撕裂', wave: '水下折射', heat: '热浪', radial: '径向模糊', streak: '方向模糊' },
  particle: { rain: '细雨', storm: '斜风暴雨', snow: '细雪', blizzard: '暴雪', hail: '冰雹', petals: '樱花',
    leaves: '红叶', fluff: '柳絮', fireflies: '流萤', dust: '浮尘', rays: '日光束', bokeh: '散景光斑',
    embers: '余烬', feathers: '羽毛', bubbles: '气泡', hearts: '爱心', stars: '星芒', shadows: '暗影', fog: '流雾',
    speed: '横向速度线', drop: '坠落速度线', burst: '漫画集中线' },
  framing: { camera: '录影取景器', keyhole: '钥匙孔', binocular: '望远镜', window: '车窗', drops: '镜头水滴' },
  movement: { enter: '立绘淡入', leave: '立绘淡出', left: '左侧滑入', right: '右侧滑入', walk: '步行入场', exit: '跑出画面',
    pop: '探头', hop: '弹跳', tremble: '发抖', nod: '点头', refuse: '摇头', sink: '下沉', lean: '凑近', back: '退后', flip: '转身', breathe: '呼吸', hit: '受击闪白' },
  material: { black: '黑色剪影', white: '白色剪影', ghost: '幻影', hologram: '全息投影', rim: '逆光', warm: '暖光', cool: '冷光',
    afterimage: '残影', spotlight: '聚光灯', cutin: '眼部切入' },
  emote: { exclaim: '惊叹', question: '疑问', sweat: '汗滴', angry: '生气', heart: '心动', silence: '无语',
    idea: '灵光', music: '音符', sleep: '困倦', steam: '冒烟', blush: '脸红' },
  impact: { slash: '一道光痕', cross: '交叉光痕', claw: '爪痕', ring: '冲击环', sparks: '碰撞火花', beam: '光束',
    circle: '魔法阵', fire: '火焰爆发', ice: '冰晶绽放', lightning: '雷电', smoke: '烟尘扩散', crack: '玻璃碎纹', hitstop: '顿帧冲击', slice: '画面错位' },
  lettering: { soft: '逐字淡入', rise: '逐字上浮', stamp: '逐字砸入', cipher: '字符解密', ink: '墨迹显现' },
  style: { gold: '主题色', tremble: '颤动', whisper: '轻声', glow: '辉光', strong: '重音', wave: '波浪', bounce: '弹字',
    glitch: '文字故障', vanish: '淡去', gradient: '渐变色', bold: '加粗', strike: '删除线', underline: '下划线', mark: '荧光笔', outline: '描边' },
  layout: { adv: '底部对话', novel: '小说段落', center: '居中字幕', chapter: '章节卡', vertical: '竖排书信', bubble: '漫画气泡', thoughts: '环绕心声', sfx: '拟声字' },
  box: { shake: '对话框震动', slide: '滑入对话框', name: '名牌切入', memory: '回忆对话框', terminal: '终端', fractured: '破损对话框' },
  prop: { message: '短信', call: '来电', letter: '信笺', evidence: '证物卡', news: '报纸剪报', mail: '电子邮件', place: '时空标记', stat: '属性变化', error: '虚构故障' },
  audio: { lowpass: '低通', radio: '电话滤波', echo: '回声', hall: '空间混响', pan: '左右声像', slow: '降调慢放',
    tape: '唱片停转', stop: '音乐骤停', heartbeat: '心跳', ringing: '耳鸣' },
} as const;
export type Field = keyof typeof presets;
export function ids<K extends Field>(field: K) {
  type Name = Extract<keyof typeof presets[K], string>;
  return Object.keys(presets[field]) as [Name, ...Name[]];
}
export function label(field: Field, name: string): string {
  return (presets[field] as Record<string, string>)[name];
}
export const slots = {
  camera: ['camera'], transition: ['transition'], screen_fx: ['effect', 'atmosphere', 'impact'],
  particle: ['particle', 'framing'], char_anim: ['movement', 'material', 'emote'],
  text_inline: ['lettering', 'style', 'layout'], ui_prop: ['box', 'prop'], audio_fx: ['audio'],
} as const satisfies Record<string, readonly Field[]>;
