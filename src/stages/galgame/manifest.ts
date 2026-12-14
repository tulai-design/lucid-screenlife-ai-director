export const galgame = {
  id: 'galgame', name: 'Galgame', category: '视觉小说',
  description: '沉浸式视觉小说舞台，支持二次元立绘演出、电影运镜、天气粒子与分支剧情。',
  productionCategory: '视觉小说', shortName: 'Galgame', defaultPublicationCover: '/galgame/preview.webp',
  exports: ['browser', 'server'], serverRender: 'frames', audioExport: 'wav', publication: false,
  fixedFraming: { preset: '16:9', stageScale: 'large' },
  engineVersion: 'galgame-stage/1', capabilityVersion: 'galgame-capabilities/1',
  cover: '/galgame/preview.webp',
} as const;
