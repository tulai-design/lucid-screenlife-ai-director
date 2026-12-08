export interface VfsNode {
  id: string;
  name: string;
  type: 'drive' | 'folder' | 'file' | 'app';
  icon: 'drive' | 'drive-os' | 'folder' | 'notepad' | 'qq' | 'ie6' | 'minesweeper' | 'my-documents';
  size?: string;
  desc?: string;
  usedPercent?: number;
  content?: string;
  appId?: string;
}

export const XP_VFS: Record<string, VfsNode[]> = {
  '计算机': [
    {
      id: 'drive-c',
      name: '本地磁盘 (C:)',
      type: 'drive',
      icon: 'drive-os',
      usedPercent: 62,
      desc: '38.4 GB 可用，共 100 GB',
    },
    {
      id: 'drive-d',
      name: '软件与游戏 (D:)',
      type: 'drive',
      icon: 'drive',
      usedPercent: 45,
      desc: '110 GB 可用，共 200 GB',
    },
    {
      id: 'my-docs',
      name: 'Administrator 的文档',
      type: 'folder',
      icon: 'my-documents',
      desc: '库 - 文档',
    },
    {
      id: 'shared-docs',
      name: '共享文档',
      type: 'folder',
      icon: 'folder',
      desc: '公用文件夹',
    },
  ],
  '本地磁盘 (C:)': [
    { id: 'c-windows', name: 'Windows', type: 'folder', icon: 'folder', desc: '系统文件夹' },
    { id: 'c-prog', name: 'Program Files', type: 'folder', icon: 'folder', desc: '应用程序文件夹' },
    { id: 'c-users', name: 'Users', type: 'folder', icon: 'folder', desc: '用户配置文件' },
  ],
  'Program Files': [
    { id: 'pf-tencent', name: 'Tencent', type: 'folder', icon: 'folder', desc: '腾讯软件目录' },
    { id: 'pf-ie', name: 'Internet Explorer', type: 'app', icon: 'ie6', appId: 'ie6', desc: 'IE 8.0 浏览器' },
  ],
  'Tencent': [
    { id: 'qq-dir', name: 'QQ2010', type: 'folder', icon: 'folder', desc: '腾讯QQ 2010 正式版' },
  ],
  'QQ2010': [
    { id: 'qq-exe', name: 'QQ.exe', type: 'app', icon: 'qq', appId: 'qq-login', size: '34.8 MB', desc: '腾讯QQ 2010 正式版' },
    {
      id: 'qq-readme',
      name: 'ReadMe.txt',
      type: 'file',
      icon: 'notepad',
      size: '2 KB',
      content: `腾讯 QQ 2010 正式版 (在线精彩 生活更精彩)\n==========================================\n\n本次 1:1 还原全部采用原版 QQ 2010 客户端真实解包资源：\n1. 原版官方登录横幅（含 2010 上海世博会标识）与登录动画。\n2. 原版 8 套官方高清换肤皮肤（蓝天白云、飘雪、山水、花朵、浮光魅影、风车、音乐、豹纹）！\n3. 原版 72 个官方动态 GIF 经典 QQ 表情与 40 个官方默认头像！\n4. 原版工具栏图标、VIP 等级图标、在线状态图标与窗口抖动！\n\n祝您在 Windows 7 Aero Glass 桌面重温 2010 年的美好时光！`,
    },
  ],
  '软件与游戏 (D:)': [
    { id: 'd-qq', name: '腾讯QQ2010.exe', type: 'app', icon: 'qq', appId: 'qq-login', size: '34.8 MB' },
    { id: 'd-mine', name: '扫雷 (Minesweeper.exe)', type: 'app', icon: 'minesweeper', appId: 'minesweeper', size: '240 KB' },
    {
      id: 'd-songs',
      name: '2010热门歌单.txt',
      type: 'file',
      icon: 'notepad',
      size: '1 KB',
      content: `2010年 QQ音乐/千千静听必听热歌\n------------------------------\n1. 周杰伦 - 烟花易冷 / 说了再见 / 跨时代\n2. 许嵩 - 素颜 / 灰色头像 / 庐州月\n3. 林俊杰 - 她说 / 背对背拥抱\n4. 汪苏泷 - 放不下 / 城\n5. 凤凰传奇 - 最炫民族风\n6. 筷子兄弟 - 老男孩`,
    },
  ],
  'Administrator 的文档': [
    {
      id: 'doc-welcome',
      name: '欢迎使用Win7与QQ2010.txt',
      type: 'file',
      icon: 'notepad',
      size: '2 KB',
      content: `欢迎回到 2010 年的 Windows 7 旗舰版！\n\n你可以体验：\n- 双击桌面“腾讯QQ2010”登录原版 QQ 2010：点击右上角画板图标可一键切换 8 套真实官方皮肤！\n- 在聊天窗口中体验原版动态 GIF 小黄脸表情、窗口抖动、字体设置、QQ 秀换装！\n- 打开“Internet Explorer”访问 2010 怀旧版 hao123、百度、腾讯网与非主流 QQ 空间！\n- 在桌面右键 -> 个性化，可切换 4 套官方 Windows 7 Aero 壁纸与经典 XP Bliss 壁纸！`,
    },
    {
      id: 'doc-diary',
      name: '2010年夏天日记.txt',
      type: 'file',
      icon: 'notepad',
      size: '1 KB',
      content: `2010年8月8日 晴\n\n今天刚给家里的新电脑装上了 Windows 7 旗舰版，毛玻璃 Aero 特效真的太炫酷了！\n第一时间装了 QQ 2010 正式版，还换了“飘雪”皮肤，晚上跟同学在群里约好去打 DNF 和穿越火线！`,
    },
  ],
  '共享文档': [
    {
      id: 'sh-1',
      name: '系统版本信息.txt',
      type: 'file',
      icon: 'notepad',
      size: '1 KB',
      content: `Microsoft Windows 7 旗舰版 (Service Pack 1)\nVersion 6.1 (Build 7601: Service Pack 1)`,
    },
  ],
  'Windows': [
    {
      id: 'w-ver',
      name: 'win.ini',
      type: 'file',
      icon: 'notepad',
      size: '1 KB',
      content: `; for 16-bit app support\n[fonts]\n[extensions]\n[mci extensions]`,
    },
  ],
  'Users': [
    { id: 'u-admin', name: 'Administrator 的文档', type: 'folder', icon: 'my-documents', desc: '用户文件夹' },
  ],
};
