import React, { useMemo, useState } from 'react';
import type { Web2010SiteProps } from './types';

interface TiebaSubReply {
  id: string;
  author: string;
  text: string;
  time: string;
}

interface TiebaFloor {
  floor: number;
  author: string;
  level: string;
  ip: string;
  text: string;
  time: string;
  lzl: TiebaSubReply[];
}

interface TiebaThread {
  id: string;
  bar: string;
  title: string;
  author: string;
  lastReply: string;
  lastTime: string;
  pinned?: boolean;
  good?: boolean;
  floors: TiebaFloor[];
}

const HOT_BARS = [
  { name: '402宿舍', members: '1,284', posts: '18,920', desc: '老校区西楼 402 宿舍档案与回忆交流吧' },
  { name: '穿越火线', members: '428,910', posts: '9,412,005', desc: '三亿鼠标的枪战梦想 · CF 玩家官方贴吧' },
  { name: '李毅', members: '612,340', posts: '24,881,900', desc: '百度卢浮宫 · 帝吧出征' },
  { name: '周杰伦', members: '519,820', posts: '15,204,110', desc: '2010 新专辑《跨时代》热议中' },
  { name: '鬼故事', members: '198,420', posts: '3,841,200', desc: '深夜胆小勿入，分享身边的真实灵异经历' },
  { name: '魔兽世界', members: '384,120', posts: '11,290,340', desc: '巫妖王之怒国服交流基地' },
];

const INITIAL_THREADS: TiebaThread[] = [
  {
    id: 'tb-402-1',
    bar: '402宿舍',
    title: '【求助】昨晚两点多402那边又响了，可是那间明明从去年就锁着啊',
    author: '西楼夜读',
    lastReply: '118.122.45.*',
    lastTime: '22:08',
    pinned: true,
    good: true,
    floors: [
      {
        floor: 1,
        author: '西楼夜读',
        level: '吧友 Lv.5',
        ip: '218.89.14.*',
        time: '2010-10-18 21:12',
        text: '坐标老校区西楼四层。昨晚戴着耳机挂迅雷下东西，两点二十左右突然听到隔壁402传来老式CRT显示器开机“啪”的一声，接着是鼠标连点声。\n\n问题是402去年暑假搬走以后宿管就把铁锁挂上了啊！有没有同楼层的兄弟也听到了？',
        lzl: [
          { id: 'l1', author: '401下铺', text: '我也听到了，还以为是403打CF没戴耳机……', time: '21:19' },
          { id: 'l2', author: '西楼夜读', text: '回复 401下铺：403昨天全宿舍去网吧包夜了！', time: '21:21' },
        ],
      },
      {
        floor: 2,
        author: '宿管大爷的猫',
        level: '铁杆 Lv.7',
        ip: '202.108.22.*',
        time: '2010-10-18 21:27',
        text: '听说去年毕业的学长留了个旧移动硬盘在柜子顶上，里面有个 402_backup 压缩包一直没带走。不过大概率是楼上水管或者空调外机共振吧，楼主别自己吓自己。',
        lzl: [],
      },
      {
        floor: 3,
        author: '118.122.45.*',
        level: '匿名用户',
        ip: '118.122.45.*',
        time: '2010-10-18 22:08',
        text: '前排留名，千万别去动那个 99.8% 的备份文件。',
        lzl: [],
      },
    ],
  },
  {
    id: 'tb-cf-1',
    bar: '穿越火线',
    title: '【讨论】沙漠灰A大对狙，AWM-A 和大炮你们更习惯哪把？',
    author: '☆葬爱★狙神',
    lastReply: '网吧五连坐',
    lastTime: '21:54',
    good: true,
    floors: [
      {
        floor: 1,
        author: '☆葬爱★狙神',
        level: '少尉 Lv.8',
        ip: '123.112.88.*',
        time: '2010-10-18 19:40',
        text: '刚刚充了30块Q币，在纠结买7天巴雷特还是续一个月迷彩狙。平时主要打爆破沙漠灰和黑色城镇，求大佬推荐！',
        lzl: [],
      },
      {
        floor: 2,
        author: '网吧五连坐',
        level: '中士 Lv.4',
        ip: '124.205.12.*',
        time: '2010-10-18 21:54',
        text: '爆破肯定迷彩狙啊，切枪快、移动稳，大炮太重了，守A门穿箱子还行。',
        lzl: [],
      },
    ],
  },
  {
    id: 'tb-jay-1',
    bar: '周杰伦',
    title: '《跨时代》里《烟花易冷》循环了整整一个星期，太神了！',
    author: '七里香的夏天',
    lastReply: '雨下一整晚',
    lastTime: '20:31',
    good: true,
    floors: [
      {
        floor: 1,
        author: '七里香的夏天',
        level: '杰迷 Lv.9',
        ip: '58.60.19.*',
        time: '2010-10-18 18:15',
        text: '“雨纷纷，旧故里草木深”——方文山这次的词配上杰伦的假音真的绝了，刚才用迅雷下了 FLAC 无损版，QQ音乐听得鸡皮疙瘩起来了。',
        lzl: [],
      },
    ],
  },
  {
    id: 'tb-ly-1',
    bar: '李毅',
    title: '【水贴】天亮了，今天是 2010 年 10 月 18 日，祝吧友们一切顺利',
    author: '内涵帝2010',
    lastReply: '打酱油路过',
    lastTime: '21:10',
    floors: [
      {
        floor: 1,
        author: '内涵帝2010',
        level: '大帝 Lv.10',
        ip: '61.135.169.*',
        time: '2010-10-18 08:00',
        text: '我的护球像亨利！进来签个到，顺便问一句你们今晚吃啥？',
        lzl: [],
      },
    ],
  },
];

export const TiebaSite: React.FC<Web2010SiteProps> = ({ onNavigate, initialQuery = '' }) => {
  const [threads, setThreads] = useState<TiebaThread[]>(INITIAL_THREADS);
  const [barInput, setBarInput] = useState(initialQuery);
  const [currentBar, setCurrentBar] = useState<string | null>(initialQuery ? initialQuery : '402宿舍');
  const [currentThreadId, setCurrentThreadId] = useState<string | null>(null);
  const [onlyOp, setOnlyOp] = useState(false);
  const [barTab, setBarTab] = useState<'all' | 'good'>('all');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [replyText, setReplyText] = useState('');
  const [lzlDraft, setLzlDraft] = useState<Record<number, string>>({});

  const currentBarMeta = useMemo(
    () =>
      HOT_BARS.find((b) => b.name === currentBar) ?? {
        name: currentBar || '402宿舍',
        members: '428',
        posts: '2,109',
        desc: `欢迎来到 ${currentBar} 吧，理性讨论、文明发帖。`,
      },
    [currentBar],
  );

  const barThreads = useMemo(() => {
    const list = threads.filter((t) => (currentBar ? t.bar === currentBar : true));
    return barTab === 'good' ? list.filter((t) => t.good) : list;
  }, [threads, currentBar, barTab]);

  const currentThread = useMemo(
    () => threads.find((t) => t.id === currentThreadId) ?? null,
    [threads, currentThreadId],
  );

  const handleEnterBar = (name: string) => {
    const clean = name.trim().replace(/吧$/, '');
    if (!clean) return;
    setCurrentBar(clean);
    setCurrentThreadId(null);
    setBarTab('all');
    setBarInput(clean);
  };

  const handleCreateThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newBody.trim() || !currentBar) return;
    const t: TiebaThread = {
      id: `tb-${Date.now()}`,
      bar: currentBar,
      title: newTitle.trim(),
      author: 'Administrator',
      lastReply: 'Administrator',
      lastTime: '刚刚',
      floors: [
        {
          floor: 1,
          author: 'Administrator',
          level: '吧友 Lv.2',
          ip: '192.168.1.*',
          time: '2010-10-18 22:16',
          text: newBody.trim(),
          lzl: [],
        },
      ],
    };
    setThreads((prev) => [t, ...prev]);
    setNewTitle('');
    setNewBody('');
  };

  const handleAddFloor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !currentThread) return;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== currentThread.id) return t;
        const nextFloor: TiebaFloor = {
          floor: t.floors.length + 1,
          author: 'Administrator',
          level: '吧友 Lv.2',
          ip: '192.168.1.*',
          time: '2010-10-18 22:17',
          text: replyText.trim(),
          lzl: [],
        };
        return { ...t, lastReply: 'Administrator', lastTime: '刚刚', floors: [...t.floors, nextFloor] };
      }),
    );
    setReplyText('');
  };

  const handleAddLzl = (floorNum: number) => {
    const text = (lzlDraft[floorNum] || '').trim();
    if (!text || !currentThread) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== currentThread.id
          ? t
          : {
              ...t,
              floors: t.floors.map((f) =>
                f.floor !== floorNum
                  ? f
                  : {
                      ...f,
                      lzl: [...f.lzl, { id: `l-${Date.now()}`, author: 'Administrator', text, time: '刚刚' }],
                    },
              ),
            },
      ),
    );
    setLzlDraft((prev) => ({ ...prev, [floorNum]: '' }));
  };

  return (
    <div className="w10-tb">
      <div className="w10-tb-top">
        <button type="button" className="w10-tb-link" onClick={() => onNavigate('baidu')}>百度首页</button>
        <button type="button" className="w10-tb-link" onClick={() => onNavigate('hao123')}>hao123</button>
        <span style={{ color: '#ccc' }}>|</span>
        <span style={{ color: '#333' }}>Administrator</span>
        <button type="button" className="w10-tb-link" onClick={() => { setCurrentBar(null); setCurrentThreadId(null); }}>
          贴吧首页
        </button>
      </div>

      <div className="w10-tb-wrap">
        {/* Header & Bar Search */}
        <div className="w10-tb-hd">
          <div
            className="w10-tb-logo-badge"
            onClick={() => {
              setCurrentBar(null);
              setCurrentThreadId(null);
            }}
          >
            <img src="/web2010/baidu_logo_sm.gif" alt="百度" height={38} />
            <span className="w10-tb-logo-tag">贴吧</span>
          </div>
          <div className="w10-tb-search-row">
            <div className="w10-tb-search-tabs">
              {['新闻', '网页', '贴吧', '知道', 'MP3', '图片', '视频'].map((tab) =>
                tab === '贴吧' ? (
                  <b key={tab}>{tab}</b>
                ) : (
                  <button key={tab} type="button" className="w10-tb-link" onClick={() => onNavigate('baidu')}>
                    {tab}
                  </button>
                ),
              )}
            </div>
            <form
              style={{ display: 'flex', gap: 6 }}
              onSubmit={(e) => {
                e.preventDefault();
                handleEnterBar(barInput);
              }}
            >
              <input
                type="text"
                className="w10-bd-kw"
                style={{ width: 290, height: 26, fontSize: 13 }}
                value={barInput}
                onChange={(e) => setBarInput(e.target.value)}
                placeholder="输入贴吧名，如 402宿舍、李毅、穿越火线"
              />
              <button type="submit" className="w10-bd-su" style={{ height: 26, fontSize: 12 }}>
                进入贴吧
              </button>
              <button
                type="button"
                className="w10-bd-su"
                style={{ height: 26, fontSize: 12 }}
                onClick={() => onNavigate('baidu', `${barInput || ''} 贴吧`.trim())}
              >
                贴吧搜索
              </button>
            </form>
          </div>
        </div>

        {/* View 1: Tieba Home */}
        {!currentBar && !currentThread && (
          <div>
            <div style={{ background: '#f2f7fd', border: '1px solid #c3d8f0', padding: '10px 14px', marginBottom: 12 }}>
              <div style={{ fontWeight: 700, color: '#1d4c9c', fontSize: 14, marginBottom: 8 }}>
                热门贴吧推荐
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {HOT_BARS.map((b) => (
                  <div
                    key={b.name}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #d5e2f2',
                      padding: '8px 10px',
                      cursor: 'var(--w7-cur-pointer, pointer)',
                    }}
                    onClick={() => handleEnterBar(b.name)}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#0000cc' }}>{b.name}吧</div>
                    <div style={{ fontSize: 11, color: '#666', marginTop: 2 }}>{b.desc}</div>
                    <div style={{ fontSize: 11, color: '#888', marginTop: 4 }}>
                      成员 {b.members} · 贴子 {b.posts}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ fontWeight: 700, color: '#1d4c9c', fontSize: 14, marginBottom: 6 }}>今日贴吧热帖</div>
            <table className="w10-tb-table" style={{ borderTop: '1px solid #d5e2f2' }}>
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>回复</th>
                  <th style={{ width: 88 }}>贴吧</th>
                  <th>标题</th>
                  <th style={{ width: 100 }}>作者</th>
                  <th style={{ width: 70 }}>时间</th>
                </tr>
              </thead>
              <tbody>
                {threads.map((t) => (
                  <tr key={t.id}>
                    <td className="w10-tb-rep">{t.floors.length - 1}</td>
                    <td>
                      <button type="button" className="w10-tb-link" onClick={() => handleEnterBar(t.bar)}>
                        {t.bar}吧
                      </button>
                    </td>
                    <td>
                      {t.pinned && <span className="w10-tb-tag top">置顶</span>}
                      {t.good && <span className="w10-tb-tag good">精</span>}
                      <button
                        type="button"
                        className="w10-tb-link"
                        onClick={() => {
                          setCurrentBar(t.bar);
                          setCurrentThreadId(t.id);
                        }}
                      >
                        {t.title}
                      </button>
                    </td>
                    <td style={{ color: '#666', fontSize: 12 }}>{t.author}</td>
                    <td style={{ color: '#888', fontSize: 12 }}>{t.lastTime}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* View 2: Bar Thread List */}
        {currentBar && !currentThread && (
          <div>
            <div className="w10-tb-bar-banner">
              <div>
                <span className="w10-tb-bar-name">{currentBarMeta.name}吧</span>
                <span style={{ marginLeft: 12, fontSize: 12, color: '#555' }}>
                  会员：<b style={{ color: '#cc0000' }}>{currentBarMeta.members}</b> &nbsp; 贴子：
                  <b style={{ color: '#cc0000' }}>{currentBarMeta.posts}</b>
                </span>
                <div style={{ fontSize: 12, color: '#666', marginTop: 3 }}>{currentBarMeta.desc}</div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {HOT_BARS.slice(0, 4).map((b) => (
                  <button key={b.name} type="button" className="w10-tb-link" style={{ fontSize: 11 }} onClick={() => handleEnterBar(b.name)}>
                    [{b.name}吧]
                  </button>
                ))}
              </div>
            </div>

            <div className="w10-tb-navtabs">
              <button type="button" className={`w10-tb-navtab ${barTab === 'all' ? 'active' : ''}`} onClick={() => setBarTab('all')}>
                看贴
              </button>
              <button type="button" className={`w10-tb-navtab ${barTab === 'good' ? 'active' : ''}`} onClick={() => setBarTab('good')}>
                精品
              </button>
              <button type="button" className="w10-tb-navtab" onClick={() => { setCurrentBar(null); }}>
                返回首页
              </button>
            </div>

            <table className="w10-tb-table">
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>回复</th>
                  <th>标题</th>
                  <th style={{ width: 110 }}>作者</th>
                  <th style={{ width: 110 }}>最后回复</th>
                  <th style={{ width: 64 }}>时间</th>
                </tr>
              </thead>
              <tbody>
                {barThreads.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#888', padding: 28 }}>
                      本吧暂无贴子，欢迎在下方抢沙发发表第一帖！
                    </td>
                  </tr>
                ) : (
                  barThreads.map((t) => (
                    <tr key={t.id}>
                      <td className="w10-tb-rep">{t.floors.length - 1}</td>
                      <td>
                        {t.pinned && <span className="w10-tb-tag top">置顶</span>}
                        {t.good && <span className="w10-tb-tag good">精</span>}
                        <button type="button" className="w10-tb-link" onClick={() => { setCurrentThreadId(t.id); setOnlyOp(false); }}>
                          {t.title}
                        </button>
                      </td>
                      <td style={{ color: '#666', fontSize: 12 }}>{t.author}</td>
                      <td style={{ color: '#666', fontSize: 12 }}>{t.lastReply}</td>
                      <td style={{ color: '#888', fontSize: 12 }}>{t.lastTime}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* Quick New Thread Form */}
            <form
              onSubmit={handleCreateThread}
              style={{ marginTop: 16, background: '#f5f8fc', border: '1px solid #d5e2f2', padding: 12 }}
            >
              <div style={{ fontWeight: 700, color: '#1d4c9c', marginBottom: 8 }}>发表新贴</div>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="请填写标题..."
                style={{ width: '100%', height: 26, border: '1px solid #b5cde8', padding: '0 6px', marginBottom: 8, boxSizing: 'border-box' }}
              />
              <textarea
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                placeholder="请输入正文内容..."
                rows={4}
                style={{ width: '100%', border: '1px solid #b5cde8', padding: 6, marginBottom: 8, boxSizing: 'border-box', fontFamily: 'inherit' }}
              />
              <button type="submit" className="w10-dz-btn">发 表</button>
            </form>
          </div>
        )}

        {/* View 3: Thread Detail */}
        {currentThread && (
          <div>
            <div
              style={{
                background: '#f2f7fd',
                border: '1px solid #b5cde8',
                padding: '8px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <button type="button" className="w10-tb-link" onClick={() => setCurrentThreadId(null)}>
                  &lt;&lt; 返回 {currentThread.bar}吧
                </button>
                <span style={{ marginLeft: 12, fontSize: 15, fontWeight: 700, color: '#000' }}>
                  {currentThread.title}
                </span>
              </div>
              <button
                type="button"
                className="w10-bd-su"
                style={{ height: 24, fontSize: 12, width: 'auto', padding: '0 10px' }}
                onClick={() => setOnlyOp((v) => !v)}
              >
                {onlyOp ? '查看全部' : '只看楼主'}
              </button>
            </div>

            {currentThread.floors
              .filter((f) => !onlyOp || f.author === currentThread.author)
              .map((f) => (
                <div key={f.floor} className="w10-tb-post">
                  <div className="w10-tb-post-author">
                    <div
                      style={{
                        width: 64,
                        height: 64,
                        background: '#dce7f5',
                        border: '1px solid #b5cde8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 22,
                        fontWeight: 700,
                        color: '#2b66c3',
                      }}
                    >
                      {f.author.slice(0, 1)}
                    </div>
                    <div style={{ fontWeight: 700, color: '#0000cc', fontSize: 12 }}>{f.author}</div>
                    {f.author === currentThread.author && (
                      <span style={{ background: '#2f7bd1', color: '#fff', fontSize: 10, padding: '0 4px', borderRadius: 2 }}>
                        楼主
                      </span>
                    )}
                    <div style={{ fontSize: 11, color: '#666' }}>{f.level}</div>
                    <div style={{ fontSize: 10, color: '#999' }}>IP: {f.ip}</div>
                  </div>
                  <div className="w10-tb-post-body">
                    <div className="w10-tb-post-text">{f.text}</div>
                    <div>
                      <div className="w10-tb-post-foot">
                        <span>{f.floor}楼</span>
                        <span>{f.time}</span>
                      </div>
                      {(f.lzl.length > 0 || f.floor === 1) && (
                        <div className="w10-tb-lzl">
                          {f.lzl.map((s) => (
                            <div key={s.id} className="w10-tb-lzl-item">
                              <b style={{ color: '#0000cc' }}>{s.author}：</b>
                              <span>{s.text}</span>
                              <span style={{ color: '#999', marginLeft: 8, fontSize: 11 }}>{s.time}</span>
                            </div>
                          ))}
                          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                            <input
                              type="text"
                              value={lzlDraft[f.floor] || ''}
                              onChange={(e) => setLzlDraft((p) => ({ ...p, [f.floor]: e.target.value }))}
                              placeholder="我也说一句..."
                              style={{ flex: 1, height: 22, border: '1px solid #c3d4e8', padding: '0 5px', fontSize: 12 }}
                            />
                            <button type="button" className="w10-bd-su" style={{ height: 22, fontSize: 11, width: 48 }} onClick={() => handleAddLzl(f.floor)}>
                              发表
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

            <form
              onSubmit={handleAddFloor}
              style={{ marginTop: 14, background: '#f5f8fc', border: '1px solid #d5e2f2', padding: 12 }}
            >
              <div style={{ fontWeight: 700, color: '#1d4c9c', marginBottom: 6 }}>发表回复</div>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={4}
                placeholder="输入你的回复内容..."
                style={{ width: '100%', border: '1px solid #b5cde8', padding: 6, marginBottom: 8, boxSizing: 'border-box', fontFamily: 'inherit' }}
              />
              <button type="submit" className="w10-dz-btn">发 表</button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
