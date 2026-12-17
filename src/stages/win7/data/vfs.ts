export interface VfsNode {
  id: string;
  name: string;
  type: 'drive' | 'folder' | 'file' | 'app';
  icon: 'drive' | 'drive-os' | 'drive-cd' | 'drive-usb' | 'folder' | 'notepad' | 'file' | 'image' | 'video' | 'qq' | 'ie6' | 'minesweeper' | 'my-documents';
  mediaKind?: 'text' | 'image' | 'video';
  size?: string;
  fileType?: string;
  desc?: string;
  usedPercent?: number;
  content?: string;
  imageUrl?: string;
  videoUrl?: string;
  date?: string;
  camera?: string;
  iso?: string;
  aperture?: string;
  dimLabel?: string;
  baseBrightness?: number;
  appId?: string;
}

export function createInitialVfs(): {
  vfs: Record<string, VfsNode[]>;
  parentMap: Record<string, string | null>;
} {
  const vfs: Record<string, VfsNode[]> = {};
  for (const [k, list] of Object.entries(XP_VFS)) {
    vfs[k] = list.map((item) => ({ ...item }));
  }
  return { vfs, parentMap: { ...VFS_PARENT_MAP } };
}

export const VFS_PARENT_MAP: Record<string, string | null> = {
  '计算机': null,
  '本地磁盘 (C:)': '计算机',
  '软件与游戏 (D:)': '计算机',
  'DVD RW 驱动器 (E:)': '计算机',
  'Windows': '本地磁盘 (C:)',
  'Program Files': '本地磁盘 (C:)',
  'Users': '本地磁盘 (C:)',
  'Tencent': 'Program Files',
  'QQ2010': 'Tencent',
  '桌面': '计算机',
  '下载': '计算机',
  '文档': '计算机',
  'Administrator 的文档': '计算机',
  '音乐': '计算机',
  '图片': '计算机',
  '视频': '计算机',
  '游戏': '计算机',
};

export const XP_VFS: Record<string, VfsNode[]> = {
  '计算机': [
    {
      id: 'drive-c',
      name: '本地磁盘 (C:)',
      type: 'drive',
      icon: 'drive-os',
      usedPercent: 62,
      desc: '38.4 GB 可用，共 100 GB',
      fileType: '本地磁盘',
    },
    {
      id: 'drive-d',
      name: '软件与游戏 (D:)',
      type: 'drive',
      icon: 'drive',
      usedPercent: 45,
      desc: '110 GB 可用，共 200 GB',
      fileType: '本地磁盘',
    },
    {
      id: 'drive-e',
      name: 'DVD RW 驱动器 (E:)',
      type: 'drive',
      icon: 'drive-cd',
      desc: '0 字节可用，共 0 字节',
      fileType: 'CD 驱动器',
    },
  ],
  '本地磁盘 (C:)': [
    { id: 'c-windows', name: 'Windows', type: 'folder', icon: 'folder', fileType: '文件夹' },
    { id: 'c-prog', name: 'Program Files', type: 'folder', icon: 'folder', fileType: '文件夹' },
    { id: 'c-users', name: 'Users', type: 'folder', icon: 'folder', fileType: '文件夹' },
  ],
  'Program Files': [
    { id: 'pf-tencent', name: 'Tencent', type: 'folder', icon: 'folder', fileType: '文件夹' },
    { id: 'pf-ie', name: 'Internet Explorer', type: 'app', icon: 'ie6', appId: 'ie6', fileType: '应用程序', size: '672 KB' },
  ],
  'Tencent': [
    { id: 'qq-dir', name: 'QQ2010', type: 'folder', icon: 'folder', fileType: '文件夹' },
  ],
  'QQ2010': [
    { id: 'qq-exe', name: 'QQ.exe', type: 'app', icon: 'qq', appId: 'qq-login', size: '34.8 MB', fileType: '应用程序' },
    {
      id: 'qq-readme',
      name: 'ReadMe.txt',
      type: 'file',
      icon: 'notepad',
      size: '2.1 KB',
      fileType: '文本文档',
      content: `腾讯 QQ 2010 正式版\n==========================================\n\n1. 登录横幅与多账号登录。\n2. 经典换肤与自定义调色。\n3. 经典 QQ 表情、窗口抖动、字体设置与 QQ 秀。\n4. 好友资料卡、消息盒子与消息管理器。`,
    },
  ],
  '软件与游戏 (D:)': [
    { id: 'd-qq', name: 'QQ2010SP2.exe', type: 'app', icon: 'qq', appId: 'qq-login', size: '34.8 MB', fileType: '应用程序' },
    { id: 'd-mine', name: 'Minesweeper.exe', type: 'app', icon: 'minesweeper', appId: 'minesweeper', size: '240 KB', fileType: '应用程序' },
    {
      id: 'd-songs',
      name: '2010热门歌单.txt',
      type: 'file',
      icon: 'notepad',
      size: '1.2 KB',
      fileType: '文本文档',
      content: `2010年热门歌单\n------------------------------\n1. 周杰伦 - 烟花易冷 / 说了再见 / 跨时代\n2. 许嵩 - 素颜 / 灰色头像 / 庐州月\n3. 林俊杰 - 她说 / 背对背拥抱\n4. 汪苏泷 - 放不下 / 城\n5. 凤凰传奇 - 最炫民族风\n6. 筷子兄弟 - 老男孩`,
    },
  ],
  'DVD RW 驱动器 (E:)': [],
  '桌面': [
    { id: 'dk-qq', name: 'QQ2010', type: 'app', icon: 'qq', appId: 'qq-login', fileType: '快捷方式', size: '1.4 KB' },
    { id: 'dk-ie', name: 'Internet Explorer', type: 'app', icon: 'ie6', appId: 'ie6', fileType: '快捷方式', size: '1.1 KB' },
    { id: 'dk-mine', name: '扫雷', type: 'app', icon: 'minesweeper', appId: 'minesweeper', fileType: '快捷方式', size: '1.2 KB' },
  ],
  '下载': [
    { id: 'dl-qq', name: 'QQ2010_Official.exe', type: 'app', icon: 'qq', appId: 'qq-login', size: '34.8 MB', fileType: '应用程序' },
  ],
  '文档': [
    {
      id: 'doc-diary',
      name: '2010年夏天日记.txt',
      type: 'file',
      icon: 'notepad',
      size: '1.1 KB',
      fileType: '文本文档',
      content: `2010年8月8日 晴\n\n今天刚给家里的新电脑装上了 Windows 7 旗舰版，毛玻璃 Aero 特效真的太炫酷了！\n第一时间装了 QQ 2010 正式版，晚上跟同学在群里约好去打 DNF 和穿越火线！`,
    },
    {
      id: 'doc-ver',
      name: '系统版本信息.txt',
      type: 'file',
      icon: 'notepad',
      size: '0.8 KB',
      fileType: '文本文档',
      content: `Microsoft Windows 7 旗舰版 (Service Pack 1)\nVersion 6.1 (Build 7601: Service Pack 1)`,
    },
  ],
  'Administrator 的文档': [
    {
      id: 'doc-diary-2',
      name: '2010年夏天日记.txt',
      type: 'file',
      icon: 'notepad',
      size: '1.1 KB',
      fileType: '文本文档',
      content: `2010年8月8日 晴\n\n今天刚给家里的新电脑装上了 Windows 7 旗舰版，毛玻璃 Aero 特效真的太炫酷了！\n第一时间装了 QQ 2010 正式版，晚上跟同学在群里约好去打 DNF 和穿越火线！`,
    },
  ],
  '音乐': [
    { id: 'm-1', name: 'Kalimba.mp3', type: 'file', icon: 'file', size: '8.02 MB', fileType: 'MP3 音频文件', content: '示例音乐：Kalimba (Windows 7 Sample Music)' },
    { id: 'm-2', name: 'Sleep Away.mp3', type: 'file', icon: 'file', size: '4.61 MB', fileType: 'MP3 音频文件', content: '示例音乐：Sleep Away (Windows 7 Sample Music)' },
  ],
  '图片': [
    { id: 'p-1', name: 'Chrysanthemum.jpg', type: 'file', icon: 'file', size: '858 KB', fileType: 'JPEG 图像', content: 'Windows 7 示例图片：Chrysanthemum.jpg' },
    { id: 'p-2', name: 'Penguins.jpg', type: 'file', icon: 'file', size: '759 KB', fileType: 'JPEG 图像', content: 'Windows 7 示例图片：Penguins.jpg' },
    { id: 'p-3', name: 'Tulips.jpg', type: 'file', icon: 'file', size: '606 KB', fileType: 'JPEG 图像', content: 'Windows 7 示例图片：Tulips.jpg' },
  ],
  '视频': [
    { id: 'v-1', name: 'Wildlife.wmv', type: 'file', icon: 'file', size: '25.0 MB', fileType: 'Windows Media 视频', content: 'Windows 7 示例视频：Wildlife.wmv' },
  ],
  '游戏': [
    { id: 'g-mine', name: '扫雷', type: 'app', icon: 'minesweeper', appId: 'minesweeper', size: '240 KB', fileType: '游戏' },
  ],
  'Windows': [
    {
      id: 'w-ver',
      name: 'win.ini',
      type: 'file',
      icon: 'file',
      size: '0.4 KB',
      fileType: '配置设置',
      content: `; for 16-bit app support\n[fonts]\n[extensions]\n[mci extensions]`,
    },
    {
      id: 'w-sys',
      name: 'System32',
      type: 'folder',
      icon: 'folder',
      fileType: '文件夹',
    },
  ],
  'System32': [
    { id: 's32-cmd', name: 'cmd.exe', type: 'app', icon: 'file', appId: 'cmd', size: '337 KB', fileType: '应用程序' },
    { id: 's32-calc', name: 'calc.exe', type: 'app', icon: 'file', appId: 'calculator', size: '918 KB', fileType: '应用程序' },
    { id: 's32-tm', name: 'taskmgr.exe', type: 'app', icon: 'file', appId: 'task-manager', size: '251 KB', fileType: '应用程序' },
  ],
  'Users': [
    { id: 'u-admin', name: '文档', type: 'folder', icon: 'my-documents', fileType: '文件夹' },
  ],
};
