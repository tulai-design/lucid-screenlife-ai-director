import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RiHome4Line, RiLock2Fill, RiPrinterLine, RiRssFill, RiZoomInLine } from '@remixicon/react';
import { IE6Icon } from '../icons/XpIcons';
import type { DirectorIePage } from '../../director/types';
import { BaiduSite } from './web2010/BaiduSite';
import { Hao123Site } from './web2010/Hao123Site';
import { TiebaSite } from './web2010/TiebaSite';
import { DiscuzSite } from './web2010/DiscuzSite';
import { AIslandSite } from './web2010/AIslandSite';
import { QZoneSite } from './web2010/QZoneSite';
import { QQPortalSite } from './web2010/QQPortalSite';
import { SohuNewsSite } from './web2010/SohuNewsSite';

export interface IeTabCommand {
  nonce: number;
  action: 'open' | 'switch' | 'close' | 'navigate';
  tabId?: string;
  pageId?: string;
  query?: string;
}

interface IE6Props {
  initialUrl?: string;
  initialPageId?: string;
  initialTabId?: string;
  customPages?: Record<string, DirectorIePage>;
  tabCommand?: IeTabCommand | null;
  onTitleChange?: (title: string) => void;
}

type BuiltinSiteKey = 'hao123' | 'baidu' | 'tieba' | 'discuz' | 'aisland' | 'qq' | 'qzone' | 'sohu' | 'bing';
type SiteKey = BuiltinSiteKey | 'custom';

interface HistoryEntry {
  url: string;
  site: SiteKey;
  customPageId?: string;
  title: string;
}

interface BrowserTab {
  id: string;
  url: string;
  site: SiteKey;
  customPageId?: string;
  title: string;
  history: HistoryEntry[];
  histIdx: number;
}

function resolveBuiltinSite(raw: string): { site: BuiltinSiteKey; title: string; normalizedUrl: string } {
  const s = raw.trim().toLowerCase();
  if (s === 'qzone' || s.includes('qzone')) return { site: 'qzone', title: '★冰封の记忆★ - QQ空间', normalizedUrl: 'http://88482010.qzone.qq.com/' };
  if (s === 'tieba' || s.includes('tieba')) return { site: 'tieba', title: '百度贴吧——全球最大的中文社区', normalizedUrl: 'http://tieba.baidu.com/' };
  if (s === 'discuz' || s === 'bbs' || s.includes('discuz')) return { site: 'discuz', title: '星火游戏社区 - Powered by Discuz! X1.5', normalizedUrl: 'http://bbs.discuz.net/' };
  if (s === 'aisland' || s === 'a岛' || s.includes('kukuku') || s.includes('nimingban') || s.includes('4chan')) {
    return { site: 'aisland', title: 'A岛匿名版 - kukuku.cc', normalizedUrl: 'http://h.kukuku.cc/' };
  }
  if (s === 'sohu' || s.includes('sohu')) return { site: 'sohu', title: '搜狐新闻 - 新闻中心', normalizedUrl: 'http://news.sohu.com/' };
  if (s === 'qq' || s.includes('qq.com')) return { site: 'qq', title: '腾讯首页 - QQ.COM', normalizedUrl: 'http://www.qq.com/' };
  if (s === 'baidu' || s.includes('baidu')) return { site: 'baidu', title: '百度一下，你就知道', normalizedUrl: 'http://www.baidu.com/' };
  if (s === 'bing' || s.includes('bing')) return { site: 'bing', title: 'Bing 必应搜索', normalizedUrl: 'http://www.bing.com/' };
  return { site: 'hao123', title: 'hao123－－我的上网主页', normalizedUrl: 'http://www.hao123.com/' };
}

function resolvePageEntry(
  rawOrPageId: string,
  customPages?: Record<string, DirectorIePage>,
): HistoryEntry {
  const trimmed = rawOrPageId.trim();
  const custom = customPages?.[trimmed]
    ?? Object.values(customPages || {}).find((p) => p.address && p.address.trim().toLowerCase() === trimmed.toLowerCase());
  if (custom) {
    return {
      url: custom.address || `http://lucid.local/${custom.id}`,
      site: 'custom',
      customPageId: custom.id,
      title: custom.title,
    };
  }
  const info = resolveBuiltinSite(trimmed);
  return { url: info.normalizedUrl, site: info.site, title: info.title };
}

export const IE6: React.FC<IE6Props> = ({
  initialUrl = 'http://www.hao123.com/',
  initialPageId,
  initialTabId,
  customPages,
  tabCommand,
  onTitleChange,
}) => {
  const initEntry = resolvePageEntry(initialPageId || initialUrl, customPages);
  const firstTabId = initialTabId?.trim() || 'tab-1';
  const [tabs, setTabs] = useState<BrowserTab[]>([
    {
      id: firstTabId,
      ...initEntry,
      history: [initEntry],
      histIdx: 0,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState(firstTabId);
  const [addrInput, setAddrInput] = useState(initEntry.url);
  const [bingInput, setBingInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(100);
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollMapRef = useRef<Record<string, number>>({});
  const lastCmdNonceRef = useRef<number>(0);


  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const saveCurrentScroll = () => {
    if (viewportRef.current && activeTab) {
      scrollMapRef.current[activeTab.id] = viewportRef.current.scrollTop;
    }
  };

  useLayoutEffect(() => {
    if (!viewportRef.current || !activeTab) return;
    viewportRef.current.scrollTop = scrollMapRef.current[activeTab.id] ?? 0;
  }, [activeTab?.id]);

  useEffect(() => {
    if (activeTab?.title) onTitleChange?.(activeTab.title);
  }, [activeTab?.title, onTitleChange]);

  const navigateTab = (targetTabId: string, rawUrlOrPageId: string) => {
    const entry = resolvePageEntry(rawUrlOrPageId, customPages);
    if (targetTabId === activeTab?.id) setAddrInput(entry.url);
    scrollMapRef.current[targetTabId] = 0;
    if (targetTabId === activeTab?.id && viewportRef.current) viewportRef.current.scrollTop = 0;
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== targetTabId) return t;
        const nextHist = t.history.slice(0, t.histIdx + 1);
        nextHist.push(entry);
        return {
          ...t,
          ...entry,
          history: nextHist,
          histIdx: nextHist.length - 1,
        };
      })
    );
  };

  const navigateActiveTab = (rawUrl: string) => {
    if (!activeTab) return;
    navigateTab(activeTab.id, rawUrl);
  };

  const goBack = () => {
    if (!activeTab || activeTab.histIdx <= 0) return;
    const prevEntry = activeTab.history[activeTab.histIdx - 1];
    setAddrInput(prevEntry.url);
    scrollMapRef.current[activeTab.id] = 0;
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, ...prevEntry, histIdx: t.histIdx - 1 }
          : t
      )
    );
  };

  const goForward = () => {
    if (!activeTab || activeTab.histIdx >= activeTab.history.length - 1) return;
    const nextEntry = activeTab.history[activeTab.histIdx + 1];
    setAddrInput(nextEntry.url);
    scrollMapRef.current[activeTab.id] = 0;
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, ...nextEntry, histIdx: t.histIdx + 1 }
          : t
      )
    );
  };

  const openTab = (tabId?: string, pageId?: string, query?: string) => {
    saveCurrentScroll();
    const id = tabId?.trim() || `tab-${Date.now()}`;
    const entry = resolvePageEntry(pageId || 'hao123', customPages);
    if (query !== undefined) setSearchQuery(query);
    setTabs((prev) => {
      const existing = prev.find((t) => t.id === id);
      if (existing) {
        if (!pageId) return prev;
        const nextHist = existing.history.slice(0, existing.histIdx + 1);
        nextHist.push(entry);
        return prev.map((t) => (t.id === id ? { ...t, ...entry, history: nextHist, histIdx: nextHist.length - 1 } : t));
      }
      const newTab: BrowserTab = {
        id,
        ...entry,
        title: pageId ? entry.title : '新选项卡 - hao123',
        history: [entry],
        histIdx: 0,
      };
      return [...prev, newTab];
    });
    if (pageId) scrollMapRef.current[id] = 0;
    setActiveTabId(id);
    setAddrInput(entry.url);
  };

  const addNewTab = () => openTab();

  const closeTabById = (id: string) => {
    saveCurrentScroll();
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((t) => t.id !== id);
      if (next.length === prev.length) return prev;
      if (activeTabId === id) {
        const target = next[next.length - 1];
        setActiveTabId(target.id);
        setAddrInput(target.url);
      }
      return next;
    });
  };

  const closeTab = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    closeTabById(id);
  };

  const switchTab = (tab: BrowserTab) => {
    if (tab.id === activeTabId) return;
    saveCurrentScroll();
    setActiveTabId(tab.id);
    setAddrInput(tab.url);
  };

  useEffect(() => {
    if (!tabCommand || tabCommand.nonce === lastCmdNonceRef.current) return;
    lastCmdNonceRef.current = tabCommand.nonce;
    if (tabCommand.action === 'open') {
      openTab(tabCommand.tabId, tabCommand.pageId, tabCommand.query);
    } else if (tabCommand.action === 'switch' && tabCommand.tabId) {
      const target = tabs.find((t) => t.id === tabCommand.tabId);
      if (target) switchTab(target);
    } else if (tabCommand.action === 'close' && tabCommand.tabId) {
      closeTabById(tabCommand.tabId);
    } else if (tabCommand.action === 'navigate' && tabCommand.pageId) {
      const targetId = tabCommand.tabId || activeTab?.id;
      if (tabCommand.query !== undefined) setSearchQuery(tabCommand.query);
      if (targetId) {
        if (targetId !== activeTabId) {
          saveCurrentScroll();
          setActiveTabId(targetId);
        }
        navigateTab(targetId, tabCommand.pageId);
      }
    }
  }, [tabCommand, tabs, activeTabId, customPages]);

  const handleBingSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bingInput.trim()) return;
    setSearchQuery(bingInput.trim());
    navigateActiveTab('http://www.bing.com/');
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
            data-director-id="ie.back"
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
            data-director-id="ie.forward"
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
            data-director-id="ie.address"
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
          <img src="/web2010/hao123.ico" alt="" style={{ width: 13, height: 13 }} />
          <span>hao123</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://www.baidu.com/')}>
          <img src="/web2010/baidu.ico" alt="" style={{ width: 13, height: 13 }} />
          <span>百度一下</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://tieba.baidu.com/')}>
          <span style={{ color: '#2B5CB8', fontWeight: 900, fontSize: 11 }}>贴</span>
          <span>百度贴吧</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://bbs.discuz.net/')}>
          <span style={{ color: '#246BB8', fontWeight: 900, fontSize: 11 }}>D</span>
          <span>Discuz! 论坛</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://h.kukuku.cc/')}>
          <span style={{ color: '#800000', fontWeight: 900, fontSize: 11 }}>A</span>
          <span>A岛匿名版</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://www.qq.com/')}>
          <img src="/qq2010/status/qq/imonline.png" alt="" style={{ width: 13, height: 13 }} />
          <span>腾讯网</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://news.sohu.com/')}>
          <span style={{ background: '#F7C600', color: '#111', fontWeight: 900, fontSize: 10, padding: '0 2px', border: '1px solid #111' }}>搜</span>
          <span>搜狐新闻</span>
        </button>
        <button type="button" className="ie8-fav-item" onClick={() => navigateActiveTab('http://qzone.qq.com/')}>
          <img src="/qq2010/ui/plugins/qzone.png" alt="" style={{ width: 13, height: 13 }} />
          <span>QQ空间</span>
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
                data-director-id="ie.tab"
                data-director-subid={`ie.tab:${tab.id}`}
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
                    data-director-id="ie.tab.close"
                    data-director-subid={`ie.tab.close:${tab.id}`}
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
          <button type="button" data-director-id="ie.new-tab" className="ie8-new-tab-btn" title="新建选项卡 (Ctrl+T)" onClick={addNewTab}>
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
      <div
        ref={viewportRef}
        data-director-id="ie.viewport"
        onScroll={(e) => {
          if (activeTab) scrollMapRef.current[activeTab.id] = e.currentTarget.scrollTop;
        }}
        style={{ flex: 1, overflowY: 'auto', background: '#FFFFFF', userSelect: 'text', zoom: `${zoom}%` }}
      >
        {activeTab.site === 'custom' && (() => {
          const page = activeTab.customPageId ? customPages?.[activeTab.customPageId] : undefined;
          if (!page) {
            return (
              <div style={{ padding: 28, fontFamily: 'SimSun, serif', color: '#444' }}>
                <h3 style={{ margin: '0 0 8px', color: '#1F4F8B' }}>无法显示该模拟网页</h3>
                <p style={{ margin: 0, fontSize: 12 }}>未找到页面：{activeTab.customPageId || activeTab.url}</p>
              </div>
            );
          }
          const theme = page.theme || 'article';
          const isQzone = theme === 'qzone';
          const isForum = theme === 'forum';
          const isNews = theme === 'news';
          const isSearch = theme === 'search';
          const headerBg = isQzone
            ? 'linear-gradient(135deg, #35235E 0%, #1F1538 100%)'
            : isForum
              ? 'linear-gradient(180deg, #E8F2FC 0%, #D4E6F8 100%)'
              : isNews
                ? 'linear-gradient(180deg, #B81D18 0%, #931511 100%)'
                : isSearch
                  ? '#F4F7FC'
                  : '#F7F9FC';
          const headerColor = isQzone || isNews ? '#FFFFFF' : '#1E3F73';
          return (
            <div
              style={{
                minHeight: '100%',
                background: isQzone ? 'linear-gradient(180deg, #1B162C 0%, #261C3D 220px, #120E1E 100%)' : '#FFFFFF',
                color: isQzone ? '#EDE6FF' : '#222222',
                fontFamily: 'SimSun, "Microsoft YaHei", sans-serif',
                padding: isQzone ? 16 : 0,
              }}
            >
              <div style={{ maxWidth: 740, margin: '0 auto', padding: isQzone ? 0 : '0 18px 28px' }}>
                <div
                  style={{
                    background: headerBg,
                    color: headerColor,
                    padding: isQzone ? '16px 18px' : '12px 16px',
                    borderBottom: isQzone ? '1px solid #6E52A8' : '2px solid #C5D8EC',
                    borderRadius: isQzone ? 4 : 0,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                    <div style={{ fontSize: isNews ? 19 : 17, fontWeight: 700 }}>
                      {page.siteName || page.title}
                    </div>
                    {page.address && (
                      <div style={{ fontSize: 11, opacity: 0.78 }}>{page.address}</div>
                    )}
                  </div>
                  {page.subtitle && (
                    <div style={{ fontSize: 12, marginTop: 4, opacity: 0.85 }}>{page.subtitle}</div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: isForum ? 10 : 12 }}>
                  {page.blocks.map((block, idx) => {
                    const kind = block.kind || 'paragraph';
                    const blockProps = block.id
                      ? { 'data-director-id': 'ie.block', 'data-director-subid': `ie.block:${block.id}` }
                      : {};
                    if (kind === 'heading') {
                      return (
                        <h2
                          key={block.id || idx}
                          {...blockProps}
                          style={{
                            margin: '6px 0 2px',
                            fontSize: 18,
                            lineHeight: 1.4,
                            color: isQzone ? '#FFACE6' : '#111111',
                            borderBottom: isQzone ? '1px solid rgba(255,255,255,0.12)' : '1px solid #E5E9F0',
                            paddingBottom: 6,
                          }}
                        >
                          {block.title || block.text}
                        </h2>
                      );
                    }
                    if (kind === 'post' || kind === 'comment') {
                      return (
                        <div
                          key={block.id || idx}
                          {...blockProps}
                          style={{
                            background: isQzone ? 'rgba(255,255,255,0.06)' : kind === 'post' ? '#FBFDFF' : '#F8F9FB',
                            border: isQzone ? '1px solid #4F3A7B' : '1px solid #D5E2F0',
                            borderRadius: 3,
                            padding: '10px 12px',
                          }}
                        >
                          {(block.author || block.time || block.title) && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, marginBottom: 6, color: isQzone ? '#9FD3FF' : '#2D64B3' }}>
                              <span style={{ fontWeight: 700 }}>{block.author || block.title}</span>
                              {block.time && <span style={{ fontSize: 11, color: isQzone ? '#9D8EC0' : '#888888' }}>{block.time}</span>}
                            </div>
                          )}
                          {block.title && block.author && (
                            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, color: isQzone ? '#FFFFFF' : '#111111' }}>{block.title}</div>
                          )}
                          {block.text && (
                            <div style={{ fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{block.text}</div>
                          )}
                          {block.imageUrl && (
                            <img src={block.imageUrl} alt="" style={{ maxWidth: '100%', maxHeight: 320, marginTop: 8, borderRadius: 2, display: 'block' }} />
                          )}
                          {block.linkLabel && block.linkPageId && (
                            <button
                              type="button"
                              onClick={() => navigateActiveTab(block.linkPageId!)}
                              style={{ marginTop: 8, padding: 0, border: 'none', background: 'transparent', color: isQzone ? '#FFD866' : '#0000CC', textDecoration: 'underline', fontSize: 12, cursor: 'var(--w7-cur-pointer)' }}
                            >
                              {block.linkLabel}
                            </button>
                          )}
                        </div>
                      );
                    }
                    if (kind === 'result') {
                      return (
                        <div key={block.id || idx} {...blockProps} style={{ padding: '4px 0 8px' }}>
                          <div
                            onClick={() => block.linkPageId && navigateActiveTab(block.linkPageId)}
                            style={{ fontSize: 15, color: '#0000CC', textDecoration: 'underline', cursor: block.linkPageId ? 'var(--w7-cur-pointer)' : 'default' }}
                          >
                            {block.title || block.linkLabel || '搜索结果'}
                          </div>
                          {block.text && <div style={{ fontSize: 12, color: '#333333', lineHeight: 1.6, marginTop: 3, whiteSpace: 'pre-wrap' }}>{block.text}</div>}
                          {(block.author || block.time) && (
                            <div style={{ fontSize: 11, color: '#008000', marginTop: 2 }}>
                              {[block.author, block.time].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    }
                    if (kind === 'quote') {
                      return (
                        <blockquote
                          key={block.id || idx}
                          {...blockProps}
                          style={{
                            margin: 0,
                            padding: '8px 12px',
                            borderLeft: isQzone ? '3px solid #FF9AE0' : '3px solid #4A85C5',
                            background: isQzone ? 'rgba(255,255,255,0.05)' : '#F2F6FB',
                            fontSize: 13,
                            lineHeight: 1.65,
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          {block.text}
                        </blockquote>
                      );
                    }
                    if (kind === 'image') {
                      return (
                        <div key={block.id || idx} {...blockProps} style={{ textAlign: 'center' }}>
                          {block.imageUrl && (
                            <img src={block.imageUrl} alt={block.title || ''} style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 2 }} />
                          )}
                          {(block.title || block.text) && (
                            <div style={{ fontSize: 12, color: isQzone ? '#C7B8E8' : '#666666', marginTop: 4 }}>{block.title || block.text}</div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={block.id || idx} {...blockProps} style={{ fontSize: 13, lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
                        {block.title && <div style={{ fontWeight: 700, marginBottom: 4 }}>{block.title}</div>}
                        {block.text}
                        {block.imageUrl && (
                          <img src={block.imageUrl} alt="" style={{ maxWidth: '100%', maxHeight: 320, marginTop: 8, display: 'block' }} />
                        )}
                        {block.linkLabel && block.linkPageId && (
                          <div style={{ marginTop: 6 }}>
                            <button
                              type="button"
                              onClick={() => navigateActiveTab(block.linkPageId!)}
                              style={{ padding: 0, border: 'none', background: 'transparent', color: isQzone ? '#FFD866' : '#0000CC', textDecoration: 'underline', fontSize: 12, cursor: 'var(--w7-cur-pointer)' }}
                            >
                              {block.linkLabel}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}
        {activeTab.site === 'hao123' && (
          <Hao123Site
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'baidu' && (
          <BaiduSite
            key={`${activeTab.id}-${searchQuery}`}
            initialQuery={searchQuery}
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'tieba' && (
          <TiebaSite
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'discuz' && (
          <DiscuzSite
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'aisland' && (
          <AIslandSite
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'bing' && (
          <div style={{ padding: '40px 20px', textAlign: 'center', fontFamily: 'SimSun' }}>
            <div style={{ fontSize: 40, fontWeight: 900, letterSpacing: 1, marginBottom: 16 }}>
              <span style={{ color: '#005596' }}>bing</span>
              <span style={{ fontSize: 24, color: '#F29500', marginLeft: 8 }}>必应</span>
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
              <button className="xp-btn" style={{ height: 26 }}>必应搜索</button>
            </div>
          </div>
        )}

        {activeTab.site === 'qq' && (
          <QQPortalSite
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'sohu' && (
          <SohuNewsSite
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
        )}

        {activeTab.site === 'qzone' && (
          <QZoneSite
            onNavigate={(target, q) => {
              if (q !== undefined) setSearchQuery(q);
              navigateActiveTab(target);
            }}
          />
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
