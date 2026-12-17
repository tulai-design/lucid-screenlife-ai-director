import React, { useState } from 'react';
import { QQAvatar } from '../../icons/QQIcons';
import type { Web2010SiteProps } from './types';

type QZoneTab = 'home' | 'blog' | 'album' | 'shuoshuo' | 'board' | 'profile' | 'music';
type QZoneTheme = 'night' | 'blue' | 'black';

const MUSIC_LIST = [
  { id: 'm1', title: '素颜', artist: '许嵩 / 何曼婷', duration: '03:58' },
  { id: 'm2', title: '烟花易冷', artist: '周杰伦', duration: '04:23' },
  { id: 'm3', title: '客官不可以', artist: '徐良 / 小凌', duration: '03:46' },
  { id: 'm4', title: '小星星', artist: '汪苏泷', duration: '03:35' },
  { id: 'm5', title: '不分手的恋爱', artist: '汪苏泷', duration: '03:24' },
];

const INITIAL_BLOGS = [
  {
    id: 'b1',
    title: '如果爱，请深爱；如果不爱，请离开。（转）',
    time: '2010-10-15 23:14',
    views: 342,
    body: '那一年，我们以为毕业遥遥无期，转眼就各奔东西。\n\n有时候，不是对方不在乎你，而是你把对方看得太重。深夜戴着耳机听《素颜》，窗外西楼的路灯还亮着，希望十年后的我们，还能记得 2010 年的这个秋天。\n\n—— 觉得写得好的朋友记得点个赞，互踩空间必回哦~',
  },
  {
    id: 'b2',
    title: '2010年10月18日：关于老校区 402 宿舍的记忆',
    time: '2010-10-18 19:50',
    views: 89,
    body: '今天收拾旧电脑，翻出去年暑假和室友在西楼拍的照片。\n402 早就锁起来了，听说里面还留着一台老台式机。今晚莫名其妙心里有点发毛，早点睡吧。',
  },
];

const ALBUMS = [
  { id: 'a1', title: '2010 军训与校园', count: 24, bg: 'linear-gradient(135deg, #2d6a4f, #1b4332)' },
  { id: 'a2', title: '网吧五连坐留念', count: 16, bg: 'linear-gradient(135deg, #1d3557, #0b132b)' },
  { id: 'a3', title: '老校区西楼黄昏', count: 9, bg: 'linear-gradient(135deg, #6b2d5c, #2f1229)' },
];

export const QZoneSite: React.FC<Web2010SiteProps> = ({ onNavigate }) => {
  const [tab, setTab] = useState<QZoneTab>('home');
  const [theme, setTheme] = useState<QZoneTheme>('night');
  const [visits, setVisits] = useState(12888);
  const [farmGold, setFarmGold] = useState(2450);
  const [farmReady, setFarmReady] = useState(true);
  const [currentSong, setCurrentSong] = useState(MUSIC_LIST[0]);
  const [playing, setPlaying] = useState(true);
  const [openBlogId, setOpenBlogId] = useState<string | null>(null);
  const [shuoshuoList, setShuoshuoList] = useState([
    { id: 's1', author: '★冰封の记忆★', time: '今天 21:40', text: '挂着迅雷下东西，99.8% 卡了半小时了，谁懂我的痛…… (;´Д`)', likes: 12 },
    { id: 's2', author: '︶ㄣ柠檬草的味道', time: '今天 20:15', text: '今晚谁去 QQ 农场偷我菜了！！白萝卜全没了！', likes: 27 },
    { id: 's3', author: '☆葬爱★冷少☆', time: '昨天 23:02', text: '峩莱濄，峩踩濄，CF 沙漠灰 1v4 残局拿下，爽！', likes: 19 },
  ]);
  const [newShuo, setNewShuo] = useState('');
  const [guestbook, setGuestbook] = useState([
    { id: 'g1', author: '︶ㄣ柠檬草的味道', time: '2010-10-18 13:12', text: '沙发！！我来踩空间啦~ 你的皮肤好炫酷呀，记得回踩哦❤' },
    { id: 'g2', author: '☆葬爱★冷少☆', time: '2010-10-18 12:48', text: '峩莱濄，峩踩濄，峩留丅峩啲足迹...兄弟空间人气越来越高了！' },
    { id: 'g3', author: '网吧五连坐', time: '2010-10-17 21:30', text: '晚上8点 CF 沙漠灰 / DNF 不见不散！' },
  ]);
  const [newGuest, setNewGuest] = useState('');

  const handlePostShuo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShuo.trim()) return;
    setShuoshuoList((prev) => [
      { id: `s-${Date.now()}`, author: '★冰封の记忆★', time: '刚刚', text: newShuo.trim(), likes: 0 },
      ...prev,
    ]);
    setNewShuo('');
  };

  const handlePostGuest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGuest.trim()) return;
    setGuestbook((prev) => [
      { id: `g-${Date.now()}`, author: 'Administrator', time: '刚刚', text: newGuest.trim() },
      ...prev,
    ]);
    setNewGuest('');
  };

  const openBlog = INITIAL_BLOGS.find((b) => b.id === openBlogId) ?? null;

  return (
    <div className={`w10-qz theme-${theme}`}>
      {/* Top Bar */}
      <div className="w10-qz-topbar">
        <div className="w10-qz-wrap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: '#ffd866' }}>
              <img src="/qq2010/ui/plugins/qzone.png" alt="" width={14} height={14} />
              QQ空间
            </span>
            <button type="button" className="w10-qz-link" style={{ color: '#d8e4f5' }} onClick={() => setTab('home')}>我的主页</button>
            <button type="button" className="w10-qz-link" style={{ color: '#d8e4f5' }} onClick={() => setTab('shuoshuo')}>好友动态</button>
            <button type="button" className="w10-qz-link" style={{ color: '#d8e4f5' }} onClick={() => setTab('music')}>音乐盒</button>
            <button type="button" className="w10-qz-link" style={{ color: '#d8e4f5' }} onClick={() => onNavigate('qq')}>腾讯网</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: '#ffd866' }}>装扮：</span>
            {([
              ['night', '夜空'],
              ['blue', '清风'],
              ['black', '极黑'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="w10-qz-link"
                style={{ color: theme === id ? '#ffd866' : '#c0d0e6', fontWeight: theme === id ? 700 : 400 }}
                onClick={() => setTheme(id)}
              >
                [{label}]
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="w10-qz-wrap">
        {/* Banner */}
        <div className="w10-qz-banner">
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, color: theme === 'blue' ? '#ffffff' : '#ff9ae0', textShadow: '0 1px 6px rgba(0,0,0,0.45)' }}>
              ★冰封の记忆★ 的 Q-Zone
            </div>
            <div style={{ fontSize: 12, opacity: 0.9, marginTop: 4 }}>
              http://88482010.qzone.qq.com — 如果爱，请深爱；如果不爱，请离开...
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: 11 }}>
            <div style={{ color: '#ffd866' }}>空间人气：<b>{visits.toLocaleString()}</b></div>
            <div style={{ marginTop: 4 }}>
              <button
                type="button"
                className="w10-qz-link"
                style={{ color: '#ffffff', fontSize: 11 }}
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? '♪ 正在播放' : '❚❚ 已暂停'}：{currentSong.artist} - {currentSong.title}
              </button>
            </div>
          </div>
        </div>

        {/* Nav Bar */}
        <div className="w10-qz-nav">
          {([
            ['home', '主页'],
            ['blog', '日志'],
            ['album', '相册'],
            ['shuoshuo', '说说'],
            ['board', '留言板'],
            ['profile', '个人档'],
            ['music', '音乐盒'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`w10-qz-navbtn ${tab === id ? 'active' : ''}`}
              onClick={() => { setTab(id); setOpenBlogId(null); }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          {/* Left Rail */}
          <aside style={{ width: 190, flexShrink: 0 }}>
            <div className="w10-qz-card" style={{ textAlign: 'center' }}>
              <div style={{ display: 'inline-block', border: '2px solid #ffd866', borderRadius: 4, overflow: 'hidden' }}>
                <QQAvatar avatarId={1} size={76} />
              </div>
              <div style={{ fontWeight: 700, fontSize: 13, marginTop: 6 }}>★冰封の记忆★</div>
              <div style={{ fontSize: 11, color: '#f5b82e', fontWeight: 700, marginTop: 2 }}>◆ 黄钻贵族 Lv.3</div>
              <button
                type="button"
                className="w10-dz-btn"
                style={{ width: '100%', marginTop: 8 }}
                onClick={() => setVisits((v) => v + 1)}
              >
                踩一下空间 (+1)
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 10, fontSize: 11, textAlign: 'left', opacity: 0.88 }}>
                <span>阳光：82</span>
                <span>爱心：95</span>
                <span>雨露：76</span>
                <span>营养：88</span>
              </div>
            </div>

            <div className="w10-qz-card">
              <div className="w10-qz-card-h">
                <span>QQ 农场</span>
                <span style={{ fontSize: 11, color: '#f5b82e' }}>{farmGold} 金币</span>
              </div>
              <div style={{ fontSize: 11, lineHeight: '18px' }}>
                {farmReady ? '白萝卜已成熟，再不收就要被好友偷走啦！' : '土地已重新播种，预计 6 小时后成熟。'}
              </div>
              <button
                type="button"
                className="w10-bd-su"
                style={{ width: '100%', height: 24, fontSize: 11, marginTop: 6 }}
                disabled={!farmReady}
                onClick={() => { setFarmReady(false); setFarmGold((g) => g + 120); }}
              >
                {farmReady ? '一键收获 (+120金币)' : '已收获'}
              </button>
            </div>

            <div className="w10-qz-card">
              <div className="w10-qz-card-h"><span>最近访客</span></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, textAlign: 'center', fontSize: 10 }}>
                {[2, 3, 4, 5, 6, 7].map((id) => (
                  <div key={id}>
                    <QQAvatar avatarId={id} size={38} />
                    <div style={{ opacity: 0.8, marginTop: 2 }}>今天</div>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          {/* Main Column */}
          <main style={{ flex: 1, minWidth: 0 }}>
            {tab === 'home' && (
              <>
                <div className="w10-qz-card">
                  <div className="w10-qz-card-h"><span>发表说说</span></div>
                  <form onSubmit={handlePostShuo} style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      value={newShuo}
                      onChange={(e) => setNewShuo(e.target.value)}
                      placeholder="说点什么吧，记录此刻心情..."
                      style={{ flex: 1, height: 26, border: '1px solid #88a4c4', padding: '0 6px', color: '#111' }}
                    />
                    <button type="submit" className="w10-dz-btn" style={{ height: 26 }}>发表</button>
                  </form>
                </div>

                <div className="w10-qz-card">
                  <div className="w10-qz-card-h">
                    <span>个人动态</span>
                    <button type="button" className="w10-qz-link" style={{ fontSize: 11 }} onClick={() => setTab('shuoshuo')}>更多&gt;&gt;</button>
                  </div>
                  {shuoshuoList.map((s) => (
                    <div key={s.id} style={{ padding: '8px 0', borderBottom: '1px dashed rgba(150,150,180,0.28)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                        <b>{s.author}</b>
                        <span style={{ opacity: 0.7 }}>{s.time}</span>
                      </div>
                      <div style={{ fontSize: 13, lineHeight: '20px' }}>{s.text}</div>
                      <div style={{ marginTop: 4, fontSize: 11 }}>
                        <button
                          type="button"
                          className="w10-qz-link"
                          onClick={() =>
                            setShuoshuoList((prev) => prev.map((x) => (x.id === s.id ? { ...x, likes: x.likes + 1 } : x)))
                          }
                        >
                          赞 ({s.likes})
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === 'blog' && (
              <div className="w10-qz-card">
                <div className="w10-qz-card-h">
                  <span>{openBlog ? openBlog.title : '日志列表'}</span>
                  {openBlog && (
                    <button type="button" className="w10-qz-link" onClick={() => setOpenBlogId(null)}>返回列表</button>
                  )}
                </div>
                {openBlog ? (
                  <div>
                    <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 10 }}>
                      发表于 {openBlog.time} · 阅读({openBlog.views})
                    </div>
                    <div style={{ fontSize: 13, lineHeight: '22px', whiteSpace: 'pre-wrap' }}>{openBlog.body}</div>
                  </div>
                ) : (
                  INITIAL_BLOGS.map((b) => (
                    <div key={b.id} style={{ padding: '10px 0', borderBottom: '1px dashed rgba(150,150,180,0.3)', display: 'flex', justifyContent: 'space-between' }}>
                      <button type="button" className="w10-qz-link" style={{ fontSize: 13, fontWeight: 700 }} onClick={() => setOpenBlogId(b.id)}>
                        {b.title}
                      </button>
                      <span style={{ fontSize: 11, opacity: 0.75 }}>{b.time} ({b.views})</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'album' && (
              <div className="w10-qz-card">
                <div className="w10-qz-card-h"><span>我的相册 ({ALBUMS.length})</span></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                  {ALBUMS.map((a) => (
                    <div key={a.id} style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          height: 110,
                          background: a.bg,
                          border: '2px solid rgba(255,255,255,0.28)',
                          borderRadius: 3,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#fff',
                          fontWeight: 700,
                        }}
                      >
                        {a.title}
                      </div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>{a.title} ({a.count})</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'shuoshuo' && (
              <div className="w10-qz-card">
                <div className="w10-qz-card-h"><span>全部说说</span></div>
                <form onSubmit={handlePostShuo} style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  <input
                    type="text"
                    value={newShuo}
                    onChange={(e) => setNewShuo(e.target.value)}
                    placeholder="发表一条新说说..."
                    style={{ flex: 1, height: 26, border: '1px solid #88a4c4', padding: '0 6px', color: '#111' }}
                  />
                  <button type="submit" className="w10-dz-btn" style={{ height: 26 }}>发表</button>
                </form>
                {shuoshuoList.map((s) => (
                  <div key={s.id} style={{ padding: '8px 0', borderBottom: '1px dashed rgba(150,150,180,0.3)' }}>
                    <b>{s.author}</b> <span style={{ fontSize: 11, opacity: 0.7 }}>{s.time}</span>
                    <div style={{ marginTop: 4, fontSize: 13 }}>{s.text}</div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'board' && (
              <div className="w10-qz-card">
                <div className="w10-qz-card-h"><span>主人寄语 &amp; 留言板</span></div>
                <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 10, fontStyle: 'italic' }}>
                  “既然来了，就留下一句话再走吧，互踩必回~”
                </div>
                <form onSubmit={handlePostGuest} style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                  <input
                    type="text"
                    value={newGuest}
                    onChange={(e) => setNewGuest(e.target.value)}
                    placeholder="给主人留言..."
                    style={{ flex: 1, height: 26, border: '1px solid #88a4c4', padding: '0 6px', color: '#111' }}
                  />
                  <button type="submit" className="w10-dz-btn" style={{ height: 26 }}>留言</button>
                </form>
                {guestbook.map((g, i) => (
                  <div key={g.id} style={{ padding: '8px 0', borderBottom: '1px dashed rgba(150,150,180,0.3)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <b>{g.author}</b>
                      <span style={{ opacity: 0.7 }}>第 {guestbook.length - i} 楼 · {g.time}</span>
                    </div>
                    <div style={{ marginTop: 4, fontSize: 12 }}>{g.text}</div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'profile' && (
              <div className="w10-qz-card" style={{ lineHeight: '26px', fontSize: 13 }}>
                <div className="w10-qz-card-h"><span>个人档</span></div>
                <div>QQ 号码：88482010</div>
                <div>昵称：★冰封の记忆★</div>
                <div>星座：天秤座 · 血型：O型</div>
                <div>所在地：中国 · 北京 · 老校区西楼</div>
                <div>个性说明：如果爱，请深爱；如果不爱，请离开...</div>
              </div>
            )}

            {tab === 'music' && (
              <div className="w10-qz-card">
                <div className="w10-qz-card-h"><span>空间背景音乐盒</span></div>
                {MUSIC_LIST.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '6px 8px',
                      borderBottom: '1px dashed rgba(150,150,180,0.28)',
                      background: currentSong.id === m.id ? 'rgba(255,216,102,0.14)' : 'transparent',
                    }}
                  >
                    <span>
                      {currentSong.id === m.id ? '♪ ' : ''}
                      <b>{m.title}</b> - {m.artist}
                    </span>
                    <button
                      type="button"
                      className="w10-qz-link"
                      onClick={() => { setCurrentSong(m); setPlaying(true); }}
                    >
                      {currentSong.id === m.id && playing ? '播放中' : '设为背景音乐'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
