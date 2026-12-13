# APIMart 媒体接入基线

2026-12-11，用户确认 P2 / G08 使用 APIMart 扩展音频及视频生成。本记录来自用户提供的 AI 音乐通用约定和 Seedance 2.5 附件，并于同日通过官方文档索引、搜索接口和对应 Markdown 页面核对。它是实施输入，不表示接口已经接入或实测。

## 2026-12-12 范围确认

用户明确区分两类音频能力，视频指定三种模型。

| 能力 | 本次模型 | 产品用途 |
| --- | --- | --- |
| 音乐创作 | Suno，API model 为 `suno` | 纯音乐、有歌词歌曲、配乐 |
| 广义声音设计 | Seed Audio，当前文档 model 为 `seed-audio-1.5` | 音效、环境声、音乐片段、对白与复合声音场景 |
| 视频生成 | HappyWan，API model 为 `happywan` | 根据此模型自身参数生成视频素材 |
| 视频生成 | MiniMax 3，暂按文档的 `MiniMax-H3` 标准版落地 | 标准版的参数独立于 Max / Lite |
| 视频生成 | Seedance 2.5，API model 为 `seedance-2.5` | 根据此模型自身参数生成视频素材 |

Seed Audio 的产品定位来自用户要求，不能缩减为 TTS。可以按时间、声音主体和事件描述完整的听觉场景。用户明确提示其成本昂贵。实现时展示当前模型、参考素材和生成设置，费用有依据时估算，无依据时标未知。不得在失败后擅自切换高价模型或重发收费 POST。

此文档记录核验、实现约束和收费实测。G08 的五个基础生成样例已通过真实 APIMart 验收。MiniMax 3 暂对应官方索引中的 MiniMax-H3，尚未把 Max / Lite 加入本次范围。

## Suno 音乐

- 主接口为 `POST /v1/music/generations`，发送 `model: "suno"`。`instrumental: true` 表示纯音乐。`custom: false` 的 prompt 是灵感描述，`custom: true` 的 prompt 是歌词。界面和 Agent 参数应分别表达纯音乐、灵感歌曲与自定义歌词歌曲。
- 公共版本 `v6`、`v6-wild`、`v6-mini`。主生成的 `version` 和 `custom_model_id` 互斥；`custom: true` 是自定义歌词模式。
- 所有操作异步，提交成功从 `data[0].task_id` 取任务号；`submitted` 不代表已有音频。查询 `GET /v1/music/tasks/{task_id}`。
- 首次约 3 秒后查询，之后每 5–10 秒轮询；以 completed/failed 判断终态。unknown 保留原任务并允许手动查询。
- 网络超时或刷新不自动重发收费 POST。AbortController 只停止本地请求/轮询，当前文档没有取消已提交音乐任务的端点。
- 源音轨采用 `task_id + audio_index`，索引是原始 `result.music[]` 的 1-based 位置，不随展示排序变化，不固定结果为两首。
- 分端点发送参数，不给所有操作统一补 `max_mode: false`。`variety: max` 不代表 Max 计费；Max 模式是否启用必须明确。
- 主生成使用 `weirdness_constraint`，操作接口新请求使用 `weirdness`。权重 0 有效；文本长度按 Unicode 字符计。
- 灵感 3000 字符、歌词 5000、风格 1000、标题 80；支持目标时长的操作为 10–360 秒整数，结果实际时长允许小数。
- 保存真实返回的 URL、MIME、实际时长、cost、credits_cost；不能依赖 `.mp3` 后缀判定格式。音乐/下载/歌词/MIDI/Persona/自定义模型分别解析结果。

## Seed Audio 声音设计

官方生成文档已核对，入口为 `POST /v1/audios/generations`，model 为 `seed-audio-1.5`。

- `task_type` 为 `generate`、`separate` 或 `dubbing`，应分别构造和校验请求。G08 已贯通 generate、separate、dubbing。generate 可引用已存在的 speaker:// 和 file://voice- 标识，自定义声音注册、列表及状态查询已经接入 manage_custom_voice；删除和独立管理界面待补。
- generate 的 prompt 最多 10,000 字符，支持对白及 `[2.7s:5.7s]` 时间段描述，不能自行添加文档未列出的 duration 参数。
- generate 可引用最多 6 个音频；一张图片参考与音频/视频参考互斥；视频参考最多一个。separate 必须提供一个音频，dubbing 必须提供视频与目标语言。
- 输出 mp3 / wav / pcm / ogg_opus。`audio_config` 的字段按模式发送，不复用 Suno 参数。
- 使用通用任务查询 API，不使用音乐专用的 `/v1/music/tasks`。
- 结果包含 audios 的 URL 与原始 items 顺序、可选字幕/配音视频、duration_ms、output_format。分轨可能有 speaker / sfx / bgm / composite 多种轨道，不能硬编码为一个文件。
- 按实际音频时长结算，分轨按各计费轨道时长之和计算。提交时预占最大费用，失败及审核阻断不计费。文档未给出此账户的具体单价，不能据此编造费用数字。
- 结果链接有效期为 3 天，下载并保存到项目素材库后再交付。

来源：[Seed Audio 1.5](https://docs.apimart.ai/en/api-reference/audios/seed-audio-1-5/generation.md)。

## 三种视频模型

共用提交端点 `POST /v1/videos/generations` 及通用任务查询，仅复用任务生命周期、下载和入库逻辑。每种模型使用独立参数 schema、UI 选项和请求序列化。

| 模型 ID | 文档时长 | 文档分辨率 | 必须单独处理的差异 |
| --- | --- | --- | --- |
| `happywan` | 2–45 整秒，或 -1 | 480P / 720P / 1080P | 默认 1080P；frame/reference 语义不同；编辑必须自动时长与自适应比例；计费含输入视频和输出视频时长 |
| `MiniMax-H3` | 4–15 整秒，默认 5 | 2K / 768P | 默认 2K；首尾帧与多模态参考按其文档校验；不混用 H3-Max / H3-Lite 参数 |
| `seedance-2.5` | 4–30 秒，或 -1 | 480p / 720p / 1080p / 4k | 默认 720p；draft 与 draft_task_id 完稿模式独立；编辑/延长/首尾帧有各自硬约束 |

- HappyWan 的标准版与 Prime 价格不同，本次选标准版。参考视频时长也参与计费，不能只用期望输出秒数估算。
- Seedance 2.5 支持最多 30 图、10 视频和 10 音频参考，但总时长、模式互斥与输入比例还需按字段校验。4K 完稿受原草稿渠道能力限制。
- 三种模型都需要记录明确选定的模型、请求参数、任务号、真实输出时长和最终费用。异常重查原任务，重做由明确的新请求发起。
- 通用任务查询端点、文件下载域名和错误结构在适配器实施时继续逐项验收。音乐、Seed Audio、视频不共用未经区分的结果解析器。

来源：[HappyWan](https://docs.apimart.ai/en/api-reference/videos/happywan/generation.md)、[MiniMax-H3](https://docs.apimart.ai/en/api-reference/videos/minimax-h3/generation.md)、[Seedance 2.5](https://docs.apimart.ai/en/api-reference/videos/seedance-2-5/generation.md)。

## 产品与架构约束

使用现有 APIMart 配置体系，按能力配置音乐/视频选项，模型仍由用户手动配置。Suno 音乐和 Seed Audio 声音设计由音效角色负责，视频资产由美术负责、摄影描述镜头需要；新增工具显式进入权限矩阵。工具分别表达音乐生成、声音设计和视频生成，返回来源、用途及可验证素材引用。

复用 G06 的供应商任务恢复机制，工件保存来源任务号、结果原始索引及可验证的二进制文件。视频扩展 asset schema、下载校验、资源库、对话预览与舞台应用；最终成片继续默认由脚本和素材在用户浏览器中渲染，生成视频只是项目素材的一种。

官方核验入口：

- <https://docs.apimart.ai/llms.txt>
- <https://docs.apimart.ai/en/api-reference/audios/music/overview.md>
- <https://docs.apimart.ai/en/api-reference/videos/seedance-2-5/generation.md>

已核对任务提交/查询、音乐源索引和未知状态处理，以及视频入口与参数上限；G08 编码时再检查版本变更。

## 2026-12-12 用户截图参考价

以下按截图的黄金价保存，1 Credit 的美元参考换算为 $0.1。金额为估算，最终以对应任务返回为准。

| 模型 / 模式 | 参考价格 |
| --- | --- |
| Suno 默认生成 | 0.68 Credits/次 |
| Seed Audio text / reference | 1.5 Credits/分钟 |
| Seed Audio separate | 0.5 Credits/分钟，按各计费轨道时长之和 |
| Seed Audio dubbing | 6 Credits/分钟 |
| Seed Audio reference-video | 9 Credits/分钟 |
| HappyWan 480P / 720P / 1080P | 0.4286 / 0.8571 / 1.7143 Credits/秒 |
| MiniMax-H3 768P / 2K | 0.5712 / 0.9144 Credits/秒 |
| MiniMax-H3 参考图片 | 前 5 张免费，之后每张 0.2288 Credits |
| Seedance 2.5 无参考视频 480P / 720P / 1080P / 4K | 0.9608 / 2.16 / 5.346 / 8.6088 Credits/秒 |
| Seedance 2.5 有参考视频 480P / 720P / 1080P / 4K | 0.576 / 1.296 / 3.192 / 5.2768 Credits/秒，乘参考和输出总时长 |

估算模块在 src/director/mediaPricing.ts，estimate_media_cost 工具已向导演、美术和音效开放。自动视频时长采用模型最大时长估算，并单独标明；参考视频缺少测量时长返回未知。Seed Audio 的计划时长不作为供应商请求字段发送。Suno 使用截图默认生成价，版本/账户差异须以实际返回核验，自定义模型无报价。

G08 当前已完成基础生成链路。generate_media 对导演、美术、音效为可选工具，复用工具页 APIMart 地址和密钥。支持 Suno V6 灵感、歌词与纯音乐，Seed Audio generate（文本、公开 HTTPS 音频/图片/视频参考），以及三种模型的文生视频、首尾帧和多模态参考。HappyWan 与 Seedance 另支持 edit/extend，编辑按 -1 自动时长和 adaptive 画幅发送，MiniMax-H3 拒绝这些编辑字段。每种请求分别校验参数。

提交前保存意图与浏览器回执，收到任务号后持久化。停止等待不取消供应商任务，恢复只查询已记录任务，结果未知不重发 POST。音乐保留每条音轨原始 1-based 索引，返回多少保存多少；任务费用与 Credits 独立保留，0 有效。按来源任务和结果位置生成稳定素材 ID。媒体下载校验格式和大小，音频 25 MiB、生成视频 96 MiB。当前下载允许 APIMart 官方结果域名及 Suno CDN，其他域名会保留任务并明确报错。

对话与素材库已有音视频预览，播放器控件用 shadcn Button。原始素材仍在浏览器工作区，服务端日志只保留生成任务信息。基础和扩展生成已用假供应商验证 11 次请求与 15 项素材入库，未调用收费服务。

Seed Audio separate 的轨道类型、描述与计费 duration_ms 保存到工件来源。dubbing 可同时保存音频和配音视频，音效角色仅获准交付 Seed Audio 产生的配音视频。已请求但缺失配音视频会保留任务并报错。参考素材支持当前项目工件目录中的 asset:UUID，自动上传后替换为公开 HTTPS URL；已知时长需与原始 URL 顺序一一对应，未知时不伪造低价估算。

自定义声音删除与管理界面、舞台音画应用、公开回放和服务器 MP4 已通过专项回归。字幕文件、草稿完稿、MOV/PCM 等扩展格式待实现。

## 生成确认与等待（2026-12-13）

- 生成前在发起消息下确认单次费用。两分钟只用于决定是否提交。超时、拒绝或取消均不提交。生成开始时，视频卡从零显示已用时间。
- 取到任务号后，图片最多轮询 10 分钟。视频、音频、音乐共用 20 分钟的查询及下载时限。单次派工与整轮群聊仍按模型设置从各自开始时计时，包含确认和生成，先到的时限生效。
- 仅查询原任务时，网络中断、HTTP 408、429 和 5xx 可连续重查三次。查询成功后重新计数。取消、服务商明确拒绝和生成失败不自动重试。收费提交不参与重试。
- 本地记录显示本集同服务商同类媒体的上一笔提交结果未知且无任务号时，下一张确认卡提醒先核对账单。提示不代表发生了重复扣费。服务商实际受理情况仍需在后台核对。

## 项目参考上传与自定义声音（2026-12-12）

- generate_media 的参考字段可直接使用项目素材 asset:UUID。浏览器按当前工件版本读取 512 KiB 分块，服务端核验完整文件 hash，拒绝错项目、错类型与过大文件。分块只作为内部回执传输，不送入模型上下文，也不重复落盘为工作区回执。
- 图片上传上限 30 MiB，音频 15 MiB，视频 50 MiB。OGG/FLAC 等不在上传接口允许格式中，使用前须转码。项目支持的 MP4 可上传，其他容器扩展仍待接入。
- 上传显式设置 retention_days=3，不能把它表述为永久免费。超免费额度可能按供应商账户设置收费；保存 overage.cost_usd、实际 expires_at，缺少计价字段时保留未知。
- 上传缓存绑定项目、素材 ID/版本/文件 hash、服务地址与密钥摘要，不保存 API Key。未过期链接在后续生成中复用。提交前记录意图，上传结果未知不自动重试。缓存过期后新生成可以重新上传。
- 本地音视频时长由浏览器元数据测量。已知视频参考超出模型时长限制时在上传前拒绝，生成预估按实测时长计算。未测得时不伪装为 0。
- 声音注册使用项目 WAV/MP3 样本，2–30 秒且最多 15 MiB。通过 /audios/voices 注册、列表与查询，保留原供应商响应。processing 时继续查询，active 后使用 file://voice- 引用。声音有效期按供应商 3 天规则处理。工具页可查看、刷新、复制声音引用并确认删除。
- 声音注册按项目/run/样本版本/描述/供应商连接记录幂等结果。未知提交状态先核对列表，不自动再注册。注册缓存与普通生成参考上传缓存分别保存。

依据：[上传图片](https://docs.apimart.ai/en/api-reference/uploads/images.md)、[上传音频](https://docs.apimart.ai/en/api-reference/uploads/audios.md)、[上传视频](https://docs.apimart.ai/en/api-reference/uploads/videos.md)、[Seed Audio 自定义声音](https://docs.apimart.ai/en/api-reference/audios/seed-audio-1-5/voices.md)。

## 真实供应商验收（2026-12-12，Asia/Shanghai）

使用已配置的 APIMart 线路，通过生产生成适配器各提交一次。三条视频采用最低分辨率、最短时长、16:9 和纯文本输入。

| 模型 | 请求规格 | 实际文件 | 实际 Credits | 实际 USD |
| --- | --- | --- | ---: | ---: |
| Suno V6-mini | 纯音乐 | 两条 MP3，74.88 秒和 120 秒，保留索引 1、2 | 0.5 | 0.05 |
| Seed Audio 1.5 | 文本声音设计，计划 3 秒 | WAV，3 秒 | 0.075 | 0.0075 |
| HappyWan | 480P、2 秒 | MP4，854×480、2.042 秒 | 0.85714 | 0.085714 |
| MiniMax-H3 | 768P、4 秒 | MP4，1344×768、4.458 秒 | 2.2848 | 0.22848 |
| Seedance 2.5 | 480p、4 秒 | MP4，854×480、4.064 秒 | 3.883 | 0.3883 |
| **合计** | 5 个任务 | 6 个文件 | **7.59994** | **0.759994** |

三条视频均为 H.264 + AAC，合计 7.02494 Credits（$0.702494）。Seedance 2.5 的实际费用比截图估算的 $0.38432 高 $0.00398。按供应商任务计一次费用，Suno 的两条音轨共用同一笔扣费。

六份文件均经 ffprobe 检查和 FFmpeg 完整解码。在隔离浏览器项目中复用真实文件验证生成素材保存、来源任务号、结果索引、积分、刷新后读取及舞台播放。Seedance 2.5 在等待中断后用已保存任务号恢复查询、下载和验收，全轮共提交五次生成。

本次真实覆盖基础纯音乐、文本声音及三模型文生视频。参考上传、声音注册与删除、分轨、翻译配音、首尾帧、参考生成、编辑与延长已有假供应商测试证据，真实账户尚未逐项复测。费用和成品记录保存在本机 `.local/g08-live-acceptance/acceptance.json`，媒体文件与账单回执留在本机。

验收脚本为 `.github/scripts/accept-apimart-live.mjs`。用 Node 的 `--experimental-transform-types` 运行时，默认仅输出规格和预估。显式传 `--submit` 才可提交新任务，`--resume` 只恢复已保存的任务，`--only=<model>` 可限定单个模型。
