import React, { useState } from 'react';
import { AppId } from '../../types/os';

interface SoftMgr360Props {
  initialTab?: string;
  onOpenApp: (appId: AppId, payload?: Record<string, any>) => void;
  onMinimize: () => void;
  onClose: () => void;
}

interface SoftwareItem {
  id: string;
  name: string;
  desc: string;
  category: string;
  size: string;
  score: string;
  icon: string;
  installed: boolean;
  upgradable?: boolean;
  launchAppId?: AppId;
}

const CATALOG_2010: SoftwareItem[] = [
  {
    id: 'sw-360safe',
    name: '360安全卫士 7.3 正式版',
    desc: '查杀木马、清理恶评插件、保护隐私与免费杀毒',
    category: '系统必备',
    size: '28.40M',
    score: '8.8分',
    icon: '/icons/apps2010/360safe.png',
    installed: true,
    launchAppId: '360-safe',
  },
  {
    id: 'sw-360sd',
    name: '360杀毒 1.2 正式版',
    desc: '永久免费、资源占用低、BitDefender+云查杀双引擎',
    category: '系统必备',
    size: '46.15M',
    score: '8.6分',
    icon: '/icons/apps2010/360sd.png',
    installed: true,
  },
  {
    id: 'sw-qq2010',
    name: '腾讯QQ 2010 正式版 SP2',
    desc: '经典即时通讯软件，支持群聊、QQ秀、窗口抖动与皮肤换色',
    category: '上网必备',
    size: '34.20M',
    score: '9.1分',
    icon: '/qq2010/head/1.png',
    installed: true,
    launchAppId: 'qq-login',
  },
  {
    id: 'sw-qqmusic',
    name: 'QQ音乐 2010 正式版',
    desc: '海量正版华语金曲在线试听、卡拉OK桌面歌词与乐库榜单',
    category: '影音必备',
    size: '11.82M',
    score: '8.9分',
    icon: '/qqmusic/skin2010/Common/QQmusic.png',
    installed: true,
    launchAppId: 'qq-music',
  },
  {
    id: 'sw-xunlei',
    name: '迅雷 7.1.2 正式版',
    desc: '基于多资源超线程技术的高速下载工具，装机必备下载神器',
    category: '上网必备',
    size: '16.58M',
    score: '8.5分',
    icon: '/icons/apps2010/xunlei.png',
    installed: true,
    upgradable: true,
  },
  {
    id: 'sw-sogou',
    name: '搜狗高速浏览器 2.2',
    desc: '双核极速浏览，全网加速防假死，兼容网银页面',
    category: '上网必备',
    size: '18.45M',
    score: '8.4分',
    icon: '/icons/apps2010/sogou-browser.png',
    installed: true,
  },
  {
    id: 'sw-360se',
    name: '360安全浏览器 3.5',
    desc: '沙箱隔离防木马网页，集成网址云安全检测',
    category: '上网必备',
    size: '3.62M',
    score: '8.6分',
    icon: '/360safe/default/AdvTools/360se.png',
    installed: false,
  },
  {
    id: 'sw-baofeng',
    name: '暴风影音 2010 正式版',
    desc: '万能高清视频播放器，支持绝大多数影音格式流畅解码',
    category: '影音必备',
    size: '39.56M',
    score: '8.3分',
    icon: '/icons/apps2010/baofeng.png',
    installed: false,
  },
  {
    id: 'sw-pptv',
    name: 'PPTV网络电视 2.6',
    desc: '海量高清电影、电视剧、动漫、体育直播在线点播',
    category: '影音必备',
    size: '15.20M',
    score: '8.2分',
    icon: '/icons/apps2010/pptv.png',
    installed: false,
  },
  {
    id: 'sw-ps',
    name: 'Adobe Photoshop CS4',
    desc: '专业级图像处理与平面设计软件，接私活修图必备',
    category: '办公必备',
    size: '128.40M',
    score: '9.4分',
    icon: '/icons/apps2010/ps.png',
    installed: false,
  },
  {
    id: 'sw-cf',
    name: '穿越火线 (CrossFire)',
    desc: '三亿鼠标的枪战梦想！腾讯第一人称射击网游大作',
    category: '游戏必备',
    size: '542.00M',
    score: '8.7分',
    icon: '/icons/apps2010/cf.png',
    installed: false,
  },
];

const TOP_TABS = [
  { id: 'essential', label: '装机必备', sprite: '/360safe/softmgr/tab_essential.png' },
  { id: 'treasure', label: '软件宝库', sprite: '/360safe/softmgr/tab_treasure.png' },
  { id: 'upgrade', label: '软件升级', sprite: '/360safe/softmgr/tab_upgrade.png', badge: 1 },
  { id: 'uninstall', label: '软件卸载', sprite: '/360safe/softmgr/tab_uninstall.png' },
  { id: 'mobile', label: '手机必备', sprite: '/360safe/softmgr/tab_mobile.png' },
  { id: 'tools', label: '高级工具', sprite: '/360safe/softmgr/tab_tools.png' },
  { id: 'games', label: '热门游戏', sprite: '/360safe/softmgr/tab_games.png' },
] as const;

const CATEGORIES = ['装机必备', '影音必备', '游戏必备', '上网必备', '系统必备', '办公必备'];

export const SoftMgr360: React.FC<SoftMgr360Props> = ({
  initialTab,
  onOpenApp,
  onMinimize,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<string>(initialTab || 'essential');
  const [category, setCategory] = useState<string>('装机必备');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SoftwareItem[]>(CATALOG_2010);
  const [downloadingMap, setDownloadingMap] = useState<Record<string, number>>({});
  const [showWhatsNew, setShowWhatsNew] = useState(true); // Exact Screenshot #2 update notice!

  const upgradeCount = items.filter((i) => i.upgradable).length;

  const startDownload = (id: string) => {
    if (downloadingMap[id] !== undefined) return;
    setDownloadingMap((m) => ({ ...m, [id]: 8 }));
    let pct = 8;
    const t = window.setInterval(() => {
      pct += Math.floor(16 + Math.random() * 18);
      if (pct >= 100) {
        window.clearInterval(t);
        setDownloadingMap((m) => {
          const next = { ...m };
          delete next[id];
          return next;
        });
        setItems((prev) =>
          prev.map((s) => (s.id === id ? { ...s, installed: true, upgradable: false } : s))
        );
      } else {
        setDownloadingMap((m) => ({ ...m, [id]: pct }));
      }
    }, 180);
  };

  const handleUninstall = (id: string) => {
    setItems((prev) => prev.map((s) => (s.id === id ? { ...s, installed: false } : s)));
  };

  const handleOneKeyInstall = () => {
    items
      .filter((i) => !i.installed)
      .slice(0, 3)
      .forEach((i) => startDownload(i.id));
  };

  const visibleItems = items.filter((item) => {
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q);
    }
    if (activeTab === 'upgrade') return Boolean(item.upgradable);
    if (activeTab === 'uninstall') return item.installed;
    if (activeTab === 'games') return item.category === '游戏必备';
    if (category !== '装机必备') return item.category === category;
    return true;
  });

  return (
    <div className="sm360-shell">
      {/* ==================== HEADER ==================== */}
      <div className="sm360-header">
        <div className="sm360-titlebar" data-window-drag="true">
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, color: '#21476b' }}>
            <img src="/360safe/softmgr/ico_16.png" alt="" style={{ width: 16, height: 16 }} />
            <span>360软件管家</span>
          </div>
          <div className="s360-title-right">
            <button type="button" className="s360-sysbtn s360-sys-menu" title="关于更新" onClick={() => setShowWhatsNew(true)} />
            <button type="button" className="s360-sysbtn s360-sys-min" title="最小化" onClick={onMinimize} />
            <button type="button" className="s360-sysbtn s360-sys-max" title="最大化" onClick={() => {}} />
            <button type="button" className="s360-sysbtn s360-sys-close" title="关闭" onClick={onClose} />
          </div>
        </div>

        {/* 7 Official 77x67 SoftManager.exe Top Navigation Tabs + Official 131x67 Logo */}
        <div className="sm360-nav-row" data-window-drag="true">
          <div className="sm360-tabs">
            {TOP_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`sm360-tab-btn ${activeTab === t.id ? 'active' : ''}`}
                style={{ backgroundImage: `url('${t.sprite}')` }}
                title={t.label}
                onClick={() => setActiveTab(t.id)}
              >
                {t.id === 'upgrade' && upgradeCount > 0 && (
                  <span className="sm360-upgrade-badge">{upgradeCount}</span>
                )}
              </button>
            ))}
          </div>
          <img
            src="/360safe/softmgr/logo.png"
            alt="360软件管家"
            draggable={false}
            style={{ width: 131, height: 67, objectFit: 'contain', pointerEvents: 'none' }}
          />
        </div>
      </div>

      {/* Search Strip matching Screenshot #2 */}
      <div className="sm360-searchbar">
        <span style={{ color: '#2b4764' }}>最常用的装机软件，经严格安全检测，放心下载安装！</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="sm360-search-input-wrap">
            <input
              type="text"
              placeholder="输入软件名称或拼音查找软件..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span
            style={{ color: '#2b679e', cursor: 'var(--w7-cur-pointer)' }}
            onClick={() => setShowWhatsNew(true)}
          >
            设置
          </span>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="sm360-body">
        <div className="sm360-sidebar">
          {CATEGORIES.map((cat) => (
            <div
              key={cat}
              className={`sm360-cat-item ${category === cat ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('essential');
                setCategory(cat);
              }}
            >
              {cat}
            </div>
          ))}
        </div>

        <div className="sm360-main">
          <div className="sm360-main-head">
            <span style={{ color: '#3b5c7a', fontWeight: 700 }}>
              {activeTab === 'upgrade'
                ? `可升级软件 (${upgradeCount})`
                : activeTab === 'uninstall'
                  ? '已安装的本机软件列表'
                  : `精选电脑装机常用软件 · ${category}`}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, color: '#5b7690' }}>批量安装常用软件？试试</span>
              <button
                type="button"
                className="sm360-onekey-btn"
                title="一键装机：自动安装常用装机软件"
                onClick={handleOneKeyInstall}
              />
            </div>
          </div>

          <div className="sm360-list">
            {visibleItems.map((sw) => {
              const dlPct = downloadingMap[sw.id];
              return (
                <div
                  key={sw.id}
                  data-director-id="softmgr.item"
                  data-director-subid={`softmgr.item:${sw.id}`}
                  className="sm360-soft-row"
                >
                  <img
                    src={sw.icon}
                    alt={sw.name}
                    style={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: '#1b3f66', marginBottom: 2 }}>{sw.name}</div>
                    <div style={{ fontSize: 11, color: '#6b7e91', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {sw.desc}
                    </div>
                  </div>
                  <div style={{ width: 56, textAlign: 'right', fontSize: 11, color: '#6b7c8e', fontFamily: 'Tahoma, sans-serif' }}>
                    {sw.size}
                  </div>
                  <div style={{ width: 78, textAlign: 'center' }}>
                    <div style={{ color: '#f29f05', fontSize: 11, letterSpacing: 1 }}>★★★★★</div>
                    <div style={{ fontSize: 11, color: '#2b679e' }}>{sw.score} 投票</div>
                  </div>
                  <div style={{ width: 72, display: 'flex', justifyContent: 'flex-end' }}>
                    {dlPct !== undefined ? (
                      <span style={{ fontSize: 11, color: '#2b8212', fontWeight: 700 }}>{dlPct}%</span>
                    ) : activeTab === 'uninstall' ? (
                      <button
                        type="button"
                        data-director-id="softmgr.action"
                        data-director-subid={`softmgr.action:${sw.id}`}
                        className="sm360-dl-btn"
                        onClick={() => handleUninstall(sw.id)}
                      >
                        卸载
                      </button>
                    ) : sw.upgradable ? (
                      <button
                        type="button"
                        data-director-id="softmgr.action"
                        data-director-subid={`softmgr.action:${sw.id}`}
                        className="sm360-dl-btn"
                        onClick={() => startDownload(sw.id)}
                      >
                        升级
                      </button>
                    ) : sw.installed ? (
                      <button
                        type="button"
                        data-director-id="softmgr.action"
                        data-director-subid={`softmgr.action:${sw.id}`}
                        className="sm360-dl-btn installed"
                        onClick={() => sw.launchAppId && onOpenApp(sw.launchAppId)}
                      >
                        已安装
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-director-id="softmgr.action"
                        data-director-subid={`softmgr.action:${sw.id}`}
                        className="sm360-dl-btn"
                        onClick={() => startDownload(sw.id)}
                      >
                        ↓ 下载
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {visibleItems.length === 0 && (
              <div style={{ padding: 36, textAlign: 'center', color: '#7a8e9f' }}>
                {activeTab === 'upgrade' ? '太棒了，所有软件均已升级到最新版本！' : '未找到匹配的软件'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Footer matching Screenshot #2 */}
      <div className="sm360-footer">
        <span>软件管家目前版本: 2.7.0.1011</span>
        <span style={{ color: '#1b6fc2', textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}>
          下载管理
        </span>
      </div>

      {/* Authentic "您的软件管家已更新!" WhatsNew.ini Popup (1:1 Screenshot #2!) */}
      {showWhatsNew && (
        <div className="sm360-whatsnew-mask" onMouseDown={() => setShowWhatsNew(false)}>
          <div className="sm360-whatsnew-dlg" onMouseDown={(e) => e.stopPropagation()}>
            <div style={{ height: 26, padding: '0 6px 0 10px', background: 'linear-gradient(180deg, #eff6fc 0%, #d4e6f6 100%)', borderBottom: '1px solid #bcd4e9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, color: '#223f5d' }}>
                <img src="/360safe/softmgr/ico_16.png" alt="" style={{ width: 15, height: 15 }} />
                <span>360软件管家</span>
              </span>
              <button
                type="button"
                onClick={() => setShowWhatsNew(false)}
                style={{ border: 'none', background: 'transparent', fontWeight: 700, color: '#3b5670', cursor: 'var(--w7-cur-pointer)', fontSize: 13 }}
              >
                ×
              </button>
            </div>

            <div style={{ padding: '14px 16px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <img src="/360safe/softmgr/ico_update.png" alt="" style={{ width: 32, height: 32 }} />
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#111' }}>您的软件管家已更新！</div>
                  <div style={{ fontSize: 11, color: '#6b7e91', marginTop: 3 }}>
                    发布日期: 2010-08-17 &nbsp;&nbsp;&nbsp; 版本: 2.7.0.1011
                  </div>
                </div>
              </div>

              <div style={{ background: '#ffffff', border: '1px solid #c5d9eb', borderRadius: 2, padding: '10px 12px', lineHeight: 1.95 }}>
                <div style={{ fontWeight: 700, color: '#222', marginBottom: 2 }}>本次更新的主要内容:</div>
                <div style={{ color: '#2c8a14' }}>• 新增：一键装机，一键搞定多款常用软件安装！</div>
                <div style={{ color: '#333' }}>• 改进：优化了一键装机安装流程，安装更顺畅</div>
                <div style={{ color: '#333' }}>• 改进：软件管家桌面快捷方式增加软件升级数字提示</div>
                <div style={{ color: '#333' }}>• 改进：优化了软件卸载列表的稳定性</div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                <span style={{ color: '#1b6fc2', fontSize: 11, textDecoration: 'underline', cursor: 'var(--w7-cur-pointer)' }}>
                  以前版本更新内容&gt;&gt;
                </span>
                <button
                  type="button"
                  className="s360-win-btn"
                  style={{ minWidth: 74, height: 24 }}
                  onClick={() => setShowWhatsNew(false)}
                >
                  我知道了
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
