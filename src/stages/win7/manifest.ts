// Plain data only. The gallery and the server never need to import the desktop.
export const win7 = {
  id: 'win7',
  name: 'Windows 7',
  shortName: 'Win7',
  category: '桌面模拟器',
  description: '回到 2010 年，给 QQ 好友发个窗口抖动，再打开 QQ 音乐听一首老歌。',
  cover: '/win7/preview.webp',
  defaultPublicationCover: '/wallpapers/win7-default.webp',
  exports: ['browser', 'server'],
  engineVersion: 'win7-stage/4',
  capabilityVersion: 'win7-capabilities/2',
} as const;
