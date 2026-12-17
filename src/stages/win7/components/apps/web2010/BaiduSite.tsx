import React, { useMemo, useState } from 'react';
import type { Web2010SiteProps } from './types';

interface SearchResult {
  title: string;
  desc: string;
  url: string;
  date: string;
  target: string;
  keywords: string[];
}

const SEARCH_INDEX: SearchResult[] = [
  {
    title: '百度贴吧——全球最大的中文社区',
    desc: '百度贴吧是以兴趣主题聚合志同道合者的互动平台，同好网友聚集在这里交流话题、展示自我、结交朋友。热门贴吧：李毅吧、穿越火线吧、周杰伦吧、402宿舍吧、鬼故事吧。',
    url: 'tieba.baidu.com/',
    date: '2010-10-18',
    target: 'tieba',
    keywords: ['贴吧', 'tieba', '李毅', '穿越火线', '周杰伦', '402', '鬼故事', '论坛'],
  },
  {
    title: 'hao123－－我的上网主页_网址之家',
    desc: 'hao123网址之家——最专业权威的上网导航。及时收录包括音乐、视频、小说、游戏、贴吧、论坛等热门分类的优秀网站，与搜索完美结合，是数千万网民的上网主页。',
    url: 'www.hao123.com/',
    date: '2010-10-18',
    target: 'hao123',
    keywords: ['hao123', '网址', '导航', '主页'],
  },
  {
    title: '星火游戏社区 - Powered by Discuz! X1.5',
    desc: '国内老牌单机与网游交流论坛，采用 Discuz! X1.5 默认蓝色风格。提供穿越火线战队招募、DNF攻略、Win7美化、迅雷5.9及QQ影音资源讨论、都市怪谈灌水区。',
    url: 'bbs.discuz.net/',
    date: '2010-10-17',
    target: 'discuz',
    keywords: ['discuz', 'bbs', '论坛', '社区', '游戏', 'cf', 'dnf', '资源', '下载', '攻略'],
  },
  {
    title: 'A岛匿名版 - kukuku.cc (AC匿名版 / 综合版1)',
    desc: '仿 4chan / Futaba 风格中文匿名讨论版。无需注册，使用随机饼干发言，支持 sage、greentext 引用、串号预览。热门版面：综合版1、欢乐恶搞、动画、游戏综合、怪谈、都市传说。',
    url: 'h.kukuku.cc/',
    date: '2010-10-18',
    target: 'aisland',
    keywords: ['a岛', 'aisland', '匿名版', 'kukuku', '4chan', 'acfun', '怪谈', '都市传说', '402', '综合'],
  },
  {
    title: '★冰封の记忆★ - QQ空间',
    desc: '我的个人 QQ 空间，记录 2010 年的日记、相册、音乐盒与好友踩空间留言。欢迎回踩！',
    url: '88482010.qzone.qq.com/',
    date: '2010-10-16',
    target: 'qzone',
    keywords: ['qq空间', 'qzone', '空间', '日志', '相册'],
  },
  {
    title: '腾讯首页 - QQ.COM',
    desc: '腾讯网(www.QQ.com)是中国浏览量最大的中文门户网站，提供新闻、体育、娱乐、财经、科技、游戏、汽车等全方位的综合资讯。',
    url: 'www.qq.com/',
    date: '2010-10-18',
    target: 'qq',
    keywords: ['qq', '腾讯', '新闻', '门户'],
  },
  {
    title: '402宿舍 2010 深夜怪谈【真实经历】_百度贴吧',
    desc: '有没有人和我一样，昨晚两点多听到402那边传出拨号上网和电脑风扇的声音？可是那间宿舍从去年暑假开始就一直锁着啊……【进入贴吧查看全部回复】',
    url: 'tieba.baidu.com/f?kz=891042311',
    date: '2010-10-15',
    target: 'tieba',
    keywords: ['402', '宿舍', '怪谈', '灵异', '贴吧', '备份', '深夜'],
  },
  {
    title: '周杰伦 2010 新专辑《跨时代》全曲目介绍及试听 - 百度百科',
    desc: '《跨时代》是周杰伦于2010年5月18日发行的第十张音乐专辑，共收录11首歌曲，包括《跨时代》《说了再见》《烟花易冷》《超人不会飞》《雨下一整晚》等。',
    url: 'baike.baidu.com/view/3492108.htm',
    date: '2010-09-22',
    target: 'tieba',
    keywords: ['周杰伦', '跨时代', '烟花易冷', '音乐', 'mp3'],
  },
  {
    title: '穿越火线(CF) 2010 官方客户端下载_迅雷高速通道',
    desc: '《穿越火线》V0.5.6/V0.5.8 完整客户端，三亿鼠标的枪战梦想。推荐使用迅雷 5.9 或在星火社区下载补丁包。',
    url: 'cf.qq.com/web200905/info/download.htm',
    date: '2010-10-10',
    target: 'discuz',
    keywords: ['穿越火线', 'cf', '游戏', '下载', '客户端'],
  },
];

const NAV_TABS = ['新闻', '网页', '贴吧', '知道', 'MP3', '图片', '视频', '地图'] as const;

export const BaiduSite: React.FC<Web2010SiteProps> = ({ onNavigate, initialQuery = '' }) => {
  const [input, setInput] = useState(initialQuery);
  const [submitted, setSubmitted] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<string>('网页');
  const [page, setPage] = useState(1);

  const results = useMemo(() => {
    const q = submitted.trim().toLowerCase();
    if (!q) return SEARCH_INDEX;
    const matched = SEARCH_INDEX.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.desc.toLowerCase().includes(q) ||
        r.keywords.some((k) => q.includes(k) || k.includes(q)),
    );
    if (matched.length > 0) return matched;
    return [
      {
        title: `${submitted.trim()}_百度贴吧`,
        desc: `欢迎来到 ${submitted.trim()} 吧！这里聚合了关于“${submitted.trim()}”的最新讨论帖、精华攻略与图片分享。`,
        url: `tieba.baidu.com/f?kw=${encodeURIComponent(submitted.trim())}`,
        date: '2010-10-18',
        target: 'tieba',
        keywords: [],
      },
      {
        title: `关于“${submitted.trim()}”的讨论帖 - 星火游戏社区 (Discuz! X1.5)`,
        desc: `网友发帖讨论 ${submitted.trim()} 相关资源与经历，共 28 条回复，最后发表于 2010-10-18。`,
        url: 'bbs.discuz.net/thread-40291-1-1.html',
        date: '2010-10-18',
        target: 'discuz',
        keywords: [],
      },
      {
        title: `${submitted.trim()} - A岛匿名版搜索结果`,
        desc: `无名氏 No.1048320：有没有懂哥说一下 ${submitted.trim()} 是怎么回事？刚才在综合版1看到有人提了一嘴……`,
        url: 'h.kukuku.cc/t/1048320',
        date: '2010-10-18',
        target: 'aisland',
        keywords: [],
      },
    ];
  }, [submitted]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(input.trim());
    setPage(1);
  };

  const handleTabClick = (tab: string) => {
    if (tab === '贴吧') {
      onNavigate('tieba', input.trim() || undefined);
      return;
    }
    setActiveTab(tab);
  };

  const highlight = (text: string) => {
    const q = submitted.trim();
    if (!q) return text;
    const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
    return parts.map((p, i) => (p.toLowerCase() === q.toLowerCase() ? <em key={i}>{p}</em> : p));
  };

  if (!submitted) {
    return (
      <div className="w10-bd">
        <div className="w10-bd-u">
          <button type="button" className="w10-bd-link">登录</button>
        </div>
        <div className="w10-bd-m">
          <div className="w10-bd-lg">
            <img src="/web2010/baidu_logo.gif" alt="百度" width={270} height={129} />
          </div>
          <div className="w10-bd-nv">
            {NAV_TABS.map((tab) =>
              tab === activeTab ? (
                <b key={tab}>{tab}</b>
              ) : (
                <button key={tab} type="button" className="w10-bd-link" onClick={() => handleTabClick(tab)}>
                  {tab}
                </button>
              ),
            )}
          </div>
          <form className="w10-bd-fm" onSubmit={handleSubmit}>
            <input
              type="text"
              className="w10-bd-kw"
              data-director-id="ie.search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={100}
              autoFocus
            />
            <button type="submit" className="w10-bd-su" data-director-id="ie.search.submit">
              百度一下
            </button>
            <div className="w10-bd-hp">
              <button type="button" className="w10-bd-link">设置</button>
              <button type="button" className="w10-bd-link">手写</button>
            </div>
          </form>
          <div className="w10-bd-lk">
            <button type="button" className="w10-bd-link" onClick={() => onNavigate('qzone')}>空间</button>
            <button type="button" className="w10-bd-link" onClick={() => setSubmitted('周杰伦 跨时代')}>百科</button>
            <button type="button" className="w10-bd-link" onClick={() => onNavigate('hao123')}>hao123</button>
            <span>
              | <button type="button" className="w10-bd-link" onClick={() => onNavigate('discuz')}>更多&gt;&gt;</button>
            </span>
          </div>
          <div>
            <button type="button" className="w10-bd-link">把百度设为主页</button>
          </div>
          <div className="w10-bd-lh">
            <button type="button" className="w10-bd-link">加入百度推广</button> |{' '}
            <button type="button" className="w10-bd-link" onClick={() => setSubmitted('2010')}>搜索风云榜</button> |{' '}
            <button type="button" className="w10-bd-link">关于百度</button> |{' '}
            <button type="button" className="w10-bd-link">About Baidu</button>
          </div>
          <div className="w10-bd-cp">
            &copy;2010 Baidu <button type="button" className="w10-bd-link">使用百度前必读</button>{' '}
            <button type="button" className="w10-bd-link">京ICP证030173号</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w10-bd-serp">
      <div className="w10-bd-serp-hd">
        <img
          src="/web2010/baidu_logo_sm.gif"
          alt="百度"
          width={137}
          height={46}
          style={{ cursor: 'var(--w7-cur-pointer, pointer)' }}
          onClick={() => {
            setSubmitted('');
            setInput('');
          }}
        />
        <div>
          <div style={{ display: 'flex', gap: 12, fontSize: 13, marginBottom: 4 }}>
            {NAV_TABS.map((tab) =>
              tab === activeTab ? (
                <b key={tab}>{tab}</b>
              ) : (
                <button key={tab} type="button" className="w10-bd-link" onClick={() => handleTabClick(tab)}>
                  {tab}
                </button>
              ),
            )}
          </div>
          <form className="w10-bd-fm" style={{ justifyContent: 'flex-start' }} onSubmit={handleSubmit}>
            <input
              type="text"
              className="w10-bd-kw"
              data-director-id="ie.search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="w10-bd-su" data-director-id="ie.search.submit">
              百度一下
            </button>
          </form>
        </div>
      </div>

      <div className="w10-bd-serp-bar">
        <span>
          <strong>{activeTab}</strong>搜索
        </span>
        <span>百度一下，找到相关结果约 {(results.length * 14280 + 391).toLocaleString()} 个</span>
      </div>

      <div className="w10-bd-serp-body">
        <div className="w10-bd-serp-main">
          {results.map((r, i) => (
            <div key={`${r.url}-${i}`} className="w10-bd-res" data-director-id="ie.block" data-director-subid={`ie.block:bd-${i}`}>
              <div>
                <button type="button" className="w10-bd-res-title" onClick={() => onNavigate(r.target)}>
                  {highlight(r.title)}
                </button>
              </div>
              <div className="w10-bd-res-desc">{highlight(r.desc)}</div>
              <div className="w10-bd-res-url">
                {r.url} {r.date}
                <span>
                  - <button type="button" className="w10-bd-link" style={{ color: '#666' }} onClick={() => onNavigate(r.target)}>百度快照</button>
                </span>
              </div>
            </div>
          ))}

          <div style={{ marginTop: 18, paddingTop: 10, borderTop: '1px solid #eee' }}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>相关搜索</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', fontSize: 13 }}>
              {['百度贴吧', '402宿舍', 'A岛匿名版', 'Discuz X1.5', '周杰伦 跨时代', '穿越火线'].map((kw) => (
                <button
                  key={kw}
                  type="button"
                  className="w10-bd-link"
                  onClick={() => {
                    setInput(kw);
                    setSubmitted(kw);
                  }}
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>

          <div className="w10-bd-page">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={`w10-bd-page-btn ${page === n ? 'active' : ''}`}
                onClick={() => setPage(n)}
              >
                {n}
              </button>
            ))}
            <button type="button" className="w10-bd-page-btn" onClick={() => setPage((p) => Math.min(5, p + 1))}>
              下一页&gt;
            </button>
          </div>
        </div>

        <aside className="w10-bd-serp-side">
          <div style={{ color: '#666', fontWeight: 700, marginBottom: 10 }}>推广链接</div>
          <div style={{ marginBottom: 14 }}>
            <button type="button" className="w10-bd-link" style={{ fontSize: 13 }} onClick={() => onNavigate('hao123')}>
              hao123 网址之家 - 上网从这里开始
            </button>
            <div style={{ color: '#333', lineHeight: '18px', marginTop: 2 }}>
              最权威的上网导航，收录贴吧、游戏、视频、音乐等精选网站。
            </div>
            <div style={{ color: '#008000', fontSize: 11 }}>www.hao123.com</div>
          </div>
          <div>
            <button type="button" className="w10-bd-link" style={{ fontSize: 13 }} onClick={() => onNavigate('discuz')}>
              穿越火线 2010 战队招募论坛
            </button>
            <div style={{ color: '#333', lineHeight: '18px', marginTop: 2 }}>
              星火游戏社区官方 Discuz! X1.5 讨论区，客户端补丁免费下。
            </div>
            <div style={{ color: '#008000', fontSize: 11 }}>bbs.discuz.net</div>
          </div>
        </aside>
      </div>
    </div>
  );
};
