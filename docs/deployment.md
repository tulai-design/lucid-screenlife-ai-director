# 部署入戏 · Lucid

[回到 README](../README.md) · [Docker Compose](#docker-compose) · [Coolify](#coolify-从-ghcr-部署) · [体验入口](#体验入口配置) · [搜索与分享](#搜索与分享) · [存储与升级](#存储与升级) · [导出](#画幅与服务器导出)

放映厅和模拟器对观众开放。想在自己的域名下使用完整导演台，部署带 Node 服务的镜像。仅部署 `dist/` 也能在浏览器中编辑 JSONL、预览舞台和使用受支持的本机导出，服务器导出、模型服务和发布需要后端。

## Docker Compose

以下是独立部署方式。若在已登记的图来应用上启用统一登录，请使用[图来导演台部署说明](tulai-studio.md)。两种模式共用前端构建，采用独立的服务配置和数据卷。

1. 把 [docker-compose.yml](../docker-compose.yml) 放进部署目录。它会拉取 `ghcr.io/tulai-design/lucid-screenlife-ai-director:latest`，无需在服务器克隆整个仓库。
2. 在同目录的 `.env` 设置 `DIRECTOR_STUDIO_PASSWORD`。可用 `openssl rand -hex 24` 生成一条密码。含 `$` 的值可用单引号保留原文。其他可选项见[环境变量示例](../.env.example)。
3. 在部署目录启动服务。默认端口为 `8080`，健康检查路径为 `/healthz`。

   ```sh
   docker compose pull
   docker compose up -d
   ```

4. 通过站点的 HTTPS 地址打开 `/studio`，输入设置的密码。在「模型」中添加供应商、API Key 和模型。需要搜索、生图或语音服务时，先配置「工具」，再到「模型 → 角色配置」中授权。

要部署当前检出的源码，在仓库根目录本地构建并启动。

```sh
docker build -t ghcr.io/tulai-design/lucid-screenlife-ai-director:latest .
docker compose up -d --pull never
```

### 反向代理

将整个站点转发给应用，保留浏览器访问的 `Host`，在 HTTPS 入口设置 `X-Forwarded-Proto: https`。如果代理会改写 `Host`，可在 `.env` 设置 `DIRECTOR_PUBLIC_ORIGIN` 为完整的站点来源，例如 `https://director.example.com`，不带路径、查询参数和片段。确保 `/api/director/` 不走静态回退或响应缓冲，让聊天内容可以流式返回。

## Coolify 从 GHCR 部署

1. 如果镜像为私有，在目标服务器的 **Registries** 登录 GHCR，使用对容器包有读取权限、带 `read:packages` 范围的 GitHub classic PAT。
2. 在现有 **Service** 中打开 **Configuration → General → Edit Compose File**，或通过 **New → Docker Compose Empty** 创建资源。粘贴 [docker-compose.coolify.yml](../docker-compose.coolify.yml) 并保存。
3. 在 **Domains** 为 `lucid-screenlife-ai-director` 服务绑定你的域名。容器端口为 `80`，路径留空。若已有测试域名，编辑那一条即可。`DIRECTOR_PUBLIC_ORIGIN` 默认留空。
4. 在当前服务的 **Configuration → Environment Variables** 设置运行时变量 `DIRECTOR_STUDIO_PASSWORD`。将 **Interpolation** 设为 **Literal (keep $ characters as-is)**，旧版面板称为 **Is Literal?**。保存后重新部署，打开站点的 `/studio` 并输入密码原文。

升级时在原服务内更新 Compose，沿用原 `director-config` 卷。如果旧版服务名不同，在 **Domains** 里把域名绑定到新的服务名。后续拉取新版镜像可用 **Pull latest and restart**。

如果登录返回 `INVALID_USERNAME_OR_PASSWORD`，先检查服务启动日志。出现 `The "..." variable is not set. Defaulting to a blank string.` 时，检查密码是否被插值，改用上面的 **Literal** 设置，保存变量并重新部署。也可以用 `openssl rand -hex 24` 生成新密码，保留配置卷后重新部署。

## 体验入口配置

两个入口都默认关闭。启用后，登录页和放映厅页脚提供 [15 秒引导](../README.md#当一回导演) `/demo` 和自由体验 `/demo/studio`。关闭时访问这两个地址会回到首页。

- Docker 或 Node 部署使用 `DIRECTOR_STUDIO_DEMO_ENABLED=true`。更新变量后重新创建容器或重启服务。已有 Coolify 服务需先同步 [Compose 配置](../docker-compose.coolify.yml) 中的同名变量。
- Vite 本地开发或纯静态构建使用 `VITE_STUDIO_DEMO_ENABLED=true`。写进项目根目录的 `.env.local` 后，重启开发服务或重新构建。Node 部署以运行时开关为准。

体验版只使用预设回复和站内素材，刷新后重置。正式导演台仍由 `DIRECTOR_STUDIO_PASSWORD` 控制。生产服务未设置密码时，公开内容与浏览器本地剧本功能可访问，模型、工具、发布和服务器导出服务均未启用。

## 搜索与分享

公开站点建议设置 `DIRECTOR_PUBLIC_ORIGIN`，让规范链接、分享图和站点地图使用同一个 HTTPS 域名。留空时，Node 服务按[反向代理](#反向代理)传入的 `Host` 和 `X-Forwarded-Proto` 生成地址。将下面三个路径和页面请求一并转发给应用，避免代理缓存旧片单。

| 路径 | 用途 |
| --- | --- |
| `/robots.txt` | 声明站点地图位置，允许抓取页面以读取索引指令。 |
| `/sitemap.xml` | 列出放映厅、可见作品、模拟器列表和各个舞台、支持页，以及已启用的两个体验入口。作品发布、改稿、下架后随请求更新。 |
| `/llms.txt` | 提供 Markdown 阅读指南，介绍创作舞台、可见的内置作品和剧本参考。自建作品由放映厅和站点地图列出。 |

分享某一集时保留 `?episode=…`，规范链接指向整部作品。正式导演台、登录页、个人片单、观看记录、内部舞台和回放标记为 `noindex`。隐藏内置示例后，原有直达链接和模拟器示例仍可使用，作品页标记为 `noindex` 并从站点地图和阅读指南中移除。索引指令不提供访问控制，需保密的内容请勿发布。

Node 和 Docker 使用同次构建的 `dist/`（含 `.vite/manifest.json`）和 `dist-ssr/`。放映厅、作品、模拟器列表、支持页和 15 秒引导直接返回正文，模拟器运行和自由体验需要 JavaScript。Vite 本机开发和预览可查看三个搜索文件，页面元数据由浏览器更新。只上传 `dist/` 的静态站点没有动态搜索文件和服务端渲染。

### 本地验收

运行 `pnpm build`、`pnpm build:server` 后执行 `pnpm test:seo`。测试会启动临时站点，检查抓取、分享、浏览器导航和上下架。用 `CREW_BROWSER` 指定 Chrome 或 Edge 可执行文件路径。公开页面文案调整后，可在装有 `fonttools[woff]` 的 Python 环境运行 `python3 .github/scripts/subset-public-fonts.py` 刷新中文字体子集。未包含的字会自动使用完整字体。

## 存储与升级

| 内容 | 保存位置 | 注意事项 |
| --- | --- | --- |
| 项目、剧本、对话、技能和素材 | 当前浏览器的站点存储 | 换浏览器或域名不会自动同步。下载的 JSONL 只记录项目素材的 `asset:` 引用，请另存素材原件。 |
| 模型、工具、密钥和登录数据 | `director-config` 卷 | 挂载到 `/home/node/.config/lucid-screenlife-ai-director`。一个实例共用一套配置，适合自用或可信协作者。 |
| 公开回放、引用的项目素材、封面和剧集清单 | 卷内 `published/` | 可用 `DIRECTOR_PUBLISH_DIR` 指向其他持久目录。旧 MP4 作品仍可播放，逐集重新发布后会替换并清理旧 MP4。 |

登录会话有效期为七天。修改部署密码后重新部署会使旧会话失效。

**升级时同步更新前后端。** 当前[创作协议](../src/director/productionContract.ts)为 `lucid-production/8`，浏览器使用 `lucid-production-workspace-v8` 和 `lucid:production:8:`。旧工作区留在原位置，新版不读取或迁移其中的数据。缺少舞台信息的旧剧本回放无法播放。详见[创作系统与舞台解耦记录](plans/stage-independent-production.md)。

## 画幅与服务器导出

Windows 7 可选 16:9、16:10、4:3、1:1、9:16，Galgame 固定为 16:9。两个舞台都支持 1080p 和 1440p。分辨率档位表示短边像素，界面会显示成片的实际尺寸。Windows 7 默认「内容放大 1.5×」，按原桌面像素坐标编排的剧本可以切回「原比例」。预览、场次试跑和导出共用画幅设置。

- **本机逐帧渲染**依赖浏览器的绘图、编码和文件写入能力。请从安全上下文打开站点，选择本地文件并保持标签页可见。外部素材先存到项目资源库。浏览器直接写入 MP4，失败时不会自动转交服务器。
- **服务器导出**会将本集 JSONL 和引用的浏览器素材交给服务器。GHCR 镜像内置 Chromium、FFmpeg、ffprobe 和中文后备字体。从源码启动时可用 `CHROME_BIN`、`FFMPEG_BIN`、`FFPROBE_BIN` 指定路径。Windows 7 录制需要浏览器支持 `Page.record()`。
- **群聊导出**使用服务器。授权导演使用「导出本集 MP4」工具后，可以要求导出已保存的剧本。导出卡支持查看进度和日志、取消任务、下载和清理成片。改稿后先应用新版本，再确认导出。

### 画质与声音

Windows 7 服务器录制使用以下参数。实际码率随场景变化，两个档位都输出 30 fps 的 H.264/AAC。

| 画质 | 采样方式 | CRF | 1080p / 1440p 视频码率上限 |
| --- | --- | --- | --- |
| 高清文字 | 1080p 先高密度采样再缩小。1440p 接近输出尺寸，每秒最多抓取 45 帧，按时间戳编码 | 13 | 18 / 28 Mbps |
| 标准画质 | 原输出尺寸 | 16 | 10 / 16 Mbps |

Galgame 服务器按每秒 30 帧逐帧渲染。也可以单独导出 48 kHz、16 位立体声 WAV。详见[视觉小说导出](galgame.md#导出有声-mp4)。

### 成片保留与清理

一个容器同时处理一个导出任务。服务器成片暂存于 `/tmp/lucid-mp4/`，默认保留 30 分钟，首次完整下载后最多再保留 5 分钟。下载产生约等于文件大小的服务器出站流量。清理会等正在进行的下载结束，也可在下载后点「清理服务器成片」释放空间。

上传的素材副本、Chromium 配置和录制中间文件在各阶段结束后清理。失败、取消或容器重启也会清理导出目录里的任务文件。服务在磁盘余量低于保留空间时停止录制或编码。浏览器中的项目和资源仍然保留。
