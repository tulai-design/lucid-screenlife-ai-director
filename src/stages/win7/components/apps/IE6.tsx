import React, { useState } from 'react';
import { RiHome4Line, RiLock2Fill, RiPrinterLine, RiRssFill, RiZoomInLine } from '@remixicon/react';
import { IE6Icon } from '../icons/XpIcons';
import { QQAvatar } from '../icons/QQIcons';

interface IE6Props {
  initialUrl?: string;
}

type SiteKey = 'hao123' | 'baidu' | 'qq' | 'qzone' | 'bing';

interface BrowserTab {
  id: string;
  url: string;
  site: SiteKey;
  title: string;
  history: string[];
  histIdx: number;
}

function resolveSite(raw: string): { site: SiteKey; title: string; normalizedUrl: string } {
  const s = raw.trim().toLowerCase();
  if (s.includes('qzone')) return { site: 'qzone', title: '★冰封の记忆★ - QQ空间', normalizedUrl: 'http://88482010.qzone.qq.com/' };
  if (s.includes('qq.com')) return { site: 'qq', title: '腾讯首页 - QQ.COM', normalizedUrl: 'http://www.qq.com/' };
  if (s.includes('baidu')) return { site: 'baidu', title: '百度一下，你就知道', normalizedUrl: 'http://www.baidu.com/' };
  if (s.includes('bing')) return { site: 'bing', title: 'Bing 必应搜索', normalizedUrl: 'http://www.bing.com/' };
  return { site: 'hao123', title: 'hao123 网址之家', normalizedUrl: 'http://www.hao123.com/' };
}

export const IE6: React.FC<IE6Props> = ({ initialUrl = 'http://www.hao123.com/' }) => {
  const initInfo = resolveSite(initialUrl);
  const [tabs, setTabs] = useState<BrowserTab[]>([
    {
      id: 'tab-1',
      url: initInfo.normalizedUrl,
      site: initInfo.site,
      title: initInfo.title,
      history: [initInfo.normalizedUrl],
      histIdx: 0,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [addrInput, setAddrInput] = useState(initInfo.normalizedUrl);
  const [bingInput, setBingInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(100);

  const [guestbook, setGuestbook] = useState<Array<{ author: string; text: string; time: string }>>([
    { author: '︶ㄣ柠檬草的味道', text: '沙发！！我来踩空间啦~ 你的皮肤好炫酷呀，记得回踩哦❤', time: '2010-08-08 13:12' },
    { author: '☆葬爱★冷少☆', text: '峩莱濄，峩踩濄，峩留丅峩啲足迹...兄弟空间人气越来越高了！', time: '2010-08-08 12:48' },
    { author: '网吧五连坐', text: '晚上8点 CF 沙漠灰 / DNF 不见不散！', time: '2010-08-08 11:30' },
  ]);
  const [newGuestMsg, setNewGuestMsg] = useState('');
  const [qzoneVisits, setQzoneVisits] = useState(12888);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const navigateActiveTab = (rawUrl: string) => {
    const info = resolveSite(rawUrl);
    setAddrInput(info.normalizedUrl);
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTab.id) return t;
        const nextHist = t.history.slice(0, t.histIdx + 1);
        nextHist.push(info.normalizedUrl);
        return {
          ...t,
          url: info.normalizedUrl,
          site: info.site,
          title: info.title,
          history: nextHist,
          histIdx: nextHist.length - 1,
        };
      })
    );
  };

  const goBack = () => {
    if (activeTab.histIdx <= 0) return;
    const prevUrl = activeTab.history[activeTab.histIdx - 1];
    const info = resolveSite(prevUrl);
    setAddrInput(prevUrl);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, url: prevUrl, site: info.site, title: info.title, histIdx: t.histIdx - 1 }
          : t
      )
    );
  };

  const goForward = () => {
    if (activeTab.histIdx >= activeTab.history.length - 1) return;
    const nextUrl = activeTab.history[activeTab.histIdx + 1];
    const info = resolveSite(nextUrl);
    setAddrInput(nextUrl);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, url: nextUrl, site: info.site, title: info.title, histIdx: t.histIdx + 1 }
          : t
      )
    );
  };

  const addNewTab = () => {
    const id = `tab-${Date.now()}`;
    const newTab: BrowserTab = {
      id,
      url: 'http://www.hao123.com/',
      site: 'hao123',
      title: '新选项卡 - hao123',
      history: ['http://www.hao123.com/'],
      histIdx: 0,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
    setAddrInput(newTab.url);
  };

  const closeTab = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (activeTabId === id) {
      const target = next[next.length - 1];
      setActiveTabId(target.id);
      setAddrInput(target.url);
    }
  };

  const switchTab = (tab: BrowserTab) => {
    setActiveTabId(tab.id);
    setAddrInput(tab.url);
  };

  const handleBingSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bingInput.trim()) return;
    setSearchQuery(bingInput.trim());
    navigateActiveTab('http://www.bing.com/');
  };

  const handleAddGuestbook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGuestMsg.trim()) return;
    setGuestbook((prev) => [
      { author: '★冰封の记忆★ (主人)', text: newGuestMsg.trim(), time: '2010-08-08 刚刚' },
      ...prev,
    ]);
    setNewGuestMsg('');
    setQzoneVisits((v) => v + 1);
  };

  return (
    <div className="ie8-root">
      {/* ==================== Row 1: IE8 Aero Glass Navigation + Address + Bing Search Bar ==================== */}
      <div className="ie8-nav-bar">
        {/* Back / Forward Aero Blue Orbs */}
        <div className="ie8-back-fwd-group">
          <button
            type="button"
            className="ie8-orb-btn"
            disabled={activeTab.histIdx <= 0}
            title="后退"
            onClick={goBack}
          >
            <svg width="13" height="13" viewBox="0 0 14 14">
              <path d="M11 7 H3.5 M6.8 3.5 L3.2 7 L6.8 10.5" fill="none" stroke="#FFF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="ie8-orb-btn"
            disabled={activeTab.histIdx >= activeTab.history.length - 1}
            title="前进"
            onClick={goForward}
          >
            <svg width="13" height="13" viewBox="0 0 14 14">
              <path d="M3 7 H10.5 M7.2 3.5 L10.8 7 L7.2 10.5" fill="none" stroke="#FFF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <span style={{ fontSize: 9, color: '#274B73', marginLeft: 1 }}>▾</span>
        </div>

        {/* IE8 White Address Bar + Attached Compatibility / Refresh / Stop Buttons */}
        <form
          className="ie8-addr-group"
          onSubmit={(e) => {
            e.preventDefault();
            navigateActiveTab(addrInput);
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 5 }}>
            <IE6Icon size={14} />
          </div>
          <input
            className="ie8-addr-input"
            value={addrInput}
            onChange={(e) => setAddrInput(e.target.value)}
          />
          <button type="button" className="ie8-addr-btn" style={{ width: 15, borderLeft: 'none', background: 'transparent', fontSize: 9, color: '#444' }} title="最近访问的地址">
            ▾
          </button>
          <button type="button" className="ie8-addr-btn" title="兼容性视图" onClick={() => navigateActiveTab(addrInput)}>
            <svg width="13" height="13" viewBox="0 0 14 14">
              <path d="M2.5 1.5 H9 L11.5 4 V6.2 L8.5 7.2 L11.5 8.4 V12.5 H2.5 Z" fill="#EDF4FC" stroke="#4D759E" strokeWidth="1" />
              <line x1="4" y1="6.5" x2="10" y2="6.5" stroke="#2D7DD2" strokeWidth="1" />
            </svg>
          </button>
          <button type="button" className="ie8-addr-btn" title="刷新 (F5)" onClick={() => navigateActiveTab(activeTab.url)}>
            <svg width="13" height="13" viewBox="0 0 14 14">
              <path d="M10.8 5.2 A4.2 4.2 0 1 0 11 8.5" fill="none" stroke="#2179CC" strokeWidth="1.7" strokeLinecap="round" />
              <polygon points="11.5,2.2 12,6 8.5,5.3" fill="#2179CC" />
            </svg>
          </button>
          <button type="button" className="ie8-addr-btn" title="停止 (Esc)">
            <svg width="11" height="11" viewBox="0 0 12 12">
              <path d="M2.5 2.5 L9.5 9.5 M9.5 2.5 L2.5 9.5" stroke="#C93326" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </form>

        {/* Iconic IE8 Bing Search Box */}
        <form className="ie8-search-box" onSubmit={handleBingSearch}>
          <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 4 }}>
            <span
              style={{
                width: 15,
                height: 15,
                borderRadius: 2,
                background: 'linear-gradient(135deg, #FFB833, #E67E00)',
                color: '#FFF',
                fontWeight: 900,
                fontSize: 11,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'Georgia, serif',
              }}
            >
              b
            </span>
          </div>
          <input
            className="ie8-search-input"
            placeholder="Bing"
            value={bingInput}
            onChange={(e) => setBingInput(e.target.value)}
          />
          <button type="submit" style={{ width: 20, border: 'none', background: 'transparent', cursor: 'var(--w7-cur-pointer)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }} title="搜索">
            <svg width="12" height="12" viewBox="0 0 14 14">
              <circle cx="6" cy="6" r="4" fill="none" stroke="#2B72B8" strokeWidth="1.6" />
              <line x1="9" y1="9" x2="12.5" y2="12.5" stroke="#2B72B8" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" className="ie8-search-drop" title="选择搜索提供程序">
            ▾
          </button>
        </form>
      </div>

      {/* ==================== Row 2: IE8 Favorites Bar (收藏夹栏) ==================== */}
      <div className="ie8-fav-bar">
        <button type="button" className="ie8-fav-item" style={{ fontWeight: 600 }} onClick={() => navigateActiveTab('http://www.hao123.com/')}>
          <span style={{ color: '#F0B400', fontSize: 13 }}>★</span>
          <span>收藏夹</span>
        </button>
        <div style={{ width: 1, height: 15, background: '#BCCCE0', margin: '0 2px' }} />
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://www.hao123.com/')}>
          <IE6Icon size={13} />
          <span>hao123 网址之家</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://www.baidu.com/')}>
          <span style={{ color: '#1F4FD8', fontWeight: 900, fontSize: 11 }}>百</span>
          <span>百度一下</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://www.qq.com/')}>
          <img src="/qq2010/status/qq/imonline.png" alt="" style={{ width: 13, height: 13 }} />
          <span>腾讯网</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://qzone.qq.com/')}>
          <img src="/qq2010/ui/plugins/qzone.png" alt="" style={{ width: 13, height: 13 }} />
          <span>QQ空间</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://www.bing.com/')}>
          <IE6Icon size={13} />
          <span>推荐网站 ▾</span>
        </button>
      </div>

      {/* ==================== Row 3: IE8 Multi-Tab Strip + Command Bar ==================== */}
      <div className="ie8-tab-command-bar">
        <div className="ie8-tabs-strip">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                className={`ie8-tab ${isActive ? 'active' : ''}`}
                onClick={() => switchTab(tab)}
              >
                <IE6Icon size={13} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                  {tab.title}
                </span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    className="ie8-tab-close"
                    title="关闭选项卡"
                    onClick={(e) => closeTab(e, tab.id)}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="ie8-new-tab-btn" title="新建选项卡 (Ctrl+T)" onClick={addNewTab}>
            +
          </button>
        </div>

        {/* IE8 Right Command Bar */}
        <div className="ie8-cmd-strip">
          <button type="button" className="ie8-cmd-btn" title="主页" onClick={() => navigateActiveTab('http://www.hao123.com/')}>
            <RiHome4Line size={14} color="#2865A8" /><span style={{ fontSize: 8 }}>▾</span>
          </button>
          <button type="button" className="ie8-cmd-btn" title="源">
            <RiRssFill size={13} color="#E87A14" /><span style={{ fontSize: 8 }}>▾</span>
          </button>
          <button type="button" className="ie8-cmd-btn" title="打印" onClick={() => window.print()}>
            <RiPrinterLine size={14} color="#3B536D" /><span style={{ fontSize: 8 }}>▾</span>
          </button>
          <button type="button" className="ie8-cmd-btn">页面 ▾</button>
          <button type="button" className="ie8-cmd-btn">安全 ▾</button>
          <button type="button" className="ie8-cmd-btn">工具 ▾</button>
          <button type="button" className="ie8-cmd-btn" title="帮助">
            <span style={{ width: 14, height: 14, borderRadius: '50%', background: '#2C7BE5', color: '#FFF', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>?</span>
          </button>
        </div>
      </div>

      {/* ==================== Viewport ==================== */}
      <div style={{ flex: 1, overflowY: 'auto', background: '#FFFFFF', userSelect: 'text', zoom: `${zoom}%` }}>
        {activeTab.site === 'hao123' && (
          <div style={{ padding: 14, maxWidth: 740, margin: '0 auto', fontFamily: 'SimSun, serif' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '2px solid #339933', paddingBottom: 8, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 28, fontWeight: 900, color: '#008000', fontFamily: 'Arial' }}>hao123</span>
                <span style={{ fontSize: 12, color: '#555' }}>网址之家 — 2010年8月8日 庚寅年六月廿八</span>
              </div>
              <span style={{ fontSize: 12, color: '#0066CC', fontWeight: 700 }}>🌐 2010 上海世博会专题</span>
            </div>

            <div style={{ background: '#EFF8ED', border: '1px solid #B5DCB0', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <span style={{ color: '#0033CC', fontWeight: 900, fontSize: 15 }}>百度</span>
              <input
                className="xp-input"
                style={{ flex: 1, height: 24 }}
                placeholder="输入搜索词，如：周杰伦烟花易冷、QQ2010皮肤、QQ农场攻略..."
                data-director-id="ie.search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button data-director-id="ie.search.submit" className="xp-btn" onClick={() => navigateActiveTab('http://www.baidu.com/')}>
                百度搜索
              </button>
            </div>

            <div style={{ border: '1px solid #B5DCB0' }}>
              <div style={{ background: '#E5F5E1', padding: '4px 10px', fontWeight: 700, color: '#006600', borderBottom: '1px solid #B5DCB0' }}>
                名站导航 (2010经典)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, padding: 12, textAlign: 'center' }}>
                {[
                  { name: '百 度', url: 'http://www.baidu.com/', color: '#0000CC' },
                  { name: '腾 讯 QQ', url: 'http://www.qq.com/', color: '#0066CC' },
                  { name: 'QQ 空间', url: 'http://qzone.qq.com/', color: '#D48000' },
                  { name: '必 应 Bing', url: 'http://www.bing.com/', color: '#E07A00' },
                  { name: '新 浪 网', url: 'http://www.qq.com/', color: '#CC0000' },
                  { name: '人 人 网', url: 'http://qzone.qq.com/', color: '#0055AA' },
                  { name: '淘 宝 网', url: 'http://www.hao123.com/', color: '#FF5500' },
                  { name: '4399小游戏', url: 'http://www.hao123.com/', color: '#008000' },
                ].map((item) => (
                  <a
                    key={item.name}
                    href="#nav"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateActiveTab(item.url);
                    }}
                    style={{ color: item.color, fontSize: 13, fontWeight: 700, textDecoration: 'none' }}
                  >
                    {item.name}
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}

        {(activeTab.site === 'baidu' || activeTab.site === 'bing') && (
          <div style={{ padding: '40px 20px', textAlign: 'center', fontFamily: 'SimSun' }}>
            <div style={{ fontSize: 40, fontWeight: 900, letterSpacing: 1, marginBottom: 16 }}>
              {activeTab.site === 'bing' ? (
                <>
                  <span style={{ color: '#005596' }}>bing</span>
                  <span style={{ fontSize: 24, color: '#F29500', marginLeft: 8 }}>必应</span>
                </>
              ) : (
                <>
                  <span style={{ color: '#2222DD' }}>Ba</span>
                  <span style={{ color: '#DE0000' }}>i</span>
                  <span style={{ color: '#2222DD' }}>du</span>
                  <span style={{ fontSize: 28, color: '#2222DD', marginLeft: 6 }}>百度</span>
                </>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, maxWidth: 460, margin: '0 auto' }}>
              <input
                className="xp-input"
                style={{ flex: 1, height: 26, fontSize: 13 }}
                data-director-id="ie.search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Windows 7 旗舰版 / QQ 2010 下载"
              />
              <button className="xp-btn" style={{ height: 26 }}>
                {activeTab.site === 'bing' ? '必应搜索' : '百度一下'}
              </button>
            </div>
            {searchQuery && (
              <div style={{ maxWidth: 540, margin: '22px auto 0', textAlign: 'left', borderTop: '1px solid #DDD', paddingTop: 12 }}>
                <div style={{ color: '#0000CC', fontSize: 14, textDecoration: 'underline', marginBottom: 4 }}>
                  {searchQuery} - 2010年互联网经典归档
                </div>
                <div style={{ fontSize: 12, color: '#333', lineHeight: 1.6 }}>
                  为您找到关于 “<b>{searchQuery}</b>” 的相关结果。您当前正在 Windows 7 旗舰版下的 Windows Internet Explorer 8 中浏览！
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab.site === 'qq' && (
          <div style={{ padding: 14, maxWidth: 740, margin: '0 auto', fontFamily: 'SimSun' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '3px solid #2A7BD4', paddingBottom: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 22, fontWeight: 900, color: '#1462B8' }}>
                腾讯网 <span style={{ fontSize: 13, fontWeight: 400, color: '#555' }}>QQ.COM (2010)</span>
              </div>
              <button className="qq-btn primary" onClick={() => navigateActiveTab('http://qzone.qq.com/')}>
                进入我的 QQ空间 &gt;
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div style={{ border: '1px solid #C6DDF5', padding: 10, background: '#F7FBFF' }}>
                <div style={{ fontWeight: 700, color: '#0066CC', fontSize: 14, marginBottom: 8 }}>
                  🌐 2010上海世博会特别报道
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9, fontSize: 12, color: '#114488' }}>
                  <li>城市，让生活更美好！上海世博会中国馆游览攻略</li>
                  <li>腾讯 QQ 2010 正式版发布：在线人数突破 1 亿大关！</li>
                  <li>QQ 2010 全新 8 套高清官方换肤免费体验</li>
                  <li>Windows 7 旗舰版 + IE 8 成为装机新标配</li>
                </ul>
              </div>
              <div style={{ border: '1px solid #C6DDF5', padding: 10 }}>
                <div style={{ fontWeight: 700, color: '#1462B8', fontSize: 14, marginBottom: 8 }}>
                  🎮 2010 热门游戏与娱乐
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9, fontSize: 12, color: '#333' }}>
                  <li>QQ农场/QQ牧场全民偷菜热潮：今晚定好闹钟收菜！</li>
                  <li>穿越火线 (CF) 运输船/沙漠灰：三亿鼠标的枪战梦想</li>
                  <li>地下城与勇士 (DNF) 暑期版本：勇闯悲鸣洞穴</li>
                  <li>周杰伦《跨时代》& 许嵩《素颜》霸榜 QQ音乐</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {activeTab.site === 'qzone' && (
          <div style={{ background: 'linear-gradient(180deg, #1B162C 0%, #2D2246 220px, #120E1E 100%)', minHeight: '100%', padding: 16, color: '#E8E0FF' }}>
            <div style={{ maxWidth: 680, margin: '0 auto' }}>
              <div style={{ background: 'linear-gradient(135deg, #35235E 0%, #1F1538 100%)', border: '1px solid #6E52A8', borderRadius: 4, padding: 16, marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: '#FF9AE0', textShadow: '0 0 8px rgba(255,120,210,0.6)' }}>
                      ★冰封の记忆★ 的 Q-Zone
                    </div>
                    <div style={{ fontSize: 12, color: '#C2B3E6', marginTop: 4 }}>
                      http://88482010.qzone.qq.com — 如果爱，请深爱；如果不爱，请离开...
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 11, color: '#FFD866' }}>
                    <div>空间人气: <b>{qzoneVisits.toLocaleString()}</b></div>
                    <div style={{ marginTop: 3 }}>🎵 正在播放: 许嵩 - 素颜</div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ width: 170, background: 'rgba(255,255,255,0.06)', border: '1px solid #533D82', padding: 10, borderRadius: 4 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <div style={{ border: '2px solid #FF9AE0', borderRadius: 4, overflow: 'hidden' }}>
                      <QQAvatar avatarId={1} size={64} />
                    </div>
                    <div style={{ fontWeight: 700, color: '#FFF' }}>★冰封の记忆★</div>
                    <div style={{ fontSize: 11, color: '#FFD866' }}>黄钻贵族 Lv.3</div>
                    <button className="qq-btn" style={{ width: '100%', marginTop: 4 }} onClick={() => setQzoneVisits((v) => v + 1)}>
                      👣 踩一下空间 (+1)
                    </button>
                  </div>
                </div>

                <div style={{ flex: 1, background: 'rgba(255,255,255,0.06)', border: '1px solid #533D82', padding: 12, borderRadius: 4 }}>
                  <div style={{ fontWeight: 700, color: '#FFD866', marginBottom: 8 }}>✍ 主人寄语 & 好友留言板</div>
                  <form onSubmit={handleAddGuestbook} style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                    <input className="xp-input" style={{ flex: 1 }} placeholder="留个言踩一踩，互踩必回哦~" value={newGuestMsg} onChange={(e) => setNewGuestMsg(e.target.value)} />
                    <button type="submit" className="qq-btn primary">发表留言</button>
                  </form>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {guestbook.map((item, idx) => (
                      <div key={idx} style={{ background: 'rgba(0,0,0,0.28)', border: '1px solid #44316E', padding: 8, borderRadius: 3 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#9FD3FF', marginBottom: 4 }}>
                          <b>{item.author}</b>
                          <span style={{ color: '#998BB8' }}>{item.time}</span>
                        </div>
                        <div style={{ fontSize: 12, color: '#F2EEFF' }}>{item.text}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ==================== Bottom IE8 Status Bar (matching screenshot 1:1!) ==================== */}
      <div className="ie8-statusbar">
        <div style={{ flex: 1, paddingLeft: 8, color: '#333', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          完毕
        </div>
        <div className="ie8-status-cell" style={{ minWidth: 182 }}>
          <svg width="14" height="14" viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="6.5" fill="#2A8EE0" stroke="#18528C" strokeWidth="0.9" />
            <path d="M4.5 6 Q8 4 11.5 7 Q9 11 5.5 10 Z" fill="#52C95A" />
          </svg>
          <span>Internet | 保护模式: 启用</span>
        </div>
        <div className="ie8-status-cell" style={{ padding: '0 6px' }} title="隐私与安全">
          <RiLock2Fill size={12} color="#B88714" />
          <span style={{ fontSize: 8 }}>▾</span>
        </div>
        <div
          className="ie8-status-cell"
          style={{ cursor: 'var(--w7-cur-pointer)' }}
          title="点击切换页面缩放比例"
          onClick={() => setZoom((z) => (z === 100 ? 125 : z === 125 ? 75 : 100))}
        >
          <RiZoomInLine size={13} color="#2A65A3" />
          <span>{zoom}% ▾</span>
        </div>
      </div>
    </div>
  );
};
