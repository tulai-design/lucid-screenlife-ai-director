# 入戏 · Lucid 剧本工程

每个剧本都是一个独立的子文件夹，方便与代码仓库一起版本管理：

```text
public/stories/
├── index.json               # 注册所有可用剧本文件夹 ID
└── <story-id>/
    ├── story.json           # 剧本元信息（标题、描述、入口脚本名）
    ├── story.jsonl          # JSONL 编排主剧本
    └── assets/              # 该剧本专属资源（头像、壁纸、BGM/配音等）
        ├── avatar-os.png
        ├── avatar-me.png
        ├── avatar-friend.png
        ├── wallpaper.jpg
        └── bgm.mp3
```

`story.json` 的 `stageId` 指定舞台，省略时使用 `win7`。`summer-sky` 使用 `galgame` 和线性剧本，互动版单独维护在 `public/galgame/last-train/`。`index.json` 只列出推荐示例。工程测试与《1400 块的二手本》保留在原目录，已有项目不受影响。

## 在 Windows 7 的 `story.jsonl` 中引用本地资源

指令字段、默认值及嵌套参数见 [JSONL 舞台指令参考](jsonl-reference.md)。导演与脚本成员可用 `inspect_stage({op:"type"})` 查询单条指令，用 `inspect_stage({app:"qq"})` 查窗口、锚点和示例。

导演引擎会自动将相对路径 `./assets/...` 解析到当前剧本文件夹 `/stories/<story-id>/assets/...`：

- **Win7 系统用户头像**：`{"op":"os.config","username":"小宇","userAvatarUrl":"./assets/avatar-os.png"}`
- **桌面自定义壁纸**：`{"op":"os.wallpaper","url":"./assets/wallpaper.jpg"}` 或 `{"op":"scene","wallpaperUrl":"./assets/wallpaper.jpg"}`
- **我的 QQ 头像**：`{"op":"qq.profile","nickname":"我","avatarUrl":"./assets/avatar-me.png"}`
- **好友自定义头像**：`{"op":"qq.friends","mode":"replace","friends":[{"id":"c-1","nickname":"对方","avatarUrl":"./assets/avatar-friend.png"}]}`
- **背景音乐 / 旁白音频**：`{"op":"audio.play","src":"./assets/bgm.mp3","id":"bgm","volume":0.5,"loop":true}` / `{"op":"audio.stop","id":"bgm"}`

## 新增一个剧本

1. 新建文件夹 `public/stories/<new-id>/` 及 `story.json`、`story.jsonl`、`assets/`。
2. 将 `"<new-id>"` 加入 `public/stories/index.json` 的 `"stories"` 数组。
3. 打开 `/studio`，在左侧选择剧本。浏览器编辑会保存为本地草稿，可以下载 JSONL 并保存回剧本文件夹。

## 预览和导出

- 在 `/simulator` 选择 Windows 7 后，桌面右上角的「导演台」和 `Ctrl/⌘ + Shift + D` 都可进入 `/studio`。对话输入框右下方可以打开剧本或舞台。剧本页提供 JSONL 导入和下载，舞台页提供播放和 MP4 导出。场次列表识别 `// ===== 场次名称 =====` 注释，点击场次可定位，播放按钮会从头回放到该场结束。
- 「舞台」支持导出 H.264/AAC MP4。GHCR 镜像包含渲染所需的浏览器和 FFmpeg，登录导演台即可使用。本机从源码启动时，需要安装支持 `Page.record()` 的 Chromium（例如 Chrome 或 Edge）和 FFmpeg 套件（含 ffprobe）。可用 `CHROME_BIN`、`FFMPEG_BIN` 和 `FFPROBE_BIN` 指定路径。
- 导出任务在独立浏览器播放提交时的剧本，输出横屏 `1920×1080` 或竖屏 `1080×1920`、30 fps、H.264 + AAC 的 MP4。完成后在导演台下载。静态部署提供预览及 JSONL 编辑与下载。

## 本地项目与创作群聊

- `/studio/projects` 新建和打开本地项目。`/studio/assets` 可将图片或音频拖入当前项目。项目、对话和文件保存在当前浏览器的 IndexedDB 中。
- 一个项目可以开多条对话，各自保存消息和群成员，共享项目剧本和素材。左侧目录按项目展开对话，支持置顶常用会话。输入框左下角可以切换项目。旧项目的聊天会迁入「项目对话」。
- 每条对话中用户是群主，导演是管理员。可以从会话的成员栏邀请编剧、视觉或脚本，也可以用 `@` 点名。导演可以在接到需求后邀请和派工。
- `/studio/settings` 可添加多个兼容 Chat Completions 的模型，分别为导演、编剧、视觉和脚本选模型，并补充技能和约束。调用工具的角色需要支持工具调用。子 Agent 默认跟随导演的模型。新安装的本机默认模型目录是 `~/.config/lucid-screenlife-ai-director/models/`。已有本机配置可继续读取，也可用 `DIRECTOR_AI_CONFIG_DIR` 指定目录。Docker Compose 将模型和工具配置保存在持久卷中。
- 用 `@` 选择素材库上传的文件、剧本自带的图片和音频，或直接添加附件。发送后会记录素材引用。引用图片以缩略图发给视觉模型，音频随消息提供可用于剧本的引用。上传的原件保存在浏览器中。
- 专项成员在群聊中流式交付草案，支持 Markdown 和模型接口返回的思考文本。成员、消息、思考和工具记录保存在本地。导演用工具提交经过校验的 JSONL 提案，由群主预览和应用。导出使用已应用的剧本和它引用的本地素材。单独下载 JSONL 时，本地素材以 `asset:<UUID>` 引用保存。

### 舞台媒体与精确操作

- `audio.sfx` 可用声音目录中的 ID，Agent 通过 `inspect_stage` 的 audio 项读取实际目录。
- `{"op":"audio.volume","id":"bgm","volume":0,"duration":1200}` 对自定义音轨做 1.2 秒线性淡出；脚本等待淡变完成。volume 为 0–1，duration 为毫秒。
- `{"op":"video.play","id":"clip","src":"./assets/clip.mp4","x":80,"y":90,"width":640,"height":360,"wait":true}` 展示并播放视频。默认铺满舞台，播放完保留末帧。`video.stop` 可按 id 移除，省略 id 则移除全部。循环视频不能 wait。
- `video:<id>` 可用于镜头定位；有音轨视频参与播放及离线混音。无音轨素材请设 muted:true。视频声音未形成逐事件同步证据时，审片不会自动通过。
- `qq.incoming` 和 `qq.history` 的消息可指定 id。`{"op":"qq.recall","friendId":"lin","messageId":"clue"}` 只撤回对应消息。
- `os.layout` 使用实际窗口 instanceId 和 x/y/width/height 设置窗口布局。实例 ID 来自试跑快照，不能用 appId 猜测。小于窗口最小尺寸时返回错误。
- 系统通知的锚点为 `desktop.notification`，仅在通知出现时可定位。

- 全舞台静默使用 `{"op":"audio.silence","muted":true}`，恢复使用 muted:false。覆盖系统提示、键鼠、应用音乐、自定义音轨和视频声音，保持播放时间继续推进。每次新回放、失败或手动停止后复位。
