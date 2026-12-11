# G04 结构化派工、三层上下文与任务预算

日期：2026-12-11。前置提交：`4973e67`（G03）。

## 交接协议

`delegate_to_member` 改为明确的 `objective`、可选 `sceneScope`/`inputIds`、约束、题材模板和 `purpose`。`produce` 需要实际保存相应工件，`consult` 是讨论或职责建议。服务端生成带 project/episode/run/task/attempt、输入 revision/hash、执行 stamp、预期输出和幂等键的 `HandoffEnvelope`；角色不能自行指定其他任务的身份。

新原稿尚未分场时，编剧允许空 sceneScope，并由其建立稳定 Scene/Beat；已有原稿的后续制作必须锁定有效场次。浏览器再次核验前置交付覆盖本次场次，不能拿第一场分镜支持第二场编译。

成员结束只返回短摘要、输出引用、问题与 `DONE` / `REVISE` / `BLOCKED_MISSING_CAPABILITY` / `NEED_UPSTREAM_FIX`。模型不能把未保存的引用声明为交付，QC 的结果取已落盘报告。阻塞回执附 `route`：能力缺口回导演，声音、素材、原稿、布局问题回对应上游，审片修复回脚本。导演据此重新派发，不自动把任意模型问题变成新的付费调用。

## 模板和调度

沿用三个模板：纯对话、情感与悬疑、多窗口富媒体。可由导演显式指定，也可根据当前参与成员选择最小模板。

工具批次按阶段排序：编剧 → 美术/音效筹备 → 摄影 → 脚本 → 审片。美术与音效可并发，不同角色有独立队列；同角色任务串行，相同任务合并等待。准备素材、分镜、编译和审片的生产任务检查模板要求的真实工件；缺上游返回阻塞。咨询任务不伪装生产阶段完成。

任务复用键包括项目/剧集、角色、目标、场次、输入工件、Bible 版本、画幅、模板、用途和实际工具/技能/模型配置。运行号不参与跨轮任务身份，因此重新开一轮群聊不会给同一耗尽任务重置预算。任务 ID 和 attempt 仍保留在每次运行的记录中。复用已完成结果前重新核验输入和输出有效性。

## L1 / L2 / L3

| 层 | 实现 |
| --- | --- |
| L1 | Project Bible 从当前确认原稿的场次目标及群主项目约束构造，保留已有角色/时间线和跨集确认事实，来源绑定具体 ms 版本。按固定结构提供给导演和成员。 |
| L2 | 按角色和已分配场次选择工件，正文通过 `read_artifact` 拉取。返回明确的视图 `ref/sceneScope/partial/body`，候选行号保持源文件编号。 |
| L3 | 当次成员流式正文、工具过程和已有思考显示保留在工作详情；结束时归档 `traceEvents`。这些正文不进入其他成员提示词、群聊历史传输或压缩摘要。 |

L1 估算不超过 1500 Token；超出时返回明确错误，请求精简已确认设定，关键事实不自动截断。这里不会从闲聊猜测新事实，也不把未确认原稿加入 Bible。内容不变时复用版本，原稿重新确认后更新版本。已有原稿修订未确认时，群聊仍可继续讨论并提出确认建议，不能进入下游生产。

QC 的目标由服务端固定，不传导演自由转述的辩解或约束，也不传聊天历史。初审默认锁定最新候选；复审可以读取自身之前的 REVISE 问题和修复后的候选。局部 Scene 视图不能被声明为全稿 PASS。原报告的全稿状态保留为 `sourceStatus`，切片不生成伪造的新工件 hash。

脚本与摄影获得锁定创作工件；编剧不自动取得 JSONL、工具轨迹或旧聊天正文。`read_script` 在成员任务中同样受到工件白名单约束。

## 8 / 12 轮预算和持久化

预算单位是**一次模型返回的工具批次**。3 个并行工具算 1 轮；工具内部轮询、NDJSON 心跳和等待都不消耗额外轮次。第 8 轮发一次收束提醒，第 12 轮后不再发起下一次模型调用。已有完整交付可以返回结果，否则保留工件并返回 `BUDGET_EXCEEDED`，不能伪装 DONE。

调用工具之前先把预算预占写入 IndexedDB；写入回执成功才执行工具。重试/新 attempt 继承已消耗轮数和提醒状态。一个运行中的同身份任务不能在另一窗口再次启动；预算耗尽后，重复发送同一请求被阻止。上游、目标或权限明确变化是新任务身份。

保留模型无进展、成员总时限、整轮时限、工具等待和群主停止。停止会取消网络/待处理回执，并将仍在运行的派工标记 cancelled；同角色队列中尚未开始的工作不执行。工件、任务交付和归档必须有浏览器持久化结果。最终应用继续使用 G03 的版本和人工审批检查。

完整刷新恢复、Web Locks、多标签恢复仲裁和供应商已提交任务续查仍由 G06 完成；本阶段不会把失联的 running 记录自动视为可重试。

## 模块拆分和缓存

- `memberTasks.ts`：成员运行、结构化完成、预算与持久化回执。
- `taskScheduler.ts` / `toolExecution.ts`：同角色队列、重复任务合并、阶段有序的工具批次。
- `artifactAccess.ts` / `artifactSlices.ts`：验证持久化读取与角色场次视图。
- `productionContext.ts` / `projectBible.ts`：L1/L2 和已确认设定版本。
- `agentModelLoop.ts`：模型请求、流式解析、超时、重试和用量。
- `handoffStore.ts`：浏览器任务记录、版本检查、预算预占、完成及取消。

成员提示词先发送角色/模型/能力版本和 Bible 构成的稳定前缀，再放任务目标和 L2。只对已核对的 Anthropic 官方 Messages 端点添加原生 ephemeral 缓存块；兼容网关保持其原有请求，不假设支持此字段。OpenAI 兼容/Responses、Claude 和 Gemini 的缓存用量按供应商实际响应解析。没有返回统计时界面显示“供应商未返回缓存统计”，不会把提示词复用当作已命中缓存。

缓存字段参考：Anthropic 官方 prompt caching 文档、OpenAI prompt caching 文档，以及 Google GenerateContent 的 UsageMetadata；没有进行付费供应商缓存命中实验。

## 验证

```sh
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm test
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm test:crew-smoke
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm test:artifacts
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm test:stage-evidence
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm build
/Users/xiaomengdao/.nvm/versions/node/v24.11.0/bin/pnpm build:server
```

自动测试 92 项，覆盖队列并发/串行/取消、阶段依赖、L1 预算、稳定前缀、盲审隔离、压缩隔离、场次切片和缓存统计。真实浏览器 + 本地模型夹具验证了结构化原稿保存、确认 Bible、每轮三个工具的 12 轮共 36 次调用、第 8 轮单次提醒、跨轮耗尽保护、任务轨迹归档及手动停止。工件测试增加跨集 Bible、自己修订上游后的交付、未确认版本隔离。G02 双场真实舞台与 G03 应用门禁继续回归。

本阶段未调用付费模型或媒体生成。APIMart 音乐/视频已作为 G08 的明确供应商选择写入[接入基线](apimart-media-baseline.md)，不在 G04 中提前开放生成工具。
