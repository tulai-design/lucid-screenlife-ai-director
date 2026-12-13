import { ids, label, type Field } from '../engine/effects.ts';
import { directionSchema, type Direction, type Story } from '../engine/protocol.ts';
import type { Run } from '../engine/run.ts';

export const categories = {
  镜头: ['camera'], 转场: ['transition'], 画面: ['effect','atmosphere'], 环境: ['particle','framing'], 角色: ['movement','material','emote'],
  冲击: ['impact'], 文字: ['lettering','style','layout'], 界面: ['box','prop'], 声音: ['audio'],
} as const satisfies Record<string, readonly Field[]>;
export type Category = keyof typeof categories;
export const groups = Object.keys(categories) as Category[];
export interface Sample { name: string; code: string; run: Run }

// Auditions borrow art and music, never nodes, choices or progress from the live session.
export function samples(story: Story, gallery: Run[], group: Category): Sample[] {
  const base = gallery.find(item => Object.values(item.frame.world.actors).length) ?? gallery[0];
  if (!base) return [];
  const actor = Object.values(base.frame.world.actors)[0]?.actor;
  const sound = gallery.find(item => item.frame.sounds.length)?.frame.sounds[0];
  const phrase = '最后一班列车';
  const results: Sample[] = [];
  function add(code: string, name: string, spec: unknown, text = `雾散了。你看，${phrase}正从海的那一边驶来。`) {
    const direction = directionSchema.parse(spec);
    const frame = { ...base.frame, node: `preview.${code}`, sounds: direction.audio && sound ? [sound] : [],
      prompt: { kind: 'say' as const, speaker: actor, text, direction } };
    results.push({ code, name, run: { ...base, frame } });
  }
  for (const field of categories[group]) {
    for (const id of ids(field)) {
      const code = `${field}.${id}`, name = label(field, id);
      if (field === 'transition' && id === 'rule') {
        const example = gallery.find(item => item.frame.prompt.kind === 'say' && item.frame.prompt.direction?.mask)?.frame.prompt;
        const mask = example?.kind === 'say' ? example.direction?.mask : base.frame.world.background;
        if (mask) add(code, name, { transition: id, mask });
      } else if (field === 'style') add(code, name, { cues: [{ phrase, style: id }] });
      else if (field === 'prop') {
        const titles: Record<string, string> = { place: story.manifest.chapter, call: '夏澄', stat: '信任', error: '雾港站 · 信号中断',
          letter: '致十年后的你', mail: '未寄出的信', news: '海岸线今夜复通', evidence: '单程票　№ 0731', message: '夏澄' };
        const lines: Record<string, string> = { place: '七月三十一日 · 雨 · 23:50', stat: '＋ 1', call: '正在呼叫…', error: '列车时刻表已丢失。', evidence: '雾港　→　旧海岸' };
        add(code, name, { prop: { type: id, title: titles[id], body: lines[id] ?? '如果还能重来一次，你会在哪一站下车？' } });
      } else if (field === 'layout' && id === 'chapter') add(code, name, { layout: id }, '终章　雾港的夏天');
      else if (field === 'layout' && id === 'sfx') add(code, name, { layout: id }, '咔嚓——！');
      else add(code, name, { [field]: id });
    }
  }
  if (group === '界面') {
    const code = 'choice.timer';
    const frame = { ...base.frame, node: `preview.${code}`, sounds: [], prompt: {
      kind: 'choice' as const, text: '车门即将关闭。', timer: { ms: 6000, fallback: 'stay' },
      options: [{ id: 'board', text: '踏上列车' }, { id: 'stay', text: '留在站台' },
        { id: 'locked', text: '和她一起上车', locked: '还缺一张车票' }],
    } };
    results.push({ code, name: '限时选择', run: { ...base, frame } });
  }
  if (group === '文字') {
    add('draft', '删除重写', { draft: '你可不可以别走？' }, '……一路顺风。');
    add('cue.pace', '停顿与变速', { cues: [{ phrase: '雾散了', speed: 'slow' }, { phrase, speed: 'instant', pause: 500 }] });
    add('cue.ruby', '旁注', { cues: [{ phrase, ruby: '唯一的机会' }] });
    const expression = actor && Object.keys(story.manifest.actors[actor].expressions).find(key => key !== story.manifest.actors[actor].default);
    if (expression || sound) add('cue.sync', '句中联动', { cues: [{ phrase, sound, expression, shake: true, style: 'gold', pause: 500 }] });
  }
  return results;
}
export function effectsOf(d?: Direction) {
  if (!d) return '对话';
  const names: string[] = [];
  for (const fields of Object.values(categories)) for (const field of fields) {
    if (field === 'style') continue;
    const value = field === 'prop' ? d.prop?.type : d[field];
    if (value) names.push(label(field, value));
  }
  for (const cue of d.cues ?? []) {
    if (cue.style) names.push(label('style', cue.style));
    if (cue.ruby) names.push('旁注');
    if (cue.pause) names.push('停顿');
    if (cue.speed) names.push('变速');
    if (cue.expression || cue.sound || cue.shake) names.push('联动');
  }
  if (d.draft) names.push('重写');
  return [...new Set(names)].join(' · ') || '对话';
}
