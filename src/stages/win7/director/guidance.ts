import { DESKTOP_LAUNCH_GUIDANCE, QQ_DRAFT_EXAMPLE, QQ_DRAFT_GUIDANCE } from './stageCapabilities.ts';
import { SCRIPT_FORMAT } from './scriptReference.ts';

const directorGuidance = 'QQ 支持用 type.draft 逐字退格。派工涉及删草稿时，请注明对应 Beat、未发送原文、删后发送的原文及停留要求，脚本需要示例时再查舞台目录。有待核实的动作先查舞台目录，再判断是否缺能力。';

const draftGuidance = '原稿 dialogue.delivery 为 deleted_draft 时，QQ 用 type.draft 保留未发送的原文并逐字删掉；同一 Beat 有明确要发送的内容时将其填入 text 并设 submit:true。按原稿给草稿留出阅读时间；只删不发则用空 text 并省略 submit。查询 inspect_stage({app:"qq",op:"type"}) 可同时取得可执行示例和字段说明。';
const soundGuidance = '优先使用已有键盘与退格反馈、QQ 提示音与项目音频，检查动作自带声音，避免重复响铃。';

export const scriptGuidance = `
${SCRIPT_FORMAT}
编排前先判断关键情节如何落到屏幕上。仅对缺失的参数用 inspect_stage({apps:["qq","ie6"],ops:["type","os.desktop.addFile"]}) 一次查齐。
${DESKTOP_LAUNCH_GUIDANCE}
原稿中的动作说明不能当对白、文件内容或字幕。改名可对同一桌面文件 id 再次调用 os.desktop.addFile 并更新 label。网页搜索用 os.open 打开 ie6（payload.pageId 为 baidu，省略 url），向 ie.search 输入，再点击 ie.search.submit。连续字幕设 blocking:true 或留阅读时间。
先核对必需的图片、声音和视频。不能用括号、文字或提示音替代关键媒体。缺少必要素材时，指出对应场次和具体需求，给出一种保留情绪的低成本改法，交导演协调，勿反复试跑。
${QQ_DRAFT_GUIDANCE}
使用用户指定的图片时，把素材清单中的 ref 原样用在 wallpaperUrl 或 qq.incoming.imageUrl。上传素材的 ref 是 asset:UUID，剧本资源的 ref 是 ./assets/ 下的原始相对路径。添加镜头前，先执行打开相应窗口的步骤，并给界面留出出现时间。非阻塞字幕后可加 wait。没有另行要求时，开场控制在 6–15 秒。保留未要求改动的现有场次。只使用工具给出的素材引用，避免外部资源。`;

export const scriptExamples = `常用指令示例（独立的 JSONL 行）：
{"op":"scene","phase":"desktop","clearWindows":true,"wallpaperUrl":"asset:素材的 UUID"}
{"op":"os.config","clockTime":"22:18","clockDate":"2010/08/15"}
{"op":"subtitle","text":"字幕","duration":2200}
{"op":"wait","ms":2200}
{"op":"audio.sfx","sound":"qq-msg"}
{"op":"qq.login"}
{"op":"qq.incoming","from":"f-2","text":"你看见了吗？","instant":true}
{"op":"cursor.dblclick","target":"qq.friend:f-2","duration":600}
{"op":"camera.focus","target":"window:qq-chat","zoom":1.35,"duration":700}
{"op":"type","target":"qq.chat.input:f-2","text":"你是谁？","cps":8,"submit":true}
${QQ_DRAFT_EXAMPLE}
{"op":"camera.fade","opacity":1,"duration":700}`;

export const roleGuidance = {
  director: '用桌面行为表现人物选择，只使用群主允许的软件。',
  writer: '通过消息、未发出的文字和窗口变化表现人物的选择。',
  art_director: '按 Windows 7 时代的软件外观、屏幕比例和字体准备素材。',
  cinematographer: '安排首帧桌面布局、窗口层级、焦点与光标路线。',
  sound_designer: soundGuidance,
  script_engineer: '先建立登录、开窗和焦点等前置状态，再操作界面。',
  qc_reviewer: '关注窗口遮挡、关键输入与草稿的实际可读时长。',
};

export const manuscriptGuidance = '分场稿的 visualIntent 写明目标窗口和意图。dialogue 只放实际发送、留在草稿、逐字删除或出现在屏幕上的文字，按 delivery 区分。把动作说明写在 screenAction，必需的图片、录音或音乐、音效、视频、搜索、文件改名分别在 requires 标为 image、audio、sound_effect、video、search、rename，选做项不标。';

export const skillGuidance = {
  'screenlife-beats': '写清窗口意图。用输入后删除、草稿犹豫、切窗暴露、光标迟疑和通知打断承载情绪。让观众先读完真话，再看到删改后的客套话。',
  'chat-dialogue': '写明发送者、接收窗口与各聊天窗口的信息差。未发送草稿和正式消息分别写明。',
  'asset-direction': '核对所需软件窗口，统一 Win7 时代质感。',
  'visual-continuity': '统一窗口位置与焦点，保护气泡、输入框和通知，避免窗口覆盖前场伏笔。',
  'screen-cinematography': '每场写明首帧桌面布局、打开的窗口、位置、层级和焦点。每拍列出目标窗口和光标路线。输入框发生关键删改时避开底部字幕，保护窗口标题栏。',
  'sound-design-beats': `显式 audio.play/audio.sfx 的 triggerEventId 需对应触发动作前的 // Event 唯一编号；不能把音频请求本身冒充视觉事件。关键音效不得早于事件，延迟上限 300ms。用 inspect_stage 查询 audio 的真实内置目录；逐轨 audio.volume 使用 id、volume 和 duration 做淡变；audio.stop 只停止自定义轨道，不会停止所有界面声音。`,
  'jsonl-review': `${draftGuidance}登录、开窗、焦点与可见性先于点击输入。validation 跳过草稿和逐字退格且仅解码 audio.play。用 playback 检查草稿、退格节奏和正式消息。`,
};

export const directorOperations = `${directorGuidance}动作试跑包括必要的登录、开窗和素材等前置步骤。退格过程用 playback 验证。`;
