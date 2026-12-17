import React, { useState } from 'react';
import type { Web2010SiteProps } from './types';

interface SohuArticle {
  id: string;
  cat: string;
  title: string;
  source: string;
  time: string;
  body: string;
  comments: number;
}

const SOHU_ARTICLES: SohuArticle[] = [
  {
    id: 'sh-1',
    cat: '国内',
    title: '嫦娥二号卫星成功实施第三次近月制动 进入工作轨道',
    source: '新华社',
    time: '2010年10月18日 16:40',
    comments: 4821,
    body: '记者从国防科工局获悉，我国“嫦娥二号”探月卫星目前在轨运行状态良好，各项科学探测仪器已陆续开机工作，即将开展对月球虹湾预选着陆区的高分辨率成像探测任务。',
  },
  {
    id: 'sh-2',
    cat: '国际',
    title: '智利33名被困矿工全部成功获救 全球数亿人观看直播',
    source: '搜狐国际',
    time: '2010年10月18日 10:15',
    comments: 6290,
    body: '在地下 700 米深处受困长达 69 天后，智利圣何塞铜矿 33 名矿工通过“凤凰2号”救生舱全部安全升井，创造了人类矿难救援史上的奇迹。',
  },
  {
    id: 'sh-3',
    cat: '国内',
    title: '京沪高铁铺轨工程全线推进 预计明年正式建成通车',
    source: '搜狐新闻',
    time: '2010年10月18日 09:05',
    comments: 1930,
    body: '作为我国中长期铁路网规划重点工程，京沪高速铁路全长 1318 公里。通车后北京至上海直达运行时间将大幅缩短至 5 小时左右。',
  },
  {
    id: 'sh-4',
    cat: '社会',
    title: '全国多地迎来降温天气 北方部分地区提前启动供暖准备',
    source: '搜狐社会',
    time: '2010年10月18日 07:50',
    comments: 842,
    body: '中央气象台预计，受新一股较强冷空气影响，未来三天我国中东部地区将出现 4～8℃ 降温，提醒市民及时添衣保暖。',
  },
  {
    id: 'sh-5',
    cat: 'IT',
    title: '中国网民规模突破4.2亿 社交网站与视频点播增速最快',
    source: '搜狐IT',
    time: '2010年10月17日 21:30',
    comments: 1120,
    body: '最新互联网发展统计报告显示，2010 年国内宽带普及率持续提升，即时通讯、QQ空间、贴吧、在线视频及网游成为网民最常使用的核心应用。',
  },
  {
    id: 'sh-6',
    cat: '评论',
    title: '搜狐评论：世博会闭幕在即，给城市留下了什么？',
    source: '搜狐评论',
    time: '2010年10月18日 12:00',
    comments: 754,
    body: '“城市，让生活更美好”不仅是一句口号，更体现在公共交通、绿色建筑与市民文明素养的长期提升上。',
  },
];

const CHANNELS = ['新闻首页', '国内', '国际', '社会', '军事', '评论', 'IT', '2010世博', '滚动'];

export const SohuNewsSite: React.FC<Web2010SiteProps> = ({ onNavigate }) => {
  const [channel, setChannel] = useState('新闻首页');
  const [openId, setOpenId] = useState<string | null>(null);
  const [sogouQ, setSogouQ] = useState('');
  const [userComments, setUserComments] = useState<Record<string, Array<{ author: string; text: string; time: string }>>>({
    'sh-1': [{ author: '搜狐北京市网友', text: '中国航天威武！期待看到高清月面照片！', time: '17:12' }],
  });
  const [draft, setDraft] = useState('');

  const article = SOHU_ARTICLES.find((a) => a.id === openId) ?? null;
  const filtered = channel === '新闻首页' || channel === '滚动' ? SOHU_ARTICLES : SOHU_ARTICLES.filter((a) => a.cat === channel);

  const handleComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!article || !draft.trim()) return;
    setUserComments((prev) => ({
      ...prev,
      [article.id]: [{ author: '搜狐网友', text: draft.trim(), time: '刚刚' }, ...(prev[article.id] || [])],
    }));
    setDraft('');
  };

  return (
    <div className="w10-sh">
      <div className="w10-sh-top">
        <div className="w10-qq-wp" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <b style={{ color: '#000' }}>搜狐</b>
            <span>新闻</span><span>体育</span><span>娱乐</span><span>财经</span><span>IT</span><span>汽车</span><span>房产</span><span>视频</span><span>博客</span>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="w10-qq-link" onClick={() => onNavigate('qq')}>腾讯网</button>
            <button type="button" className="w10-qq-link" onClick={() => onNavigate('hao123')}>hao123</button>
            <button type="button" className="w10-qq-link" onClick={() => onNavigate('baidu')}>百度</button>
          </div>
        </div>
      </div>

      <div className="w10-qq-wp">
        {/* Header with classic SOHU yellow-black emblem */}
        <div className="w10-sh-hd">
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'var(--w7-cur-pointer, pointer)' }}
            onClick={() => { setOpenId(null); setChannel('新闻首页'); }}
          >
            <span
              style={{
                display: 'inline-block',
                background: '#f7c600',
                color: '#111111',
                fontFamily: 'Arial Black, Impact, sans-serif',
                fontSize: 22,
                fontWeight: 900,
                padding: '2px 8px',
                border: '2px solid #111111',
                letterSpacing: -0.5,
              }}
            >
              SOHU<span style={{ fontSize: 11, fontWeight: 700 }}>.com</span>
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: '#b81b22', fontFamily: 'SimHei, sans-serif' }}>
              新闻中心
            </span>
            <span style={{ fontSize: 11, color: '#777', marginLeft: 4 }}>2010年10月18日</span>
          </div>

          <form
            style={{ display: 'flex', gap: 4, alignItems: 'center' }}
            onSubmit={(e) => {
              e.preventDefault();
              onNavigate('baidu', sogouQ.trim() || '搜狐新闻');
            }}
          >
            <span style={{ fontWeight: 700, color: '#ff6600', fontSize: 12 }}>搜狗</span>
            <input
              type="text"
              value={sogouQ}
              onChange={(e) => setSogouQ(e.target.value)}
              placeholder="搜狗新闻搜索..."
              style={{ width: 200, height: 22, border: '1px solid #b8b8b8', padding: '0 6px', fontSize: 12 }}
            />
            <button type="submit" className="w10-bd-su" style={{ height: 24, fontSize: 12, width: 54 }}>搜索</button>
          </form>
        </div>

        {/* Red-Gold Nav */}
        <div className="w10-sh-nav">
          {CHANNELS.map((c) => (
            <button
              key={c}
              type="button"
              className={`w10-sh-navbtn ${channel === c && !article ? 'active' : ''}`}
              onClick={() => { setChannel(c); setOpenId(null); }}
            >
              {c}
            </button>
          ))}
        </div>

        {article ? (
          <div style={{ maxWidth: 680, margin: '0 auto', border: '1px solid #d9d9d9', padding: 18 }}>
            <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
              <button type="button" className="w10-qq-link" onClick={() => setOpenId(null)}>搜狐新闻</button> &gt; {article.cat} &gt; 正文
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 700, textAlign: 'center', margin: '8px 0', color: '#000' }}>
              {article.title}
            </h1>
            <div style={{ textAlign: 'center', fontSize: 12, color: '#777', borderBottom: '1px solid #e0e0e0', paddingBottom: 10, marginBottom: 16 }}>
              来源：{article.source} &nbsp; {article.time} &nbsp; <b style={{ color: '#c92027' }}>我来说两句 ({article.comments + (userComments[article.id]?.length || 0)})</b>
            </div>
            <div style={{ fontSize: 14, lineHeight: '26px', color: '#222' }}>{article.body}</div>

            <div style={{ marginTop: 22, background: '#f5f8fc', border: '1px solid #c4d6ec', padding: 12 }}>
              <div style={{ fontWeight: 700, color: '#1d3e72', marginBottom: 8 }}>我来说两句</div>
              <form onSubmit={handleComment} style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="请输入您的评论..."
                  style={{ flex: 1, height: 26, border: '1px solid #a8bfd9', padding: '0 6px' }}
                />
                <button type="submit" className="w10-dz-btn" style={{ height: 26, background: '#c92027', borderColor: '#9c1218' }}>发表</button>
              </form>
              {(userComments[article.id] || []).map((c, i) => (
                <div key={i} style={{ padding: '6px 0', borderBottom: '1px dotted #cbd7e6' }}>
                  <div style={{ fontSize: 11, color: '#666' }}><b style={{ color: '#1d3e72' }}>{c.author}</b> · {c.time}</div>
                  <div style={{ fontSize: 13, marginTop: 2 }}>{c.text}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="w10-qq-grid">
            {/* Left Focus */}
            <div>
              <div
                style={{
                  height: 170,
                  background: 'linear-gradient(135deg, #0d1f3c, #1f4b82)',
                  color: '#fff',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  cursor: 'var(--w7-cur-pointer, pointer)',
                  marginBottom: 10,
                }}
                onClick={() => setOpenId('sh-1')}
              >
                <span style={{ background: '#c92027', alignSelf: 'flex-start', padding: '1px 6px', fontSize: 11, marginBottom: 4 }}>焦点图</span>
                <div style={{ fontWeight: 700, fontSize: 14 }}>嫦娥二号进入工作轨道 即将拍摄虹湾区</div>
              </div>
              <div style={{ border: '1px solid #d9d9d9', padding: '8px 10px' }}>
                <div style={{ fontWeight: 700, color: '#b81b22', borderBottom: '1px solid #e5e5e5', paddingBottom: 4, marginBottom: 6 }}>
                  图说天下
                </div>
                {SOHU_ARTICLES.slice(2, 5).map((a) => (
                  <div key={a.id}>
                    <button type="button" className="w10-qq-link" onClick={() => setOpenId(a.id)}>· {a.title}</button>
                  </div>
                ))}
              </div>
            </div>

            {/* Center Headlines */}
            <div>
              <div style={{ borderBottom: '2px solid #b81b22', paddingBottom: 10, marginBottom: 10 }}>
                <button
                  type="button"
                  className="w10-qq-headline"
                  style={{ color: '#c92027', fontSize: 19 }}
                  onClick={() => setOpenId('sh-1')}
                >
                  {SOHU_ARTICLES[0].title}
                </button>
                <div style={{ textAlign: 'center', fontSize: 12, color: '#555', marginTop: 4 }}>
                  <button type="button" className="w10-qq-link" onClick={() => setOpenId('sh-3')}>[{SOHU_ARTICLES[2].title}]</button>
                </div>
              </div>
              <div style={{ borderBottom: '1px dashed #cccccc', paddingBottom: 10, marginBottom: 10 }}>
                <button
                  type="button"
                  className="w10-qq-headline"
                  style={{ color: '#1d3e72', fontSize: 17 }}
                  onClick={() => setOpenId('sh-2')}
                >
                  {SOHU_ARTICLES[1].title}
                </button>
              </div>
              {(filtered.length > 0 ? filtered : SOHU_ARTICLES).map((a) => (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 13 }}>
                  <button type="button" className="w10-qq-link" onClick={() => setOpenId(a.id)}>
                    <span style={{ color: '#b81b22' }}>[{a.cat}]</span> {a.title}
                  </button>
                  <span style={{ fontSize: 11, color: '#888', flexShrink: 0, lineHeight: '22px' }}>({a.comments})</span>
                </div>
              ))}
            </div>

            {/* Right Hot Rank */}
            <div style={{ border: '1px solid #d9d9d9' }}>
              <div style={{ background: '#f2f2f2', borderBottom: '1px solid #d9d9d9', padding: '5px 10px', fontWeight: 700, color: '#b81b22' }}>
                今日热评排行
              </div>
              <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[...SOHU_ARTICLES].sort((a, b) => b.comments - a.comments).map((a, i) => (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'flex-start' }}>
                    <span className={`w10-sh-rank-num ${i < 3 ? 'top3' : ''}`}>{i + 1}</span>
                    <button type="button" className="w10-qq-link" style={{ fontSize: 12, lineHeight: '17px' }} onClick={() => setOpenId(a.id)}>
                      {a.title}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', fontSize: 11, color: '#666', marginTop: 18, paddingTop: 10, borderTop: '1px solid #d9d9d9' }}>
          Copyright &copy; 2010 Sohu.com Inc. All Rights Reserved. 搜狐公司 版权所有
        </div>
      </div>
    </div>
  );
};
