# G00 契约冻结与舞台能力盘点

日期：2026-12-11。基线：`14bbe51`。阶段：[开发计划 G00](professional-crew-development-plan.md#g00契约冻结与真实舞台能力盘点)。

## 1. 本阶段交付边界

G00 交付可执行的新协议校验、静态角色规范、测试夹具和能力差距清单。尚未把七角色接入生产群聊，没有启用新数据库，没有读取或迁移旧数据。现有四角色运行器在 G01 完成整体替换；不增加四角色与七角色的运行时兼容层。

这份文档是冻结决定及验证范围。后续阶段如必须修改契约，需要更新 schema 版本、测试和此说明，不能只改提示词。

## 2. 模块与版本

| 文件 | 本阶段内容 |
| --- | --- |
| [productionContract.ts](../../src/director/productionContract.ts) | 协议版本、工作区版本、作用域、ID、行号/时间、错误、预算与 canonical JSON SHA-256 |
| [crewProtocol.ts](../../src/director/crewProtocol.ts) | 七角色、23 项工具权限（含按需 read_skill 与四项新工件工具）、十个技能 ID、默认挂载和三个题材编制 |
| [artifactProtocol.ts](../../src/director/artifactProtocol.ts) | 八类工件正文与元数据 schema、版本化引用、作者约束与作用域校验 |
| [qcProtocol.ts](../../src/director/qcProtocol.ts) | 场末状态、执行环境、QC 证据和审片结论，以及阅读/镜头/音频规则的数值边界 |
| [productionProtocol.ts](../../src/director/productionProtocol.ts) | 派工信封、交付状态、人工审批、运行记录、单次派工预算、复用键、最终证据绑定 |

冻结值：

- API/事件契约：`lucid-production/1`。
- 工件 schema：`1`。
- 新 IndexedDB：`lucid-production-workspace`，版本 `1`。
- 新本地设置前缀：`lucid:production:1:`。
- `projectId`、`episodeId`、`runId`、`taskId`、`idempotencyKey` 使用 UUID。
- 工件 ID：`bible:`、`ms:`、`sb:`、`ac:`、`asset:`、`sc:`、`chk:`、`qc:` 加 UUID。
- Scene/Beat 用稳定的 `Scene 01` / `Beat 01` 标识；Beat 在场次内唯一，移动顺序不重用旧标识。场次整体唯一。
- 行号为从 1 开始的闭区间；时间统一为非负整数毫秒。
- `contentHash` 是 `sha256:` 加 64 位十六进制，计算对象为经过 schema 验证的工件正文。对象键排序、数组顺序保留，JSONL 原文和末尾换行完整保留。
- 素材二进制另有 `fileHash`。文件存在性和真实 hash 校验属于后续落盘/拉取层。

## 3. 工件与交接规则

元数据包含项目/剧集作用域、run/task、作者、版本、内容 hash、摘要、场次范围与上游引用。作者为对应专业角色，人工工件标记 `owner`，引擎回执标记 `stage`。标记本身不代表身份认证；生产端必须根据实际调用者填入并复核。

### 3.1 工件类型

- **Project Bible**：人物、别名、事实及原稿来源、时间线、画幅、约束和素材索引。项目级工件的 `episodeId` 为 null，可引用本项目其他集的确认原稿。
- **原稿**：Scene → Beat；每个 Beat 必须有画面行为、信息潜台词、情绪、窗口意图和节奏。可没有台词，但不能只有聊天记录。
- **分镜**：原稿引用、执行环境、每场首帧窗口布局/保留区和逐 Beat 的镜头、光标、字幕与素材安排。
- **声音表**：音源必须明确区分内置 ID 与素材工件；记录触发事件、毫秒偏移、轨道、增益和意图。`fade` 等可描述创作需求，是否可执行必须再查能力目录，不能把 schema 合法误当舞台支持。
- **素材**：图片或音频、MIME、字节长度、hash、用途、来源；生成文件记录供应商与任务编号。
- **候选**：原始 JSONL、执行环境、锁定原稿以及可选分镜/声音表、Scene/Beat 与原始行号映射。
- **试跑**：候选版本、执行环境、覆盖范围、执行步数、问题与场末状态。加速试跑不能产生真实播放墙钟证据。
- **审片**：候选与试跑引用、规则版本、四项结论、证据、P0/P1 和最多两个亮点保留项。

### 3.2 交接

信封严格拒绝未定义字段，包含任务目标、角色、作用域、阶段、场次、输入工件版本/hash、约束、预期交付、幂等键、权限版本和执行环境。不接受 `reasoning`、工具轨迹全文等隐式字段。

任务结果只接受 `DONE`、`REVISE`、`BLOCKED_MISSING_CAPABILITY`、`NEED_UPSTREAM_FIX`。存在阻塞问题时不能返回 DONE；未完成结果必须有明确问题。运行中真正的身份校验、工件按需读取白名单和跨角色路由在 G03/G04 接入。

复用键至少绑定项目、剧集、run、角色、阶段、Scene 范围、目标、约束、输入工件、权限版本和执行环境。同一任务不同 attempt 可以识别已有交付；更换版本、权限或画幅必须得到不同复用键。是否允许复用还需验证持久化结果完整与运行预算，不能靠复用键本身清零计数。

## 4. 审批、预算和证据绑定

- 制作阶段保持 `INIT → MANUSCRIPT_SAVED → ASSETS_READY → STORYBOARD_READY → SCRIPT_CHECKED → QC_PASSED → PROPOSED`。
- 阶段状态、最后有效检查点、工件引用、审批和场次返工计数分别记录。
- `MANUSCRIPT_SAVED` 允许 `waiting_approval`；进入 `ASSETS_READY` 及后续阶段必须有当前原稿版本的人工批准。
- 审批由导演请求、群主决定，绑定目标版本/hash 与制作 run；未决定的审批不能伪装成已批准。
- 同一场次只有一个返工计数，最多 2 次。计数和断点推进的原子事务在 G06 实现。
- 单次专业成员派工 8 个工具回合必须已发软提醒，12 回合不能仍处于 running。此处是状态契约，运行循环计数与取消在 G04 实现。
- 最终证据核对原稿审批、候选、完整通过凭证、QC PASS、画幅、引擎/能力版本与全部当前上游引用。
- `validateFinalEvidence` 还会重算四份工件的正文 hash，拒绝正文被修改后沿用旧 hash。正式执行时仍需从可信存储加载当前版本、核验回执来源并在事务内应用；G00 的函数不替代这些操作。

## 5. QC v1 的确定性边界

规则版本：`screenlife-qc/1`。以下是本项目 v1 的具体阈值，并非对外部行业标准的断言。G05 将其连接至真实证据和报告校验。

| 规则 | 冻结口径 |
| --- | --- |
| 阅读时间 | NFC 规范化后按 Unicode code point 计数，含可见标点，不含空白；最少 `ceil(字数 / 5 × 1000 + 600)` ms。字数不等于模型 Token。15 字为 3600ms |
| 阅读暴露段 | 使用完整关键文本连续可读的区间；删除、覆盖、隐藏或镜头使内容不可读即截断。多段零碎曝光不简单相加；空文本标记不适用 |
| 大幅缩放 | 前后倍率比达到或超过 1.25 计一次；一次变换同时缩放和移动只计一次 |
| 跨屏移动 | 焦点移动距离达到或超过当前画幅对角线的一半计一次 |
| 运镜密度 | 任意半开窗口 `[t, t + 6000ms)` 内大幅移动超过两次失败；恰好落在 6000ms 边界的事件属于下一个窗口 |
| 遮挡 | 对同时可见的字幕与关键阅读/输入区域计算交集；交叠面积达到较小区域的 10% 作为 P1，结合窗口层级与可见性核实。仅时间共存不直接认定几何遮挡 |
| 音画同步 | 必须有 `playback_audio` 类证据。声音必须在对应事件后 0–300ms 内开始，两个边界均包含；只有具有真实或可验证播放调度证据时才能判通过 |
| 不适用 | 四类规则均要明确填写。无声音或无镜头变换可以说明不适用；有行为但没测到必须写 unavailable，不能 PASS |
| P0 / P1 | 语法、锚点与关键内容未达最低阅读时长属于阻塞；遮挡、过频运镜与同步不合格属于 P1。两者都阻止最终 PASS；审美建议无证据时不得冒充硬错误 |

报告的阅读时长修复例低于自身要求，不能当作黄金答案。最终样本行号、时长、判定均由真实候选产生。现在的最小契约夹具只有一个 `wait`，用于测试凭证绑定，不代表已经试跑或审片报告中的完整悬疑短片。

## 6. 黄金样本的真实能力差距

可机读清单：[production-stage-audit.json](../../server/fixtures/production-stage-audit.json)。盘点依据为源码与 parser 校验，尚不是浏览器端到端验收。`available` 表示有实现，`equivalent` 表示可用现有能力表达但需运行验证，`missing` 必须扩展，`unsupported` 明确返回阻塞。

| 样本需要 | 当前结果 | 后续处理 |
| --- | --- | --- |
| 02:07、深色壁纸 | 已有 `os.config.clockTime`、`scene.wallpaperUrl` / `os.wallpaper` | G09 使用真实媒体夹具 |
| 记事本文件名与输入正文 | 已有 `os.open` 的 title/content、`notepad.textarea`、`type` | G09 验证 402/出差伏笔可读 |
| 左侧记事本、右侧 QQ | 可用标题栏拖动等效；已新增 os.layout 按实际窗口实例布局 | G02 检查实际 bounds/zIndex；G08 按能力差距补稳定位姿 |
| QQ 上线通知与提示音 | `qq.online` 已同时生成提示音和通知 | 编译器防止额外 `audio.sfx` 双重响铃 |
| 精确聚焦系统通知 | 已注册 desktop.notification | G08 新增真实锚点及目录条目 |
| 关键句到达 | `qq.incoming`、最后一条消息锚点已实现 | 先创建好友和打开聊天 |
| 按 ID 撤回 | 已支持消息 id 与 qq.recall | G08 实现类型、桥接、界面、parser 与测试；不能重置整段历史假装撤回 |
| 两次输入、犹豫、退格与问号 | `type` 已有 draft、hesitateMs、eraseCps、clear、submit 及键盘音 | 复用现有实现；精细节拍依真实动作表达 |
| 下线、发图、照片聚焦 | 好友 merge 状态、incoming 图片、lastMsg 锚点可等效表达 | G09 验证来图不破坏离线状态 |
| 镜头特写与全景复位 | `camera.focus`、`camera.reset` 已实现 | G05 验证频率，G09 检查双 402 同屏 |
| 雨声循环与停止 | 自定义音轨已有 play/stop | 雨声文件必须真实入库，不能虚构内置 ID |
| 声音渐弱和全通道静默 | 已接入 audio.volume 逐轨淡变；全通道静默仍待实现 | G08 补齐协议与引擎实现 |
| 场末快照与 QC 时序证据 | 现有 report 缺少所需字段，验证模式压缩等待并跳过 `audio.play` | G02/G05 分别采集状态与判定质量 |
| 视频通话、3D 运镜等 | 无已验证能力 | 返回缺能力；由导演改戏或明确替代表现 |

样本所需图片、雨声资源、完整新 JSONL 和真实浏览器回放留在 G08/G09 落实。当前不把报告中的 `chk_0207_v1` 当作已经签发的凭证，也不认定 41.2 秒为实际成片长度。

## 7. 无兼容切换清单

| 现有位置 | G01–G03 处理 |
| --- | --- |
| `agentProtocol.ts` 的 visual/script 与 SPECIALIST_ROLES | 整体切换到七角色目录，无别名转换 |
| `projectStore.ts` 的旧 DB 名、版本升级与 legacyChatId | 新命名空间建库，只创建当前 stores，不复制旧业务数据 |
| `useStudioProjects.ts` 的旧草稿读取 | 删除旧 localStorage 草稿回退 |
| `useDirectorModels.ts` 的旧角色缓存/LEGACY_SKILLS | 新设置 key，原配置由用户重新分配，无自动角色对应 |
| `useCapabilities.ts` 的旧技能存储回退 | 新技能挂载和自定义技能存储格式，无旧记录导入 |
| `projectStore.ts` / `scriptDelivery.ts` 的旧候选推断 | 新候选和 check 工件严格绑定，不从旧聊天猜测通过凭证 |
| `directorRun.ts` / server 旧事件输入 | 生产协议版本切换后拒绝旧客户端，刷新后才能运行 |
| 随仓库的示例与自动化 | 直接重写成当前角色/协议，保留仍有价值的行为测试 |

供应商连接和认证不因角色改名被清空，旧工作区清理是部署步骤，不是契约测试副作用。

## 8. 验证入口与后续

```sh
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm test:production-contracts
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm test
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm build
```

契约测试含权限矩阵对照、旧角色拒绝、越权、hash 篡改、场次/Beat 结构、跨作用域工件、派工轨迹泄漏、审批伪造、8/12 预算、两次返工边界、无证据 PASS、过期候选和不同执行环境。能力清单中的现有指令只经过 parser 验证，不冒充真实舞台已验收。

本阶段验证结果（2026-12-11）：11 项新增契约/能力盘点测试通过，包含既有测试的全量 67 项通过；TypeScript 与 Vite 构建通过；文档本地链接、表格及专家原文副本校验通过。能力清单共 14 项，其中已有实现 6 项、可等效表达 3 项、待补齐 4 项、明确不支持 1 项。

下一阶段 G01 用本阶段角色规范替换运行端和 UI，并补齐十技能正文；G02 才会把快照和盲审证据接到真实试跑。G00 不提前宣称这些能力已上线。G02 的实际接入范围见 [G02 交付记录](g02-stage-evidence-and-review.md)。
