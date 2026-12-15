// The brief, script view and preview all belong to our flagship bundled Galgame story.
export const title = '循环第 17 次的告白';
export const brief = '晚自习后的天台三分钟时间循环：前十六次表白全被离谱意外打断，第 17 次我开二倍速一口气喊完，结果发现林晚一直带着记忆。';
export const lines = [
  { speaker: '旁白', text: '暮色漫过天台护栏。这已经是我被困在表白前最后三分钟的第十七次了。' },
  { speaker: '我', text: '林晚！我喜欢你！不管待会儿停电还是广播串台我都一口气说完啦！' },
  { speaker: '林晚', text: '……嗯，用时四秒二，终于一个结巴都没打。' },
];
export const endings = {
  promise: { label: '循环解除', text: '笨蛋，其实是我偷偷按表帮你重来的。时间终于往前走了——你好呀，男朋友。', expression: 'laugh' },
  surprise: { label: '第 18 次循环', text: '不过语速太快了，刚才那句我没听清。——叮，我们再来第十八次吧？', expression: 'tease' },
} as const;
export type Ending = keyof typeof endings;

export function demoCut(ending: Ending) {
  const last = endings[ending];
  const warm = ending === 'promise';
  const rows = [
    {
      op: 'work',
      title,
      actors: { wan: { name: '林晚', default: 'tease', expressions: { tease: 'linwan.tease', laugh: 'linwan.laugh' } } },
      theme: { accent: '#a8c5ff', paper: '#f4f1ea', ink: '#0e1226', font: 'serif', corners: 'soft', dialogue: 'floating' },
    },
    { id: 'rooftop', op: 'bg.show', asset: 'rooftop.dusk' },
    { id: 'music', op: 'audio.play', track: 'bgm', asset: 'piano' },
    { id: 'intro', op: 'say', text: lines[0].text, durationMs: 3600, direction: { camera: 'pan', particle: 'dust', lettering: 'soft', cues: [{ phrase: '第十七次', style: 'gold' }] } },
    { id: 'confess', op: 'say', text: lines[1].text, durationMs: 3800, direction: { camera: 'crash', particle: 'speed', box: 'shake', cues: [{ phrase: '我喜欢你', style: 'glow', speed: 'fast' }] } },
    { id: 'appear', op: 'actor.show', actor: 'wan', slot: 'right', expression: 'tease' },
    { id: 'judge', op: 'say', actor: 'wan', text: lines[2].text, durationMs: 3300, direction: { transition: 'clock', movement: 'nod', emote: 'idea', cues: [{ phrase: '四秒二', style: 'gold' }] } },
    {
      id: 'answer',
      op: 'say',
      actor: 'wan',
      text: last.text,
      durationMs: 4300,
      direction: {
        camera: 'push',
        particle: warm ? 'stars' : 'burst',
        emote: warm ? 'heart' : 'music',
        atmosphere: warm ? 'sunset' : 'glitch',
        cues: [{ phrase: warm ? '你好呀，男朋友' : '第十八次', expression: last.expression, style: warm ? 'glow' : 'glitch', sound: 'bell', pause: 280 }],
      },
    },
    { id: 'end', op: 'end', text: title },
  ];
  const dialogue = [...lines, { speaker: '林晚', text: last.text }];
  const captions = new Map<number, typeof dialogue[number]>();
  rows.forEach((row, index) => {
    if (row.op === 'say') captions.set(index + 1, dialogue[captions.size]);
  });
  return { script: rows.map(row => JSON.stringify(row)).join('\n'), captions };
}
