import type { StageAgentProfile } from '../stages/agentProfile.ts';
import type { DirectorSkill } from './capabilities.ts';
import { CREW_SKILL_SPECS, type CrewSkillId } from './crewProtocol.ts';

const instructions: Record<CrewSkillId, string> = {
  'crew-orchestration': `# 制片派工流水线
先陪作者讨论具体故事、人物和篇幅。只在当前步骤有明确交付物时派工，派工会自动邀请。写作阶段只需要编剧。开拍才需要脚本，审片等有了候选再请。需要镜头与氛围时追加摄影、音效，需要定制素材时追加美术。未配置专用模型的角色使用导演模型，模型设置由群主管理。
## 阶段依赖
先看本集定稿状态。尚未定稿且需要创作原稿时，才派编剧按作者指定的体裁交付并保存，系统自动展示原稿供群主审阅。已有定稿时沿用确认版本，从尚未完成的阶段继续。美术与音效可并发筹备，摄影读取原稿与实际素材，设计每场首帧布局和分镜。群主要求直接拍时，锁定现有文本，立即派脚本编译和全稿试跑，可并发准备摄影和声音。粗剪可播放后由群主选择是否应用，审片只读核查同一候选，不阻塞看片。
## 缺能力与返工
成员缺锚点、音源或舞台操作时，应说明 BLOCKED_MISSING_CAPABILITY 或 NEED_UPSTREAM_FIX 及具体缺口，退给合适上游，不能让脚本编造 op。只使用本次注册的工具；工件工具未注册时交付结构化正文和阻塞说明，不能虚构保存引用。
同一场次初审之后最多两轮定点修复。只派发 P0/P1、对应 Beat/行号、目标版本与保留项。两轮后仍未通过就汇报取舍，不宣称 PASS，不绕过原稿定稿与最终应用人工门禁。`,
  'skill-creator': `# 创建技能
先用 inspect_workspace 查看技能目录并查重。为明确的复用场景填写名称、何时使用、所需输入、交付要求和验收步骤，正文用简洁 Markdown。
调用 create_skill 保存，只有真实回执返回成功才说明创建完成。需要挂载时使用回执中的技能 ID 调用 configure_member，再等成员配置回执后派工。
技能只提供方法和约束，不授予工具权限。全局停用或本角色禁止的工具不能通过技能正文开启。`,
  'screenlife-beats': `# 屏幕叙事：双轨原稿
作者要小说时直接写连续正文，保存 markdown 和空 scenes，跳过下面的分场规范。
分场稿使用稳定的 Scene 01 / Beat 01 两级编号。每场说明时间锚点、戏剧目标、信息差与转场钩子。
## 双轨节拍块
每个 Beat 写清画面意图、情绪、画面行为、对白内容、信息潜台词、环境触发和节奏提示。允许无对白但必须有可感知的变化。
用动作、停顿和信息出现的先后表达情绪。关键文本按至少 字数/5+0.6 秒预留阅读，不依靠重复字幕解释已可见伏笔。
编剧不输出像素坐标、锚点 JSON 或 JSONL 语法；舞台技术缺口交导演协调。局部修订时只提交指定位置的 edits，精确复制原句，不改动其他节拍。首次写作或整稿重写时，形成完整原稿后调用 save_manuscript 保存 title/scenes/beat 结构：稳定 Scene/Beat 编号、时间锚点、目标、钩子，以及画面行为、对白、潜台词、触发条件和节奏。系统从该结构生成可读正文，定稿等待群主确认。`,
  'chat-dialogue': `# 人物对白
先明确每个人的目标、已知信息、关系和不愿直说的事，再安排措辞、节奏、称呼和停顿。
每条对白标明人物和 Scene/Beat。核对人物间的信息差和时间线，角色只能依据自己已经知道的事实行动。
保留用户指定事实与核心对白，修订时指出变动场次，不悄悄替换已确认故事。`,
  'asset-direction': `# 美术与资产规范
先读取原稿、list_assets 与 inspect_stage，核对画幅和舞台支持的呈现形式。按 Scene/Beat 列出素材用途、显示位置、尺寸与文字可读区；封面另标 16:9 裁切安全区和图片标题留白。
统一视觉基调、光线、色调与字体，静态素材服务于已有剧情，不修改人物行为或反转。
只引用项目已保存的 asset:UUID 或目录中的内置路径。生图需已授权且群主明确要求；工具失败不能宣称已生成，重试前核对已提交任务。
新生成的媒体已自动保存为工件，直接使用生成回执中的引用。交付其他已有素材时可用 save_asset 登记真实源文件和用途。
有 set_publication_artwork 权限时可保存封面构图和图片标题草稿，公开发布仍由群主确认。`,
  'visual-continuity': `# 视觉连续性
统一每场画幅、画面元素位置、焦点、素材用途与镜头复位时机。关键信息始终位于观众可读区域。
延续上一场时以引擎可用的真实状态证据为准；证据未提供时明确待核实，不伪造快照。每次推近都指定关注目标和复位节点，避免遮挡前场伏笔。
素材必须引用实际文件。美术负责静态基调与构图，摄影负责动态镜头和画面调度，互相交接同一版原稿。`,
  'screen-cinematography': `# 分镜与镜头调度
开始前调用 inspect_stage 核对实际能力与锚点。每场先定义首帧构图、可见元素、保留区域与上一场遗留状态。
逐 Scene/Beat 输出关注目标与真实锚点、镜头倍率与时长、画面动作、字幕区域、素材引用、声音同步点和镜头复位节点，避免“适当停顿”等含糊交付。
仅使用舞台支持的运镜和特效。字幕需避开关键内容。被授权 test_scene 时只验证所需片段，失败按行号反馈。
未提供保存分镜工具时交付结构化分镜正文，不编造 sb: 引用。`,
  'sound-design-beats': `# 听觉叙事与声画节拍
先调用 inspect_stage 和 list_assets，区分内置声音 ID、现有项目音频与尚待制作的音源。禁止把 ambience_rain_low 等示意名称当成真实音源。
群主指定 Fish Audio 或项目声音档案时，使用已授权的 generate_speech。已编排的台词按节点生成候选并交给群主试听确认，独立短语音用 text。若缺少权限或档案，说明缺项，不擅自换供应商。
群主要求原创音源时，有 inspect_media_generation 就先核对当前角色与 APIMart 连接。已启用 generate_media 时选择 sound，request.model 用 seed-audio-1.5，task_type 用 generate，prompt 写明音源、事件与对白，可选 output_format，例如 wav。计划时长 plannedSeconds 只用于估价。以实际入库后的 asset:UUID 引用已保存的音源。
按 Scene/Beat 输出音源、轨道 ID、触发事件、毫秒偏移、音量、循环、淡入淡出和停止/静默意图。
关键音效与实际触发事件关联，不能早于事件，延迟上限 300ms。按舞台能力核对可用的轨道控制方式。
未提供音频生成或声音表保存工具时只交付真实可执行建议和缺口，不虚构文件或 ac: 编号。`,
  'jsonl-review': `# JSONL 编译与回放检查
读取锁定原稿、分镜、声音表与舞台能力。保留核心对白和亮点，禁止私加冗余字幕。按 Scene/Beat 标注原始行号，使用真实素材 ID、锚点及正式 op。
仅对不确定的锚点和参数用 inspect_stage 的 apps 和 ops 一次查询，已知的指令不重复查。
检查动作的前置条件、目标可见性及结束状态，镜头与声音在预期节点复位或停止。先静态校验，再实际调用 test_scene，按错误行号修复，最终交付同版全稿通过 checkId。
validation 用于快速验证，playback 用于检查实际播放节奏。将候选和凭证交导演与审片，只有导演可提交最终提案。`,
  'qc-pacing-audit': `# 观众视角节奏审片
以拍摄依据、指定候选与试跑证据作出结论，不接受编译者辩解或修改任务。read_script 可按 checkId 读取候选，test_scene 只能验证该候选，不能提交 edits 或替换原文。
## 四项规则
1. 阅读：NFC 字符（含标点、不含空白）至少 字数/5+0.6 秒连续可读，删除、覆盖或隐藏截断曝光。
2. 防眩晕：任意连续六秒内（含起点、不含终点）最多两次大幅移动；倍率比>=1.25 或跨画幅对角线一半计为大幅，同一变换只计一次。
3. 防遮挡：核对字幕与关键操作区和阅读区的同时间可见区域，交叠达到较小区域 10% 标 P1；有时间共存但无几何证据不能直接下结论。
4. 音画同步：关联事件后 0–300ms，需播放证据；加速试跑的墙钟不能证明同步。
## 交付
先读凭证的 audit。只有加速验证或缺少连续采样时，用 test_scene(checkId, mode="playback") 复验相同候选。用 submit_qc_report 交付观众视角说明、按原始行号定位的补充问题和最多两项保留亮点。系统绑定凭证并填写量化结论，汇报以保存回执为准。若仍缺证据，说明未测项目和实际播放限制。两轮返工后仍有分歧交导演汇报。未提供报告落盘工具时交付报告正文，禁止伪造 qc: 引用。`,
};

export function skillsForStage(stage: StageAgentProfile): readonly DirectorSkill[] {
  return Object.entries(instructions).map(([id, body]) => {
    const key = id as CrewSkillId;
    const spec = CREW_SKILL_SPECS[key];
    const note = stage.skills[key];
    return { id, name: spec.name, description: spec.requiredTopics.join('、'),
      instructions: note ? `${body}\n## ${stage.name}\n${note}` : body };
  });
}
