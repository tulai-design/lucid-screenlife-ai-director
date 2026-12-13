# 入戏 · Lucid 专业制作团队与多 Agent 架构升级方案

**文档定位**：面向产品与技术团队的业务能力升级及架构设计说明

**源码基线**：`16fa8a1`（`tulai-design/lucid-screenlife-ai-director`）

**核心目标**：在现有「浏览器保存工作区 + Node 服务流式编排 + Win7 模拟舞台执行」的工程闭环之上，通过重构多 Agent 团队编制、交接契约、上下文隔离与状态校验机制，将系统能力从「可运行剧本生成」提升至「稳定产出电影级 Screenlife 作品」。

---

## 1. 现有基线评估与业务瓶颈诊断

### 1.1 现有架构中值得坚持的工程优势

1. **端云边界清晰**：浏览器通过 IndexedDB 与 localStorage 承载工作区、素材与技能，Win7 模拟舞台（`DirectorEngine`）在端侧直接回放 JSONL，公开作品页走轻量化客户端演算，仅在导出 MP4 时由服务端单容器调用无头 Chromium 与 FFmpeg 渲染。
2. **叙事与编译分离**：将 `writer`（故事文本）与 `script`（JSONL 编译）拆分为独立角色，避免了底层坐标、锚点与毫秒级 `wait` 细节撕碎编剧的创作注意力。
3. **单一提案出口**：由常驻的 `director` 统一统筹并作为所有面向群主提案的出口，大幅降低创作者的协同心智负担，防止多角色并发抛出冲突的审批卡片。
4. **确定性护栏基础完备**：服务端已实现四层工具授权过滤、跨成员并发与同成员串行、工作区变更工具顺序屏障、15 秒跨端回执通道（`workspaceRequests.ts`）、基于 `checkId` 与基准版本核对的乐观锁写入，以及基于 Web Locks 的防多标签页竞态机制。

### 1.2 迈向「好看作品」时的四个结构性瓶颈

1. **`visual` 与 `script` 权责重叠，形成「两层皮」**：在 Win7 桌面这种固定画布的 Screenlife 形式里，镜头语言本质上就是鼠标轨迹、窗口遮挡关系、打字停顿与缩放时机。现行分工将「窗口焦点、画幅、镜头、字幕、素材」划给 `visual`，将「桌面动作、事件顺序、时长」划给 `script`，导致视觉容易给出空泛建议，而决定画面呼吸感的 `wait` 毫秒数与光标节奏落在脚本侧，双方极易脱节。
2. **`writer` 仅交付纯对话，丢失屏幕行为潜台词**：优秀屏幕电影的张力并非来自一问一答的聊天记录，而是源于输入框「打完又删」的犹豫、打字被右下角弹窗打断的慌乱、切换窗口暴露秘密等微动作。若编剧按传统对白交付原稿，下游难以凭空补足戏剧微表情。
3. **听觉叙事无人认领**：键盘敲击速率变化、QQ 上线与消息提示音、环境底噪、情绪 BGM 切入与静默留白是 Screenlife 临场感的核心，但在原 4 角色体系中缺乏专职角色统筹。
4. **缺少观众视角的节奏审校**：`test_scene` 仅能校验语法与锚点合法性，无法拦截「关键台词停留太短读不完」「底部字幕遮挡 QQ 输入框」「短时间频繁缩放致眩晕」等体验硬伤，目前全部依赖创作者肉眼预览排雷。

### 1.3 两种业务升级路线对比

| 维度 | 方案 A：轻量 4 人编制微调 | 方案 B：专业 7 人制作组（本文推荐主方案） |
| --- | --- | --- |
| **适用场景** | 日常轻量聊天短片、低成本快速出片 | 电影感、强悬疑、强情绪张力与多窗口富媒体剧集 |
| **核心改动** | 保持 4 人：`visual` 收拢为静态美术与封面；`script` 升级为动效剪辑师接管镜头与节奏；`writer` 升级双轨原稿；在 `jsonl-review` 内置自检红线。 | 拆分静态美术与动态摄影，增设音效指导与观众视角审片监制；配合懒加载邀人与串并行流水线，按题材动态裁剪参演人数。 |
| **成本与延迟** | Token 消耗低，单轮链路短 | 通过懒加载裁剪 + 并发筹备 + Prompt Caching 控制在可接受范围，显著减少人工返工耗时 |

---

## 2. 专业 7 人制作团队编制与场次/分镜边界

### 2.1 7 角色完整编制与模型选型建议

| 角色定位 | 角色 ID | 模型倾向 | 核心职责（`defaultResponsibilities`） | 强约束（`defaultConstraints`） | 典型交付与工具动作 |
| --- | --- | --- | --- | --- | --- |
| **总导演 / 制片人** | `director` | 强推理 | 常驻群聊；拆解意图、按题材动态邀人、编排串并行派工、控制跨集连贯性、汇总终稿并发起全部群主提案。 | 严禁跳过 `test_scene` 提交未经校验的完整剧本；定稿、删库、公开发布必须经群主确认。 | `invite_member`、`delegate_to_member`、`propose_manuscript`、`propose_script_edits` |
| **主笔编剧** | `writer` | 强文笔 | 设计单集场次结构、戏剧冲突、人物口吻与信息差，输出「台词 + 屏幕微动作」双轨原稿。 | 严禁写像素坐标或 JSONL 语法；必须用输入删改、停顿、切窗等行为潜台词表达情绪。 | 输出双轨原稿并调用 `save_manuscript` 存入原稿库 |
| **美术与资产指导** | `art_director` | 多模态 | 承接原 `visual` 静态资产职责；统一全片画幅与视觉基调，筹备桌面壁纸、表情包、网页/文档截图及封面构图。 | 严禁擅自改动剧情走向；所有素材须注明用途与适配的舞台窗口位置。 | `generate_image`、`web_search` 筹备 `asset:` 素材；获授权时调用 `set_publication_artwork` |
| **摄影与动效指导** | `cinematographer` | 强推理 | 承接原 `visual` 镜头与焦点职责；规划每场首帧桌面布局、窗口层级切换、镜头缩放倍率与时机、光标轨迹及字幕安全区。 | 必须先调用 `inspect_stage` 核对真实锚点；禁止设计舞台不支持的 3D 运镜或特效。 | 读取原稿与舞台能力，输出结构化分镜表（`sb:`） |
| **音效与音乐指导** | `sound_designer` | 推理/创意 | 编排机械键盘敲击速率声、QQ/系统提示音、环境底噪、情绪 BGM 切入淡出及静默留白，提供毫秒级声画节拍表。 | 严禁虚构舞台与素材库中不存在的音频 ID；优先使用舞台内置音效与已有项目音频。 | 基于 `inspect_stage` 与 `list_assets` 输出音效节拍表（`ac:`） |
| **技术脚本师** | `script_engineer` | 代码/低延迟 | 承接原 `script` 职责；将原稿、分镜表、素材 ID 与声画节拍表精确编译为可执行 JSONL，对齐 UI 锚点与时间轴。 | 严禁擅自修改原稿核心台词或私加冗余字幕；交付前必须附带最近一次 `test_scene` 通过凭证。 | 频繁调用 `inspect_stage` 与 `test_scene` 编译并排错，交付 `checkId` |
| **审片与节奏监制** | `qc_reviewer` | 强推理 | 以真实观众视角盲审候选稿，核查阅读时长、防眩晕运镜频率、字幕防遮挡与音画同步，出具逐行审片报告。 | 只读审片、禁止直接提交剧本提案；单轮聚焦核心 P0/P1 问题，避免陷入无限返工。 | 基于 `read_script` 与 `test_scene` 输出 `PASS / REVISE` 验收单 |

### 2.2 场次设计与分镜设计的显式权责拆分

在 Screenlife 语境下，画布固定且无物理机位，因此必须将「场次」与「分镜」拆分为两个独立产物与职责边界：

| 维度 | 核心负责角色 | 协同角色 | 负责解决的问题 | 落盘工件与关键规范 |
| --- | --- | --- | --- | --- |
| **场次设计（Scene Breakdown）** | `writer`（单集场次编排）；`director`（多集结构与悬念分配） | `art_director`（定每场桌面时段与光影基调） | 全集划分几场、每场的时间锚点（如凌晨 `02:07` 跳至次日 `08:30`）、戏剧目标、信息差与场间钩子。 | **场次大纲 + 双轨原稿**（原稿库 `ms:`，强制采用 `Scene 01 / Beat 01` 两级编号）。 |
| **分镜设计（Shot Blocking）** | `cinematographer` | `art_director`（静态素材尺寸/构图）；`sound_designer`（切镜声画同步点） | 每场**首帧桌面布局（Initial Layout）**、窗口开闭与遮挡规避、逐 Beat 镜头缩放倍率、平移路径、光标落点与字幕安全区。 | **结构化分镜表**（建议新增工件类型 `sb:`，与原稿 `Scene / Beat` 强绑定）。 |

> **实战硬性要求——首帧桌面布局（Initial Layout）**：`cinematographer` 在每场分镜开头必须先定义桌面空间划分（例如：左上象限常驻记事本暴露关键标题栏，右半区放置主交互 QQ 窗，右下角预留系统弹窗区），从源头杜绝后续窗口打开时误挡前场伏笔。

---

## 3. 协议定义、工具授权矩阵与 Skill 配置方案

### 3.1 角色协议与历史数据兼容（`src/director/agentProtocol.ts`）

为兼容 IndexedDB 中已存项目的历史群聊与角色配置，协议层引入只读迁移映射 `LEGACY_ROLE_MAP`：

```ts
export type AgentRoleId =
  | 'director'         // 总导演 / 制片人（常驻）
  | 'writer'           // 主笔编剧
  | 'art_director'     // 美术与资产指导（承接原 visual 静态资产职责）
  | 'cinematographer'  // 摄影与动效指导（承接原 visual 镜头/焦点职责）
  | 'sound_designer'   // 音效与音乐指导
  | 'script_engineer'  // 技术脚本师（承接原 script）
  | 'qc_reviewer';     // 审片与节奏监制

/** 兼容旧版 4 角色工作区数据的只读迁移映射 */
export const LEGACY_ROLE_MAP: Record<string, AgentRoleId> = {
  visual: 'art_director',
  script: 'script_engineer',
};

export interface RolePreset {
  id: AgentRoleId;
  displayName: string;
  alwaysInGroup: boolean;
  /** 模型选型建议：用于前端模型配置页的轻提示标签 */
  recommendedModelTier: 'reasoning' | 'creative' | 'coding_fast' | 'multimodal';
  defaultResponsibilities: string[];
  defaultConstraints: string[];
}

```

### 3.2 默认工具授权矩阵（`src/director/capabilities.ts`）

沿用现有四层权限模型（角色上限、角色实际分配、全局开关、本轮运行条件）。下表标识两层静态配置：

* `●` **默认开启（`defaultTools`）**：进群即默认分配，实际注入 Schema 仍受全局开关与运行条件过滤。
* `○` **允许上限（`allowedTools`）**：默认关闭，由群主或获授权导演通过 `configure_member` 按需开启。
* `—` **禁止**：协议层硬拦截，服务端校验直接拒绝。

| 工具 ID | `director` | `writer` | `art_director` | `cinematographer` | `sound_designer` | `script_engineer` | `qc_reviewer` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `read_script` | ● | ● | ● | ● | ● | ● | ● |
| `list_assets` | ● | ● | ● | ● | ● | ● | ● |
| `inspect_stage` | ● | ○ | ● | ● | ● | ● | ● |
| `read_skill` | ● | ● | ● | ● | ● | ● | ● |
| `test_scene` | ● | — | — | ○ | — | ● | ● |
| `save_manuscript` | ● | ● | — | — | — | — | — |
| `propose_manuscript` | ● | — | — | — | — | — | — |
| `propose_script_edits` | ● | — | — | — | — | — | — |
| `export_mp4` | ● | — | — | — | — | — | — |
| `set_publication_artwork` | ● | — | ○ | — | — | — | — |
| `inspect_workspace` | ● | — | — | — | — | — | — |
| `update_workspace_info` | ● | — | — | — | — | — | — |
| `delete_workspace_item` | ● | — | — | — | — | — | — |
| `invite_member` | ● | — | — | — | — | — | — |
| `delegate_to_member` | ● | — | — | — | — | — | — |
| `configure_member` | ● | — | — | — | — | — | — |
| `create_skill` | ● | — | — | — | — | — | — |
| `web_search` | ○ | ○ | ○ | — | ○ | — | — |
| `generate_image` | ○ | — | ○ | — | — | — | — |

**权限边界与现状说明**：

1. **提案权绝对收口**：`propose_*`、`delete_*`、`export_mp4` 仅保留给 `director`，杜绝并发审批冲突。
2. **审片与编译解耦**：`qc_reviewer` 可调用 `read_script` 与 `test_scene` 验证运行态，但无修改提案权，强制通过审片报告交由导演决策。
3. **美术封面草稿权**：`set_publication_artwork` 仅写入发布草稿、不触发公开发布，因此列为 `art_director` 的 `○` 上限项。
4. **音频工具缺口应对**：现有 18 项业务工具尚无 `generate_audio` / `search_sfx`。过渡期内 `sound_designer` 通过 `inspect_stage` 读取舞台内置音效表、通过 `list_assets` 读取创作者上传音频，并可通过 `web_search` 检索配乐参考；后续路线图可独立补齐音频生成/检索服务适配器。

### 3.3 协作 Skill 体系（10 项内置 Skill）

保留全部 5 个原有内置 Skill ID（其中 2 项升级），新增 5 个专业交接 Skill（内置 Skill 不占用浏览器 20 项自定义技能配额）：

| Skill ID | 名称 | 变更状态 | 默认挂载角色 | 核心解决的问题 |
| --- | --- | --- | --- | --- |
| `crew-orchestration` | 制片派工流水线 | 新增 | `director` | 按题材动态邀人、串并行阶段编排、2 轮返工熔断机制。 |
| `skill-creator` | 创建技能 | 保留 | `director` | 查重、沉淀可复用工艺流程并动态装配给成员。 |
| `screenlife-beats` | 屏幕叙事（双轨版） | 升级 | `writer` | 强制输出「画面行为 + 对白内容」双轨原稿，写出屏幕微表情。 |
| `chat-dialogue` | 聊天对白 | 保留 | `writer` | 控制人物口吻、称呼、信息差与多线消息时间线。 |
| `asset-direction` | 美术与资产规范 | 新增 | `art_director` | 规范画幅构图、Win7 时代质感一致性、`asset:` 命名与封面裁切安全区。 |
| `visual-continuity` | 视觉连续性 | 保留 | `art_director`、`cinematographer` | 统一窗口焦点、画幅比例、镜头复位时机与素材引用一致性。 |
| `screen-cinematography` | 桌面分镜与镜头调度 | 新增 | `cinematographer` | 将双轨原稿转译为首帧布局、锚点、缩放倍率、鼠标路径和字幕安全区表。 |
| `sound-design-beats` | 听觉叙事与声画节拍 | 新增 | `sound_designer` | 设计键盘速率音效、系统提示音、环境底噪、静默留白与 BGM 淡入淡出。 |
| `jsonl-review` | JSONL 编译与回放检查 | 升级 | `script_engineer` | 锚点合法性、行号对齐、状态机闭环与 `test_scene` 报错修复协议。 |
| `qc-pacing-audit` | 观众视角节奏审片 | 新增 | `qc_reviewer` | 量化校验阅读时长、防眩晕运镜、防字幕遮挡与音画同步，输出标准验收单。 |

### 3.4 四份核心交接 Skill 蓝本

#### 1. `crew-orchestration`（挂载给 `director`）

```markdown
# 制片派工流水线

## 1. 按题材裁剪编制（懒加载原则）
不要默认拉满全部 6 名成员。根据群主需求动态调用 `invite_member`：
- **纯对话短片**（单一聊天窗口）：`writer` + `script_engineer` + `qc_reviewer`
- **情感/悬疑中短片**（需氛围与镜头）：追加 `cinematographer` + `sound_designer`
- **多窗口富媒体剧集**（需截图/表情包/网页/封面）：全员 6 人

## 2. 标准执行阶段与并发策略
1. **定稿期（串行）**：派工 `writer` 输出双轨原稿并存入原稿库，必要时先向群主发起 `propose_manuscript`。
2. **筹备期（并发）**：定稿后，同时派工 `art_director`（准备图片素材 ID）与 `sound_designer`（输出声音节拍表）。
3. **分镜期（串行）**：将原稿 + 素材 ID 交给 `cinematographer`，产出基于 `inspect_stage` 锚点的分镜表。
4. **编译期（串行）**：将原稿 + 分镜表 + 声音表交给 `script_engineer`，输出通过 `test_scene` 的候选 JSONL 与 `checkId`。
5. **审片期（门禁）**：派工 `qc_reviewer` 审核候选稿。

## 3. 返工熔断机制
- 若 `qc_reviewer` 返回 `REVISE`，仅将标注为 `P0（阻塞）` 和 `P1（严重影响观感）` 的行号问题转交 `script_engineer` 定点修复。
- 同一场次返工上限为 **2 轮**；第 2 轮仍有非语法类分歧时，停止内耗，直接由导演汇总方案与取舍说明向群主汇报。

```

#### 2. `screenlife-beats` 升级片段（挂载给 `writer`）

```markdown
# 屏幕叙事：双轨原稿规范

所有存入原稿库的剧情正文必须采用「双轨节拍块」格式，严禁只写纯聊天记录：

### Beat 01 | 窗口：QQ 聊天窗（林夏）| 情绪：试探与犹豫
- **画面行为**：光标停在输入框 1.2 秒 -> 键入「你昨晚是不是去过江边」-> 停顿 1.5 秒 -> 逐字回删至清空 -> 改输「昨晚睡得好吗」-> 发送。
- **信息潜台词**：观众必须先看清未发送的真话，再看到发送出去的客套话。
- **环境触发**：发送后 0.8 秒，屏幕右下角弹出新闻/系统通知（内容暂由美术或分镜补全）。
- **节奏提示**：删除前需留足阅读停顿，切勿一闪而过。

```

#### 3. `screen-cinematography` & `sound-design-beats` 联合交接表规范

```markdown
# 声画分镜交接协议（交付给 script_engineer）

输出必须按 Beat 编号严格对齐原稿，避免使用“营造氛围”“适当停顿”等模糊形容词：

| Beat | 目标窗口与锚点（经 inspect_stage 核对） | 镜头与光标指令 | 音效 / BGM 触发点 | 引用素材 |
| :--- | :--- | :--- | :--- | :--- |
| Beat 01 | `qq.input_box` | 缩放至 1.35x 聚焦输入框；打字结束保持聚焦 1500ms 再回删 | 敲击声（中速）；回删改用连续退格音效；发送后切入低频环境底噪 | 无 |
| Beat 02 | `desktop.tray_toast` | 镜头平滑复位至 1.0x，光标移向右下角弹窗后悬停 600ms | 触发 Win7 系统提示音（音量 -3dB） | `asset:img_news_01` |

约束：
1. 每场分镜开头必须明确首帧桌面布局（窗口象限与遮挡禁区）。
2. 每次放大镜头后必须注明复位时机（`visual-continuity`）。
3. 字幕出现区间必须避开当前发生核心打字的底部输入框区域。

```

#### 4. `qc-pacing-audit`（挂载给 `qc_reviewer`）

```markdown
# 观众视角节奏审片清单

审阅 JSONL 前先调用 `read_script` 读取目标行段，并按需调用 `test_scene` 验证运行态。严格按以下 4 条量化红线核查：

1. **阅读时长红线**：关键对白气泡、字幕、删改前的未发送草稿，停留 `wait` 时长不得低于 `字数 / 5 + 0.6 秒`（例如 15 字至少留 3.6 秒）。
2. **防眩晕红线**：连续 6 秒内不得出现超过 2 次大幅镜头缩放或跨屏跳转；每次缩放必须有明确焦点意图。
3. **防遮挡红线**：底部字幕触发期间，若屏幕下半区存在新弹出的 QQ 输入或系统弹窗，标记为 `P1` 遮挡冲突。
4. **音画同步红线**：高情绪转折的 BGM 切入点或提示音不得早于触发事件，也不得延迟超过 300ms。

## 输出格式（严格执行）
- **结论**：`PASS` 或 `REVISE`
- **阻塞项（P0）**：语法/锚点错误、完全无法读完的极短停留（必须注明原始行号范围与建议毫秒数）。
- **体验项（P1）**：遮挡、镜头过频、情绪铺垫不足（注明行号与改动方向）。
- **亮点保留**：指出 1-2 处节奏出色、返工时切勿改坏的段落。

```

---

## 4. 多 Agent 通信、上下文共享与核心工程维度

### 4.1 通信架构：星型调度（Hub-and-Spoke）+ 共享工件总线（Artifact Bus）

严禁采用全互联自由群聊（Mesh），避免对话死循环、Token 爆炸与群主失控。在现有 `server/directorAgent.ts` 基础上执行**控制面与数据面分离**：

1. **控制面（Control Plane）**：成员间不直接对话，统一经 `director` 的 `delegate_to_member` 收发。入参与返回值仅承载极短的任务目标、状态码（`DONE`、`REVISE`、`BLOCKED_MISSING_CAPABILITY`、`NEED_UPSTREAM_FIX`）、阻塞说明与工件引用 ID。
2. **数据面（Data Plane）**：所有大体积交付物（原稿 `ms:`、分镜 `sb:`、音效表 `ac:`、素材 `asset:`、试跑凭证 `chk:`）统一落盘到浏览器 IndexedDB 工件库，下游成员按需通过工具拉取（Pull-based），不把数百行 JSONL 或完整分镜塞进主群聊历史。
3. **类型化交接信封（`HandoffEnvelope`）**：取代纯自然语言派工转述，消除跨角色信息损耗：

```ts
export interface HandoffEnvelope {
  taskId: string;
  targetRole: AgentRoleId;
  sceneScope?: string[];        // 仅聚焦特定场次，如 ["Scene 02"]，避免全稿重算
  objective: string;            // 一句话明确本轮交付目标
  inputArtifacts: Array<{
    type: 'manuscript' | 'storyboard' | 'audio_cue' | 'script_check' | 'asset';
    refId: string;
    summary: string;            // 20-50 字摘要，避免下游盲读
  }>;
  constraints?: string[];       // 本轮临时红线（如“严禁改动 L23-L29”）
  expectedOutput: 'artifact_ref' | 'qc_report' | 'plan_summary';
}

```

4. **反向澄清通道**：当下游角色发现舞台缺失上游要求的交互能力（例如编剧写了舞台不支持的“QQ 视频通话弹窗”），允许返回 `BLOCKED_MISSING_CAPABILITY` 或 `NEED_UPSTREAM_FIX` 并说明缺口。导演在不打断群主的前提下，内部调度编剧改戏或调度美术以静态图模拟，防止下游模型强行编造非法 `op`。

### 4.2 上下文共享与隔离：三层切片模型（`src/studio/chatContext.ts`）

| 上下文层级 | 核心内容 | 可见范围 | 成本与生命周期管理 |
| --- | --- | --- | --- |
| **L1 全局不变量（Project Bible）** | 画幅与缩放档位（如 16:9 + 1.5×）、人物小传、跨集事实账本（如“主角住 402”“周叙已出差”）、素材目录元数据。 | 全部 7 角色只读共享 | 严格控制在 **1,500 Tokens 以内**；固定置于 System Prompt 前端，最大化命中供应商 Prompt Cache。 |
| **L2 角色专属切片（Role-Scoped Slice）** | 按当前角色职责精准裁剪的上下游锁定工件。 | 仅当次被派工角色可见 | 每次派工动态组装，屏蔽早期闲聊与废弃草稿，防止注意力稀释。 |
| **L3 瞬时工作记忆（Ephemeral Trace）** | 单角色内部多次调用工具试错与修错的过程记录。 | 仅该角色当次运行内部可见 | 运行结束即归档至前端折叠轨迹面板，**严禁写入主群聊上下文**。 |

**三项关键屏蔽（隔离）规则**：

* **`writer` 屏蔽技术细节**：不注入 `inspect_stage` 底层锚点 JSON 与 JSONL 语法，保护叙事想象力。
* **`script_engineer` 屏蔽讨论噪音**：不注入前期头脑风暴闲聊，仅注入锁定的原稿、分镜与音效表。
* **`qc_reviewer` 强制盲审**：喂给定稿原稿、候选 JSONL 与试跑报告，但**刻意隐藏 `script_engineer` 的思考过程与辩解说明**，消除模型迎合偏差。

### 4.3 五项关键工程护栏

1. **舞台世界状态机快照（`EndOfSceneState`）——解决跨场穿帮**
扩展 `src/stages/win7/director/DirectorEngine.ts` 的试跑回执，使 `test_scene` 除报错行号外，额外输出场末状态快照。分段或续写下一场时自动注入 `cinematographer` 与 `script_engineer`，用引擎确定性状态替代模型记忆：
```json
{
  "clock": "02:07",
  "wallpaper": "asset:bg_night_desk",
  "openWindows": ["notepad(left-top)", "qq(right, focused)"],
  "activeAudioLoops": [{"id": "ambience_rain_low", "volume": 0.1}],
  "cameraScale": 1.0
}

```


2. **工具层前置 Zod 契约校验——把低级错误消灭在角色内部**
复用 `workspaceRequests.ts` 新增 `save_storyboard`、`save_audio_cue`、`submit_qc_report` 落盘工具。服务端接收参数时，立即对照 `stageCapabilities.ts` 与项目素材清单执行确定性校验；锚点或 `asset:` ID 不存在则当场返回精准报错要求当前角色重写，不消耗跨角色流转成本。
3. **阶段检查点与断点续跑（Stage Checkpoint）——对抗长链路断线**
在 IndexedDB 的单次运行记录中维护显式状态机：`INIT` → `MANUSCRIPT_SAVED` → `ASSETS_READY` → `STORYBOARD_READY` → `SCRIPT_CHECKED` → `QC_PASSED` → `PROPOSED`。每阶段工件落盘即持久化检查点；发生网络闪断或模型供应商 502 后，支持从最新检查点跳过已完成阶段续跑。
4. **分层预算熔断与 Prompt Caching——管住成本与失控空转**
* 在 `directorAgent.ts` 为单次 `delegate_to_member` 设置两级工具循环上限：软上限默认 **8 轮**（注入系统提醒要求立即汇总交付），硬上限 **12 轮**（强制截断并交回导演决策）。
* 固定消息前缀排布：System Prompt、工具 Schema、舞台能力清单与 L1 Project Bible 置于最前端，动态任务指令与 L2 切片置于末尾，提升重复修稿时的前缀缓存命中率。


5. **两硬一软「三道人工门禁」——平衡可控性与交互疲劳**
* **硬门禁 1（必须确认）**：场次大纲与双轨原稿定稿（`propose_manuscript`）。
* **软门禁（按需触发）**：关键视觉道具生图与封面初审，避免核心图片质感翻车直到编译后才发现。
* **硬门禁 2（必须确认）**：审片通过后的 JSONL 剧本应用提案（`propose_script_edits`）。



### 4.4 面向后续演进的底层架构张力（长期技术评审议题）

* **Browser-in-the-Loop 在线依赖**：当前端侧 IndexedDB 与试跑强绑定浏览器在线；若未来演进至跨设备续跑与离线队列，需将状态机与幂等回执下沉至服务端持久化队列。
* **多用户信任边界与审计**：导演可在运行期动态配置成员权限且工作区命令跨端执行；面向多协作者扩展时，必须在服务端补齐项目归属、回执归属与跨角色越权审计。
* **跨环境回放可复现性**：浏览器字体、DPI 缩放与无头 Chromium 渲染间存在时序和布局漂移，需为已发布的 JSONL 与舞台引擎建立明确的版本号管理与锚点降级策略。

---

## 5. 全链路实战演练样例：《凌晨两点零七分的撤回》

**基准设定**：片长约 40 秒，16:9 画幅，内容放大 1.5×；深夜悬疑开场，禁止依靠大段独白解释背景。

### 阶段 0：`director` 动态组局

判定为「多窗口 + 定制图片 + 强氛围」悬疑剧集，调用 `invite_member` 拉满 6 名成员。首轮串行派工 `writer`，要求通过记事本细节埋下「房间号」与「室友不在本地」双重伏笔。

### 阶段 1：`writer` 交付双轨原稿（`ms:ep01_0207_v1`）

* **Beat 01｜窗口：记事本（`402房租明细.txt`）｜情绪：深夜枯燥**
画面行为：桌面时钟 `02:07`，记事本键入「十月水电合计318，周叙出差回来平摊」，光标停顿；右下角弹出上线提示「周叙（旧号）已上线」。
潜台词：借文件名与正文无痕交代主角住 **402**、室友周叙**正在外地出差**。
* **Beat 02｜窗口：QQ 聊天窗（周叙（旧号））｜情绪：骤冷、惊疑**
画面行为：QQ 窗弹出置顶，对方发来「别回头，你门锁没反锁。」短暂停留后迅速变为灰色系统字「“周叙（旧号）”撤回了一条消息」。
节奏提示：撤回要快，但须保证观众刚好读完“没反锁”三字。
* **Beat 03｜窗口：QQ 输入框｜情绪：慌乱、自我怀疑**
画面行为：光标迟疑移入输入框，急促键入「你是谁」→ 停顿 → 退格清空 → 慢速键入「周叙？你不是在」→ 停顿 → 再次退格清空 → 仅发出「？」。
潜台词：用两次删改外化从“怀疑盗号”到“不敢问出口”的心理滑坡。
* **Beat 04｜窗口：QQ 消息区 + 背景记事本｜情绪：窒息反转**
画面行为：对方头像变灰下线，同时顶上一张昏暗走廊拍向虚掩 402 防盗门的偷拍照；镜头复位全屏，照片门牌 `402` 与背景记事本标题栏 `402房租明细.txt` 同框，声音彻底切断。

### 阶段 2：`art_director` 与 `sound_designer` 并发筹备

群主确认定稿后，导演并发派工：

* **`art_director`（资产与基调）**：
* 放弃默认亮蓝 Win7 壁纸，调用 `generate_image` 生成深青灰雨夜暗调壁纸 `asset:bg_night_desk`（左下留图标空位，右上洁净）。
* 生成 2012 年老式手机夜拍质感照片 `asset:img_door_402`（偏绿声控灯光、高感噪点、微开黑缝、铁灰防盗门上方略歪铝制门牌 `402`）。
* 规划封面草稿：成片后调用 `set_publication_artwork` 以 `asset:img_door_402` 与撤回提示做 16:9 暗调裁切。


* **`sound_designer`（毫秒级声画节拍表）**：

| Beat | 音频资产 / 内置 ID | 触发节点与动态处理 | 情绪意图 |
| --- | --- | --- | --- |
| Beat 01 | `ambience_rain_low` | 开场循环，音量 `0.25` | 确立凌晨独处的封闭空间感 |
| Beat 01 | `sfx_qq_online` | 记事本停顿 `900ms` 后突发，音量 `0.85` | 用高频电子音打破深夜宁静 |
| Beat 02 | `sfx_qq_msg` → 雨声衰减 | 消息到达播提示音；撤回瞬间雨声在 `600ms` 内降至 `0.10` | 抽空环境声制造耳鸣般真空感 |
| Beat 03 | `sfx_key_fast` / `sfx_key_backspace` / `sfx_key_slow` | 随输入阶段切换敲击速率与连续退格音效 | 用键盘节奏外化手指发抖与呼吸停滞 |
| Beat 04 | `sfx_qq_msg`（`1.0`）→ `stop_all` | 照片弹出满音量提示音；镜头复位露出双 `402` 瞬间硬切全静音 | 拒绝廉价惊吓音，以绝对静默收尾 |

### 阶段 3：`cinematographer` 输出分镜表

调用 `inspect_stage` 核对 `notepad.editor`、`desktop.tray_toast`、`qq.message_list`、`qq.input_box`、`qq.send_btn`、`qq.last_image` 后交付：

| Beat | 首帧布局与焦点锚点 | 镜头与光标调度 | 字幕与安全区约束 | 引用素材 |
| --- | --- | --- | --- | --- |
| Beat 01 | `notepad.editor` → `desktop.tray_toast` | 全景 `1.0x`，记事本固定在左上象限露出 `402房租明细.txt` 标题栏 | 无字幕 | `asset:bg_night_desk` |
| Beat 02 | `qq.message_list` | QQ 窗偏右打开（**严禁遮挡左侧记事本标题栏**）；消息到达后 `450ms` 推至 `1.35x` 聚焦气泡 | 无字幕，注意力全留给撤回 | 无 |
| Beat 03 | `qq.input_box` → `qq.send_btn` | 移至输入框 `1.40x`，光标慢速落入并点击，保留两次删改停顿 | 底部为核心输入区，**严禁叠放底部字幕** | 无 |
| Beat 04 | `qq.last_image` → 全屏复位 | 聚焦照片 `1.55x` 辨认门牌 `402`；随后 `700ms` 平滑复位 `1.0x` 形成左右双 `402` 呼应 | 无字幕，留足 `2400ms` 静默余韵 | `asset:img_door_402` |

### 阶段 4：`script_engineer` 编译 v1 候选稿（共 43 行，`test_scene` 通过签发 `chk_0207_v1`）

```jsonl
# Beat 01: 深夜静默与异常上线
{"op":"scene","phase":"desktop","wallpaper":"asset:bg_night_desk","clock":"02:07"}
{"op":"audio","action":"play","id":"ambience_rain_low","loop":true,"volume":0.25}
{"op":"window","app":"notepad","action":"open","title":"402房租明细.txt","focus":true}
{"op":"type","target":"notepad.editor","text":"十月水电合计318，周叙出差回来平摊","cps":5}
{"op":"wait","ms":900}
{"op":"audio","action":"play","id":"sfx_qq_online","volume":0.85}
{"op":"toast","anchor":"desktop.tray_toast","text":"周叙（旧号）已上线"}
{"op":"wait","ms":1100}
# Beat 02: 突兀消息与迅速撤回
{"op":"window","app":"qq","action":"open","contact":"周叙（旧号）","focus":true}
{"op":"audio","action":"play","id":"sfx_qq_msg","volume":0.9}
{"op":"qq_msg","from":"peer","id":"m_01","text":"别回头，你门锁没反锁。"}
{"op":"camera","action":"zoom","target":"qq.message_list","scale":1.35,"ms":450}
{"op":"wait","ms":1200}
{"op":"qq_recall","id":"m_01","notice":"“周叙（旧号）”撤回了一条消息"}
{"op":"audio","action":"fade","id":"ambience_rain_low","volume":0.1,"ms":600}
{"op":"wait","ms":1600}
# Beat 03: 输入框微表情与犹豫
{"op":"camera","action":"pan","target":"qq.input_box","scale":1.4,"ms":500}
{"op":"cursor","action":"move","target":"qq.input_box","ms":650}
{"op":"cursor","action":"click","target":"qq.input_box"}
{"op":"type","target":"qq.input_box","text":"你是谁","cps":7,"sfx":"sfx_key_fast"}
{"op":"wait","ms":900}
{"op":"backspace","target":"qq.input_box","count":3,"cps":10,"sfx":"sfx_key_backspace"}
{"op":"subtitle","text":"他上周就去外地出差了。","duration":2400}
{"op":"type","target":"qq.input_box","text":"周叙？你不是在","cps":4,"sfx":"sfx_key_slow"}
{"op":"wait","ms":1300}
{"op":"backspace","target":"qq.input_box","count":7,"cps":12,"sfx":"sfx_key_backspace"}
{"op":"type","target":"qq.input_box","text":"？","cps":4,"sfx":"sfx_key_single"}
{"op":"cursor","action":"click","target":"qq.send_btn"}
{"op":"qq_msg","from":"self","id":"m_02","text":"？"}
# Beat 04: 下线与 402 门缝反转
{"op":"camera","action":"reset","scale":1.0,"ms":400}
{"op":"wait","ms":600}
{"op":"qq_status","contact":"周叙（旧号）","status":"offline"}
{"op":"audio","action":"play","id":"sfx_qq_msg","volume":1.0}
{"op":"qq_msg","from":"peer","id":"m_03","image":"asset:img_door_402"}
{"op":"camera","action":"zoom","target":"qq.last_image","scale":1.55,"ms":500}
{"op":"wait","ms":1800}
{"op":"camera","action":"reset","scale":1.0,"ms":700}
{"op":"audio","action":"stop_all"}
{"op":"wait","ms":2400}

```

### 阶段 5：`qc_reviewer` 盲审报告（拦截 3 处观感隐患）

* **结论**：`REVISE`
* **阻塞项（P0）**：
* **L13–L15（阅读时长不足）**：核心句「别回头，你门锁没反锁。」共 10 字，按 `字数 / 5 + 0.6s` 红线最低需留 `2600ms`；当前 L15 仅 `1200ms`，观众读不完即被撤回。建议 L15 调整为 `2500ms`。


* **体验项（P1）**：
* **L26–L27（字幕遮挡 + 冗余剧透）**：L26 擅加底部字幕「他上周就去外地出差了。」持续 `2400ms`，既遮挡 L27 正在删改的 `qq.input_box`，又与 L5 记事本伏笔重复。建议整行删除 L26。
* **L34 → L39 → L41（短时高频运镜折返）**：3.5 秒内连续三次大幅缩放（`1.4x → 1.0x → 1.55x → 1.0x`），触及防眩晕红线。建议删除 L34 冗余复位，改由 L39 直接平移上推至 `qq.last_image`，将全片唯一一次全屏复位留给 L41 揭晓双 `402`。


* **亮点保留**：L23–L29 两次删改的速率差（`cps: 7` → `cps: 4`）与退格音效配合精准；L41–L43 复位瞬间 `stop_all` 加 `2400ms` 静默克制有力，返工严禁改动。

### 阶段 6：`director` 定点返工与终审提案

1. 导演触发第 1 轮定点返工（未触及 2 轮熔断），仅将 L15、L26、L34/L39 三处修改点派发给 `script_engineer`。
2. `script_engineer` 完成局部修正（L15 改为 `2500ms`、删除 L26 与 L34、L39 改为 `{"op":"camera","action":"pan","target":"qq.last_image","scale":1.55,"ms":550}`），重新调用 `test_scene` 通过并签发 `chk_0207_v2`。
3. `qc_reviewer` 复核返回 `PASS`。
4. `director` 调用 `propose_script_edits(checkId="chk_0207_v2")` 向群主发起应用提案（成片总时长 41.2 秒，含 2 张定制资产与一轮审片修正）。

---

## 6. 研发落地改造清单与分阶段路线图

### 6.1 源码改造文件映射表

| 源码路径 | 核心改动内容 |
| --- | --- |
| `src/director/agentProtocol.ts` | 扩展 7 角色 `AgentRoleId`、新增 `LEGACY_ROLE_MAP` 兼容映射、`RolePreset` 及 `HandoffEnvelope` 类型定义。 |
| `src/director/capabilities.ts` | 更新 7 角色默认工具与上限授权矩阵；写入 5 项新增内置 Skill 与 2 项升级 Skill 正文。 |
| `src/director/agentPrompts.ts` | 补充新增 4 角色的系统提示词模板，使导演识别 `PASS / REVISE`、`BLOCKED_MISSING_CAPABILITY` 等结构化状态码。 |
| `src/stages/win7/director/DirectorEngine.ts` | 扩展试跑引擎输出，追加 `EndOfSceneState` 场末桌面与音频状态快照。 |
| `src/studio/chatContext.ts` | 实现 L1（Project Bible 置顶缓存）/ L2（角色切片与盲审隔离）/ L3（瞬时试错轨迹隔离）三层上下文组装器。 |
| `server/directorAgent.ts` | 支持 `HandoffEnvelope` 结构化派工、单次派工 8/12 轮软硬预算熔断、反向澄清分支路由及 2 轮审片熔断。 |
| `server/workspaceRequests.ts` & `src/director/workspaceTools.ts` | 新增 `save_storyboard`、`save_audio_cue`、`submit_qc_report` 工件落盘通道及服务端前置 Zod 锚点/素材校验。 |
| `src/studio/workspaceActions.ts` & 模型配置页 | 读入历史 IndexedDB 配置时执行 `LEGACY_ROLE_MAP` 兼容；模型配置页增加异构模型推荐标签与 7 角色头像配色。 |
| `src/studio/projectStore.ts` | IndexedDB 增加分镜/音效/审片工件表及 `Stage Checkpoint` 运行状态机持久化字段。 |

### 6.2 分阶段实施优先级建议

1. **P0（最小侵入、最快提升成片质感）**：
* 落地 7 角色协议与历史兼容映射、更新工具授权矩阵及 10 项内置 Skill。
* 实现 `DirectorEngine.ts` 的 `EndOfSceneState` 试跑快照与 `chatContext.ts` 的 L2 盲审上下文隔离。


2. **P1（消除跨角色信息损耗与空转风险）**：
* 上线 `HandoffEnvelope` 结构化派工与反向澄清状态码。
* 补齐分镜/音效/审片工件落盘工具及服务端前置 Zod 确定性校验。
* 在 `directorAgent.ts` 接入 8/12 轮分层预算熔断与 Prompt Caching 静态前缀排布。


3. **P2（长任务韧性与能力扩展）**：
* 落地 IndexedDB 的 `Stage Checkpoint` 断点续跑与「软门禁」关键生图初审交互。
* 补齐音频检索/生成服务适配器（完善 `sound_designer` 工具链），并建立基于《凌晨两点零七分的撤回》等标准样本的自动化多模型评测集（Eval）。