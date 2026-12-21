import type {
  DirectorFriendConfig, DirectorFsNodeConfig, DirectorGroupConfig, DirectorHistoryMessage, DirectorIePage, DirectorIePageBlock, DirectorSavedQQAccount, DirectorStep,
} from './types';

type OperationReference = {
  [Op in DirectorStep['op']]: {
    summary: string;
    parameters: Record<Exclude<keyof Extract<DirectorStep, { op: Op }>, 'op'>, string>;
    notes?: string;
  };
};

const wallpaper = '内置壁纸：win7-default、win7-landscape、win7-architecture、win7-nature、bliss。';
const aero = 'Aero 色调：sky、twilight、sea、leaf、ruby、lavender、graphite、frost。';
const qqSkin = 'QQ 皮肤：color_1 至 color_8，或 1.45_1 至 1.45_6、1.45_9、1.45_10。';
const easing = '缓动：smooth、snappy、gentle、linear。';
const anchor = '已打开且可见的舞台锚点；用 inspect_stage 的 app 参数查询。';
const asset = '素材引用：项目库 asset:UUID、剧本相对路径 ./assets/…，或可访问的同站内置路径。';
const triggerEvent = '对应触发动作前的 // Event <编号>。编号由 1–100 个字母、数字、下划线、冒号或连字符组成。需要审片量化核对音画同步时提供。';
const volume = '音量，0–1。';
const point = {
  target: `可选。优先定位锚点。${anchor}`,
  x: '未提供 target 时使用的舞台横坐标（像素），省略取舞台中心。',
  y: '未提供 target 时使用的舞台纵坐标（像素），省略取舞台中心。',
  offsetX: '在目标点上向右偏移的像素数，可为负，默认 0。',
  offsetY: '在目标点上向下偏移的像素数，可为负，默认 0。',
};

const profileFields = {
  qqNumber: 'QQ 号，用字符串保留前导零。',
  nickname: '昵称。',
  signature: '个性签名。',
  avatarId: '内置头像的数字编号。',
  avatarUrl: `自定义头像，可覆盖内置头像。${asset}`,
  status: '在线状态：online、qme、away、busy、dnd、invisible、offline。',
  level: 'QQ 等级，数字。',
  isVip: '是否显示会员状态，布尔值。',
  vipLevel: '会员等级，1–6。',
  qqShowOutfit: '内置 QQ 秀装扮 ID。',
};

const friendFields = {
  ...profileFields,
  id: '必填。供锚点、历史和收信命令引用的好友 ID，在好友列表中唯一。',
  nickname: '必填。好友昵称。',
  group: '好友分组，新增默认“我的好友”。',
  hasQZoneUpdate: '是否显示空间更新，新增默认 false。',
  personality: '自动回复性格：emo、gamer、qzone、olympic、coder、kefu、chill。新增默认 chill。',
  unreadCount: '初始未读数，新增默认 0。',
} satisfies Record<keyof DirectorFriendConfig, string>;

const groupFields = {
  id: '必填。供历史和聊天窗口引用的群 ID。',
  groupNumber: '显示群号，字符串；省略自动生成。',
  name: '必填。群名称。',
  announcement: '群公告；新增默认“欢迎加入本群！”。',
  friendIds: '其他群成员的好友 ID 数组，先用 qq.friends 建立。自动包含本人，在线数与头像跟随好友状态。merge 省略时保留原名单。',
  unreadCount: '初始未读数，新增默认 0。',
} satisfies Record<keyof DirectorGroupConfig, string>;

const historyFields = {
  id: '可指定稳定消息 ID，供 qq.recall 精确撤回。同批 ID 不可重复。',
  sender: '必填。me 为我方、friend 为对方、system 为系统。',
  senderName: '显示名称；省略从对应角色或系统名称推导。',
  text: '必填。消息正文。',
  time: '显示时间字符串，省略使用舞台当前时间。',
  type: 'text、nudge、system。省略按 sender 推导为系统或普通消息。',
} satisfies Record<keyof DirectorHistoryMessage, string>;

const savedAccountFields = {
  qqNumber: '必填。模拟器账号字符串。',
  password: '模拟器登录框的预填密码。',
  nickname: '账号下拉菜单里的昵称。',
} satisfies Record<keyof DirectorSavedQQAccount, string>;

const iePageBlockFields = {
  id: '可选。块唯一 ID，供 ie.block:<ID> 定位、滚动与取景。',
  kind: '块样式：heading、paragraph、post、comment、result、quote、image，默认 paragraph。',
  title: '块标题。',
  author: '发帖人或来源名。',
  time: '发布时间文字。',
  text: '正文内容，支持换行。',
  imageUrl: `插图路径。${asset}`,
  linkLabel: '可点击跳转文字。',
  linkPageId: '点击后跳转到的已注册自定义页面 ID。',
} satisfies Record<keyof DirectorIePageBlock, string>;

const iePageFields = {
  id: '必填。页面唯一 ID，供 ie.tab 引用。',
  title: '必填。标签页标题。',
  address: '地址栏展示的模拟网址。',
  theme: '页面视觉模板：article、forum、search、qzone、news，默认 article。',
  siteName: '站点头名称，例如 百度贴吧、新浪新闻。',
  subtitle: '副标题或面包屑说明。',
  blocks: '必填。页面内容块数组，见 blocks[] 参数。',
} satisfies Record<keyof DirectorIePage, string>;

const fsNodeFields = {
  id: '必填。节点唯一 ID，供 explorer.item:<ID> 定位与双击。',
  name: '必填。显示文件名或文件夹名。',
  type: '必填。folder 或 file。',
  mediaKind: '文件类型：text、image、video。image 双击用美图看看打开，text 用记事本打开。',
  size: '显示体积文字，例如 1.8 MB。',
  fileType: '显示类型说明，例如 JPEG 图像、文本文档。',
  content: '文本文件的正文内容。',
  imageUrl: `图片文件素材路径。${asset}`,
  videoUrl: `视频文件素材路径（双击用 QQ 影音打开）。${asset}`,
  date: '图片拍摄时间（透传给美图看看 EXIF）。',
  camera: '相机型号（透传给美图看看 EXIF）。',
  iso: '感光度（透传给美图看看 EXIF）。',
  aperture: '光圈与快门（透传给美图看看 EXIF）。',
  dimLabel: '图片分辨率文字（透传给美图看看）。',
  baseBrightness: '图片初始亮度系数，用于模拟偏暗原图。',
} satisfies Record<keyof DirectorFsNodeConfig, string>;

const apps = 'my-computer、my-documents、network-places、recycle-bin、ie6、notepad、minesweeper、calculator、cmd、display-props、sound-props、screensaver-props、mouse-props、run-dialog、task-manager、qq-music、360-safe、360-softmgr、meitu-xiuxiu、meitu-kankan、qq-player、xunlei、qq-login、qq-main、qq-chat、qq-find、qq-msgbox、qq-msgmgr、qq-profile、qq-settings、qq-about。';

export const SCRIPT_FORMAT = '优先使用 JSONL，每条动作一行，op 必填，支持空行、// 或 # 注释，也可解析 JSON 数组。制作候选用 // ===== Scene 01 ===== 和 // ===== Beat 01 ===== 对齐定稿编号；// Event <编号> 绑定下一条指令。时间参数通常是毫秒，屏幕位置是舞台像素，zoom 是倍率，cps 是每秒字符数。先登录、开窗，再定位可见锚点；validation 负责快速执行检查，真实停留、退格、音画和动效使用 playback 观察。';

export const SCRIPT_OPERATIONS = {
  scene: { summary: '配置新场次的起始状态。', parameters: {
    phase: 'boot、welcome、desktop、shutdown、off；省略保留当前阶段。',
    wallpaper, wallpaperUrl: `自定义壁纸，null 清除。与 wallpaper 同时给出时最后应用 wallpaperUrl。${asset}`,
    aeroColor: aero, aeroTransparent: '是否透出 Aero 毛玻璃，省略保留。',
    qqSkin, clearWindows: 'true 关闭已有窗口，省略不关闭。',
    logoutQQ: 'true 登出 QQ 并清理当前对话和正在输入状态。',
    resetCamera: '默认 true，复位位置和倍率，并清理跟拍、特写、聚光、慢推、漂移和晃动。false 保留当前镜头。',
  } },
  'os.open': { summary: '打开应用或唤醒对应窗口。', parameters: {
    appId: `必填。应用 ID：${apps}`, payload: '可选对象。参数随应用而异，见 payload 参数说明。',
  } },
  'os.focus': { summary: '聚焦已经存在的应用窗口。', parameters: {
    appId: '必填。应用 ID，参见 os.open。', targetId: '可选。按窗口创建时的 targetId 进一步定位，例如好友 ID。',
  } },
  'os.layout': { summary: '调整已存在窗口的位置、大小和焦点。', parameters: {
    instanceId: '必填。试跑场末快照中的真实窗口实例 ID。',
    x: '必填。左边缘舞台像素坐标，非负。', y: '必填。上边缘舞台像素坐标，非负。',
    width: '必填。宽度（像素），须达到窗口最小宽度。', height: '必填。高度（像素），须达到窗口最小高度。',
    focus: '是否聚焦，默认 true。',
  } },
  'os.network': { summary: '设置模拟器的网络状态。', parameters: {
    connected: '必填。布尔值，true 联网、false 断网。', notify: '是否显示通知，默认 false。',
  } },
  'os.close': { summary: '关闭应用窗口。', parameters: { target: '必填。应用 ID，或 all 关闭全部窗口。' } },
  'os.wallpaper': { summary: '切换桌面壁纸。', parameters: {
    id: wallpaper, url: `自定义壁纸，null 清除。提供 url 时优先于 id。${asset}`,
  } },
  'os.aeroColor': { summary: '设置窗口玻璃色调。', parameters: {
    id: `必填。${aero}`, transparent: '布尔值；省略保留当前透明状态。',
  } },
  'os.screensaver': { summary: '设置系统空闲屏保种类。', parameters: {
    mode: '必填。none、mystify、ribbons、bubbles、text3d。这项设置控制屏保种类，进入屏保仍由舞台空闲计时或界面预览触发。',
  } },
  'os.balloon': { summary: '显示任务栏通知气泡。', parameters: {
    title: '必填。通知标题。', message: '必填。通知正文。', icon: 'info、qq、warning。',
  } },
  'os.dialog': { summary: '显示系统模态弹窗。', parameters: {
    title: '必填。窗口标题。', heading: '可选。正文上方的标题。', message: '必填。正文。',
    icon: 'info、warning、error、question、none，默认 warning。', buttons: '按钮文字数组，默认 ["确定"]，首项为主按钮。',
  } },
  'os.dialog.close': { summary: '关闭系统模态弹窗。', parameters: {} },
  'os.config': { summary: '配置 Windows 用户、模拟时钟和 QQ 自动登录。', parameters: {
    username: '登录页显示的名字；空串使用 Administrator，省略保留。',
    userAvatarUrl: `头像路径，null 恢复默认。${asset}`, clockTime: 'HH:mm 字符串，例如 21:08，null 恢复现实时间。',
    clockDate: 'YYYY/MM/DD 字符串，例如 2010/11/19，null 恢复现实日期。',
    autoStartQQ: '进入桌面是否打开 QQ，初始 false。', autoLoginQQ: '打开 QQ 时是否自动登录，初始 false。',
  } },
  'os.boot': { summary: '启动系统模拟序列。', parameters: {
    from: 'bios、video、welcome，默认 bios。', waitFor: 'video、welcome、desktop、none。from=welcome 时默认 none，其余默认 welcome。',
  }, notes: '等待 desktop 仍需要前置登录动作。要编排手动输入密码，先等待 welcome，再操作登录框。' },
  'os.shutdown': { summary: '播放关机提示音并设置系统阶段。', parameters: { to: 'shutdown 或 off，默认 shutdown。可用后续 scene 切到 off。' } },
  'os.bsod': { summary: '在舞台显示模拟蓝屏。', parameters: {
    stopName: '蓝屏停止名称，默认 CRITICAL_PROCESS_DIED。', stopCode: '显示的停止代码字符串，默认 0x000000EF 及其参数。', driver: '显示的驱动名称，默认 ntoskrnl.exe。',
    autoRebootMs: '蓝屏转储走完后再等待多少毫秒重启，省略不自动重启。',
  } },
  'os.bsod.clear': { summary: '关闭蓝屏覆盖层。', parameters: {} },
  'os.desktop.addFile': { summary: '添加或更新桌面文本文件。再次传入同一 id 和新的 label 可改名，需同时传入完整 content。', parameters: {
    id: '必填。桌面文件 ID，可用 desktop.file:<ID> 定位。', label: '必填。可见文件名。', content: '必填。文件正文，可用 JSON 转义换行。',
    col: '桌面图标列索引，0 起。', row: '桌面图标行索引，0 起。',
  } },
  'os.desktop.reset': { summary: '将桌面图标恢复为默认配置。', parameters: {} },
  'qq.profile': { summary: '更新当前 QQ 用户资料；只修改传入的字段。', parameters: profileFields },
  'qq.friends': { summary: '配置好友列表；先建立好友 ID，再用它打开窗口或注入消息。', parameters: {
    mode: 'replace 替换全部（默认），merge 按 ID 合并。', friends: '必填。好友对象数组，见 friends[] 参数。',
  } },
  'qq.groups': { summary: '配置 QQ 群列表。', parameters: {
    mode: 'replace 替换全部（默认），merge 按 ID 合并。', groups: '必填。群对象数组，见 groups[] 参数。',
  } },
  'qq.history': { summary: '向指定聊天写入历史记录。', parameters: {
    targetId: '必填。已配置的好友或群 ID。', clear: '默认 true，替换该聊天记录；false 追加。',
    messages: '必填。消息对象数组，见 messages[] 参数。',
  } },
  'qq.resetData': { summary: '恢复默认 QQ 资料、好友、群组、消息和最近聊天。', parameters: {} },
  'qq.login': { summary: '直接登录模拟 QQ 并切到已登录状态。', parameters: { account: '模拟 QQ 账号，字符串，默认使用当前资料 QQ 号。' } },
  'qq.loginConfig': { summary: '配置 QQ 登录窗的预填项；需要表演输入时仍要打开登录窗。', parameters: {
    initialAccount: '预填账号；空串显示为空。', initialPassword: '预填密码；空串显示为空。',
    savedAccounts: '已保存账号对象数组，见 savedAccounts[] 参数。[] 清空下拉列表。',
  } },
  'qq.logout': { summary: '退出当前模拟 QQ 会话。', parameters: {} },
  'qq.incoming': { summary: '模拟好友收信，选配打字、图片和抖动。', parameters: {
    id: '可选消息 ID。1–100 位字母、数字、下划线、冒号或连字符，供 qq.recall 使用。',
    from: '必填。发信好友 ID。', text: '必填。实际显示的消息正文。',
    imageUrl: `消息图片。${asset}`, nudge: 'true 触发窗口抖动。',
    instant: 'true 直接显示消息，跳过 readMs 与打字等待。默认走真实打字节奏。',
    readMs: '开始显示正在输入前的等待毫秒数，默认按正文长度计算约 420–1100。',
    typingMs: '正在输入的持续毫秒数，覆盖 cps 计算。',
    cps: '对方打字速度（字符/秒），默认 5.2，最低按 2 计算；自动时长在 1100–9500 毫秒内。',
  } },
  'qq.recall': { summary: '按 ID 撤回已存在的消息，原位留系统提示。', parameters: {
    friendId: '必填。对应聊天的好友 ID。', messageId: '必填。该聊天中已经存在的消息 ID。', text: '可选。覆盖撤回提示文字。',
  } },
  'qq.scrollLock': { summary: '锁定或解除指定 QQ 聊天的自动滚底行为，便于翻看旧消息时不被新消息或正在输入抢走画面。', parameters: {
    targetId: '必填。好友或群 ID。',
    locked: '必填。true 锁定当前阅读位置并显示未读提示；false 解除锁定。',
    scrollToBottom: '解除锁定时是否同时滚回底部，默认 false。',
  } },
  'qq.file': { summary: '在指定 QQ 聊天中发送或更新文件传输卡片（支持进度条与传输状态变化）。', parameters: {
    targetId: '必填。好友或群 ID。',
    id: '必填。文件传输消息唯一 ID，再次传入同一 ID 可更新进度与状态。',
    sender: '发送方：me 或 friend（默认）。',
    fileName: '必填。显示文件名，如 毕业合影_原图.zip。',
    fileSize: '文件大小文字，如 18.4 MB。',
    progress: '传输进度 0–100，默认按状态推导。',
    status: '状态：pending（等待接收）、transferring（传输中）、done（已完成）、cancelled（已取消）、rejected（已拒绝）。',
  } },
  'qq.call': { summary: '控制指定 QQ 聊天窗口的语音或视频通话面板（来电响铃、已接通、挂断/未接）。', parameters: {
    targetId: '必填。好友 ID。',
    kind: '通话类型：voice（语音，默认）或 video（视频）。',
    state: '必填。ringing（响铃中）、connected（已接通）、ended（已结束）、missed（未接听）。',
    incoming: 'true 表示对方打来（默认），false 表示我方拨出。',
    durationText: '通话时长文字，如 00:42；省略在已接通时自动计时。',
    videoUrl: `视频通话画面素材路径（可选）。${asset}`,
    note: '底部状态提示文字，如 对方网络不稳定。',
  } },
  'qqplayer.control': { summary: '控制 1:1 还原的 QQ 影音（炫黑时尚）播放器加载、播放、暂停、停止、跳转、静音、倍速及展开列表/工具箱。', parameters: {
    action: '必填。load、play、pause、stop、seek、mute、playlist、toolbox 或 rate。',
    src: `action=load 时必填，视频素材引用。${asset}`,
    title: '标题栏显示的片名。',
    timeSec: 'action=seek 时的目标秒数（非负）。',
    muted: '静音开关。',
    volume: `${volume} 默认 0.75。`,
    loop: '是否循环播放。',
    open: 'playlist/toolbox 的展开开关；省略则切换。',
    rate: '播放倍速（0.5–2.0）。',
  } },
  'xunlei.task': { summary: '向迅雷 5.9 下载列表新增、更新或移除下载任务，可模拟卡在 99% 等剧情状态。', parameters: {
    action: '必填。upsert 新增或更新、remove 删除、clear 清空。',
    id: '任务唯一 ID（upsert/remove 必填），供 xunlei.task:<ID> 定位。',
    name: '下载文件名。',
    size: '文件总大小文字，如 1.36 GB。',
    progress: '下载进度 0–100（支持小数如 99.8）。',
    speed: '当前速度文字，如 0 KB/s 或 428 KB/s。',
    status: '任务状态：downloading、paused、stalled（卡住）、done、error。',
    eta: '预计剩余时间文字，如 未知 或 00:02:14。',
  } },
  'cmd.run': { summary: '向命令提示符（CMD）注入命令与逐行输出，或清屏。', parameters: {
    command: '要显示的命令行文本，如 netstat -ano 或 ping 192.168.1.1。',
    output: '命令输出结果字符串数组，逐行追加到控制台。',
    clear: 'true 先清空历史输出。',
    prompt: '自定义提示符前缀，默认 C:\\Users\\Administrator>。',
  } },
  'taskmgr.process': { summary: '在任务管理器中注入、更新或结束自定义进程，适合拍摄排查异常后台进程桥段。', parameters: {
    action: '必填。upsert 新增或更新、kill 结束指定进程、clear 清空自定义进程。',
    id: '进程唯一 ID（upsert/kill 必填），供 taskmgr.row:<ID> 定位。',
    pid: '进程号 PID，省略自动生成。',
    name: '进程映像名称（upsert 必填），如 svchost_32.exe。',
    user: '用户名，默认 Administrator。',
    cpu: 'CPU 占用百分比。',
    memKb: '内存占用（K），如 48200。',
    desc: '进程描述文字。',
    switchTab: 'true 时自动切换到「进程」页签。',
  } },
  scroll: { summary: '平滑滚动指定容器到绝对位置、相对偏移，或将内部目标锚点滚入视野。', parameters: {
    target: `必填。可滚动容器锚点，如 qq.chat.messages:<好友ID>、ie.viewport、notepad.textarea、explorer.content。${anchor}`,
    to: '绝对目标位置：top、bottom 或非负像素值。与 by、intoView 三选一。',
    by: '相对当前位置的滚动像素（正数向下，负数向上）。',
    intoView: '将容器内指定子锚点滚入视野，如 qq.msg:<消息ID>、ie.block:<块ID>、notepad.line:<行号>、explorer.item:<节点ID>。',
    align: 'intoView 对齐方式：start、center（默认）、end、nearest。',
    duration: '平滑滚动毫秒数，默认 480，设 0 为瞬时滚动。',
    easing: `${easing} 默认 smooth。`,
  } },
  'ie.page': { summary: '注册或更新模拟浏览器的自定义网页内容，用于拍摄贴吧、新闻、搜索或空间日志等场景。', parameters: {
    page: '必填。自定义网页对象，见 page 参数说明。',
  } },
  'ie.tab': { summary: '按稳定 ID 打开、切换、关闭或导航模拟浏览器标签页，并独立保留各标签页的滚动位置。', parameters: {
    action: '必填。open 新建标签、switch 切换标签、close 关闭标签、navigate 在当前或指定标签内跳转。',
    tabId: '稳定标签页 ID，如 tab-qzone。open/switch/close 建议提供，navigate 省略则操作当前活动标签。',
    pageId: '目标页面 ID：已注册的自定义网页 ID，或内置站点 hao123、baidu、tieba、discuz、aisland、qq、qzone、sohu、bing。',
    query: '可选。打开或跳转至搜索页时预填的搜索关键词。',
  } },
  'os.fs.mount': { summary: '向「计算机」动态挂载可移动磁盘（如 U 盘或 SD 相机卡），可选弹出系统通知或直接打开资源管理器。', parameters: {
    id: '必填。磁盘节点 ID，供 explorer.item:<ID> 定位与 os.fs.unmount 卸载。',
    name: '必填。显示盘符名称，如 可移动磁盘 (F:) 或 CANON_DC (F:)，同时作为后续 os.fs.add 的 parentPath。',
    desc: '容量说明文字，如 3.2 GB 可用，共 4.0 GB。',
    usedPercent: '已用容量百分比（0–100）。',
    notify: '是否弹出托盘通知并播放硬件接入音效，默认 true。',
    openExplorer: '是否同时打开资源管理器并进入该磁盘，默认 false。',
  } },
  'os.fs.unmount': { summary: '卸载已挂载的可移动磁盘。', parameters: {
    id: '必填。挂载时指定的磁盘 ID。',
    notify: '是否弹出安全移除硬件通知，默认 true。',
  } },
  'os.fs.add': { summary: '向虚拟文件系统的指定目录添加或更新文件夹与文件（文本或图片），支持在资源管理器双击打开。', parameters: {
    parentPath: '必填。目标目录名，如 CANON_DC (F:)、文档、图片、本地磁盘 (C:)。',
    node: '必填。文件或文件夹对象，见 node 参数说明。',
  } },
  'os.fs.reset': { summary: '将虚拟文件系统恢复为默认磁盘与目录状态。', parameters: {} },
  'qq.typing': { summary: '手动控制 QQ 对方正在输入状态。', parameters: {
    friendId: '必填。好友 ID。', active: '必填。true 开启、false 关闭；自定义表演结束后要关闭。',
  } },
  'qq.online': { summary: '将指定好友切换为在线。', parameters: { friendId: '必填。好友 ID。' } },
  'qq.nudge': { summary: '模拟指定好友发来窗口抖动。', parameters: { friendId: '必填。好友 ID。' } },
  'qq.skin': { summary: '切换 QQ 皮肤。', parameters: { skinId: `必填。${qqSkin}` } },
  'cursor.show': { summary: '显示剧本光标。', parameters: {
    x: '舞台横坐标（像素），省略保留。', y: '舞台纵坐标（像素），省略保留。',
  } },
  'cursor.hide': { summary: '隐藏剧本光标。', parameters: {} },
  'cursor.move': { summary: '移动剧本光标。', parameters: {
    ...point, duration: '移动毫秒数，默认 620。', arc: '路径控制点垂直于移动方向的偏移（像素）；0 为直线，省略自动产生轻微曲线。',
  } },
  'cursor.click': { summary: '移动至目标后单击。', parameters: {
    ...point, duration: '移动毫秒数，默认 540。', button: 'left（默认）或 right。', ripple: '是否显示点击波纹，默认 true。',
  } },
  'cursor.dblclick': { summary: '移动至目标后双击。', parameters: { ...point, duration: '移动毫秒数，默认 580。' },
    notes: '用 target 定位才能触发控件。单独指定 x/y 时只播放鼠标动作和声音。双击桌面图标开窗后无需再用 os.open。' },
  'cursor.hover': { summary: '移动至锚点并触发鼠标悬停。', parameters: {
    target: `必填。${anchor}`, duration: '移动毫秒数，默认 520。', hold: '悬停后再等待的毫秒数，默认不等待。',
  } },
  'cursor.drag': { summary: '从起点按住鼠标拖到终点。', parameters: {
    from: '必填。起点锚点，或含像素 x、y 的坐标对象。', to: '必填。终点锚点或同形坐标对象。',
    duration: '拖动部分的毫秒数，默认 720。',
  } },
  'cursor.select': { summary: '拖扫选中文字，可让摄影机跟随选区。', parameters: {
    target: `必填。${anchor}`, text: '要精确选中的子串；匹配时优先于 from/to。',
    from: '选区起点索引（0 起），默认 0。', to: '选区结束索引（不含），默认文本末尾。',
    duration: '拖扫毫秒数，默认 950，最短按 160 处理。', hold: '选完后的停留毫秒数，默认 850。',
    trackCamera: '是否跟随选区，默认 true。', zoom: '跟拍倍率，默认 3.6。', clearAfter: '是否在停留结束后解除选择，省略则保留。',
  } },
  type: { summary: '向窗口输入文字，可先打草稿、停顿、逐字退格，再输入正式内容。', parameters: {
    target: `可选。输入框锚点；省略使用当前焦点。${anchor}`, text: '必填。正式输入内容。只展示删草稿时填空字符串并省略 submit。',
    cps: '打字速度（字符/秒），默认 5.8，最低按 2 计算。', clear: 'true 先全选清空已有文本；默认追加。',
    submit: 'true 在输入结束时触发 Enter；草稿会在此前删除。默认 false。已有输入会保留，若只想发送 text，请先确保输入框为空。',
    sound: '是否播放键盘及退格拟音，默认 true。', ime: 'false 关闭搜狗拼音表演；普通中文文本默认开启，密码框直接输入。',
    noCursor: 'true 直接聚焦输入框，不移动和点击光标。',
    draft: '正式内容前先打出的未发草稿。用原稿 deleted_draft 原文，然后逐字删掉。',
    hesitateMs: '草稿打完到开始删的停顿（毫秒），默认 1200。应按原稿确保观众能读完。',
    eraseCps: '每秒退格数，默认 13；最短退格间隔 38 毫秒，低于 3 按 3 计算。',
    afterErasePauseMs: '草稿删除完到开始正式输入的停顿（毫秒），默认 420。',
    typo: '可选错字表演对象，见 typo 参数。',
  }, notes: 'QQ 用 qq.chat.input:<好友ID>。validation 只追加正式内容；用 playback 核对草稿、退格和最后发送。' },
  key: { summary: '给当前焦点派发键盘事件。', parameters: {
    key: '必填。KeyboardEvent.key 字符串，例如 Enter、Escape。', ctrl: '是否按住 Ctrl，默认 false。',
    alt: '是否按住 Alt，默认 false。', shift: '是否按住 Shift，默认 false。',
  }, notes: '用于界面已经监听的按键。合成的 Backspace 不会触发浏览器默认删除；退格表演使用 type.draft。' },
  'camera.aspect': { summary: '调整舞台内部取景画幅。', parameters: {
    ratio: '必填。full、16:9、9:16。只改变场内取景，导出像素尺寸由导出设置决定。',
  } },
  'camera.focus': { summary: '推镜并以指定点为中心。', parameters: {
    ...point, zoom: '放大倍率，默认 1.45。', duration: '过渡毫秒数，默认 820。',
    easing: `${easing} 默认 smooth。`, free: 'true 放开舞台边界限制；默认限制镜头移出桌面。',
  } },
  'camera.fit': { summary: '让一个或多个打开的窗口/区域尽量占满指定比例的画面。', parameters: {
    target: `单目标锚点（与 targets 二选一）。${anchor}`,
    targets: '多目标锚点数组（如 ["qq.msg:m1","qq.chat.input:aze"]），自动求联合外接框实现同框构图。',
    fill: '目标占画面比例，0.2–1.15，默认 0.82。',
    mode: 'contain（默认）完整纳入目标；cover 填满目标面积，允许裁掉部分。',
    minZoom: '最低倍率，默认 1。', maxZoom: '最高倍率，默认 6.2。',
    duration: '过渡毫秒数，默认 620。', easing: `${easing} 默认 smooth。`,
    offsetX: point.offsetX, offsetY: point.offsetY, free: '是否放开边界。省略时 cover、fill≥0.82 或倍率大于 1.55 会放开。',
  } },
  'camera.save': { summary: '保存当前摄影机位置与倍率，便于切到证据特写后再平滑回到原构图。', parameters: {
    name: '可选槽位名，默认 default。',
  } },
  'camera.restore': { summary: '平滑恢复先前通过 camera.save 保存的构图，无需复位回 1× 全屏。', parameters: {
    name: '可选槽位名，默认 default。',
    duration: '过渡毫秒数，默认 620。',
    easing: `${easing} 默认 smooth。`,
  } },
  'camera.macro': { summary: '对输入框和光标做局部特写。', parameters: {
    target: `必填。输入区域。${anchor}`, zoom: '倍率，限制在 2–6.8，默认 4.8。',
    trackCaret: '是否跟踪插入光标，默认 true。', anchorX: '光标在画面上的横向位置比例（0–1），默认 0.54。',
    anchorY: '光标在画面上的纵向位置比例（0–1），默认 0.44。',
    fillBg: 'CSS 颜色字符串设定补边；省略或 true 取目标背景色，false 不补。',
    duration: '进到特写的毫秒数，默认 480。', easing: `${easing} 默认 snappy。`,
  } },
  'camera.cut': { summary: '立即切到选定位置或区域。', parameters: {
    ...point, zoom: '指定倍率，未提供时默认 1.8 或从 fill 计算。',
    fill: '有 target 且没有 zoom 时计算构图，占画面 0.2–0.95。',
    free: '是否放开边界；省略时倍率大于 1.55 或填写 fill 会放开。',
  } },
  'camera.creep': { summary: '启动持续的慢推，后续指令可并行执行。', parameters: {
    toZoom: '绝对目标倍率，优先于 deltaZoom；引擎限制最终倍率在 0.5–6.5。',
    deltaZoom: '相对当前倍率增量，无 toZoom 时默认增加 0.35。',
    target: '可选终点锚点；省略保持当前镜头中心。',
    duration: '时长（毫秒），默认 5000，最小 400。', easing: 'smooth 表示缓出；其他值按线性处理。',
  }, notes: '需要完整展示慢推时，后面加 wait 或其他有时长的动作。' },
  'camera.shake': { summary: '启动非阻塞镜头抖动。', parameters: {
    intensity: '振幅（像素），1–28，默认 8。', duration: '持续毫秒数，默认 320，最短 80。',
    frequency: '每秒抖动次数，默认 30。',
  } },
  'camera.spotlight': { summary: '突出可见锚点并压暗外围。', parameters: {
    target: `要突出的目标。${anchor}`, enabled: 'false 或省略 target 时清除聚光。',
    dim: '外围压暗幅度 0–0.75，默认 0.32。', blur: '外围模糊像素 0–8，默认 3.2。',
    padding: '目标外补余量（像素），默认 10。', radius: '高亮区圆角（像素），默认 6。',
    duration: '过渡毫秒数，默认 450。',
  } },
  'camera.drift': { summary: '开关持续镜头漂移。', parameters: {
    enabled: '布尔值；省略时按 amplitude 是否为 0 自动判断，未给 amplitude 则开启。',
    amplitude: '漂移振幅（像素），省略沿用，初始 2.5。', speed: '漂移速度系数，省略沿用，初始 0.4。',
  } },
  'camera.follow': { summary: '随剧本光标移动跟拍。', parameters: {
    enabled: '必填。true 开启，false 停止。', zoom: '跟拍倍率，默认 1.5。',
    duration: '开启时进入跟拍状态的过渡毫秒数，默认 450。',
    deadzone: '画面中央保持稳定的比例，常用 0–0.6，默认 0.30。', damping: '跟随平滑系数，常用 0.04–0.5，默认 0.14。',
    lead: '指向移动方向的前视距离（像素），默认 32。',
  } },
  'camera.reset': { summary: '复位位置和倍率并关闭跟拍、特写和聚光等。', parameters: {
    duration: '复位过渡毫秒数，默认 800。', easing: `${easing} 默认 smooth。`,
  } },
  'camera.vignette': { summary: '设置暗角强度。', parameters: {
    strength: '必填。0 关闭、1 最强。', duration: '当前引擎未读取此字段；用后续 wait 控制停留。',
  } },
  'camera.fade': { summary: '设置整屏黑幕及片头文案。', parameters: {
    opacity: '必填。0 清除黑幕、1 全黑。', duration: '过渡毫秒数，默认 700，设 0 即时改变。会等待过渡结束。',
    text: '片头主文字。省略保留原文字；opacity=0 时清除。', subtext: '片头副文字，保留及清除规则与 text 相同。',
  } },
  subtitle: { summary: '显示或清除叠加字幕。', parameters: {
    text: '必填。字幕正文；空串清除。', speaker: '可选发言人标签。',
    duration: '可见时长（毫秒），默认 2600。', position: 'bottom（默认）、top 或 center。',
    blocking: 'true 等字幕结束才执行下一步，默认并行显示。',
  } },
  wait: { summary: '暂停剧本推进以便停留或等待动画。', parameters: { ms: '必填。等待毫秒数，非负。validation 可能压缩等待。' } },
  'audio.sfx': { summary: '播放舞台内置短音效。', parameters: { sound: '必填。内置音效 ID，调用 inspect_stage({app:"audio"}) 查询。', triggerEventId: triggerEvent } },
  'audio.play': { summary: '播放真实项目音频，支持并行音轨。', parameters: {
    src: `必填。${asset}`, id: '轨道 ID；同 ID 播放会替换原轨，省略用解析后的音源 URL。后续调音量或停止时建议显式提供。',
    volume: `${volume} 默认 0.85。`, loop: '是否循环，默认 false。', wait: '是否等待音频结束，默认 false；与 loop 互斥。',
    triggerEventId: triggerEvent,
  } },
  'audio.silence': { summary: '切换整个舞台的声音输出，包括系统、键鼠、应用、视频和自定义音轨。', parameters: { muted: '必填布尔值。true 静默，false 恢复；播放时钟继续推进，每次新回放和手动停止后复位。' } },
  'audio.stop': { summary: '停止自定义音轨。', parameters: { id: '可选。指定轨道 ID；省略停止全部自定义音轨。' } },
  'audio.volume': { summary: '调整已有自定义音轨的音量。', parameters: {
    id: '必填。audio.play 使用的 ID。', volume: `必填。${volume}`,
    duration: '线性音量过渡毫秒数，默认 0 即时调整。设置非零会等待淡变结束。',
  } },
  'video.play': { summary: '在舞台展示视频，播完保留末帧。', parameters: {
    id: '必填。视频 ID；用 video:<ID> 定位，同 ID 新视频替换旧视频。',
    src: `必填。可解码视频素材。${asset}`,
    x: '左边缘舞台像素坐标，默认 0。', y: '上边缘舞台像素坐标，默认 0。',
    width: '宽度（像素），默认舞台宽度。', height: '高度（像素），默认舞台高度。',
    muted: '是否静音，默认 false；没有音轨的素材请设 true。', volume: `${volume} 默认 1。`,
    loop: '是否循环，默认 false。', wait: '是否等待视频结束，默认 false；与 loop 互斥。',
  } },
  'video.stop': { summary: '移除舞台上的视频。', parameters: { id: '可选。视频 ID；省略移除全部视频。' } },
  parallel: { summary: '同时启动数条动作，待都返回后再继续。', parameters: {
    steps: '必填。动作对象数组。适合镜头、声音和互不争用的动作。避免并行写同一输入框、光标、窗口或音轨。',
  } },
} as const satisfies OperationReference;

const openPayload = {
  common: { instant: '可选。true 跳过应用启动等待。' },
  'my-computer': { initialPath: '打开时显示的系统路径，省略打开计算机。' },
  'my-documents': { initialPath: '打开时显示的文档路径。' },
  ie6: {
    url: '编排搜索时省略此字段。设置 pageId 为 baidu，向 ie.search 输入关键词，再点击 ie.search.submit。无法访问真实地图或外部网页。',
    pageId: '可选。打开已注册的自定义模拟网页 ID，或内置站点 hao123、baidu、tieba、discuz、aisland、qq、qzone、sohu、bing。',
    tabId: '可选。初始标签页的稳定 ID，供 ie.tab 后续切换。',
  },
  notepad: { title: '窗口标题。', content: '初始正文，支持换行。' },
  'qq-chat': {
    targetId: '已配置的好友或群 ID。建议必填，也用于定位 qq.chat.input:<ID>。',
    targetType: 'friend（默认）或 group。', title: '可选窗口标题。',
  },
  'qq-msgmgr': { initialTargetId: '打开时选中的好友 ID。' },
  'qq-profile': {
    friendId: '查看指定好友的资料。', mode: 'self 查看自己，friend 查看对应好友。',
  },
  'qq-music': { libraryOpen: '是否展开乐库，默认 true。' },
  '360-softmgr': { initialTab: '初始页签 ID，例如 upgrade。' },
  'meitu-kankan': {
    initialPhoto: {
      url: `必填。要打开的图片。${asset}`, name: '显示文件名，默认 IMG_0814.JPG。',
      dimLabel: '显示尺寸文字，默认 960 × 720。', sizeLabel: '显示体积文字，默认 312.4 KB。',
      date: '显示的拍摄时间，默认 2010-09-12 18:42。需要特定线索时显式传值。',
      camera: '显示的相机型号，默认 Canon PowerShot G11。', iso: '显示的感光度，默认 ISO 400。',
      aperture: '显示的光圈及快门文字，默认 F2.8  1/60s。', baseBrightness: '基础亮度系数，用于模拟偏暗原图。',
    },
  },
  'meitu-xiuxiu': {
    photoUrl: `编辑的图片。${asset}`, photoName: '显示文件名。', initialTab: '功能页签名称，例如 美化、拼图。',
    initialBrightness: '初始亮度系数，用于沿用传入图片亮度。',
  },
  'qq-player': {
    src: `可选。要播放的视频素材。${asset}`, title: '显示片名。', autoPlay: '打开后是否自动播放，默认 true。',
    loop: '是否循环播放，默认 false。', muted: '是否静音，默认 false。', volume: `${volume} 默认 0.75。`,
    playlistOpen: '打开时是否展开右侧播放列表，默认 false。',
  },
  xunlei: {
    initialTab: '初始左侧分类：downloading、completed 或 trash。',
  },
  'task-manager': {
    initialTab: '初始页签：apps、procs、services、perf、net、users。',
  },
} as const;

const nestedParameters: Partial<Record<DirectorStep['op'], object>> = {
  'os.open': { payload: openPayload },
  'qq.friends': { 'friends[]': friendFields },
  'qq.groups': { 'groups[]': groupFields },
  'qq.history': { 'messages[]': historyFields },
  'qq.loginConfig': { 'savedAccounts[]': savedAccountFields },
  'ie.page': { page: iePageFields, 'blocks[]': iePageBlockFields },
  'os.fs.add': { node: fsNodeFields },
  'cursor.drag': { 'from/to 坐标对象': { x: '必填。横坐标，像素。', y: '必填。纵坐标，像素。' } },
  type: { typo: {
    at: '必填。正式 text 中插入错字的位置，按 Unicode 字符从 0 起。IME 路径可等于文本长度；直接输入时应小于文本长度。',
    wrong: '必填。要先打错再逐字删去的内容。',
    pause: '打错后、退格前的停顿毫秒数，搜狗路径默认 380，直接输入默认 340。',
  } },
  parallel: { 'steps[]': '每个对象都是一条完整指令，可用其 op 单独查询。' },
};

export function describeScriptOperation(op: string) {
  if (!Object.prototype.hasOwnProperty.call(SCRIPT_OPERATIONS, op)) return;
  const key = op as DirectorStep['op'];
  const nested = nestedParameters[key];
  return { op: key, ...SCRIPT_OPERATIONS[key], ...(nested && { nestedParameters: nested }) };
}

// The first trial already includes all anchors and sound IDs. Don't ask for a
// lookup tool that isn't part of this turn, or repeat the same point schema.
export function trialOperations() {
  const inline = (text: string) => text.replace(anchor, '已打开且可见的舞台锚点。')
    .replace('，调用 inspect_stage({app:"audio"}) 查询。', '，见内置声音目录。')
    .replace(asset, '见 asset。').replace(triggerEvent, '见 triggerEvent。');
  const operations = Object.fromEntries(Object.entries(SCRIPT_OPERATIONS).map(([op, entry]) => {
    const fields = { ...entry.parameters } as Record<string, string>;
    const usesPoint = Object.entries(point).every(([field, description]) => fields[field] === description);
    if (usesPoint) for (const field of Object.keys(point)) delete fields[field];
    const params = Object.fromEntries(Object.entries(fields).map(([field, description]) => [field, inline(description)]));
    const nested = nestedParameters[op as DirectorStep['op']];
    return [op, { summary: entry.summary, ...(usesPoint && { includes: 'point' }), ...params, ...(nested && { nested }) }];
  }));
  return { common: { point: { ...point, target: inline(point.target) }, asset, triggerEvent }, operations };
}

export function renderScriptReferenceMarkdown() {
  const lines = ['# Lucid JSONL 舞台指令参考', '', '<!-- Generated from src/stages/win7/director/scriptReference.ts. -->', '', SCRIPT_FORMAT, ''];
  function addParameters(parameters: Record<string, unknown>, indent = '') {
    for (const [key, value] of Object.entries(parameters)) {
      if (typeof value === 'string') lines.push(`${indent}- \`${key}\` — ${value}`);
      else {
        lines.push(`${indent}- \`${key}\``);
        addParameters(value as Record<string, unknown>, indent + '  ');
      }
    }
  }
  for (const op of Object.keys(SCRIPT_OPERATIONS)) {
    const entry = describeScriptOperation(op)!;
    lines.push(`## \`${op}\``, '', entry.summary, '');
    if (Object.keys(entry.parameters).length) addParameters(entry.parameters);
    else lines.push('只有 `op` 字段。');
    if (entry.nestedParameters) {
      lines.push('');
      addParameters(entry.nestedParameters as Record<string, unknown>);
    }
    if ('notes' in entry) lines.push('', entry.notes);
    lines.push('');
  }
  return lines.join('\n');
}
