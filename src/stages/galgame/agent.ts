import { z } from 'zod';
import { manuscriptEditsSchema } from '../../director/manuscriptEditing.ts';
import { writingFor, saveAudioCueSchema } from '../../director/artifactValidation.ts';
import type { StageAgentProfile } from '../agentProfile.ts';
import { galgame } from './manifest.ts';
import { builtins, SOUND_URLS } from './catalog.ts';
import { operations } from './production.ts';
import { presets } from './engine/effects.ts';

export const example = `// Scene 01 归还
// Beat 01
{"op":"work","title":"寄存的明天","actors":{"lu":{"name":"陆遥","default":"quiet","expressions":{"quiet":"xia.quiet","smile":"xia.smile"}}}}
{"op":"bg.show","id":"hall","asset":"station.night"}
{"op":"audio.play","id":"music","track":"bgm","asset":"piano"}
{"op":"say","id":"intro","text":"寄存柜里，只剩一张明天的票。"}
// Beat 02
{"op":"actor.show","id":"enter","actor":"lu","slot":"right"}
{"op":"say","id":"promise","actor":"lu","text":"那就明天见。","direction":{"camera":"push","cues":[{"phrase":"明天","expression":"smile","sound":"bell"}]}}
{"op":"end","id":"finish","text":"完"}`;
const scriptFormat = '线性 JSONL，每行一条，首条 work 登记作品与角色，其后每条带唯一稳定 id，末条 end。用 // Scene 01 标题 和 // Beat 01 单独标记，每句一拍。';
const manuscriptGuidance = '为连续观看的有声视觉小说写原稿。对白 delivery=spoken，characterId 对应作品角色 ID。旁白用 narration、narrator，道具原文用 onscreen。动作写入 screenAction，明确句中触发词及停顿。不要添加玩家选择。';
const scriptGuidance = `${scriptFormat} 用 inspect_stage 查询具体指令和演出预设。work.assets 把逻辑 ID 映射到 {type:"image"或"audio",src:"asset:项目UUID"}，其余指令只写逻辑 ID。内置素材直接引用，不需要再登记。say 无 actor 即旁白，voice 引用真实配音，direction.cues 的 phrase 必须按出现顺序逐字匹配。durationMs 覆盖自动读时，holdMs 是句尾额外停顿，actionMs 是动作最短时长。调整句尾停顿时只在指定节点增减 holdMs，保留原文和其他行。每次改稿用 test_scene 全稿试跑。end 不占时间，片尾文字请用 say。可用临时素材，但需说明。示例：\n${example}`;
const roles = {
  director: '以线性有声粗剪为目标。和作者确认原稿，再对齐分镜、素材、声音与节拍。保留候选版本，指出待补画面、配音和审片状态，等待作者应用。作者明确要求视频且本轮有导出工具时，导出本集已保存的 16:9 版本，支持 1080p 和 1440p。改稿先试跑并等待应用。提交后以任务状态为准。要求导出原声时用 export_wav，说明已绑定配音的句数和缺口，设备朗读仅供试听。要求纯听故事时先检查屏幕信息、动作反差、删字与无声对白，给出按行定位的旁白或声音提示备选，等待作者选版。导出只使用已有素材，不生成新素材或配音。暂不支持公开发布。',
  writer: manuscriptGuidance,
  art_director: '按场次登记背景、角色差分与道具。保持同一角色的比例、朝向和服装，标出替代素材。生成前遵循授权流程。',
  cinematographer: 'initialLayout 用 background 与 cast，站位为 left、center、right。锚点用 bg、actor:角色ID、dialogue 或 prop。movement 写动作、景别、对白同步点和转场。',
  sound_designer: '用 bgm、bgs 安排跨镜循环，se 和句中声响只触发一次，voice 绑定单句。注明静默与收尾，配音以素材实测时长为准。',
  script_engineer: '从已确认原稿和分镜编排有声粗剪，保留 Scene/Beat、角色 ID 和逐字对白，用 test_scene 验证到片尾并交回候选。',
  qc_reviewer: '按节点、时间码和行号复核字速、遮挡、转场连续性和配音截断。明确区分静音验证、播放和人工听感，未测项写明。',
};
const { proseManuscriptSchema, saveManuscriptSchema, saveStoryboardSchema } = writingFor(galgame.id);
const json = { target: 'draft-07', unrepresentable: 'any' } as const;
export const galgameAgent = {
  ...galgame, roles, manuscriptGuidance, scriptFormat, scriptGuidance,
  skills: {
    'crew-orchestration': roles.director, 'screenlife-beats': manuscriptGuidance, 'chat-dialogue': '按人物口吻分开旁白与说话人，保留逐字原句和称呼。',
    'asset-direction': roles.art_director, 'visual-continuity': '核对前后镜的背景、站位、差分、视线和循环音轨。',
    'screen-cinematography': roles.cinematographer, 'sound-design-beats': roles.sound_designer, 'jsonl-review': `${roles.script_engineer} 逐句核对角色、台词、资源和时长。句中触发词要与原文一致，不能代选剧情分支。`,
    'qc-pacing-audit': roles.qc_reviewer,
  },
  groups: {
    story: { name: '分场与对白', detail: { scriptFormat, example } },
    art: { name: '背景与角色', detail: { images: Object.keys(builtins).filter(k => !Object.prototype.hasOwnProperty.call(SOUND_URLS, k)), slots: ['left','center','right'] } },
    direction: { name: '文字、镜头与演出', detail: presets },
    audio: { name: '配音、配乐与音效', mediaGeneration: true, detail: { sounds: Object.keys(SOUND_URLS), tracks: ['bgm','bgs','se','voice'] } },
  },
  operations: Object.keys(operations), describeOperation(op: string) {
    if (Object.prototype.hasOwnProperty.call(operations, op)) return z.toJSONSchema(operations[op as keyof typeof operations], json);
  },
  parameters: {
    save_manuscript: z.toJSONSchema(saveManuscriptSchema, json), prose_manuscript: z.toJSONSchema(proseManuscriptSchema, json),
    revise_manuscript: z.toJSONSchema(manuscriptEditsSchema, json), save_storyboard: z.toJSONSchema(saveStoryboardSchema, json),
    save_audio_cue: z.toJSONSchema(saveAudioCueSchema, json),
  },
} satisfies StageAgentProfile;
