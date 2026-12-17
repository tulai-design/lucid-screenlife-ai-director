import React, { useMemo, useState } from 'react';
import type { Web2010SiteProps } from './types';

interface AdPost {
  no: number;
  name: string;
  title?: string;
  cookie: string;
  time: string;
  body: string;
  sage?: boolean;
  img?: { src: string; filename: string; info: string };
}

interface AdThread {
  board: string;
  op: AdPost;
  replies: AdPost[];
  omitted?: number;
}

const BOARDS = [
  { id: 'z', name: '综合版1', sub: '欢迎来到 A岛匿名版 (kukuku.cc) · 请勿讨论违法违规内容' },
  { id: 'g', name: '怪谈', sub: '深夜都市传说 / 灵异经历 / 细思极恐 · 胆小勿入' },
  { id: 'h', name: '欢乐恶搞', sub: '段子 / 吐槽 / 2010 热门梗' },
  { id: 'a', name: '动画', sub: '2010 十月新番讨论 · 俺妹 / 魔法禁书目录II / 天降之物F' },
  { id: 'v', name: '游戏综合', sub: 'PC / 主机 / 掌机 / 网游交流' },
  { id: 'd', name: '日常', sub: '树洞 / 大学生活 / 宵夜打卡' },
];

const INITIAL_AD_THREADS: AdThread[] = [
  {
    board: 'z',
    omitted: 11,
    op: {
      no: 1048291,
      name: '无名氏',
      title: '2010十月新番大家都在追哪几部？',
      cookie: '9fK2mP1',
      time: '2010/10/18(一)20:14:08',
      img: { src: '/thunder5/icon.png', filename: '1287404048192.png', info: '(14 KB, 128x128)' },
      body: '刚用迅雷 5.9 挂完《我的妹妹哪有这么可爱》第3话和《魔禁II》第2话。\n>顺便吐槽一下今晚学校网速只有 380KB/s\n肥哥们还有什么推荐的吗？',
    },
    replies: [
      {
        no: 1048304,
        name: '无名氏',
        cookie: '3aV8nL0',
        time: '2010/10/18(一)20:19:42',
        body: '>>No.1048291\n《吊带袜天使》神作预定！还有《只有神知道的世界》也不错。',
      },
      {
        no: 1048319,
        name: '无名氏',
        cookie: '7cR1qW5',
        time: '2010/10/18(一)20:33:11',
        body: '>380KB/s\n知足吧，我们宿舍 1M 电信宽带四个人分，看优酷都要缓冲半天 (;´Д`)',
      },
      {
        no: 1048342,
        name: '无名氏',
        cookie: '9fK2mP1',
        time: '2010/10/18(一)21:02:55',
        body: '>>No.1048319\n摸摸楼上，我也是趁室友去打 CF 才抢到这点带宽的。',
      },
    ],
  },
  {
    board: 'g',
    omitted: 6,
    op: {
      no: 1048402,
      name: '无名氏',
      title: '【实时】老校区西楼 402 的铁锁刚才好像自己响了',
      cookie: 'X4m9bT2',
      time: '2010/10/18(一)21:48:19',
      body: '不是编的，我住在西楼 401。\n刚才去水房打水路过 402，门缝底下居然有一点点 CRT 显示器的蓝光。\n>我敲了两下门，里面的风扇声立刻停了\n有肥哥在贴吧看过 402 的帖子吗？我现在有点不敢睡觉。',
    },
    replies: [
      {
        no: 1048415,
        name: '无名氏',
        cookie: 'K2p0zE8',
        time: '2010/10/18(一)21:52:04',
        body: '>>No.1048402\n赶紧找宿管一起去看，别一个人开门！记得拍照发图！',
      },
      {
        no: 1048428,
        name: '无名氏',
        cookie: 'Q8w3jY6',
        time: '2010/10/18(一)22:05:37',
        sage: true,
        body: '>>No.1048402\n>2010年了还编这种贴吧钓鱼文\nsage了，无图言屌 (ﾟ∀。)',
      },
    ],
  },
  {
    board: 'h',
    op: {
      no: 1048500,
      name: '无名氏',
      title: '有没有人和我一样每次下东西都卡在 99.8%',
      cookie: 'M5n7hB3',
      time: '2010/10/18(一)21:11:02',
      body: '842MB 的文件，前 840MB 二十分钟下完，最后 1.6MB 挂了一整晚 0 KB/s。\n迅雷：正在寻找候选资源……\n我：(ノ｀Д´)ノ',
    },
    replies: [
      {
        no: 1048509,
        name: '无名氏',
        cookie: 'R1d4vC9',
        time: '2010/10/18(一)21:16:40',
        body: '经典操作：直接把 `.td` 后缀改掉强行解压（然后喜提 CRC 校验失败）',
      },
    ],
  },
];

function randomCookie(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 7; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export const AIslandSite: React.FC<Web2010SiteProps> = ({ onNavigate }) => {
  const [threads, setThreads] = useState<AdThread[]>(INITIAL_AD_THREADS);
  const [boardId, setBoardId] = useState('z');
  const [openThreadNo, setOpenThreadNo] = useState<number | null>(null);
  const [theme, setTheme] = useState<'futaba' | 'yotsuba-b'>('futaba');
  const [cookie, setCookie] = useState('8xP4kQ2');
  const [nextNo, setNextNo] = useState(1048520);
  const [name, setName] = useState('无名氏');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sageChecked, setSageChecked] = useState(false);
  const [expandedImgs, setExpandedImgs] = useState<Record<number, boolean>>({});
  const [preview, setPreview] = useState<{ post: AdPost; x: number; y: number } | null>(null);

  const board = BOARDS.find((b) => b.id === boardId) ?? BOARDS[0];

  const allPostsMap = useMemo(() => {
    const map = new Map<number, AdPost>();
    for (const t of threads) {
      map.set(t.op.no, t.op);
      for (const r of t.replies) map.set(r.no, r);
    }
    return map;
  }, [threads]);

  const boardThreads = useMemo(
    () => threads.filter((t) => (boardId === 'z' ? true : t.board === boardId)),
    [threads, boardId],
  );

  const activeThread = useMemo(
    () => (openThreadNo !== null ? threads.find((t) => t.op.no === openThreadNo) ?? null : null),
    [threads, openThreadNo],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    const isSage = sageChecked || email.trim().toLowerCase() === 'sage';
    const no = nextNo;
    setNextNo((n) => n + 1);
    const post: AdPost = {
      no,
      name: name.trim() || '无名氏',
      title: title.trim() || undefined,
      cookie,
      time: '2010/10/18(一)22:18:05',
      body: body.trim(),
      sage: isSage,
    };

    if (activeThread) {
      setThreads((prev) => {
        const updated = prev.map((t) =>
          t.op.no === activeThread.op.no ? { ...t, replies: [...t.replies, post] } : t,
        );
        if (!isSage) {
          const idx = updated.findIndex((t) => t.op.no === activeThread.op.no);
          if (idx > 0) {
            const [item] = updated.splice(idx, 1);
            updated.unshift(item);
          }
        }
        return updated;
      });
    } else {
      const newThread: AdThread = {
        board: boardId,
        op: { ...post, title: post.title || '无标题' },
        replies: [],
      };
      setThreads((prev) => [newThread, ...prev]);
    }
    setTitle('');
    setBody('');
    setEmail('');
    setSageChecked(false);
  };

  const renderBody = (text: string) =>
    text.split('\n').map((line, i) => {
      const refMatch = line.match(/^(>>No\.(\d+))(.*)$/);
      if (refMatch) {
        const refNo = Number(refMatch[2]);
        const target = allPostsMap.get(refNo);
        return (
          <div key={i}>
            <button
              type="button"
              className="w10-ad-ref"
              onMouseEnter={(e) => {
                if (target) setPreview({ post: target, x: e.clientX + 14, y: e.clientY + 12 });
              }}
              onMouseMove={(e) => {
                if (target) setPreview({ post: target, x: e.clientX + 14, y: e.clientY + 12 });
              }}
              onMouseLeave={() => setPreview(null)}
              onClick={() => {
                setBody((b) => (b ? `${b}\n>>No.${refNo}\n` : `>>No.${refNo}\n`));
              }}
            >
              {refMatch[1]}
            </button>
            {refMatch[3]}
          </div>
        );
      }
      if (line.startsWith('>')) {
        return (
          <div key={i} className="w10-ad-quote">
            {line}
          </div>
        );
      }
      return <div key={i}>{line || '\u00A0'}</div>;
    });

  const renderPostHeader = (post: AdPost, opCookie: string, isOp: boolean) => (
    <div className="w10-ad-hdr">
      <input type="checkbox" style={{ verticalAlign: 'middle', marginRight: 4 }} />
      {post.title && <span className="w10-ad-subj">{post.title}</span>}
      <span className="w10-ad-name">{post.name}</span>
      <span>{post.time}</span>
      <span style={{ marginLeft: 6 }}>ID:{post.cookie}</span>
      {!isOp && post.cookie === opCookie && <span className="w10-ad-po">PO</span>}
      {post.sage && <span className="w10-ad-sage">[SAGE]</span>}
      <button
        type="button"
        className="w10-ad-link"
        style={{ marginLeft: 6, color: 'inherit' }}
        onClick={() => setBody((b) => (b ? `${b}\n>>No.${post.no}\n` : `>>No.${post.no}\n`))}
      >
        No.{post.no}
      </button>
      {isOp && !activeThread && (
        <span style={{ marginLeft: 8 }}>
          [<button type="button" className="w10-ad-link" onClick={() => setOpenThreadNo(post.no)}>回应</button>]
        </span>
      )}
    </div>
  );

  const listToRender = activeThread ? [activeThread] : boardThreads;

  return (
    <div className={`w10-ad ${theme === 'yotsuba-b' ? 'yotsuba-b' : ''}`}>
      {/* Board Bar */}
      <div className="w10-ad-boardbar">
        <div>
          [{' '}
          {BOARDS.map((b, i) => (
            <React.Fragment key={b.id}>
              {i > 0 && ' / '}
              <button
                type="button"
                className="w10-ad-link"
                style={b.id === boardId && !activeThread ? { fontWeight: 700, textDecoration: 'underline' } : undefined}
                onClick={() => { setBoardId(b.id); setOpenThreadNo(null); }}
              >
                {b.name}
              </button>
            </React.Fragment>
          ))}{' '}
          ]
        </div>
        <div>
          [ 当前饼干: <b>{cookie}</b>{' '}
          <button type="button" className="w10-ad-link" onClick={() => setCookie(randomCookie())}>重抽</button> ] [
          <button
            type="button"
            className="w10-ad-link"
            onClick={() => setTheme((t) => (t === 'futaba' ? 'yotsuba-b' : 'futaba'))}
          >
            {theme === 'futaba' ? '蓝底风格' : '传统黄底'}
          </button>
          ] [
          <button type="button" className="w10-ad-link" onClick={() => onNavigate('hao123')}>hao123</button>]
        </div>
      </div>

      {/* Board Header */}
      <div className="w10-ad-title">
        /{board.id}/ - {board.name}
      </div>
      <div className="w10-ad-subtitle">{board.sub}</div>

      {activeThread && (
        <div className="w10-ad-modebar">
          回应模式 &nbsp; [
          <button
            type="button"
            className="w10-ad-link"
            style={{ color: '#ffffff' }}
            onClick={() => setOpenThreadNo(null)}
          >
            返回版面
          </button>
          ]
        </div>
      )}

      {/* Post / Reply Form */}
      <form onSubmit={handleSubmit}>
        <table className="w10-ad-form">
          <tbody>
            <tr>
              <th>名 称</th>
              <td>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} style={{ width: 220 }} />
              </td>
            </tr>
            <tr>
              <th>E-mail</th>
              <td>
                <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="填 sage 不顶串" style={{ width: 160 }} />{' '}
                <label style={{ fontSize: 11 }}>
                  <input type="checkbox" checked={sageChecked} onChange={(e) => setSageChecked(e.target.checked)} /> SAGE
                </label>
              </td>
            </tr>
            <tr>
              <th>标 题</th>
              <td>
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: 220 }} />{' '}
                <button type="submit" style={{ fontSize: 12, padding: '1px 10px' }}>送 出</button>
              </td>
            </tr>
            <tr>
              <th>正 文</th>
              <td>
                <textarea
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="支持 >绿字引用 与 >>No.串号"
                  style={{ width: 310 }}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </form>

      {/* Thread Stream */}
      {listToRender.map((thread) => {
        const shownReplies = activeThread ? thread.replies : thread.replies.slice(-3);
        const hiddenCount = activeThread ? 0 : (thread.omitted || 0) + Math.max(0, thread.replies.length - 3);
        const expanded = !!expandedImgs[thread.op.no];
        return (
          <div key={thread.op.no} className="w10-ad-thread">
            <div className="w10-ad-op">
              {thread.op.img && (
                <div style={{ fontSize: 11, color: '#666', marginBottom: 2 }}>
                  档名：{thread.op.img.filename} {thread.op.img.info}
                </div>
              )}
              {thread.op.img && (
                <img
                  src={thread.op.img.src}
                  alt=""
                  className="w10-ad-thumb"
                  style={{ width: expanded ? 128 : 68, height: 'auto' }}
                  onClick={() => setExpandedImgs((p) => ({ ...p, [thread.op.no]: !p[thread.op.no] }))}
                />
              )}
              {renderPostHeader(thread.op, thread.op.cookie, true)}
              <div className="w10-ad-body">{renderBody(thread.op.body)}</div>
            </div>

            {hiddenCount > 0 && (
              <div className="w10-ad-omitted">
                回应有 {hiddenCount} 篇被省略。要阅读所有回应请按下{' '}
                <button type="button" className="w10-ad-link" onClick={() => setOpenThreadNo(thread.op.no)}>
                  此处
                </button>
                。
              </div>
            )}

            {shownReplies.map((r) => (
              <div key={r.no} className="w10-ad-reply">
                {renderPostHeader(r, thread.op.cookie, false)}
                <div className="w10-ad-body">{renderBody(r.body)}</div>
              </div>
            ))}
          </div>
        );
      })}

      {/* Hover Quote Preview */}
      {preview && (
        <div className="w10-ad-preview" style={{ left: preview.x, top: preview.y }}>
          <div className="w10-ad-hdr">
            <span className="w10-ad-name">{preview.post.name}</span>
            <span>ID:{preview.post.cookie}</span>
            <span style={{ marginLeft: 6 }}>No.{preview.post.no}</span>
          </div>
          <div className="w10-ad-body">{preview.post.body}</div>
        </div>
      )}

      <div style={{ textAlign: 'center', fontSize: 11, color: '#707070', marginTop: 18, paddingTop: 8, borderTop: '1px solid #d9bfb7' }}>
        - A岛匿名版 (kukuku.cc) · 仿 Futaba / 4chan 风格 · &copy;2010 -
      </div>
    </div>
  );
};
