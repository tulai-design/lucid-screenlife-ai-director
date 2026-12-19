# iPhone 16 模拟器

在模拟器列表中选择「iPhone 16」，或打开 `/simulator/iphone`。打开 `/simulator/iphone?screen=1` 可隐藏外壳和工具栏，按 Esc 退出纯屏幕模式。

这是独立的自由体验舞台。入口由 [manifest.ts](../src/stages/iphone/manifest.ts) 和 [runtime.ts](../src/stages/runtime.ts) 注册。尚未接入导演台、剧本执行、回放和成片导出。

## 体验一段对话

1. 点右上角的锁，轻点夏澄的通知进入「信息」。也可以从主屏幕点照片小组件，先看看那张栈桥的照片。
2. 回复一句，点屏幕底部的横条或从底部上滑回到主屏。几秒后会收到一条预设回复。右上角的信息按钮可以继续触发新消息。
3. 点右上角的听筒模拟来电。接听后上滑，通话计时会留在灵动岛里。此时可以翻照片、打字，再点灵动岛回到电话界面。

| 操作 | 结果 |
| --- | --- |
| 主屏左右滑或按左右方向键 | 在两页 App 间切换 |
| 主屏下滑、轻点「搜索」或按下方向键 | 搜索 App |
| 从左上角或右上角下拉，也可以直接轻点时间或电池 | 打开通知中心或控制中心 |
| 从底边向上慢滑并停留片刻再松开 | 查看最近打开的 App |
| 点机身右侧按钮或按 L | 锁定或解锁 |
| 按 Home 或轻点底部横条 | 收起通话、关闭浮层或回到主屏 |
| 打开「设置」 | 切换深色模式、墙纸和模拟网络状态 |

## 第二页的社交和视频 App

主屏左滑一次，第二页第一排依次是抖音、哔哩哔哩、QQ 和微信。内容都是本地演示。消息不会发到真实账号，不会上传相册或请求麦克风、摄像头权限。

[四款 App 的页面与拍摄说明](iphone-apps.md)记录了主要操作路径、评论动画、对照图出处和仍需实机确认的地方。

- 抖音可上滑或用滚轮切换短片，轻点暂停，双击点赞。支持关注、收藏、评论、分享。哔哩哔哩支持推荐流、视频详情、弹幕、投币、评论和收藏。短片循环播放，默认静音。小喇叭可以播放配套的项目音频。
- 在视频中点分享，选择微信或 QQ，再选收件人。聊天里的卡片能打开原视频。切到后台、锁屏或接听电话时，视频暂停。
- QQ 和微信分别保存本次体验的会话、草稿和未读数。可发文字、图片和表情，点头像旁的联系人或群聊进入对话。发送几秒后会收到预设回复，可从横幅或锁屏通知回到该会话。微信的「发现 → 朋友圈」和 QQ 的「动态 → 好友动态」支持配图发表、点赞和评论。

## 拍摄中文打字

在微信、QQ 或「信息」的会话中，点手机外侧工具栏上的键盘图标「演示打字」。编辑台词，选择慢速、正常或快速，点「开始打字」。播放时可点同一个图标停止。打完会把台词追加到草稿，由操作者决定何时发送。也可在备忘录正文、朋友圈和好友动态编辑框、视频评论、私信、图文描述或弹幕框中使用。若当前只显示屏幕，先按 Esc 恢复工具栏。

手动操作时可点虚拟键盘，也可按实体键。输入 `nihao` 后选「你好」，或按空格选首项。候选栏可以左右滚动。地球键切换拼音与英文，另有数字、标点、表情和删除键。手动拼音只提供常用汉字与一组常用短语。演示打字会将给定台词的目标词排在首选位置，便于使用角色名与剧情专有词。

[typing.ts](../src/stages/iphone/typing.ts) 的 `typingFrames(line)` 为每一步提供已上屏文本、待选拼音、候选词、当前按键和停留毫秒数。[Keyboard.tsx](../src/stages/iphone/Keyboard.tsx) 负责手动输入、预演和打断。该功能目前仅在自由体验中可用，尚无导演台剧本指令。

## 范围与数据

- 以 [iPhone 16 显示屏](https://support.apple.com/zh-cn/121029) 的 1179 × 2556 像素为基准，按 393 × 852 逻辑点布局，整体缩放。以 [iOS 18 中文主屏](https://support.apple.com/zh-cn/guide/iphone/iphca3d8b4e3/18.0/ios/18.0)、[锁屏](https://support.apple.com/zh-cn/guide/iphone/iphcd5c65ccf/18.0/ios/18.0)、[信息](https://support.apple.com/zh-cn/guide/iphone/iph82fb73ba3/18.0/ios/18.0)、[计算器](https://support.apple.com/zh-cn/guide/iphone/iph1ac0b5cc/18.0/ios/18.0)和 [Safari](https://support.apple.com/zh-cn/guide/iphone/iphb3100d149/18.0/ios/18.0) 为视觉参考。不同平台的字体、部分图标清晰度、控件形状及转场与真机仍有差异。
- [phone.ts](../src/stages/iphone/phone.ts) 集中管理系统和故事状态。示例从 2025 年 6 月 10 日 09:41 开始。时钟随体验时间前进，主屏照片、城市、联系人和短信采用示例剧情。刷新页面会重置。部分 App 内部状态在回主屏后即重置。
- 两页合计 31 个可打开的 App，交互深度不同。信息支持草稿、发送照片、收取预设消息。电话支持拨号、接听和通话记录。相机取景来自预置图片，缩放只影响取景预览。地图、查找、天气、健康、邮件、钱包等使用示例数据。Safari 仅检索四个本地页面。视频、音乐、播客、语音备忘录播放项目内素材。
- 不读取个人相册、麦克风、摄像头、定位或通讯录，不会真正发短信、通话、付款、安装 App 或修改手机设置。

## 素材来源

运行所需的图标和墙纸保存在 [public/iphone](../public/iphone/)，页面直接读取本地文件。封面 `preview.webp` 取自本模拟器。苹果手册截图仅作对照。以下来源记录便于查验和替换，公开再分发授权尚未逐项确认。

| 文件 | 来源 |
| --- | --- |
| `wallpapers/pink.jpg`、`night.jpg`、`azure.jpg` | [iClarified 整理的 iOS 18 墙纸](https://www.iclarified.com/93874/download-the-official-ios-18-wallpaper-for-iphone)，图片编号依次为 449380、449381、449388 |
| `wallpapers/ultramarine.jpg` | [iClarified 整理的 iPhone 16 墙纸](https://www.iclarified.com/94911/download-the-official-iphone-16-wallpaper-here)，图片编号 453974 |
| `icons/` 下的 books、camera、files、health、maps、messages、music、notes、phone、podcasts、reminders、wallet、weather | [Apple 内置 App 页面](https://www.apple.com/apps/)的彩色 PNG 图标，保留文件自带的空白边距，在布局中裁边 |
| calculator、contacts、findmy、house、mail、safari、memos、tv | [catwithabaloon 的 iOS 18 图标包 2.0](https://github.com/catwithabaloon/iOS-18-icon-pack/releases/tag/2.0)，分别为 App Icon 11、17、23、28、32、45、52、60。原图为 60 × 60，在高像素密度屏幕上偏软 |
| appstore、facetime | Wikimedia Commons 上的 [App Store](https://commons.wikimedia.org/wiki/File:App_Store_\(iOS\).svg) 和 [FaceTime](https://commons.wikimedia.org/wiki/File:FaceTime_iOS.svg) 矢量文件 |
| photos、settings | Wikimedia Commons 上的 [照片旧版](https://upload.wikimedia.org/wikipedia/commons/archive/3/3d/20200720144216%21Foto_%28iOS%29.png)和[设置旧版](https://upload.wikimedia.org/wikipedia/commons/archive/e/ea/20200720144619%21Settings_%28iOS%29.png) |
| 日历、时钟 | [SpringBoard.tsx](../src/stages/iphone/SpringBoard.tsx) 根据舞台时间实时绘制 |
| 照片、音效、视频和音乐 | 复用项目的 `stories/autumn-camera-2010/assets`、`galgame/last-train`、`wallpapers` 与 `win7/boot.mp4` |

四个新增图标取自中国区 App Store 的[抖音](https://apps.apple.com/cn/app/id1142110895)、[哔哩哔哩](https://apps.apple.com/cn/app/id736536022)、[QQ](https://apps.apple.com/cn/app/id444934666) 和[微信](https://apps.apple.com/cn/app/id414478124)。页面中的头像与音效也复用了项目的 `qq2010/head` 和 `sounds/qq2010`。

[clips](../public/iphone/clips/) 下的视频和封面来自 Mixkit，文件名对应素材编号。视频已转码为无音轨的本地短片，配音来自项目曲库。对应来源为[海上日落](https://mixkit.co/free-stock-video/stunning-sunset-seen-from-the-sea-4119/)、[草丛里的猫](https://mixkit.co/free-stock-video/white-cat-lying-among-the-grasses-seen-up-close-22732/)、[烟花](https://mixkit.co/free-stock-video/fireworks-illuminating-the-beach-sky-4157/)、[车窗](https://mixkit.co/free-stock-video/train-trip-through-nature-3024/)、[雨夜](https://mixkit.co/free-stock-video/times-square-during-a-rainy-night-4332/)、[海浪](https://mixkit.co/free-stock-video/aerial-view-of-the-beautiful-turquoise-waves-crashing-on-the-51500/)、[铁轨](https://mixkit.co/free-stock-video/sunset-over-train-tracks-1594/)和[海鸟](https://mixkit.co/free-stock-video/seabird-flying-over-water-1926/)。

## 验证

[状态测试](../server/iphone.test.mjs)覆盖对话、来电和本地资源。[浏览器测试](../.github/scripts/smoke-iphone.mjs) 由项目脚本 `test:iphone` 启动独立开发服务，默认使用 macOS 上的 Microsoft Edge。可用 `CREW_BROWSER` 指向其他兼容浏览器，用 `CREW_SCREENSHOT_DIR` 指定截图目录。测试包含桌面、模拟触屏、键盘焦点、深浅色和减少动态效果。真机 Safari 需另行验收。
