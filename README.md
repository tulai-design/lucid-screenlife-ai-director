# 入戏 · Lucid

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./public/brand/lucid-logo-dark.png">
  <img src="./public/brand/lucid-logo-light.png" alt="入戏 · Lucid" width="220">
</picture>

入戏 · Lucid 是一个屏幕故事导演台。可以在群聊里和导演、编剧等 AI 成员写故事，再把定稿编排成 Windows 7 桌面故事或 Galgame 视觉小说。两个舞台都可以手动剪辑节奏并导出 MP4。

[放映厅](https://lucid.tulai.design) · [体验模拟器](https://lucid.tulai.design/simulator) · [支持与交流](https://lucid.tulai.design/support) · [反馈问题](https://github.com/tulai-design/lucid-screenlife-ai-director/issues)

如果你喜欢用入戏讲故事，欢迎在 [GitHub 仓库](https://github.com/tulai-design/lucid-screenlife-ai-director)右上角点一颗 **Star**，让更多人发现它。

首页 `/` 展示公开作品。点击「模拟器」进入 `/simulator`，选择 Windows 7 可在 `/simulator/win7` 自由操作桌面，选择 Galgame 可在 `/simulator/galgame` 游玩[原创互动短篇《夏末晴空》](docs/galgame.md)。Windows 7 和 Galgame 都支持发布线性剧集。桌面右上角可以返回列表或进入导演台。舞台注册、作品发布和多设备设想见 [作品发布与多设备舞台](docs/publishing-and-stages.md)。

**工作区版本**　创作协议已切换至 `lucid-production/8`。浏览器会打开独立的新工作区，旧数据留在原位置。新版不读取旧项目或缺少舞台身份的回放。前后端请同步更新。详见[创作系统与舞台解耦记录](docs/plans/stage-independent-production.md)。

在「剧集 → 发布本集」填写公开的作品信息，可从素材库选择并裁剪封面、设置图片标题，然后发布当前剧本。也可在群聊请导演先设置发布图片。观众打开作品集后，由浏览器运行对应舞台播放本集。公开剧本、引用的项目素材、封面和剧集清单放在 `director-config` 持久卷的 `published/` 下。可用 `DIRECTOR_PUBLISH_DIR` 指定另一个持久目录。旧 MP4 作品仍可播放，逐集重新发布后会替换并清理旧 MP4。

正式导演台的「发布管理」(`/studio/publications`) 列出本站所有已发布作品，换一台电脑也可以下架单集、整部作品或全部作品。要清空放映厅，请关闭「首页显示示例」，再点「全部下架」并确认。模拟器保留示例入口。下架会清理公开回放和不再使用的公开素材，保留导演台本地的剧本和素材。重新发布会生成新的回放链接。

## 开始创作

1. 从 `/studio` 打开导演台，新建项目或打开示例。手机上可以用左上角的菜单打开项目、剧集和历史对话。
2. 在本集群聊请导演或编剧写原稿。成员把正文存进资源库后，可以请导演推荐定稿，直接在群聊预览并确认。之后让导演编排本集 JSONL，再审阅提案。
3. 在「资源库」保存参考资料、图片和音频。同一项目里的任意一集都能在群聊用 `@` 引用这些资源。
4. 在「舞台」试跑场次并预览成片。授权「试跑场次」后，导演或脚本成员也可以在浏览器试跑候选稿，按返回的错误行号修正。
5. 打开正式稿后，在「剧本」或「舞台」点右上角「剪辑」。Windows 7 和 Galgame 使用[共用剪辑轨道](docs/plans/stage-timeline-editing.md)，可拖动调整节奏，试听后点「保存到本集」。

脚本语法和 MP4 导出见 [剧本工程说明](public/stories/README.md)。剧集与资源的保存方式见 [剧集与项目资源](docs/studio-project-structure.md)。

设计分镜时，可参考 [Screenlife 镜头设计调研](docs/research/screenlife/README.md)。报告拆解了六部影片的镜头语言，并整理了入戏的运镜能力、样例使用频次和横竖屏试拍对照。

导演台的设计复盘见 [光退去以后，作品留下来](docs/google-ai-era-design.md)。文档用成员交接、资源库改版和粗剪修改说明 Google AI Era Design 在入戏的落地方式，并附界面截图、代码索引与回归清单。

[Google AI Era 图标设计规则](docs/google-ai-era-icons.md)用七个创作入口的前后对照和分镜叠片图解，说明如何画出自发光的色面，并附小尺寸与动效验收方法。

### 专业制作团队

导演常驻群聊，按题材邀请编剧、美术、摄影、音效、脚本和审片六种专业角色。模型页可为七个角色分别选模型、配置职责、工具和技能，未指定的专业成员跟随导演模型。内置十项技能按角色默认挂载。审片只读本轮指定候选；美术可在获授权后设置发布封面草稿。

本版启用新的浏览器工作区 `lucid-production-workspace` 和设置命名空间 `lucid:production:1:`，不迁移旧项目或旧角色配置。服务端模型连接和密钥继续人工管理。浏览器与服务端须使用匹配的 `lucid-production/1` 协议。升级进度、已完成范围及后续门禁见 [专业制作团队开发计划](docs/plans/professional-crew-development-plan.md)。

### 本地运行

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的地址，进入 `/studio`。如果要用 AI 对话，在左侧「模型」添加一个供应商和模型。

导演和成员可以连续调用工具，直到交付、达到运行时限或你点击「停止回复」。排入队列的舞台试跑会逐次执行，已提交的 MP4 导出可在导出卡片上取消。

「模型 → 运行时限」可以设置模型无进展、子 Agent 单次派工和整轮群聊的时限。默认分别为 180 秒、20 分钟和 45 分钟。模型有新输出时会重新计算等待时间。执行工具时使用工具自身的时限，并且仍受派工和整轮的总时限约束。设置保存在导演服务，从下一轮群聊起生效。

## 部署导演台

GHCR 镜像内置 Chromium、FFmpeg 和中文后备字体。在「舞台」可选 16:9、16:10、4:3、1:1、9:16，以及 1080p 或 1440p 导出 MP4。分辨率档位表示短边像素，界面会显示成片的实际尺寸。默认「内容放大 1.5×」使用更小的桌面布局视口，QQ 窗口、文字和图标在画面里更大。按原桌面像素坐标编排的旧剧本可以切回「原比例」。同一套画幅和内容大小用于预览、场次试跑及导出。

「高清文字」在 1080p 使用更高像素密度采样再缩小。1440p 高清档使用接近输出尺寸的画面采样，每秒最多抓取 45 帧，再按时间戳编码为 30 fps，增加打字和移动镜头的采样机会。编码采用 CRF 13，1080p 和 1440p 的视频码率上限分别为 18 和 28 Mbps。「标准画质」使用原输出尺寸直接采样和 CRF 16，对应上限为 10 和 16 Mbps。实际码率随场景变化。两档都输出 30 fps 的 H.264/AAC，一个容器同时处理一个导出任务。导出时，本集 JSONL 和用到的浏览器素材会交给容器渲染。网页素材可以先存进项目，再用于成片。仅部署 `dist/` 时可以编辑 JSONL 和预览舞台。

授权导演使用「导出本集 MP4」工具后，也可以在群聊要求导出已保存的剧本。群聊里的导出卡支持查看渲染进度和日志、取消任务、下载和清理成片。改稿后导出时，先应用剧本提案，再确认导出新版。

成片暂存在容器的 `/tmp/lucid-mp4/` 下。点击下载时，浏览器从服务器接收 MP4，会产生约等于文件大小的服务器出站流量。成片默认保留 30 分钟，完整传输后最多再留 5 分钟。清理会等正在进行的下载结束，也可以在下载后点「清理服务器成片」立即释放空间。上传的素材副本、Chromium 配置和录制中间文件在各阶段结束后清理。失败、取消或容器重启也会清理导出目录里的任务文件。导出服务会检查磁盘余量，低于保留空间时停止录制或编码。本地浏览器保存的项目和资源仍可用。

### 可选的免登录导演台体验

体验入口默认关闭。Docker 或 Node 部署时，将 `DIRECTOR_STUDIO_DEMO_ENABLED` 设为 `true` 并重启服务。已有 Coolify 服务需要先同步 [Compose 配置](docker-compose.coolify.yml) 的同名环境变量。Vite 本地开发或纯静态构建可设置 `VITE_STUDIO_DEMO_ENABLED=true`，随后重启开发服务或重新构建。Node 服务始终以运行时开关为准。

开启后，访客可以从登录页进入两种体验，已登录的创作者也能从导演台侧栏打开示例。

- **自由体验** `/demo/studio` 打开带有示例项目的导演台。点输入框上方的「跟着拍一部短片」，逐步发送五条预填消息。可以展开原稿、查看分镜、观看模拟生图、试听声音、播放两版粗剪，再把新结尾应用到本集。也可以直接发送「帮我生图」来演示两张预置素材的生成过程。随时可退出引导，自行改剧本、切换剧集和预览舞台。
- **快速体验** `/demo` 用 15 秒的视觉小说展示两种结尾。选定结尾后可以进入自由体验继续编辑。

两种体验都使用预设回复和站内素材，修改仅保留在当前页面，刷新即重置。体验页不读取个人项目，不调用 AI、生成、导出或发布服务。关闭开关后，直接访问两个入口都会返回作品集。正式导演台的访问权限仍由 `DIRECTOR_STUDIO_PASSWORD` 控制。

### Coolify 从 GHCR 部署

1. 在目标服务器的 **Registries** 登录 GHCR。私有镜像需要有 `tulai-design` 容器包读取权限的 GitHub classic PAT，范围为 `read:packages`。
2. 在现有 **Service** 中打开 **Configuration → General → Edit Compose File**，或通过 **New → Docker Compose Empty** 创建资源。粘贴 [docker-compose.coolify.yml](docker-compose.coolify.yml) 并保存。它直接拉取 `ghcr.io/tulai-design/lucid-screenlife-ai-director:latest`。
3. 在 **Domains** 为 `lucid-screenlife-ai-director` 服务设置 `https://lucid.tulai.design` 或本次部署使用的域名，容器端口为 `80`，路径留空。若已经生成测试域名，编辑那一条即可。`DIRECTOR_PUBLIC_ORIGIN` 默认留空。
4. 在当前 Service 的 **Configuration → Environment Variables** 设置运行时变量 `DIRECTOR_STUDIO_PASSWORD`。编辑变量时将 **Interpolation** 设为 **Literal (keep $ characters as-is)**（旧版面板称为 **Is Literal?**），保存后重新部署。打开部署域名下的 `/studio`，在页面上输入密码原文。

Compose 在 `/healthz` 检查容器状态。升级现有部署时，在原 Coolify Service 内更新 Compose，沿用原 `director-config` 卷，并挂载到 `/home/node/.config/lucid-screenlife-ai-director`。该卷包含公开作品、模型、工具配置和登录数据。服务标识已改名，在 **Domains** 里将域名绑定到新服务。浏览器按域名保存项目和对话，旧域名下的数据仍归旧域名。会话有效期为七天，改动部署密码后重新部署会使旧会话失效。以后从 GHCR 获取新版时，可以在 Coolify 选择 **Pull latest and restart**。

如果登录返回 `INVALID_USERNAME_OR_PASSWORD`，先检查该 Service 的启动日志。出现 `The "..." variable is not set. Defaulting to a blank string.` 时，检查密码变量是否启用了插值，确保选择 **Literal (keep $ characters as-is)**。保存变量并重新部署（当前 Service 面板可使用 **Restart current version**）。也可以使用 `openssl rand -hex 24` 生成一条新密码，保存后再部署。保留现有配置卷即可。

### Docker Compose

1. 在部署目录的 `.env` 中设置 `DIRECTOR_STUDIO_PASSWORD`。可以运行 `openssl rand -hex 24` 生成密码。更新 Compose 文件以保留模型和工具配置所需的持久卷。
2. 拉取已发布的新版镜像并重建容器。

   ```sh
   docker compose pull
   docker compose up -d
   ```

3. 通过站点的 HTTPS 地址打开 `/studio`，在站内登录页填写上一步设置的密码。默认外部端口为 8080。
4. 从左侧「模型」添加供应商、API Key 和模型。使用搜索或生图时，在「工具」配置服务，然后在「模型 → 角色配置」中授权。

如需直接部署当前源码，可以在同一目录构建本地镜像，再用新版 Compose 启动。

```sh
docker build -t ghcr.io/tulai-design/lucid-screenlife-ai-director:latest .
docker compose up -d --pull never
```

如果站点前有反向代理，请把整个站点转发给应用。保留浏览器访问的 `Host`，在 HTTPS 入口设置 `X-Forwarded-Proto: https`。如果代理会改写 `Host`，可在 `.env` 设置 `DIRECTOR_PUBLIC_ORIGIN` 为完整的浏览器地址，例如 `https://director.example.com`。确保 `/api/director/` 不走静态回退或响应缓冲，允许聊天流式返回。

项目、对话、技能和素材保存在当前浏览器。部署后的模型和工具配置及其密钥保存在服务端的 `director-config` 持久卷。一个服务实例共用一套配置，适用于自用或可信协作者。未设置导演台密码时，公开桌面和本地剧本功能可访问，模型和工具 API 返回未启用提示。

## 支持与交流

欢迎在[飞书群](./public/support/feishu-group.jpg)分享作品、聊创作，或在 [GitHub Issues](https://github.com/tulai-design/lucid-screenlife-ai-director/issues) 反馈问题。入戏和 CueLine 共用「图来官方售后群」。

如果想请我喝杯咖啡，可以通过[爱发电](https://afdian.com/a/ROYIANS)或[微信赞赏](./public/support/sponsor-wechat.jpg)支持开发。手机上可以直接打开[支持入戏](https://lucid.tulai.design/support)，保存赞赏码或跳转到飞书加群。

<details>
<summary>查看微信赞赏码和飞书群二维码</summary>

| 微信赞赏 | 飞书交流群 |
| :---: | :---: |
| <img src="./public/support/sponsor-wechat.jpg" alt="不完美小孩的微信赞赏码" width="240"> | <img src="./public/support/feishu-group.jpg" alt="图来官方售后群的飞书邀请二维码" width="240"> |

</details>
