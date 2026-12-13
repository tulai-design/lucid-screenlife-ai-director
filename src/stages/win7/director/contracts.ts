import { z } from 'zod';
import { rectSchema, textSchema, type ContractIssue } from '../../../director/productionContract.ts';
import { win7 } from '../manifest.ts';
import { ACTION_LABELS, directionsIn, SCREEN_ACTIONS } from './screenDirections.ts';
import { BUILTIN_SOUND_IDS } from './soundCatalog.ts';
import { STAGE_CAPABILITIES } from './stageCapabilities.ts';

export const worldStateSchema = z.strictObject({
  clock: z.strictObject({ time: z.string().nullable(), date: z.string().nullable() }),
  wallpaperRef: z.string().max(1000), phase: textSchema(80),
  windows: z.array(z.strictObject({ instanceId: textSchema(120), appId: textSchema(80), title: z.string().max(300), bounds: rectSchema,
    zIndex: z.number().int(), minimized: z.boolean(), maximized: z.boolean() })).max(100),
  focusedWindowId: z.string().nullable(),
}).superRefine((state, ctx) => {
  const ids = state.windows.map(window => window.instanceId);
  if (new Set(ids).size !== ids.length || state.focusedWindowId && !ids.includes(state.focusedWindowId)) {
    ctx.addIssue({ code: 'custom', path: ['focusedWindowId'], message: '焦点必须指向唯一且存在的窗口' });
  }
});

const windows = z.array(z.strictObject({ instanceId: textSchema(120), appId: textSchema(60), bounds: rectSchema, zIndex: z.number().int(), focused: z.boolean() })).max(20);
type Layout = { windows: z.infer<typeof windows> };
type World = z.infer<typeof worldStateSchema>;
type Issue = (code: ContractIssue['code'], path: ContractIssue['path'], message: string) => void;

const builtinSounds = new Set<string>(BUILTIN_SOUND_IDS);
export function registeredAnchor(anchor: string) {
  if (anchor.startsWith('window:') && !Object.values(STAGE_CAPABILITIES).some(capability => (capability.windows as readonly string[]).includes(anchor.slice(7)))) return false;
  return Object.values(STAGE_CAPABILITIES).some(capability => capability.anchors.some(pattern => {
    const regex = '^' + pattern.split(/(<[^>]+>)/g).map(part => part.startsWith('<') ? '[A-Za-z0-9_-]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$';
    return new RegExp(regex).test(anchor);
  }));
}

function checkStoryboard(value: { scenes: { initialLayout: Layout; beats: { anchors: string[]; camera: { focus: string } }[] }[] }, issue: Issue) {
  value.scenes.forEach((scene, si) => {
    const ids = scene.initialLayout.windows.map(window => window.instanceId);
    if (new Set(ids).size !== ids.length) issue('INVALID_CONTRACT', ['scenes', si, 'initialLayout'], '窗口实例重复');
    if (scene.initialLayout.windows.filter(window => window.focused).length > 1) issue('INVALID_CONTRACT', ['scenes', si, 'initialLayout'], '只能有一个焦点窗口');
    for (const window of scene.initialLayout.windows) if (!Object.values(STAGE_CAPABILITIES).some(capability => (capability.windows as readonly string[]).includes(window.appId))) issue('CAPABILITY_MISSING', ['scenes', si, 'initialLayout', window.appId], '未登记的舞台应用');
    scene.beats.forEach((beat, bi) => {
      for (const anchor of [...beat.anchors, beat.camera.focus]) if (!registeredAnchor(anchor)) issue('CAPABILITY_MISSING', ['scenes', si, 'beats', bi, 'anchors'], `未登记锚点 ${anchor}；运行态可见性另由试跑检查`);
    });
  });
}

function checkAudio(value: { cues: { source: { kind: 'builtin'; soundId: string } | { kind: 'asset' }; action: string }[] }, issue: Issue) {
  value.cues.forEach((cue, i) => {
    if (cue.source.kind === 'builtin' && !builtinSounds.has(cue.source.soundId)) issue('CAPABILITY_MISSING', ['cues', i, 'source'], '未登记的内置音源');
    if (cue.action === 'fade') issue('CAPABILITY_MISSING', ['cues', i, 'action'], '当前舞台尚未提供音轨淡变');
  });
}

export const win7Contracts = {
  ...win7,
  delivery: z.enum(['sent', 'draft', 'deleted_draft', 'onscreen']).describe('仅逐字呈现的正文。sent 发出的聊天，draft 保留的草稿，deleted_draft 逐字删除的草稿，onscreen 屏幕上可读的原文。动作、媒体和括号说明写入 screenAction。'),
  requires: z.array(z.enum(SCREEN_ACTIONS)).max(SCREEN_ACTIONS.length).optional().describe('本拍必须实际执行的动作。audio 为真实录音或音乐，sound_effect 可用内置音效。可选设想留在画面说明中。'),
  actionLabels: ACTION_LABELS,
  directionsIn,
  layout: { windows },
  blocking: { cursor: textSchema(1500) },
  world: worldStateSchema,
  checkStoryboard, checkAudio,
  describeLayout(layout: Layout) {
    return layout.windows.map(window => ({ id: window.instanceId, label: window.appId,
      value: `${window.bounds.width} × ${window.bounds.height} · ${window.focused ? '焦点窗口' : `层级 ${window.zIndex}`}` }));
  },
  describeBlocking(beat: { cursor: string }) { return [{ label: '鼠标', value: beat.cursor }]; },
  summarizeWorld(world: World) {
    return `窗口 ${world.windows.map(window => window.title).join('、') || '无'} · ${world.clock.time ?? '系统时间'}`;
  },
  describeWorld(world: World) {
    return [{ label: '时间', value: world.clock.time }, { label: '窗口', value: `${world.windows.length} 个 · ${world.focusedWindowId ?? '桌面'}` }];
  },
  remapWorld(world: World, refs: ReadonlyMap<string, string>) {
    world.wallpaperRef = refs.get(world.wallpaperRef) ?? world.wallpaperRef;
  },
};
