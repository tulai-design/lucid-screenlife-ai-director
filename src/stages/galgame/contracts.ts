import { z } from 'zod';
import { contentHashSchema, msSchema, textSchema, type ContractIssue } from '../../director/productionContract.ts';
import { galgame } from './manifest.ts';
import { SOUND_URLS } from './catalog.ts';
import { id } from './engine/protocol.ts';

const cast = z.array(z.strictObject({ actor: id, slot: z.enum(['left', 'center', 'right']), expression: id })).max(3);
const layout = { background: id.nullable(), cast };
const world = z.strictObject({ ...layout, node: id, cutDigest: contentHashSchema, durationMs: msSchema });
type World = z.infer<typeof world>;
type Layout = Pick<World, 'background' | 'cast'>;
type Issue = (code: ContractIssue['code'], path: ContractIssue['path'], message: string) => void;

export const galgameContracts = {
  ...galgame,
  delivery: z.enum(['spoken', 'narration', 'onscreen']).describe('角色说话用 spoken，旁白用 narration，信件等道具正文用 onscreen。characterId 填角色逻辑 ID 或 narrator。'),
  requires: z.array(z.enum(['image', 'audio', 'sound_effect'])).max(3).optional(),
  actionLabels: { image: '展示背景或角色', audio: '配音或配乐', sound_effect: '播放音效' },
  directionsIn: () => [], layout, blocking: { movement: textSchema(1500) }, world,
  checkStoryboard(value: { scenes: { initialLayout: Layout; beats: { anchors: string[]; camera: { focus: string } }[] }[] }, issue: Issue) {
    value.scenes.forEach((scene, si) => {
      const { cast } = scene.initialLayout;
      for (const field of ['actor', 'slot'] as const) if (new Set(cast.map(a => a[field])).size !== cast.length) {
        issue('INVALID_CONTRACT', ['scenes', si, 'initialLayout', 'cast'], '同一角色和站位只能出现一次');
      }
      scene.beats.forEach((beat, bi) => {
        for (const ref of [...beat.anchors, beat.camera.focus]) if (!/^(bg|dialogue|prop|actor:[a-zA-Z][\w.-]{0,79})$/.test(ref)) {
          issue('CAPABILITY_MISSING', ['scenes', si, 'beats', bi, 'anchors'], `未知画面锚点 ${ref}`);
        }
      });
    });
  },
  checkAudio(value: { cues: { trackId: string; source: { kind: 'builtin'; soundId: string } | { kind: 'asset' }; action: string }[] }, issue: Issue) {
    value.cues.forEach(({ source, action, trackId }, i) => {
      if (source.kind === 'builtin' && /^(?:voice|配音|人声|对白)(?:$|[_.:-])/i.test(trackId)) issue('CAPABILITY_MISSING', ['cues', i, 'source'], '配音轨只能使用已入库的人声录音，不能用内置音效代替');
      if (source.kind === 'builtin' && !Object.prototype.hasOwnProperty.call(SOUND_URLS, source.soundId)) issue('CAPABILITY_MISSING', ['cues', i, 'source'], '未登记的内置音源');
      if (action === 'fade') issue('CAPABILITY_MISSING', ['cues', i, 'action'], '当前粗剪不支持自定义淡变');
    });
  },
  describeLayout({ background, cast }: Layout) {
    return [{ id: 'bg', label: '背景', value: background ?? '黑场' }, ...cast.map(a => ({ id: a.actor, label: a.actor, value: `${a.slot} · ${a.expression}` }))];
  },
  describeBlocking(beat: { movement: string }) { return [{ label: '调度', value: beat.movement }]; },
  summarizeWorld(state: World) { return `${state.node} · ${state.background ?? '黑场'} · ${state.cast.map(a => a.actor).join('、') || '空镜'}`; },
  describeWorld(state: World) { return this.describeLayout(state); },
  remapWorld(_world: World, _refs: ReadonlyMap<string, string>) { /* All world references are logical IDs. */ },
};
