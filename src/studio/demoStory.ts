// The brief, script view and preview all belong to this one bundled story.
export const title = '下一班，明天见';
export const brief = '毕业那天，我拿着二手 DV，想给她拍一段告别。地点在海边的小站，别让他们直接说喜欢。';
export const lines = [
  { speaker: '旁白', text: '毕业那天，我把 DV 对准了夏澄。' },
  { speaker: '我', text: '说点什么吧。等以后想你了，我就倒回来听。' },
  { speaker: '夏澄', text: '那你先把镜头盖打开。' },
];
export const endings = {
  promise: { label: '约好明天', text: '明天再拍一遍吧。我还想穿一次校服。', expression: 'blush' },
  surprise: { label: '留下悬念', text: '奇怪，怎么这盘带子里已经有明天的我们了？', expression: 'quiet' },
} as const;
export type Ending = keyof typeof endings;

export function demoCut(ending: Ending) {
  const last = endings[ending];
  const warm = ending === 'promise';
  const rows = [
    { op: 'work', title, actors: { xia: { name: '夏澄', default: 'quiet', expressions: { quiet: 'xia.quiet', smile: 'xia.smile', blush: 'xia.blush' } } } },
    { id: 'station', op: 'bg.show', asset: 'station.night' },
    { id: 'music', op: 'audio.play', track: 'bgm', asset: 'piano' },
    { id: 'intro', op: 'say', text: lines[0].text, durationMs: 3500, direction: { camera: 'pan', particle: 'dust', lettering: 'soft' } },
    { id: 'farewell', op: 'say', text: lines[1].text, durationMs: 4000, direction: { framing: 'camera', camera: 'handheld', cues: [{ phrase: '想你', pause: 240 }] } },
    { id: 'appear', op: 'actor.show', actor: 'xia', slot: 'right', expression: 'smile' },
    { id: 'lens', op: 'say', actor: 'xia', text: lines[2].text, durationMs: 3200, direction: { transition: 'shutter', box: 'name', cues: [{ phrase: '镜头盖', style: 'gold' }] } },
    { id: 'answer', op: 'say', actor: 'xia', text: last.text, durationMs: 4300, direction: {
      camera: 'push', particle: warm ? 'petals' : 'stars', atmosphere: warm ? 'sunset' : 'crt',
      cues: [{ phrase: '明天', expression: last.expression, style: warm ? 'glow' : 'glitch', sound: 'bell', pause: 320 }],
    } },
    { id: 'end', op: 'end', text: title },
  ];
  const dialogue = [...lines, { speaker: '夏澄', text: last.text }];
  const captions = new Map<number, typeof dialogue[number]>();
  rows.forEach((row, index) => {
    if (row.op === 'say') captions.set(index + 1, dialogue[captions.size]);
  });
  return { script: rows.map(row => JSON.stringify(row)).join('\n'), captions };
}
