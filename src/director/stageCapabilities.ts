import type { AppId } from '../types/os';
import { BUILTIN_SOUND_CATALOG } from './soundCatalog.ts';

interface StageCapability {
  name: string;
  windows: readonly AppId[];
  actions: string;
  anchors: readonly string[];
  limits: string;
  example?: string;
  sounds?: typeof BUILTIN_SOUND_CATALOG;
}

export const STAGE_CAPABILITY_VERSION = 'win7-capabilities/2';

export const DESKTOP_LAUNCH_GUIDANCE = '从桌面启动 QQ 音乐、QQ2010 或记事本时，用 cursor.dblclick 的 target 分别指向 desktop.icon:qq-music、desktop.icon:qq 或 desktop.icon:notepad。自建文件用 desktop.file:<文件ID>。单独指定 x/y 会演示双击动作，无法开窗。双击图标后无需再用 os.open。';

export const QQ_DRAFT_EXAMPLE = '{"op":"type","target":"qq.chat.input:lin","draft":"我有点怕。","hesitateMs":1800,"eraseCps":13,"afterErasePauseMs":420,"text":"你还在吗？","submit":true}';
export const QQ_DRAFT_GUIDANCE = 'QQ 先打草稿、犹豫、逐字退格再改写，由同一条 type 完成。先登录并打开好友聊天窗，用 qq.chat.input:<好友ID> 锁定输入框。原稿中 deleted_draft 的对白原样写进 draft，hesitateMs 是删前的阅读停留（毫秒），eraseCps 是每秒退格数，afterErasePauseMs 是删完后停顿（毫秒）。text 是改写后的内容，submit:true 只发送 text。只删草稿时写 text:"" 并省略 submit。clear:true 会先选中清空原输入。单独发送 key Backspace 不会触发浏览器的默认删除。validation 会跳过草稿和退格，须用 playback 验证过程。';

export const STAGE_CAPABILITIES = {
  audio: {
    name: '舞台声音', windows: [], anchors: [], sounds: BUILTIN_SOUND_CATALOG,
    actions: 'audio.sfx 播放目录内置音效；audio.play 使用真实素材 src、轨道 id、volume(0–1)、loop、wait。audio.volume 按轨道 id 调整音量，duration 指定线性淡变毫秒数，0 为立即调整。audio.stop 按 id 停止，省略 id 停止全部自定义轨道。',
    limits: '循环轨不能 wait。雨声等非目录音效需要真实素材。audio.stop 仅处理自定义音轨；audio.silence 的 muted:true 静默整个舞台，false 恢复，不暂停时间。',
  },
  video: {
    name: '舞台视频', windows: [], anchors: ['video:<视频ID>'],
    actions: 'video.play 在舞台中展示真实 MP4 素材，id 和 src 必填，x/y/width/height 使用舞台像素坐标，默认铺满舞台。可设 muted、volume、loop、wait。video.stop 按 id 移除，省略 id 移除全部。播放结束保留末帧，可用镜头定位 video:<id>。',
    limits: '不是视频通话或三维场景。loop 与 wait 互斥。无音轨视频请设 muted:true。逐帧导出需要浏览器能解码素材及音轨。',
  },
  desktop: {
    name: 'Windows 7 桌面', windows: [],
    actions: `可设置时间、桌面背景、通知和窗口状态。${DESKTOP_LAUNCH_GUIDANCE}os.desktop.addFile 再次传同一 id 和新 label 可重命名桌面文件，保留原 content。os.layout 使用实际窗口 instanceId 设置 x/y/width/height，可设 focus；instanceId 来自试跑场末快照。支持鼠标点击、拖动、键盘、字幕和镜头。壁纸可由 os.wallpaper 使用已存在的素材引用。`,
    anchors: ['desktop.surface', 'desktop.icon:qq-music', 'desktop.icon:qq', 'desktop.icon:notepad', 'desktop.file:<文件ID>', 'desktop.notification', 'taskbar.clock', 'window:<appId>'],
    limits: '能表现插卡、弹窗或磁盘界面。真实 SD 卡、底层数据恢复和操作系统功能不会在舞台中执行。',
  },
  qq: {
    name: 'QQ2010', windows: ['qq-login', 'qq-main', 'qq-chat', 'qq-msgmgr'],
    actions: `可设置好友、头像、在线状态和历史消息。qq.history 的每条消息及 qq.incoming 可指定唯一 id；qq.recall 用 friendId/messageId 撤回该消息，保留原位置并显示撤回提示。先 qq.history 填入指定好友记录，再打开聊天窗口。支持收发消息、对方正在输入和窗口抖动。${QQ_DRAFT_GUIDANCE}`,
    anchors: ['desktop.icon:qq', 'qq.login.submit', 'qq.friend:<好友ID>', 'qq.chat.input:<好友ID>', 'qq.chat.lastMsg:<好友ID>', 'qq.chat.typing', 'qq.chat.history-toggle:<好友ID>', 'qq.chat.history-panel:<好友ID>', 'window:qq-msgmgr'],
    limits: '消息记录侧栏仅在聊天窗口打开且启用消息记录后可定位。独立消息管理器可通过 payload.initialTargetId 选择好友。',
    example: [
      '// ===== QQ 对话 =====',
      '{"op":"scene","phase":"desktop","clearWindows":true}',
      '{"op":"qq.friends","mode":"replace","friends":[{"id":"lin","nickname":"小林"}]}',
      '{"op":"qq.login"}',
      '{"op":"wait","ms":600}',
      '{"op":"cursor.dblclick","target":"qq.friend:lin"}',
      '{"op":"wait","ms":450}',
      QQ_DRAFT_EXAMPLE,
      '{"op":"wait","ms":1400}',
      '{"op":"qq.incoming","from":"lin","text":"怎么了？","instant":true}',
      '{"op":"wait","ms":1000}',
    ].join('\n'),
  },
  'meitu-kankan': {
    name: '美图看看', windows: ['meitu-kankan'],
    actions: '用 os.open 的 payload.initialPhoto 载入项目图，提供 url、name 和剧情需要的 date 等元数据。可显示图片、放大、查看 EXIF 信息，并把当前图片送到美图秀秀。',
    anchors: ['kankan.canvas', 'kankan.exif-btn', 'kankan.exif-panel', 'kankan.zoomin', 'kankan.to-xiuxiu'],
    limits: 'EXIF 卡片展示的是舞台数据。界面支持 1:1 和滚轮缩放，脚本推荐使用已标定的放大按钮。项目照片与界面内置样图需要分别核对。',
  },
  'meitu-xiuxiu': {
    name: '美图秀秀', windows: ['meitu-xiuxiu'],
    actions: '接收美图看看的当前图片，或用 os.open 的 payload.photoUrl 打开项目图。已有一键美化、缩放、亮度调节和 PNG 导出，可稳定定位一键美化按钮及画布。',
    anchors: ['xiuxiu.canvas', 'xiuxiu.onekey', 'xiuxiu.zoomin'],
    limits: '缺少已验证的可编排裁剪、另存 JPG 和直接设置壁纸流程。剧情需要裁切结果时可提交预裁好的素材，用 os.wallpaper 呈现。',
  },
  'qq-music': {
    name: 'QQ 音乐', windows: ['qq-music'],
    actions: '可以打开曲库、选择已有曲目、播放与切换桌面歌词。',
    anchors: ['desktop.icon:qq-music', 'qqmusic.library-toggle', 'qqmusic.track:<曲目ID>', 'qqmusic.play', 'qqmusic.lyrics-toggle', 'qqmusic.desktop-lyrics'],
    limits: '使用库中已验证的曲目 ID。流媒体可用性和歌词需要预览核对，关键配乐可以使用本地音频。',
  },
  '360-safe': {
    name: '360 安全卫士', windows: ['360-safe'],
    actions: '可以进入查杀木马页、触发模拟快速扫描并打开软件管家。',
    anchors: ['safe360.tab:查杀木马', 'safe360.quickscan', 'safe360.trojan-banner', 'safe360.open-softmgr', 'taskbar.tray.360safe'],
    limits: '没有已验证的 U 盘保镖自动弹窗或加速球联动。可以用 os.balloon 表现需要的通知。',
  },
  '360-softmgr': {
    name: '360 软件管家', windows: ['360-softmgr'],
    actions: '可以打开软件管家，展示分类、安装进度、安装和卸载的模拟状态。',
    anchors: ['window:360-softmgr'],
    limits: '已确认窗口锚点。具体软件行和安装按钮还没有稳定导演锚点。',
  },
  ie6: {
    name: 'Internet Explorer', windows: ['ie6'], anchors: ['ie.search', 'ie.search.submit', 'window:ie6'],
    actions: '在模拟搜索页输入关键词，页面随输入更新。',
    limits: '只显示模拟结果，不能访问真实网络。省略 url，在首页输入后点击 ie.search.submit 切到模拟百度结果页。',
    example: '{"op":"os.open","appId":"ie6"}\n{"op":"type","target":"ie.search","text":"沿海公路 日落"}\n{"op":"cursor.click","target":"ie.search.submit"}',
  },
  notepad: {
    name: '记事本', windows: ['notepad'],
    actions: '可打开窗口，输入文本并做选字特写。支持用 type 和 cursor.select 追踪光标与选区。',
    anchors: ['desktop.icon:notepad', 'desktop.file:<文件ID>', 'notepad.textarea', 'window:notepad'],
    limits: '项目限定使用六款软件时，应以群主确认的范围为准。',
  },
} as const satisfies Record<string, StageCapability>;
