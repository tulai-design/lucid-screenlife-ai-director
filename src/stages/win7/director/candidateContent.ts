import type { ProductionArtifact } from '../../../director/artifactProtocol.ts';
import { parseDirectorScript } from './parser.ts';
import { SOUND_URLS } from './soundCatalog.ts';
import type { DirectorStep } from './types';
import type { ContractIssue } from '../../../director/productionContract.ts';
import { ACTION_LABELS, directionsIn, spokenText, type ScreenAction } from './screenDirections.ts';
import { candidateBeat, evidenceLayout, stageStepLocation } from '../../../director/stageEvidence.ts';

type Manuscript = Extract<ProductionArtifact, { kind: 'manuscript' }>;
type Dialogue = Manuscript['body']['scenes'][number]['beats'][number]['dialogue'][number];
type Display = { text: string; delivery: Dialogue['delivery']; speakers?: string[]; line: number };
type Beat = { line: number; displays: Display[]; actions: Set<ScreenAction> };
const actionHints: Record<ScreenAction, string> = {
  image: '用 qq.incoming.imageUrl、照片查看器或壁纸展示已有图片', audio: '用 audio.play 播放已有音源',
  sound_effect: '用 audio.sfx 或 audio.play 播放声音', video: '用 video.play 播放已有视频',
  search: '打开 ie6 的 baidu 页后向 ie.search 输入搜索词', rename: '用 os.desktop.addFile 保留同一 id 并更新 label',
};
const builtinEffects = new Set<string>(Object.values(SOUND_URLS));
const deliveryHints = { sent: '已发送的对白', draft: '保留的草稿', deleted_draft: '逐字删除的草稿（type.draft）', onscreen: '可读的屏幕文字' };
const normalize = (value: string) => value.normalize('NFC').replace(/\r\n/g, '\n').trim();
const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

/** Check what the operations actually express. Runtime visibility and audibility still need playback. */
export function candidateIssues(script: string, manuscript: Manuscript) {
  const { steps } = parseDirectorScript(script);
  const layout = evidenceLayout(script, steps);
  const beats = new Map<string, Beat>();
  const friends = new Map<string, string>();
  const files = new Map<string, string>();
  const problems: ContractIssue[] = [];
  let self = ['me'], muted = false, previousSubtitle: number | undefined;
  function issue(key: string, line: number | undefined, field: string, message: string) {
    if (problems.length >= 30) return;
    const [sceneId, beatId] = key.split('/');
    problems.push({ code: 'INVALID_CONTRACT', path: ['candidate', key, field], ...(beatId && { scene: { sceneId, beatId } }),
      ...(line && { lines: { start: line, end: line } }), message: `${key} ${message}`.slice(0, 500) });
  }
  for (const [index, row] of steps.entries()) {
    const { line } = row;
    const location = stageStepLocation(layout, line);
    const { sceneId, beatId } = candidateBeat(location);
    const key = location.sceneId === '初始化' ? '初始化' : `${sceneId}/${beatId}`;
    const beat: Beat = beats.get(key) ?? { line, displays: [], actions: new Set() };
    beats.set(key, beat);
    const next = steps[index + 1]?.step;
    const incoming = (id: string) => [id, friends.get(id) ?? id];
    function display(text: unknown, delivery: Display['delivery'] = 'onscreen', speakers?: string[]) {
      if (!nonempty(text)) return;
      const tags = directionsIn(text);
      if (tags.length) {
        issue(key, line, 'direction', `把${ACTION_LABELS[tags[0]]}写成了文字说明。${actionHints[tags[0]]}。缺素材时告知导演，保留原稿。`);
        return;
      }
      beat.displays.push({ text: normalize(text), delivery, speakers, line });
    }
    let simultaneousSubtitle = false;
    function inspect(step: DirectorStep) {
      switch (step.op) {
        case 'parallel': step.steps.forEach(inspect); break;
        case 'qq.profile': if (step.nickname) self = ['me', step.nickname]; break;
        case 'qq.friends':
          if (step.mode !== 'merge') friends.clear();
          for (const friend of step.friends) if (friend?.id && friend.nickname) friends.set(friend.id, friend.nickname);
          break;
        case 'qq.incoming':
          display(step.text, 'sent', incoming(step.from));
          if (nonempty(step.imageUrl)) beat.actions.add('image');
          break;
        case 'qq.history':
          for (const item of step.messages) if (item) display(item.text, item.sender === 'system' ? 'onscreen' : 'sent',
            item.sender === 'me' ? self : [...incoming(step.targetId), item.senderName ?? '']);
          break;
        case 'type': {
          const chat = step.target?.startsWith('qq.chat.input:');
          const sends = step.submit === true || (row.step === step && next?.op === 'key' && next.key === 'Enter' && !next.shift);
          if (chat) display(step.draft, 'deleted_draft', self);
          display(step.text, chat ? sends ? 'sent' : 'draft' : 'onscreen', chat ? self : undefined);
          if (step.target === 'ie.search' && nonempty(step.text)) beat.actions.add('search');
          break;
        }
        case 'os.open':
          if (step.appId === 'notepad') { display(step.payload?.content); display(step.payload?.title); }
          if ((step.appId === 'meitu-kankan' && nonempty(step.payload?.initialPhoto?.url)) ||
              (step.appId === 'meitu-xiuxiu' && nonempty(step.payload?.photoUrl))) beat.actions.add('image');
          break;
        case 'os.balloon': case 'os.dialog': display(step.title); display(step.message); break;
        case 'os.desktop.reset': files.clear(); break;
        case 'os.desktop.addFile':
          if (files.has(step.id) && files.get(step.id) !== step.label) beat.actions.add('rename');
          files.set(step.id, step.label);
          display(step.label);
          if (nonempty(step.content) && directionsIn(step.content).length) display(step.content);
          break;
        case 'os.wallpaper': if (nonempty(step.url)) beat.actions.add('image'); break;
        case 'scene': if (nonempty(step.wallpaperUrl)) beat.actions.add('image'); break;
        case 'audio.silence': muted = step.muted; break;
        case 'audio.sfx': if (!muted) beat.actions.add('sound_effect'); break;
        case 'audio.play':
          if (!muted && step.volume !== 0 && nonempty(step.src)) {
            if (!builtinEffects.has(step.src)) beat.actions.add('audio');
            beat.actions.add('sound_effect');
          }
          break;
        case 'video.play': if (nonempty(step.src)) beat.actions.add('video'); break;
        case 'subtitle':
          if (simultaneousSubtitle) issue(key, line, 'subtitle', '同一并行步骤有多条字幕，请拆开并留出阅读时间。');
          else if (previousSubtitle) issue(key, line, 'subtitle', `第 ${previousSubtitle} 行字幕会立即被覆盖。给上一条设置 blocking:true 或加入阅读等待。`);
          simultaneousSubtitle = true;
          previousSubtitle = step.text && !step.blocking ? line : undefined;
          display(step.text);
          break;
      }
    }
    // Only flag immediate overwrites. Unknown runtime timings cannot establish a reading duration.
    if (row.step.op !== 'subtitle' && row.step.op !== 'parallel' && !(row.step.op === 'wait' && !row.step.ms)) previousSubtitle = undefined;
    inspect(row.step);
  }
  for (const scene of manuscript.body.scenes) for (const source of scene.beats) {
    const key = `${scene.id}/${source.id}`;
    const beat = beats.get(key);
    const required = new Set([...source.requires ?? [], ...directionsIn(source.screenAction)]);
    const displays = beat?.displays.slice() ?? [];
    for (const dialogue of source.dialogue) {
      const { characterId, delivery, text } = dialogue;
      for (const tag of directionsIn(text)) required.add(tag);
      const expected = normalize(spokenText(text));
      if (!expected) continue;
      const match = displays.findIndex(item => {
        if (delivery === 'onscreen') return item.delivery === 'onscreen' && item.text.includes(expected);
        if (item.delivery !== delivery || item.text !== expected) return false;
        if (item.speakers?.includes(characterId)) return true;
        // The manuscript may use a character ID while the QQ profile uses a screen name.
        if (self.includes(characterId) || friends.has(characterId) || [...friends.values()].includes(characterId)) return false;
        return item.speakers?.includes('me');
      });
      if (match === -1) {
        const misplaced = displays.find(item => item.text.includes(expected));
        issue(key, misplaced?.line ?? beat?.line, delivery, `缺少${characterId}的${delivery in deliveryHints ? deliveryHints[delivery as keyof typeof deliveryHints] : delivery}「${text.slice(0, 150)}」。${misplaced ? '请核对发言人和呈现方式。' : '请在本拍还原原文。'}`);
      } else if (delivery !== 'onscreen') displays.splice(match, 1);
    }
    for (const action of required) if (!beat?.actions.has(action)) {
      issue(key, beat?.line, action, `缺少${ACTION_LABELS[action]}。${actionHints[action]}。缺少必要素材时请交导演说明取舍。`);
    }
    if (!beat && !required.size && !source.dialogue.length) issue(key, undefined, 'beat', '此拍没有舞台步骤，请还原画面行为。');
  }
  return problems;
}
