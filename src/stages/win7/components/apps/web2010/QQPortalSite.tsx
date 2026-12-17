import React, { useState } from 'react';
import type { Web2010SiteProps } from './types';

interface NewsArticle {
  id: string;
  cat: string;
  title: string;
  source: string;
  time: string;
  summary: string;
  body: string;
}

const QQ_ARTICLES: NewsArticle[] = [
  {
    id: 'qq-n1',
    cat: '要闻',
    title: '上海世博会累计参观人数突破6500万人次',
    source: '腾讯新闻',
    time: '2010年10月18日 19:20',
    summary: '随着秋高气爽，上海世博园迎来闭幕前参观高峰，中国馆、沙特馆等热门场馆排队火爆。',
    body: '记者今日从上海世博局获悉，截至 2010 年 10 月 18 日 18 时，上海世博会累计入园参观人数已突破 6500 万人次。\n\n园区方面表示，距离 10 月 31 日闭幕仅剩两周，建议游客合理安排出行时间，利用夜间票错峰游览。中国国家馆“东方之冠”将于世博会闭幕后续展半年。',
  },
  {
    id: 'qq-n2',
    cat: '科技',
    title: '腾讯QQ2010正式版发布：同时在线账户突破1亿大关',
    source: '腾讯科技',
    time: '2010年10月18日 15:08',
    summary: '全新透明换肤、群共享加速与 Windows 7 任务栏预览特性备受好评。',
    body: '腾讯公司今日宣布，QQ 同时在线账户数正式突破 1 亿里程碑。最新发布的 QQ 2010 正式版深度适配 Windows 7 操作系统，带来 8 套官方高清皮肤、聊天窗口合并以及更流畅的语音视频通话体验。\n\n用户可在腾讯软件中心或 QQ 官网免费升级体验。',
  },
  {
    id: 'qq-n3',
    cat: '娱乐',
    title: '周杰伦《跨时代》销量蝉联冠军 《烟花易冷》霸榜',
    source: '腾讯娱乐',
    time: '2010年10月18日 11:30',
    summary: '出道十周年纪念专辑口碑爆棚，中国风单曲成为校园和网吧单曲循环热歌。',
    body: '周杰伦 2010 年第十张个人专辑《跨时代》发行以来持续领跑各大音乐榜单。其中由方文山作词的中国风作品《烟花易冷》在 QQ 音乐点播量突破千万。\n\n同时，许嵩《素颜》、林俊杰《她说》也稳居年度最受欢迎华语单曲前列。',
  },
  {
    id: 'qq-n4',
    cat: '游戏',
    title: '《穿越火线》秋季新版本上线：沙漠灰与爆破赛火热开战',
    source: '腾讯游戏',
    time: '2010年10月17日 20:10',
    summary: '三亿鼠标的枪战梦想！全国百城联赛秋季赛吸引数十万网吧战队报名。',
    body: '《穿越火线》(CF) 2010 秋季版本已正式更新，优化了网络连接稳定性并新增多款经典枪械涂装。各大高校及网吧战队正积极备战百城联赛。\n\n此外，《地下城与勇士》(DNF) Act9 版本同样迎来大批勇士回归。',
  },
  {
    id: 'qq-n5',
    cat: '社会',
    title: '多地高校启用校园千兆升级 宿舍宽带迎来提速',
    source: '腾讯社会',
    time: '2010年10月17日 09:45',
    summary: '学生们纷纷表示，以后用迅雷 5.9 下电影和开黑打游戏终于不卡了。',
    body: '新学期以来，国内多所高校陆续推进校园网核心链路升级，晚高峰拥堵情况有所缓解。不少老校区宿舍楼也在逐步更换陈旧交换机设备。',
  },
  {
    id: 'qq-n6',
    cat: '体育',
    title: 'NBA 2010-11 新赛季即将揭幕 火箭队姚明复出备受瞩目',
    source: '腾讯体育',
    time: '2010年10月18日 08:15',
    summary: '季前赛状态稳步回升，中国球迷期待新赛季休斯顿火箭再创佳绩。',
    body: '随着 2010-11 赛季 NBA 常规赛临近，伤愈复出的姚明成为全球篮球迷关注焦点。与此同时，迈阿密热火三巨头新赛季首秀也将于月底打响。',
  },
];

const FOCUS_SLIDES = [
  { title: '2010上海世博会中国馆夜景', bg: 'linear-gradient(135deg, #b81d24, #4a0a0d)', articleId: 'qq-n1' },
  { title: 'QQ 2010 同时在线突破1亿', bg: 'linear-gradient(135deg, #1b6ec2, #0a2d54)', articleId: 'qq-n2' },
  { title: '周杰伦《跨时代》霸榜', bg: 'linear-gradient(135deg, #4b3270, #1c112b)', articleId: 'qq-n3' },
];

export const QQPortalSite: React.FC<Web2010SiteProps> = ({ onNavigate }) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sosoQuery, setSosoQuery] = useState('');
  const [comments, setComments] = useState<Record<string, Array<{ author: string; text: string; time: string }>>>({
    'qq-n1': [{ author: '北京网友', text: '上个月刚去过中国馆，确实非常震撼！', time: '20:05' }],
    'qq-n2': [{ author: '上海网友', text: '2005年注册的8位QQ，祝贺腾讯破亿！', time: '16:12' }],
  });
  const [draft, setDraft] = useState('');

  const article = QQ_ARTICLES.find((a) => a.id === openId) ?? null;

  const handleComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!article || !draft.trim()) return;
    setComments((prev) => ({
      ...prev,
      [article.id]: [{ author: '腾讯网友', text: draft.trim(), time: '刚刚' }, ...(prev[article.id] || [])],
    }));
    setDraft('');
  };

  return (
    <div className="w10-qq">
      {/* Top Bar */}
      <div className="w10-qq-top">
        <div className="w10-qq-wp" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: '100%' }}>
          <div>手机腾讯网 | 设为首页 | 加入收藏</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="w10-qq-link" style={{ color: '#0b4c8c' }} onClick={() => onNavigate('qzone')}>QQ空间</button>
            <button type="button" className="w10-qq-link" style={{ color: '#0b4c8c' }} onClick={() => onNavigate('hao123')}>hao123</button>
            <button type="button" className="w10-qq-link" style={{ color: '#0b4c8c' }} onClick={() => onNavigate('sohu')}>搜狐新闻</button>
          </div>
        </div>
      </div>

      <div className="w10-qq-wp">
        {/* Header */}
        <div className="w10-qq-hd">
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'var(--w7-cur-pointer, pointer)' }}
            onClick={() => setOpenId(null)}
          >
            <img src="/qq2010/status/qq/imonline.png" alt="QQ" width={36} height={36} />
            <div>
              <div style={{ fontSize: 22, fontWeight: 900, color: '#0b5eb8', lineHeight: '24px', fontFamily: 'SimHei, sans-serif' }}>
                腾讯网 <span style={{ fontSize: 13, fontWeight: 700, color: '#f29500' }}>QQ.COM</span>
              </div>
              <div style={{ fontSize: 10, color: '#777' }}>2010年10月18日 星期一</div>
            </div>
          </div>

          {/* SOSO Search */}
          <form
            style={{ display: 'flex', alignItems: 'center', gap: 4 }}
            onSubmit={(e) => {
              e.preventDefault();
              onNavigate('baidu', sosoQuery.trim() || '腾讯 QQ');
            }}
          >
            <span style={{ fontWeight: 900, color: '#1b6ec2', fontSize: 14, marginRight: 2 }}>SOSO</span>
            <input
              type="text"
              value={sosoQuery}
              onChange={(e) => setSosoQuery(e.target.value)}
              placeholder="搜搜网页、新闻、问问..."
              style={{ width: 240, height: 24, border: '2px solid #2b7acd', padding: '0 6px', fontSize: 12 }}
            />
            <button type="submit" className="w10-dz-btn" style={{ height: 28 }}>搜 搜</button>
          </form>

          <button type="button" className="w10-dz-btn" onClick={() => onNavigate('qzone')}>
            进入 QQ空间 &gt;
          </button>
        </div>

        {/* Classic Blue Double-Row Channel Nav */}
        <div className="w10-qq-nav">
          {[
            ['新闻', '图片', '军事', '评论', '财经', '股票', '基金', '理财'],
            ['娱乐', '明星', '电影', '音乐', '体育', 'NBA', '彩票', '中超'],
            ['科技', '数码', '手机', '家电', '汽车', '房产', '家居', '游戏'],
            ['读书', '教育', '星座', '女性', '博客', '微博', '论坛', '世博'],
          ].map((grp, i) => (
            <div key={i} className="w10-qq-nav-grp">
              {grp.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className="w10-qq-navbtn"
                  style={ch === '新闻' || ch === '娱乐' || ch === '科技' || ch === '读书' ? { fontWeight: 700 } : undefined}
                  onClick={() => setOpenId(null)}
                >
                  {ch}
                </button>
              ))}
            </div>
          ))}
        </div>

        {/* Article Detail View */}
        {article ? (
          <div style={{ maxWidth: 680, margin: '0 auto', border: '1px solid #c9ddef', padding: 18 }}>
            <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
              <button type="button" className="w10-qq-link" style={{ color: '#0b4c8c' }} onClick={() => setOpenId(null)}>
                腾讯首页
              </button>{' '}
              &gt; {article.cat} &gt; 正文
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 700, textAlign: 'center', margin: '8px 0', color: '#000' }}>
              {article.title}
            </h1>
            <div style={{ textAlign: 'center', fontSize: 12, color: '#777', borderBottom: '1px solid #e1e8f0', paddingBottom: 10, marginBottom: 16 }}>
              {article.time} &nbsp; 来源：{article.source}
            </div>
            <div style={{ fontSize: 14, lineHeight: '26px', whiteSpace: 'pre-wrap', color: '#222' }}>{article.body}</div>

            <div style={{ marginTop: 24, borderTop: '2px solid #2b7acd', paddingTop: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#0b4c8c', marginBottom: 8 }}>
                网友评论 ({(comments[article.id] || []).length})
              </div>
              <form onSubmit={handleComment} style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="文明上网，发表你的看法..."
                  style={{ flex: 1, height: 26, border: '1px solid #b5cde8', padding: '0 6px' }}
                />
                <button type="submit" className="w10-dz-btn" style={{ height: 26 }}>发表评论</button>
              </form>
              {(comments[article.id] || []).map((c, i) => (
                <div key={i} style={{ padding: '8px 0', borderBottom: '1px dotted #ccd9e8' }}>
                  <div style={{ fontSize: 11, color: '#666' }}>
                    <b style={{ color: '#0b4c8c' }}>{c.author}</b> · {c.time}
                  </div>
                  <div style={{ fontSize: 13, marginTop: 3 }}>{c.text}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* 3-Column Portal Home */
          <div className="w10-qq-grid">
            {/* Left Column */}
            <div>
              <div className="w10-qq-box">
                <div
                  style={{
                    height: 165,
                    background: FOCUS_SLIDES[slideIdx].bg,
                    display: 'flex',
                    alignItems: 'flex-end',
                    padding: 10,
                    color: '#fff',
                    cursor: 'var(--w7-cur-pointer, pointer)',
                    position: 'relative',
                  }}
                  onClick={() => setOpenId(FOCUS_SLIDES[slideIdx].articleId)}
                >
                  <div style={{ fontWeight: 700, fontSize: 14, textShadow: '0 1px 3px #000' }}>
                    {FOCUS_SLIDES[slideIdx].title}
                  </div>
                  <div style={{ position: 'absolute', right: 8, bottom: 8, display: 'flex', gap: 3 }}>
                    {FOCUS_SLIDES.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSlideIdx(i); }}
                        style={{
                          width: 18,
                          height: 16,
                          border: 'none',
                          background: slideIdx === i ? '#f29500' : 'rgba(0,0,0,0.55)',
                          color: '#fff',
                          fontSize: 10,
                          cursor: 'pointer',
                        }}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="w10-qq-box">
                <div className="w10-qq-box-h"><span>娱乐 · 体育</span></div>
                <div style={{ padding: '6px 10px' }}>
                  {QQ_ARTICLES.filter((a) => a.cat === '娱乐' || a.cat === '体育' || a.cat === '游戏').map((a) => (
                    <div key={a.id}>
                      <button type="button" className="w10-qq-link" onClick={() => setOpenId(a.id)}>
                        · {a.title}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Center Column */}
            <div>
              <div style={{ borderBottom: '1px dashed #c9ddef', paddingBottom: 10, marginBottom: 10 }}>
                <button type="button" className="w10-qq-headline" onClick={() => setOpenId('qq-n1')}>
                  {QQ_ARTICLES[0].title}
                </button>
                <div style={{ textAlign: 'center', fontSize: 12, color: '#555', marginTop: 4 }}>
                  [{QQ_ARTICLES[0].summary.slice(0, 34)}...]
                </div>
              </div>
              <div style={{ borderBottom: '1px dashed #c9ddef', paddingBottom: 10, marginBottom: 10 }}>
                <button type="button" className="w10-qq-headline" style={{ color: '#cc0000' }} onClick={() => setOpenId('qq-n2')}>
                  {QQ_ARTICLES[1].title}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {QQ_ARTICLES.map((a) => (
                  <div key={a.id} style={{ display: 'flex', gap: 6, fontSize: 13 }}>
                    <span style={{ color: '#0b5eb8' }}>[{a.cat}]</span>
                    <button type="button" className="w10-qq-link" onClick={() => setOpenId(a.id)}>
                      {a.title}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column */}
            <div>
              <div className="w10-qq-box">
                <div className="w10-qq-box-h"><span>腾讯产品大全</span></div>
                <div style={{ padding: '8px 10px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px 4px', fontSize: 12 }}>
                  {[
                    { label: 'QQ空间', to: 'qzone' },
                    { label: 'QQ邮箱', to: 'qq' },
                    { label: 'QQ音乐', to: 'baidu' },
                    { label: 'QQ影音', to: 'baidu' },
                    { label: 'QQ游戏', to: 'discuz' },
                    { label: '穿越火线', to: 'discuz' },
                    { label: 'DNF', to: 'discuz' },
                    { label: '腾讯微博', to: 'qzone' },
                    { label: 'QQ农场', to: 'qzone' },
                  ].map((p) => (
                    <button key={p.label} type="button" className="w10-qq-link" style={{ color: '#0b4c8c' }} onClick={() => onNavigate(p.to)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="w10-qq-box">
                <div className="w10-qq-box-h"><span>社区精选</span></div>
                <div style={{ padding: '6px 10px' }}>
                  <div><button type="button" className="w10-qq-link" onClick={() => onNavigate('tieba')}>· 百度贴吧：402宿舍热议</button></div>
                  <div><button type="button" className="w10-qq-link" onClick={() => onNavigate('discuz')}>· 星火社区：CF 战队招募</button></div>
                  <div><button type="button" className="w10-qq-link" onClick={() => onNavigate('aisland')}>· A岛匿名版：十月新番讨论</button></div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', fontSize: 11, color: '#666', marginTop: 18, paddingTop: 10, borderTop: '1px solid #d7e4f2' }}>
          Copyright &copy; 1998 - 2010 Tencent. All Rights Reserved. 腾讯公司 版权所有
        </div>
      </div>
    </div>
  );
};
