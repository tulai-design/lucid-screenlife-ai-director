# Galgame 演出参考

在「演出鉴赏」打开「特效图鉴」可按名称或下表中的 ID 找到演出。九组共 190 个可试播条目，其中 185 个来自注册表，另有删除重写、停顿与变速、旁注、句中联动、限时选择五个示例。方向、颜色、动作变体各有单独的 ID。另有[九幕番外](../public/galgame/last-train/reel.jsonl)展示怎样把多种效果写进同一句。

## 编写一幕

每条 `say` 只描述本句。镜头、气氛和文字可以组合。角色动作默认给说话人，旁白可写 `target` 指向已登场的角色。要让表情、角色位置或退场在后续对白保持，请用 `actor.show` 或 `actor.hide` 改变舞台状态。

```jsonl
{"id":"door","op":"say","actor":"xia","text":"下一班车，开往十年前。","direction":{"transition":"rule","mask":"mask.ripple","camera":"push","particle":"dust","movement":"nod","audio":"hall","cues":[{"phrase":"十年前","pause":320,"speed":"slow","style":"gold","ruby":"那年夏天","expression":"smile","sound":"bell"}]}}
{"id":"choose","op":"choice","text":"车门即将关闭。","timer":{"ms":6000,"fallback":"stay"},"options":[{"id":"board","text":"登车","target":"away"},{"id":"stay","text":"留下","target":"remain"}]}
{"id":"away","op":"end","text":"出发"}
{"id":"remain","op":"end","text":"留下"}
```

- `cues` 最多 24 段。`phrase` 依次匹配不重叠的原文片段。首字出现前可停顿 `pause` 毫秒，范围为 0 到 3000。`speed` 支持 `slow`、`fast` 和 `instant`。`ruby` 为旁注。`style` 写在片段内。`draft` 写在 `direction` 下，先打出草稿再逐字删除，存档与历史保留最终正文。
- `sound` 引用清单内的音频，`expression` 使用目标角色的表情名，`shake` 为布尔值。它们在片段第一个字出现时执行。整句补全、读档和回退直接显示最终表情，跳过的瞬时事件不会补播。
- `prop` 使用对象，例如 `{"type":"message","title":"十年前的我","body":"千万别看钟。"}`。道具只在舞台内展示。标题最多 42 个字符，正文最多 120 个字符。手机上建议用短句。
- 不写 `transition` 时直接切换。`rule` 必须配合 `mask` 引用清单中的图片，按亮度从暗到亮揭开新画面。遮罩未就绪时用交叉溶解。没有上一幅画面时直接显示本幕。
- `choice.timer` 的时限取 1000 至 120000 毫秒。`fallback` 必须指向本节点无条件可选的选项。打开面板暂停倒计时，读档扣除已用时间。无头执行到时可只给 `elapsed`，引擎会记录默认选项，拒绝超时改选。正式短篇不要求玩家限时决定。

## 预设索引

[注册表](../src/stages/galgame/engine/effects.ts) 按能力分为八个插槽。下表第二列是 JSONL 中的字段名。图鉴将冲击从画面中单独列出，便于快速查找。每一行可选一个值。

| 插槽 | 字段 | 可用值 |
| --- | --- | --- |
| `camera` | `camera` | `push` 缓慢推近、`pull` 缓慢拉远、`crash` 急速推近、`pan` 横摇、`tilt` 纵摇、`dutch` 倾斜构图、`handheld` 手持微晃、`walk` 步态颠簸、`fall` 倒地旋转 |
| `transition` | `transition` | `cross` 交叉溶解、`black` 淡入黑场、`white` 淡入白场、`wipe` 横向擦除、`down` 纵向擦除、`blinds` 百叶窗、`clock` 时钟扫过、`iris` 圆形虹膜、`diagonal` 对角线切换、`slide` 推移、`shutter` 快门、`blink` 眨眼开合、`sand` 砂砾溶解、`ink` 水墨晕染、`rule` 灰度遮罩、`rip` 撕纸、`zip` 拉链、`page` 书页翻转 |
| `screen_fx` | `effect` | `shake` 水平震动、`vertical` 垂直震动、`quake` 多向剧震、`headlights` 车灯掠过、`white` 白闪、`red` 红闪、`blackout` 黑闪、`invert` 反色冲击、`fade` 黑幕淡入 |
| `screen_fx` | `atmosphere` | `memory` 旧照片、`mono` 黑白、`sunset` 黄昏暖调、`night` 深夜蓝调、`vignette` 暗角、`blur` 全景失焦、`mist` 背景虚化、`focus` 前景虚化、`film` 胶片颗粒、`crt` 扫描线、`letterbox` 宽银幕、`rgb` 色散、`glitch` 信号撕裂、`wave` 水下折射、`heat` 热浪、`radial` 径向模糊、`streak` 方向模糊 |
| `screen_fx` | `impact` | `slash` 一道光痕、`cross` 交叉光痕、`claw` 爪痕、`ring` 冲击环、`sparks` 碰撞火花、`beam` 光束、`circle` 魔法阵、`fire` 火焰爆发、`ice` 冰晶绽放、`lightning` 雷电、`smoke` 烟尘扩散、`crack` 玻璃碎纹、`hitstop` 顿帧冲击、`slice` 画面错位 |
| `particle` | `particle` | `rain` 细雨、`storm` 斜风暴雨、`snow` 细雪、`blizzard` 暴雪、`hail` 冰雹、`petals` 樱花、`leaves` 红叶、`fluff` 柳絮、`fireflies` 流萤、`dust` 浮尘、`rays` 日光束、`bokeh` 散景光斑、`embers` 余烬、`feathers` 羽毛、`bubbles` 气泡、`hearts` 爱心、`stars` 星芒、`shadows` 暗影、`fog` 流雾、`speed` 横向速度线、`drop` 坠落速度线、`burst` 漫画集中线 |
| `particle` | `framing` | `camera` 录影取景器、`keyhole` 钥匙孔、`binocular` 望远镜、`window` 车窗、`drops` 镜头水滴 |
| `char_anim` | `movement` | `enter` 立绘淡入、`leave` 立绘淡出、`left` 左侧滑入、`right` 右侧滑入、`walk` 步行入场、`exit` 跑出画面、`pop` 探头、`hop` 弹跳、`tremble` 发抖、`nod` 点头、`refuse` 摇头、`sink` 下沉、`lean` 凑近、`back` 退后、`flip` 转身、`breathe` 呼吸、`hit` 受击闪白 |
| `char_anim` | `material` | `black` 黑色剪影、`white` 白色剪影、`ghost` 幻影、`hologram` 全息投影、`rim` 逆光、`warm` 暖光、`cool` 冷光、`afterimage` 残影、`spotlight` 聚光灯、`cutin` 眼部切入 |
| `char_anim` | `emote` | `exclaim` 惊叹、`question` 疑问、`sweat` 汗滴、`angry` 生气、`heart` 心动、`silence` 无语、`idea` 灵光、`music` 音符、`sleep` 困倦、`steam` 冒烟、`blush` 脸红 |
| `text_inline` | `lettering` | `soft` 逐字淡入、`rise` 逐字上浮、`stamp` 逐字砸入、`cipher` 字符解密、`ink` 墨迹显现 |
| `text_inline` | `cues[].style` | `gold` 主题色、`tremble` 颤动、`whisper` 轻声、`glow` 辉光、`strong` 重音、`wave` 波浪、`bounce` 弹字、`glitch` 文字故障、`vanish` 淡去、`gradient` 渐变色、`bold` 加粗、`strike` 删除线、`underline` 下划线、`mark` 荧光笔、`outline` 描边 |
| `text_inline` | `layout` | `adv` 底部对话、`novel` 小说段落、`center` 居中字幕、`chapter` 章节卡、`vertical` 竖排书信、`bubble` 漫画气泡、`thoughts` 环绕心声、`sfx` 拟声字 |
| `ui_prop` | `box` | `shake` 对话框震动、`slide` 滑入对话框、`name` 名牌切入、`memory` 回忆对话框、`terminal` 终端、`fractured` 破损对话框 |
| `ui_prop` | `prop.type` | `message` 短信、`call` 来电、`letter` 信笺、`evidence` 证物卡、`news` 报纸剪报、`mail` 电子邮件、`place` 时空标记、`stat` 属性变化、`error` 虚构故障 |
| `audio_fx` | `audio` | `lowpass` 低通、`radio` 电话滤波、`echo` 回声、`hall` 空间混响、`pan` 左右声像、`slow` 降调慢放、`tape` 唱片停转、`stop` 音乐骤停、`heartbeat` 心跳、`ringing` 耳鸣 |

## 实现边界

- [协议](../src/stages/galgame/engine/protocol.ts)、[编译器](../src/stages/galgame/engine/compile.ts)和[图鉴](../src/stages/galgame/effects/catalog.ts)共用预设名。新效果仍需实现对应的渲染或音频行为，并用 `test:galgame` 检查编译和试播。作品包只能选择已注册的演出，不执行外部代码。
- [画面合成](../src/stages/galgame/effects/Surface.tsx)使用一块可见的 Canvas 2D 和按需分配的离屏缓冲，长边上限 1280 像素，动态效果目标约 30 帧每秒。文字、人物动作与部分滤镜通过 CSS 合成。遮罩转场和部分后处理取样背景、立绘与表情，不能完整捕捉同时播放的 CSS 动画。立绘为整图差分，呼吸、点头等基于整图变换，尚无独立眼睑和音频驱动口型。
- [音频](../src/stages/galgame/effects/AudioRack.ts)使用浏览器 Web Audio。低通、电话音、声像、回声和混响作用于媒体总线，慢放与停转作用于背景音乐，心跳与耳鸣受音效音量控制。系统朗读无法经过此处理链。视频、完整多页小说排版、外部特效插件与真实设备级模拟仍未接入。
- 倒计时以可见提示和明确的默认项呈现。虚构报错为带标记的剧情道具，不会改动系统状态、玩家历史或已存的选择。标题变化由作品定义的结局解锁。图鉴、番外与正常路线的进度互相隔离。
