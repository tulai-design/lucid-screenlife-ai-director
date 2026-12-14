export const galgame = {
  id: 'galgame', name: 'Galgame', category: '互动视觉小说',
  description: '《末班车》今晚，雾港站有一班列车开往十年前的夏天。你手里只有一张票。',
  productionCategory: '线性视觉小说', shortName: 'Galgame', defaultPublicationCover: '/galgame/preview.webp',
  exports: ['browser', 'server'], serverRender: 'frames', audioExport: 'wav', publication: false,
  fixedFraming: { preset: '16:9', stageScale: 'large' },
  engineVersion: 'galgame-stage/1', capabilityVersion: 'galgame-capabilities/1',
  cover: '/galgame/preview.webp',
} as const;
