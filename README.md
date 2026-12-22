<h1 align="center">
  <a href="https://lucid.tulai.design"><img src="./docs/images/readme/hero.webp" width="100%" alt="入戏 · Lucid — 写下故事，让屏幕入戏。"></a>
</h1>

<p align="center">
  <a href="https://lucid.tulai.design/demo/studio"><strong>体验导演台 ↗</strong></a> · <a href="https://lucid.tulai.design">放映厅</a> · <a href="#本地运行">本地运行</a> · <a href="#部署导演台">部署</a>
</p>

**入戏 · Lucid** 是一个在浏览器里拍屏幕电影、做视觉小说的开源导演台。鼠标移到哪里、哪句话打完又删掉、铃声落在哪个字上，都由你决定。

和 AI 剧组聊出第一版，或直接写 JSONL。舞台用图片、声音和动画演出剧本。你可以在时间线上微调节奏，导出 **MP4**，也可以发布到自己的放映厅，把链接发给观众。

## 放映厅

点海报看作品，点下方片名读剧本。左边两部发生在 Windows 7 桌面上，右边两部用 Galgame 舞台演出。

<p align="center">
  <a href="https://lucid.tulai.design/works/autumn-camera-2010"><img src="./docs/images/readme/autumn-camera-2010.webp" width="49%" alt="观看《相机卡里的最后一张》· Windows 7 青春纯爱"></a>
  <a href="https://lucid.tulai.design/works/loop-17-confession"><img src="./docs/images/readme/loop-17-confession.webp" width="49%" alt="观看《循环第 17 次的告白》· Galgame 循环喜剧"></a>
</p>
<p align="center">
  <a href="https://lucid.tulai.design/works/seven-day-warranty-2010"><img src="./docs/images/readme/seven-day-warranty-2010.webp" width="49%" alt="观看《七天包换》· Windows 7 微恐悬疑"></a>
  <a href="https://lucid.tulai.design/works/summer-sky"><img src="./docs/images/readme/summer-sky.webp" width="49%" alt="观看《夏末晴空》· Galgame 校园纯爱"></a>
</p>

- [**相机卡里的最后一张**](public/stories/autumn-camera-2010/story.jsonl)　学姐说最后一张太暗，没拍好。陈默点了一下「提亮」。
- [**循环第 17 次的告白**](public/stories/loop-17-confession/story.jsonl)　每次告白都被打断，这回他决定用二倍速说完。
- [**七天包换**](public/stories/seven-day-warranty-2010/story.jsonl)　网线已经拔了。那个黑头像又发来一张照片，拍的是我家门口。
- [**夏末晴空**](public/stories/summer-sky/story.jsonl)　分班前一天，她擦掉了课桌上的三八线。我把那封七个字的信推了过去。

想自己动手？在[模拟器](https://lucid.tulai.design/simulator)里，可以[打开 Windows 7 桌面](https://lucid.tulai.design/simulator/win7)，或[玩一遍互动版《夏末晴空》](https://lucid.tulai.design/simulator/galgame)。互动版可以选分支、回退、存档。放映厅里播放的是作者剪好的线性版本。

## 当一回导演

> 晚自习后的天台。前十六次告白，全被意外打断。第十七次，我一口气喊完了。她低头看了看表。<br>
> 「……嗯，用时四秒二，终于一个结巴都没打。」

<a href="https://lucid.tulai.design/demo/studio">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./docs/images/readme/start.webp">
    <img src="./docs/images/readme/studio.webp" width="100%" alt="导演台实录。输入灵感，确认原稿，查看模拟生图，试听钢琴和铃声，对比天台告白的两版粗剪。">
  </picture>
</a>

**[自由体验 ↗](https://lucid.tulai.design/demo/studio)**　点「跟着拍一部短片」，按引导发送五条预填消息。读完原稿，点「确认定稿并继续制作」，看美术画出天台、听音效挑铃声。最后把粗剪拖到第 11 秒，点「对比 V1」，看看同一句告白能剪出哪两个结局。

**[15 秒引导 ↗](https://lucid.tulai.design/demo)**　点「发送示例」，选「循环解除」或「第 18 次循环」。选好后还可以带着这个结尾进入「自由体验」。

两种体验都免登录。动图为体验版操作节选，回复、生图和音频使用预设内容。体验版不会调用真实 AI、导出或发布服务，**刷新页面会重置进度**。要保留自己的作品，请使用下方的正式导演台。

## 本地运行

准备好 Node.js 和 pnpm。仓库的 [Docker 构建](Dockerfile) 使用 Node.js 22 和 pnpm 10.20.0。

```sh
git clone https://github.com/tulai-design/lucid-screenlife-ai-director.git
cd lucid-screenlife-ai-director
pnpm install --frozen-lockfile
pnpm dev
```

打开终端打印的地址，进入 `/studio`。在「项目 → 示例剧本」选一部作品，切到「舞台」点「播放」。手机上从左上角菜单切换项目、剧集和对话。**编辑、预览和剪辑都不需要模型密钥。** 想开启上面的免登录体验，见[体验入口配置](#体验入口配置)。

## 拍第一场戏

拿《骑车去看日落吧》试试。周五放学，张宁在机房里给夏澄打了一行字。他犹豫了 1.8 秒，按住了退格键。

<p align="center">
  <a href="./docs/examples/sunset-win7.jsonl"><img src="./docs/images/readme/desktop.webp" width="49%" alt="第一场，Windows 7 聊天框里尚未发出的邀约"></a>
  <a href="./docs/examples/sunset-galgame.jsonl"><img src="./docs/images/readme/classroom.webp" width="49%" alt="第二场，夏澄在夕阳下的教室里笑着接话"></a>
</p>

1. **[第一场 · 机房里的 QQ](docs/examples/sunset-win7.jsonl)**　新建 Windows 7 项目，在「剧本」里粘贴文件全文，切到「舞台」播放。张宁打的是「放学一起骑车去看日落吧？」，发出去的却是「你自行车胎还有气吗？」
2. **[第二场 · 放学后的教室](docs/examples/sunset-galgame.jsonl)**　另建 Galgame 项目，照上一步播放第二份剧本。留意夏澄说到「打几次气」时的表情。

两份剧本只用内置素材。也可以下载文件，在「剧本 → 剧本文件 → 导入到本集」中打开。**一个项目固定一个舞台**，这两场戏各自独立播放。导入会替换本集内容，请用空白剧集练习。

### 给一句话多留半秒

在第二场的「剧本」或「舞台」点「剪辑」，选中夏澄的最后一句。把「句尾停顿」从 `1200` 改到 `1700` 毫秒，按回车或点勾应用，再点「从片段开头播放」。听听多出来的半秒钢琴声。满意后暂停，点「保存到本集」。

[![《骑车去看日落吧》剪辑轨道实机画面，右侧显示当前对白的主体时长和句尾停顿](docs/images/readme/timeline.webp)](docs/plans/stage-timeline-editing.md)

<details>
<summary><strong>拆开看这一行剧本</strong>　怎样拍出一句没发出去的话？</summary>

JSONL 每行写一个动作。第一场里，聊天窗口打开后，下面这条 `type` 指令就能演完整段犹豫。

```json
{"op":"type","target":"qq.chat.input:xia","draft":"放学一起骑车去看日落吧？","hesitateMs":1800,"eraseCps":12,"afterErasePauseMs":450,"text":"你自行车胎还有气吗？","cps":6,"submit":true}
```

`draft` 是打给观众看的心里话。光标等 `hesitateMs` 毫秒，逐字删掉它，再停 `afterErasePauseMs` 毫秒，最后打出并发送 `text`。试着把 `hesitateMs` 改成 `300`，再改成 `3500`。同一句话，哪一次看起来更像临阵退缩？

继续读 [Windows 7 指令参考](public/stories/jsonl-reference.md) · [视觉小说演出与主题](docs/galgame.md#演出与主题) · [剪辑轨道](docs/plans/stage-timeline-editing.md)

</details>

## 和 AI 剧组合作

[![七个角色分工，导演构思故事，编剧撰写原稿，摄影设计分镜，美术准备配图，脚本编排剧本，音效设计声音，审片检查成片](docs/images/readme/crew.webp)](docs/plans/professional-crew-development-plan.md)

在正式导演台的「模型」里为导演配置一个支持工具调用的模型。新建 Windows 7 项目，回到「创作」，试着把这段话发给导演。

> 拍一部 30 秒的桌面悬疑短片。主角买了台二手电脑，拔掉网线以后，QQ 还在显示「对方正在输入」。让观众先看到右下角的断网图标。全片不要旁白，最后一条消息只发一个门牌号。先给我看原稿。

- **定稿**　导演常驻群聊，可以邀请编剧、摄影、美术、音效、脚本和审片。用 `@` 点名或引用素材。选好要拍的版本，在原稿卡上确认定稿。
- **制作**　让剧组排分镜、编写剧本、试跑场次，请审片核对字幕是否被遮挡、声音有没有抢拍。各集共用项目资源库。制作视觉小说时，可在「声音档案」里设定角色音色，再到「本集配音」逐句试听和确认录音。
- **改稿**　在粗剪中停到要改的地方，点「让导演改这里」，说「再等半秒，等观众看清断网图标」。对比两个版本，满意后点「应用到本集剧本」。

<details>
<summary>为成员分配模型、工具和技能</summary>

未单独指定模型的成员跟随导演。内置十项技能按角色默认挂载。需要搜索、生图或合成语音时，先在「工具」配置对应服务，再到「模型 → 角色配置」检查成员的职责、技能和工具授权。正式调用可能产生供应商费用。

导演和成员可以连续调用工具，排队的舞台试跑会依次执行。你可以点「停止回复」结束当前回复。「模型 → 运行时限」可调整模型无进展、成员单次派工和整轮群聊的时限，默认分别为 180 秒、20 分钟和 45 分钟。修改从下一轮群聊起生效。

[剧集与项目资源](docs/studio-project-structure.md) · [配音工作台和声音档案](docs/galgame.md#配音工作台和声音档案) · [七角色制作流程](docs/plans/professional-crew-development-plan.md)

</details>

## 发布与导出

发布和导出都使用**本集已保存的剧本**。预览候选稿不会改动正式稿。

| 成品 | 操作 |
| --- | --- |
| 在线作品 | 在「剧集」或「舞台」点「发布」，裁剪封面并确认公开。观众用链接选集，浏览器直接回放剧本。 |
| 本机 MP4 | 在「舞台 → 导出设置」选「本机逐帧渲染」，点「导出 MP4」并选择保存位置。导出期间保持页面可见。 |
| 服务器 MP4 | 在导出设置选服务器，或授权导演在群聊里导出。Windows 7 使用录制，Galgame 逐帧渲染。 |
| WAV 原声 | 在 Galgame 的「舞台」点「导出 WAV」。服务器单独混音，无需先生成视频。 |

### 画幅与服务器导出

两个舞台都支持 **1080p 和 1440p**。Windows 7 可选 16:9、16:10、4:3、1:1、9:16。Galgame 固定为 16:9。浏览器支持本机导出时，剧本和素材无需上传到导出服务。服务器成片默认保留 30 分钟，请及时下载。[查看画质、依赖与文件保留说明](docs/deployment.md#画幅与服务器导出)

### 管理作品

分享时从「发布管理」复制作品或单集链接。改稿后再次发布，原分享链接仍然可用。登录同一站点可以跨设备下架作品。「首页显示示例」只控制内置片目。[查看发布与下架流程](docs/publishing-and-stages.md#发布工作流)

## 部署导演台

自建默认使用自己的站点密码、模型和工具。无需图来账号或私有依赖。图来运营的站点可在服务端独立启用[图来登录、创作档位和立绘订单](docs/tulai-studio.md)。

部署自己的站点，使用仓库里的 [docker-compose.yml](docker-compose.yml)。在同目录的 `.env` 里设置 `DIRECTOR_STUDIO_PASSWORD`，可用 `openssl rand -hex 24` 生成密码。然后运行下面两条命令。

```sh
docker compose pull
docker compose up -d
```

默认映射到宿主机 `8080` 端口。通过站点的 HTTPS 地址访问 `/studio` 并输入密码。正式部署未设密码时，模型、工具、公开发布和服务器导出服务不会启用。

**项目、对话和素材保存在当前浏览器**。模型与工具配置、密钥和已发布作品保存在服务器的 `director-config` 卷。一个实例共用一套配置，适合自用或可信协作者。升级时请保留持久卷，前后端同步更新。当前协议为 `lucid-production/8`，新版不会自动迁移旧工作区。

### 体验入口配置

自建站点的免登录体验默认关闭。开启后可从登录页和放映厅页脚进入，正式导演台仍保持原有访问权限。

- **本地开发或纯静态站点**　在根目录的 `.env.local` 加入 `VITE_STUDIO_DEMO_ENABLED=true`，重启开发服务或重新构建。
- **Docker、Coolify 或 Node 服务**　设置运行时变量 `DIRECTOR_STUDIO_DEMO_ENABLED=true`，重新创建容器或重启服务。

[完整部署指南](docs/deployment.md) · [Coolify 部署](docs/deployment.md#coolify-从-ghcr-部署) · [环境变量示例](.env.example) · [升级说明](docs/plans/stage-independent-production.md)

## 幕后手册

- **写剧本**　[剧本工程与素材路径](public/stories/README.md) · [Windows 7 指令](public/stories/jsonl-reference.md) · [Galgame 制作与配音](docs/galgame.md)
- **拍镜头**　[怎样拍出一句没发出去的话](docs/research/screenlife/stage-tests.md) · [横竖屏镜头设计调研](docs/research/screenlife/README.md) · [演出特效](docs/galgame-effects.md)
- **做舞台**　[项目与剧集](docs/studio-project-structure.md) · [增加一个舞台](docs/publishing-and-stages.md#如何增加一个舞台) · [创作协议](src/director/productionContract.ts)
- **看设计**　[Studio 设计规范](docs/google-ai-era-design.md#studio-设计规范) · [光退去以后，作品留下来](docs/google-ai-era-design.md) · [自发光图标的设计规则](docs/google-ai-era-icons.md) · [入戏标志的演变](docs/lucid-mark-study.md)

## 支持与交流

喜欢入戏，欢迎在 [GitHub](https://github.com/tulai-design/lucid-screenlife-ai-director) 右上角点一颗 **Star**。拍出了第一集，来[飞书群](public/support/feishu-group.jpg)放给大家看看。入戏和 CueLine 共用「图来官方售后群」。

[反馈问题](https://github.com/tulai-design/lucid-screenlife-ai-director/issues) · [爱发电](https://afdian.com/a/ROYIANS) · [微信赞赏](public/support/sponsor-wechat.jpg) · [手机上打开支持页](https://lucid.tulai.design/support)

<details>
<summary>查看微信赞赏码和飞书交流群二维码</summary>

| 微信赞赏 | 飞书交流群 |
| :---: | :---: |
| <img src="./public/support/sponsor-wechat.jpg" alt="不完美小孩的微信赞赏码" width="240"> | <img src="./public/support/feishu-group.jpg" alt="图来官方售后群的飞书邀请二维码" width="240"> |

</details>
