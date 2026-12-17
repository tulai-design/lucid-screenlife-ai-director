import React, { useMemo, useState } from 'react';
import type { Web2010SiteProps } from './types';

interface DzPost {
  id: string;
  author: string;
  group: string;
  threads: number;
  posts: number;
  credits: number;
  time: string;
  text: string;
  sig?: string;
}

interface DzThread {
  id: string;
  forumId: string;
  tag: string;
  title: string;
  author: string;
  date: string;
  views: number;
  pin?: 1 | 3;
  digest?: boolean;
  hot?: boolean;
  posts: DzPost[];
}

const DZ_SECTIONS = [
  {
    name: '综合讨论区',
    forums: [
      { id: 'announce', name: '站务公告与帮助', desc: '社区规则、新手报到、建议反馈', isNew: false, threads: 184, posts: 1920, last: 'Discuz! X1.5 升级完成公告' },
      { id: 'water', name: '灌水茶馆 · 校园生活', desc: '天南海北随便聊，2010 校园与网吧日常', isNew: true, threads: 12410, posts: 148200, last: '昨晚停电你们宿舍都在干嘛？' },
    ],
  },
  {
    name: '单机与网游交流',
    forums: [
      { id: 'cf', name: '穿越火线 / DNF 专区', desc: '战队招募、爆破点位攻略、补丁分享', isNew: true, threads: 8420, posts: 94120, last: '【招募】北京一区战队招收活跃步枪手' },
      { id: 'soft', name: 'Win7 美化与软件资源', desc: '迅雷 5.9、QQ 影音、Photoshop CS4 技巧交流', isNew: true, threads: 3190, posts: 40272, last: '【分享】迅雷 5.9.13 经典去广告配置' },
    ],
  },
];

const INITIAL_DZ_THREADS: DzThread[] = [
  {
    id: 'dz-1',
    forumId: 'cf',
    tag: '招募',
    title: '【官方置顶】北京一区「星火战队」长期招收活跃步枪手/狙击手',
    author: 'Admin',
    date: '2010-10-01',
    views: 4821,
    pin: 3,
    hot: true,
    posts: [
      {
        id: 'p1',
        author: 'Admin',
        group: '超级版主',
        threads: 142,
        posts: 3891,
        credits: 9840,
        time: '2010-10-01 10:15',
        text: '要求：\n1. 禁止使用任何外挂/透视，一经发现永久踢出；\n2. 有YY语音或QQ群，每晚 20:00 定期组织战队赛；\n3. 军衔下士以上，熟悉沙漠灰、黑色城镇、供电所。\n\n回帖留下你的游戏ID和常用武器！',
        sig: '—— 三亿鼠标的枪战梦想 | 星火游戏社区 Powered by Discuz! X1.5',
      },
      {
        id: 'p2',
        author: '网吧五连坐',
        group: '高级会员',
        threads: 28,
        posts: 412,
        credits: 1260,
        time: '2010-10-18 21:05',
        text: 'ID：冰封のAK，少尉3，擅长M4A1-S和AK47-B，每晚基本在线，求收留！',
        sig: '不抛弃，不放弃。',
      },
    ],
  },
  {
    id: 'dz-2',
    forumId: 'soft',
    tag: '教程',
    title: '【精华】迅雷 5.9.13 经典蓝版与 QQ 影音 3.x 装机必备设置指南',
    author: '极客小飞',
    date: '2010-10-12',
    views: 6290,
    pin: 1,
    digest: true,
    hot: true,
    posts: [
      {
        id: 'p3',
        author: '极客小飞',
        group: '版主',
        threads: 96,
        posts: 1840,
        credits: 5420,
        time: '2010-10-12 14:22',
        text: '实测 Windows 7 旗舰版下最稳定的下载+播放组合：\n1. 迅雷 5.9.13：把最大同时任务数设为 5，磁盘缓存 2-16MB，关闭开机自启；\n2. QQ 影音 3.x：默认炫黑时尚皮肤，开启硬件高清加速，RMVB/MKV 零卡顿。\n\n觉得有用的兄弟记得顶一下！',
        sig: '科技改变生活 · Windows 7 Ultimate RTM',
      },
    ],
  },
  {
    id: 'dz-3',
    forumId: 'water',
    tag: '怪谈',
    title: '有没有人听说过老校区 402 宿舍去年的那份备份压缩包？',
    author: '夜猫子2010',
    date: '2010-10-18',
    views: 912,
    hot: true,
    posts: [
      {
        id: 'p4',
        author: '夜猫子2010',
        group: '中级会员',
        threads: 11,
        posts: 129,
        credits: 480,
        time: '2010-10-18 21:44',
        text: '刚才在百度贴吧看到有人发帖问402，我记得去年好像在 A岛匿名版 也有人提过一次，说密码是六位数字……',
      },
    ],
  },
];

const FLOOR_NAMES = ['楼主', '沙发', '板凳', '地板'];

export const DiscuzSite: React.FC<Web2010SiteProps> = ({ onNavigate }) => {
  const [threads, setThreads] = useState<DzThread[]>(INITIAL_DZ_THREADS);
  const [forumId, setForumId] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'digest' | 'hot'>('all');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTag, setNewTag] = useState('讨论');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [replyText, setReplyText] = useState('');
  const [loggedUser, setLoggedUser] = useState<string | null>('Administrator');

  const allForums = useMemo(() => DZ_SECTIONS.flatMap((s) => s.forums), []);
  const currentForum = allForums.find((f) => f.id === forumId) ?? null;
  const currentThread = threads.find((t) => t.id === threadId) ?? null;

  const visibleThreads = useMemo(() => {
    const base = threads.filter((t) => (!forumId ? true : t.forumId === forumId));
    if (filter === 'digest') return base.filter((t) => t.digest);
    if (filter === 'hot') return base.filter((t) => t.hot);
    return base;
  }, [threads, forumId, filter]);

  const handleCreateThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newBody.trim()) return;
    const t: DzThread = {
      id: `dz-${Date.now()}`,
      forumId: forumId || 'water',
      tag: newTag,
      title: newTitle.trim(),
      author: loggedUser || '游客',
      date: '2010-10-18',
      views: 1,
      posts: [
        {
          id: `p-${Date.now()}`,
          author: loggedUser || '游客',
          group: '新手上路',
          threads: 1,
          posts: 1,
          credits: 10,
          time: '2010-10-18 22:18',
          text: newBody.trim(),
        },
      ],
    };
    setThreads((prev) => [t, ...prev]);
    setNewTitle('');
    setNewBody('');
    setShowNewModal(false);
  };

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !currentThread) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.id !== currentThread.id
          ? t
          : {
              ...t,
              posts: [
                ...t.posts,
                {
                  id: `p-${Date.now()}`,
                  author: loggedUser || '游客',
                  group: '新手上路',
                  threads: 1,
                  posts: 2,
                  credits: 12,
                  time: '2010-10-18 22:19',
                  text: replyText.trim(),
                },
              ],
            },
      ),
    );
    setReplyText('');
  };

  return (
    <div className="w10-dz">
      <div className="w10-dz-toptb">
        <div className="w10-dz-wp" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>设为首页 | 收藏本站</span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="w10-dz-link" onClick={() => onNavigate('hao123')}>hao123</button>
            <button type="button" className="w10-dz-link" onClick={() => onNavigate('tieba')}>百度贴吧</button>
            <button type="button" className="w10-dz-link" onClick={() => onNavigate('aisland')}>A岛匿名版</button>
          </div>
        </div>
      </div>

      <div className="w10-dz-hd">
        <div className="w10-dz-wp">
          <div className="w10-dz-hd-top">
            <div
              style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'var(--w7-cur-pointer, pointer)' }}
              onClick={() => { setForumId(null); setThreadId(null); }}
            >
              <img src="/web2010/discuz_logo.png" alt="Discuz!" height={46} />
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#1d5ca1' }}>星火游戏社区</div>
                <div style={{ fontSize: 11, color: '#777' }}>bbs.discuz.net · Discuz! X1.5 默认风格</div>
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12 }}>
              {loggedUser ? (
                <div>
                  <b>{loggedUser}</b> | 用户组: <span style={{ color: '#246bb8' }}>新手上路</span> | 积分: 12 |{' '}
                  <button type="button" className="w10-dz-link" onClick={() => setLoggedUser(null)}>退出</button>
                </div>
              ) : (
                <button type="button" className="w10-dz-btn" onClick={() => setLoggedUser('Administrator')}>
                  一键登录
                </button>
              )}
            </div>
          </div>

          <div className="w10-dz-nv">
            {['门户', '论坛', '群组', '家园', '排行榜'].map((m) => (
              <button
                key={m}
                type="button"
                className={`w10-dz-nv-item ${m === '论坛' ? 'active' : ''}`}
                onClick={() => { setForumId(null); setThreadId(null); }}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="w10-dz-scbar">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="text" placeholder="请输入搜索内容" style={{ height: 22, width: 210, border: '1px solid #9db6d0', padding: '0 6px' }} />
              <button type="button" className="w10-dz-btn" onClick={() => onNavigate('baidu', 'Discuz')}>搜索</button>
            </div>
            <div style={{ fontSize: 11, color: '#666' }}>
              热搜：<button type="button" className="w10-dz-link" onClick={() => setForumId('cf')}>穿越火线</button>{' '}
              <button type="button" className="w10-dz-link" onClick={() => setForumId('soft')}>迅雷5.9</button>{' '}
              <button type="button" className="w10-dz-link" onClick={() => setForumId('water')}>402宿舍</button>
            </div>
          </div>
        </div>
      </div>

      <div className="w10-dz-wp">
        {/* Breadcrumb */}
        <div style={{ marginBottom: 8, fontSize: 12, color: '#666' }}>
          <button type="button" className="w10-dz-link" onClick={() => { setForumId(null); setThreadId(null); }}>论坛首页</button>
          {currentForum && (
            <>
              {' › '}
              <button type="button" className="w10-dz-link" onClick={() => setThreadId(null)}>{currentForum.name}</button>
            </>
          )}
          {currentThread && <> › {currentThread.title}</>}
        </div>

        {/* View 1: Forum Index */}
        {!currentForum && !currentThread && (
          <>
            <div style={{ fontSize: 12, color: '#666', marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
              <span>今日: <b>1,428</b> | 昨日: <b>3,891</b> | 帖子: <b>284,512</b> | 会员: <b>42,109</b></span>
              <span>欢迎新会员: <b style={{ color: '#246bb8' }}>暗夜孤星</b></span>
            </div>
            {DZ_SECTIONS.map((sec) => (
              <div key={sec.name} className="w10-dz-bm">
                <div className="w10-dz-bm-h">
                  <span>{sec.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 400 }}>分区版主: Admin</span>
                </div>
                {sec.forums.map((f) => (
                  <div key={f.id} className="w10-dz-fl-row">
                    <img
                      src={f.isNew ? '/web2010/dz_forum_new.gif' : '/web2010/dz_forum.gif'}
                      alt=""
                      width={31}
                      height={29}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <button
                        type="button"
                        className="w10-dz-link"
                        style={{ fontSize: 14, fontWeight: 700 }}
                        onClick={() => { setForumId(f.id); setFilter('all'); }}
                      >
                        {f.name}
                      </button>
                      <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>{f.desc}</div>
                    </div>
                    <div style={{ width: 96, textAlign: 'right', fontSize: 12, color: '#666' }}>
                      <span style={{ color: '#246bb8' }}>{f.threads}</span> / {f.posts}
                    </div>
                    <div style={{ width: 190, fontSize: 11, color: '#666', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {f.last}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </>
        )}

        {/* View 2: Thread List */}
        {currentForum && !currentThread && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <button type="button" className="w10-dz-btn" onClick={() => setShowNewModal(true)}>发新帖</button>
              <div style={{ display: 'flex', gap: 10 }}>
                {(['all', 'hot', 'digest'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="w10-dz-link"
                    style={filter === k ? { fontWeight: 700, color: '#cc0000' } : undefined}
                    onClick={() => setFilter(k)}
                  >
                    {k === 'all' ? '全部主题' : k === 'hot' ? '热门' : '精华'}
                  </button>
                ))}
              </div>
            </div>
            <div className="w10-dz-bm">
              <div className="w10-dz-bm-h">
                <span>{currentForum.name}</span>
                <span style={{ fontSize: 11, fontWeight: 400 }}>{currentForum.desc}</span>
              </div>
              {visibleThreads.map((t) => (
                <div key={t.id} className="w10-dz-fl-row" style={{ padding: '7px 12px' }}>
                  <img
                    src={
                      t.pin === 3
                        ? '/web2010/dz_pin_3.gif'
                        : t.pin === 1
                          ? '/web2010/dz_pin_1.gif'
                          : '/web2010/dz_folder_common.gif'
                    }
                    alt=""
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ color: '#246bb8' }}>[{t.tag}]</span>
                    <button
                      type="button"
                      className="w10-dz-link"
                      style={{ color: t.pin ? '#cc0000' : '#222', fontWeight: t.pin ? 700 : 400, fontSize: 13 }}
                      onClick={() => setThreadId(t.id)}
                    >
                      {t.title}
                    </button>
                    {t.digest && <img src="/web2010/dz_digest_1.gif" alt="精" />}
                    {t.hot && <img src="/web2010/dz_hot_3.gif" alt="热" />}
                  </div>
                  <div style={{ width: 96, fontSize: 11, color: '#666' }}>
                    <div>{t.author}</div>
                    <div style={{ color: '#999' }}>{t.date}</div>
                  </div>
                  <div style={{ width: 72, textAlign: 'right', fontSize: 11, color: '#666' }}>
                    <b style={{ color: '#246bb8' }}>{t.posts.length - 1}</b> / {t.views}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* View 3: Thread Detail */}
        {currentThread && (
          <>
            <div className="w10-dz-bm">
              <div className="w10-dz-bm-h">
                <span style={{ color: '#000', fontSize: 14 }}>[{currentThread.tag}] {currentThread.title}</span>
                <span style={{ fontSize: 11, fontWeight: 400 }}>查看: {currentThread.views} | 回复: {currentThread.posts.length - 1}</span>
              </div>
              {currentThread.posts.map((p, idx) => (
                <div key={p.id} className="w10-dz-post">
                  <div className="w10-dz-pls">
                    <div style={{ fontWeight: 700, borderBottom: '1px dashed #c2d5e3', paddingBottom: 4, marginBottom: 8 }}>
                      {p.author}
                    </div>
                    <div
                      style={{
                        width: 96,
                        height: 96,
                        margin: '0 auto 8px',
                        background: '#ffffff',
                        border: '1px solid #c2d5e3',
                        padding: 3,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 30,
                        fontWeight: 700,
                        color: '#246bb8',
                      }}
                    >
                      {p.author.slice(0, 1)}
                    </div>
                    <div style={{ textAlign: 'center', fontSize: 11, color: '#336699', marginBottom: 4 }}>{p.group}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', textAlign: 'center', fontSize: 11, borderTop: '1px dashed #c2d5e3', paddingTop: 6 }}>
                      <div><b>{p.threads}</b><div style={{ color: '#777' }}>主题</div></div>
                      <div><b>{p.posts}</b><div style={{ color: '#777' }}>帖子</div></div>
                      <div><b>{p.credits}</b><div style={{ color: '#777' }}>积分</div></div>
                    </div>
                  </div>
                  <div className="w10-dz-plc">
                    <div>
                      <div className="w10-dz-pi">
                        <span>发表于 {p.time}</span>
                        <b style={{ color: idx === 0 ? '#cc0000' : '#336699' }}>{FLOOR_NAMES[idx] || `${idx + 1}#`}</b>
                      </div>
                      <div style={{ fontSize: 14, lineHeight: '22px', whiteSpace: 'pre-wrap', color: '#222' }}>{p.text}</div>
                    </div>
                    {p.sig && (
                      <div style={{ marginTop: 18, paddingTop: 6, borderTop: '1px dashed #cdcdcd', fontSize: 11, color: '#777' }}>
                        {p.sig}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form onSubmit={handleReply} className="w10-dz-bm" style={{ padding: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>快速回复主题</div>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={4}
                style={{ width: '100%', border: '1px solid #c2d5e3', padding: 6, marginBottom: 8, boxSizing: 'border-box', fontFamily: 'inherit' }}
              />
              <button type="submit" className="w10-dz-btn">发表回复</button>
            </form>
          </>
        )}

        <div style={{ textAlign: 'center', fontSize: 11, color: '#666', paddingTop: 10, borderTop: '1px solid #cdcdcd' }}>
          Powered by <b>Discuz! X1.5</b> &copy; 2001-2010 Comsenz Inc.
        </div>
      </div>

      {/* New Thread Inline Modal */}
      {showNewModal && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}
          onClick={() => setShowNewModal(false)}
        >
          <form
            className="w10-dz-bm"
            style={{ width: 420, padding: 14 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateThread}
          >
            <div style={{ fontWeight: 700, fontSize: 14, color: '#246bb8', marginBottom: 10 }}>发表新主题</div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <select value={newTag} onChange={(e) => setNewTag(e.target.value)} style={{ height: 26, border: '1px solid #c2d5e3' }}>
                <option value="讨论">讨论</option>
                <option value="求助">求助</option>
                <option value="分享">分享</option>
                <option value="灌水">灌水</option>
              </select>
              <input
                type="text"
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="请输入主题标题..."
                style={{ flex: 1, height: 26, border: '1px solid #c2d5e3', padding: '0 6px' }}
              />
            </div>
            <textarea
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              rows={5}
              placeholder="请输入帖子内容..."
              style={{ width: '100%', border: '1px solid #c2d5e3', padding: 6, marginBottom: 10, boxSizing: 'border-box', fontFamily: 'inherit' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="submit" className="w10-dz-btn">发新帖</button>
              <button type="button" className="w10-bd-su" style={{ height: 24, fontSize: 12 }} onClick={() => setShowNewModal(false)}>取消</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
