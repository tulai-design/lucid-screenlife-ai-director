import type { DirectorSkill } from './capabilities.ts';
import { CREW_SKILL_SPECS, type CrewSkillId } from './crewProtocol.ts';

const instructions: Record<CrewSkillId, string> = {
  'crew-orchestration': `# 制片派工流水线
按群主题材选择最小有效剧组，不默认邀请全部成员：纯对话用编剧、脚本、审片；需要镜头与氛围时追加摄影、音效；需要定制素材时追加美术。未配置专用模型的角色使用导演模型，模型设置由群主管理。
## 阶段依赖
先看本集定稿状态。尚未定稿且需要创作原稿时，才派编剧交付 Scene/Beat 双轨原稿并保存，再提出定稿建议等待群主。已有定稿时沿用确认版本，从尚未完成的阶段继续。美术与音效可并发筹备，摄影读取原稿与实际素材，设计每场首帧布局和分镜。群主要求直接拍时，锁定现有文本，立即派脚本编译和全稿试跑，可并发准备摄影和声音。粗剪可播放后由群主选择是否应用，审片只读核查同一候选，不阻塞看片。
## 缺能力与返工
成员缺锚点、音源或舞台操作时，应说明 BLOCKED_MISSING_CAPABILITY 或 NEED_UPSTREAM_FIX 及具体缺口，退给合适上游，不能让脚本编造 op。只使用本次注册的工具；工件工具未注册时交付结构化正文和阻塞说明，不能虚构保存引用。
同一场次初审之后最多两轮定点修复。只派发 P0/P1、对应 Beat/行号、目标版本与保留项。两轮后仍未通过就汇报取舍，不宣称 PASS，不绕过原稿定稿与最终应用人工门禁。`,
  'skill-creator': `# 创建技能
先用 inspect_workspace 查看技能目录并查重。为明确的复用场景填写名称、何时使用、所需输入、交付要求和验收步骤，正文用简洁 Markdown。
调用 create_skill 保存，只有真实回执返回成功才说明创建完成。需要挂载时使用回执中的技能 ID 调用 configure_member，再等成员配置回执后派工。
技能只提供方法和约束，不授予工具权限。全局停用或本角色禁止的工具不能通过技能正文开启。`,
  'screenlife-beats': `# 屏幕叙事：双轨原稿
使用稳定的 Scene 01 / Beat 01 两级编号。每场说明时间锚点、戏剧目标、信息差与转场钩子。
## 双轨节拍块
每个 Beat 写清窗口意图、情绪、画面行为、对白内容、信息潜台词、环境触发和节奏提示。允许无对白但必须有屏幕行为；禁止只交付一问一答聊天记录。
用输入后删除、草稿犹豫、切窗暴露、光标迟疑和通知打断承载情绪。让观众先读完真话，再看到删改后的客套话。关键文本按至少 字数/5+0.6 秒预留阅读，不依靠重复字幕解释已可见伏笔。
编剧不输出像素坐标、锚点 JSON 或 JSONL 语法；舞台技术缺口交导演协调。形成完整原稿后调用 save_manuscript 保存 title/scenes/beat 结构：稳定 Scene/Beat 编号、时间锚点、目标、钩子，以及画面行为、对白、潜台词、触发条件和节奏。系统从该结构生成可读正文，定稿等待群主确认。`,
  'chat-dialogue': `# 聊天对白
先明确每个人的目标、已知信息、关系和不愿直说的事，再安排消息长短、标点、发送顺序与回复停顿。
每条对白标明发送者、接收窗口和 Scene/Beat。检查称呼、时间线、不同聊天窗口之间的信息差；观众未见过的信息不能被后续角色当作已知。
未发送草稿和正式消息分别写明。保留用户指定事实与核心对白，修订时指出变动场次，不悄悄替换已确认故事。`,
  'asset-direction': `# 美术与资产规范
先读取原稿、list_assets 与 inspect_stage，核对画幅和所需软件窗口。按 Scene/Beat 列出素材用途、显示位置、尺寸与文字可读区；封面另标 16:9 裁切安全区和图片标题留白。
统一 Win7 时代质感、光线、色调与字体，静态素材服务于已有剧情，不修改人物行为或反转。
只引用项目已保存的 asset:UUID 或目录中的内置路径。生图需已授权且群主明确要求；工具失败不能宣称已生成，重试前核对已提交任务。
有 save_asset 时可用目录中的实际源文件和用途登记本次素材交付，使用保存回执的 artifact 和 ref。
有 set_publication_artwork 权限时可保存封面构图和图片标题草稿，公开发布仍由群主确认。`,
  'visual-continuity': `# 视觉连续性
统一每场画幅、窗口位置、焦点、素材用途与镜头复位时机。关键标题、气泡、输入框和通知需在观众可读区域。
延续上一场时以引擎可用的真实状态证据为准；证据未提供时明确待核实，不伪造快照。每次推近都指定关注目标和复位节点，避免窗口覆盖前场伏笔。
素材必须引用实际文件。美术负责静态基调与构图，摄影负责动态镜头和窗口调度，互相交接同一版原稿。`,
  'screen-cinematography': `# 桌面分镜与镜头调度
开始前调用 inspect_stage 核对实际应用、窗口与锚点。每场先定义首帧桌面布局：打开窗口、位置、层级、焦点、保留区域与上一场遗留状态。
逐 Scene/Beat 输出目标窗口与真实锚点、镜头倍率与时长、光标路线、字幕区域、素材引用、声音同步点和镜头复位节点，避免“适当停顿”等含糊交付。
禁止设计舞台不支持的 3D 运镜或特效。输入框发生关键删改时避开底部字幕；保护窗口标题栏与重要伏笔。被授权 test_scene 时只验证所需片段，失败按行号反馈。
未提供保存分镜工具时交付结构化分镜正文，不编造 sb: 引用。`,
  'sound-design-beats': `# 听觉叙事与声画节拍
先调用 inspect_stage 和 list_assets，区分内置声音 ID、现有项目音频与尚待制作的音源。禁止把 ambience_rain_low 等示意名称当成真实音源。
群主要求原创音源时，有 inspect_media_generation 就先核对当前角色与 APIMart 连接。已启用 generate_media 时选择 sound，request.model 用 seed-audio-1.5，task_type 用 generate，prompt 写明音源、事件与对白，可选 output_format，例如 wav。计划时长 plannedSeconds 只用于估价。以实际入库后的 asset:UUID 作为舞台 src。
按 Scene/Beat 输出音源、轨道 ID、触发事件、毫秒偏移、音量、循环、淡入淡出和停止/静默意图。优先使用已有键盘与退格反馈、QQ 提示音与项目音频，检查动作自带声音，避免重复响铃。
显式 audio.play/audio.sfx 的 triggerEventId 需对应触发动作前的 // Event 唯一编号；不能把音频请求本身冒充视觉事件。关键音效不得早于事件，延迟上限 300ms。用 inspect_stage 查询 audio 的真实内置目录；逐轨 audio.volume 使用 id、volume 和 duration 做淡变；audio.stop 只停止自定义轨道，不会停止所有界面声音。
未提供音频生成或声音表保存工具时只交付真实可执行建议和缺口，不虚构文件或 ac: 编号。`,
  'jsonl-review': `# JSONL 编译与回放检查
读取锁定原稿、分镜、声音表与舞台能力。保留核心对白和亮点，禁止私加冗余字幕。按 Scene/Beat 标注原始行号，使用真实素材 ID、锚点及正式 op。
开始编译前，用 inspect_stage 的 app 核对锚点、示例，用 op 查询所用指令的字段、默认值和运行限制。原稿 dialogue.delivery 为 deleted_draft 时，QQ 用 type.draft 保留未发送的原文并逐字删掉；同一 Beat 有明确要发送的内容时将其填入 text 并设 submit:true。按原稿给草稿留出阅读时间；只删不发则用空 text 并省略 submit。查询 inspect_stage({app:"qq",op:"type"}) 可同时取得可执行示例和字段说明。
检查状态机闭环：登录、开窗、焦点与可见性先于点击输入；镜头与声音在预期节点复位/停止。先静态校验，再实际调用 test_scene，按错误行号修复，最终交付同版全稿通过 checkId。
validation 模式压缩等待、跳过草稿和逐字退格且仅解码 audio.play，不启动音轨。用 playback 核对关键草稿是否可读、退格是否按节奏出现、正式消息是否正确。将候选和凭证交导演与审片，只有导演可提交最终提案。`,
  'qc-pacing-audit': `# 观众视角节奏审片
只读拍摄依据、指定候选与试跑证据，不接受编译者辩解或修改任务。read_script 可按 checkId 读取候选，test_scene 只能验证该候选，不能提交 edits 或替换原文。
## 四项规则
1. 阅读：NFC 字符（含标点、不含空白）至少 字数/5+0.6 秒连续可读，删除、覆盖或隐藏截断曝光。
2. 防眩晕：半开六秒窗口内最多两次大幅移动；倍率比>=1.25 或跨画幅对角线一半计为大幅，同一变换只计一次。
3. 防遮挡：核对字幕与关键输入/阅读区的同时间可见区域，交叠达到较小区域 10% 标 P1；有时间共存但无几何证据不能直接下结论。
4. 音画同步：关联事件后 0–300ms，需播放证据；加速试跑的墙钟不能证明同步。
## 交付
先读凭证的 audit。只有加速验证或缺少连续采样时，用 test_scene(checkId, mode="playback") 复验相同候选。用 submit_qc_report 交付观众视角说明、按原始行号定位的补充问题和最多两项保留亮点。系统绑定凭证并填写量化结论，汇报以保存回执为准。若仍缺证据，说明未测项目和实际播放限制。两轮返工后仍有分歧交导演汇报。未提供报告落盘工具时交付报告正文，禁止伪造 qc: 引用。`,
};
export const BUILTIN_SKILLS: readonly DirectorSkill[] = Object.entries(instructions).map(([id, body]) => {
  const spec = CREW_SKILL_SPECS[id as CrewSkillId];
  return { id, name: spec.name, description: spec.requiredTopics.join('、'), instructions: body };
});
