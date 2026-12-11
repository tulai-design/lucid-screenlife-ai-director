# APIMart 媒体接入基线

2026-12-11，用户确认 P2 / G08 使用 APIMart 扩展音频及视频生成。本记录来自用户提供的 AI 音乐通用约定和 Seedance 2.5 附件，并于同日通过官方文档索引、搜索接口和对应 Markdown 页面核对。它是实施输入，不表示接口已经接入或实测。

## 音乐

- 公共版本 `v6`、`v6-wild`、`v6-mini`。主生成的 `version` 和 `custom_model_id` 互斥；`custom: true` 是自定义歌词模式。
- 所有操作异步，提交成功从 `data[0].task_id` 取任务号；`submitted` 不代表已有音频。查询 `GET /v1/music/tasks/{task_id}`。
- 首次约 3 秒后查询，之后每 5–10 秒轮询；以 completed/failed 判断终态。unknown 保留原任务并允许手动查询。
- 网络超时或刷新不自动重发收费 POST。AbortController 只停止本地请求/轮询，当前文档没有取消已提交音乐任务的端点。
- 源音轨采用 `task_id + audio_index`，索引是原始 `result.music[]` 的 1-based 位置，不随展示排序变化，不固定结果为两首。
- 分端点发送参数，不给所有操作统一补 `max_mode: false`。`variety: max` 不代表 Max 计费；Max 模式是否启用必须明确。
- 主生成使用 `weirdness_constraint`，操作接口新请求使用 `weirdness`。权重 0 有效；文本长度按 Unicode 字符计。
- 灵感 3000 字符、歌词 5000、风格 1000、标题 80；支持目标时长的操作为 10–360 秒整数，结果实际时长允许小数。
- 保存真实返回的 URL、MIME、实际时长、cost、credits_cost；不能依赖 `.mp3` 后缀判定格式。音乐/下载/歌词/MIDI/Persona/自定义模型分别解析结果。

## 视频

用户附件描述的 Seedance 2.5 接口为 `POST /v1/videos/generations`，支持文本、多模态参考、编辑、延长和首尾帧，异步返回 task_id。附件给出的上限为 30 秒，参考素材最多 30 图、10 视频、10 音频，含纯音频参考；分辨率 480p/720p/1080p/4k，输出 mp4/mov。

G08 实施前需重新核对视频的任务查询端点、状态、下载域名、收费、取消能力和各模式参数。不可把音乐 `/music/tasks` 的协议直接复用到视频。上传、引用授权和下载校验分别做可控假服务测试及实接入验收。

## 产品与架构约束

使用现有 APIMart 配置体系，按能力配置音乐/视频选项，模型仍由用户手动配置。音乐由音效角色负责，视频资产由美术负责、摄影描述镜头需要；新增工具显式进入权限矩阵。尚未核实的语音和音效服务不能冒用音乐接口。

复用 G06 的供应商任务恢复机制，工件保存来源任务号、结果原始索引及可验证的二进制文件。视频扩展 asset schema、下载校验、资源库、对话预览与舞台应用；最终成片继续默认由脚本和素材在用户浏览器中渲染，生成视频只是项目素材的一种。

官方核验入口：

- <https://docs.apimart.ai/llms.txt>
- <https://docs.apimart.ai/en/api-reference/audios/music/overview.md>
- <https://docs.apimart.ai/en/api-reference/videos/seedance-2-5/generation.md>

已核对任务提交/查询、音乐源索引和未知状态处理，以及视频入口与参数上限；G08 编码时再检查版本变更。
