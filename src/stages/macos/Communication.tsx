import { useState, useEffect, useRef } from 'react';
import {
  CalendarDays,
  Camera,
  ChevronRight,
  Contact,
  Ellipsis,
  FileText,
  FolderClosed,
  Image,
  Inbox,
  Mail as MailIcon,
  Menu,
  MessageCircle,
  MessagesSquare,
  Mic,
  MicOff,
  Monitor,
  Phone,
  PhoneOff,
  Plus,
  Search,
  Send,
  Smile,
  Sparkles,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  Button as GlassButton,
  Checkbox,
  Combobox,
  Glass,
  Input as GlassInput,
  Modal,
  RadioGroup,
  ScrollArea,
  Sheet,
  Spinner,
  Stepper,
} from 'glisse';
import { MacLayout } from './MacLayout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { elapsed, people, photos, self, type IM, type Item, type Thread } from './desktop';
import type { Mac } from './useMac';
import './communication.css';

const pic = (name: string) => people[name as keyof typeof people] ?? self;
const last = (t: Thread) =>
  t.draft ? '[草稿] ' + t.draft : t.items.at(-1)?.text || (t.items.length ? '[图片]' : '');
function Card({ m, item }: { m: Mac; item: Item }) {
  if (item.photo !== undefined)
    return (
      <Button aria-label="打开照片" onClick={() => m.follow(item)}>
        <img className="ma-shot" src={photos[item.photo].src} alt="" />
      </Button>
    );
  if (item.link) {
    const Icon = item.link === 'calendar' ? CalendarDays : item.link === 'notes' ? FileText : Monitor;
    return (
      <Button className="ma-card" onClick={() => m.follow(item)}>
        <Icon size={25} />
        <span>
          {item.text}
          <small>
            {item.link === 'calendar'
              ? '日程邀请 · 青岛栈桥'
              : item.link === 'notes'
                ? '在线文档 · 阿泽分享'
                : 'safari · 海边照相馆'}
          </small>
        </span>
        <ChevronRight size={15} />
      </Button>
    );
  }
  return <p>{item.text}</p>;
}
export function Chat({ m, app }: { m: Mac; app: IM }) {
  const wx = app === 'wechat',
    fs = app === 'feishu',
    sms = app === 'messages';
  const [query, search] = useState('');
  const [tray, show] = useState<'emoji' | 'photo' | 'info'>();
  const [contacts, list] = useState(false);
  const [history, find] = useState('');
  const [script, edit] = useState(false);
  const [line, write] = useState('五点半，老地方见。');
  const [rate, setRate] = useState(9);
  const [running, perform] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const threads = m.threads[app],
    t = threads.find((t) => t.name === m.current[app])!;
  const draft = t.draft ?? '';
  const change = (value: string) => m.editChat(app, t.name, (c) => ({ ...c, draft: value }));
  function send(photo?: number) {
    if (running || (!draft.trim() && photo === undefined)) return;
    m.message(app, t, photo === undefined ? { text: draft.trim() } : { text: '', photo });
    show(undefined);
    editor.current?.focus();
  }
  useEffect(() => {
    if (!running) return;
    const chars = Array.from(line);
    let i = 0;
    const timer = window.setInterval(() => {
      change(draft + chars.slice(0, ++i).join(''));
      if (i >= chars.length) perform(false);
    }, 1000 / rate);
    return () => window.clearInterval(timer);
  }, [running, t.name, rate]);
  useEffect(() => {
    perform(false);
    find('');
    show(undefined);
  }, [t.name]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [t.name, t.items.length, tray, history]);
  const choose = (name: string) => {
    m.chat(app, name);
    search('');
    list(false);
  };
  const results = threads.filter((c) => c.name.includes(query) || c.items.some((i) => i.text.includes(query)));
  return (
    <div className="ma-chat" data-brand={app}>
      {!sms && (
        <nav>
          <Button aria-label="个人资料" onClick={() => m.open('settings')}>
            <img src={self} alt="" />
          </Button>
          <Button aria-label="会话列表" aria-pressed={!contacts} onClick={() => list(false)}>
            {wx ? <MessagesSquare fill={!contacts ? 'currentColor' : 'none'} /> : <MessageCircle />}
            {fs && '消息'}
          </Button>
          <Button aria-label="通讯录" aria-pressed={contacts} onClick={() => list(true)}>
            <Contact />
            {fs && '通讯录'}
          </Button>
          {fs ? (
            <>
              <Button onClick={m.meeting}>
                <CalendarDays />
                日历
              </Button>
              <Button onClick={() => m.documentAt(0)}>
                <FileText />
                云文档
              </Button>
              <Button onClick={() => m.open('facetime')}>
                <Video />
                会议
              </Button>
              <Button onClick={() => m.open('mail')}>
                <MailIcon />
                邮箱
              </Button>
            </>
          ) : (
            <>
              <Button aria-label="收藏图片" onClick={() => m.open('photos')}>
                <FolderClosed />
              </Button>
              <Button aria-label="文件" onClick={() => m.files('下载')}>
                <FileText />
              </Button>
            </>
          )}
          <Button aria-label="更多设置" onClick={() => m.open('settings')}>
            <Menu />
          </Button>
        </nav>
      )}
      <aside>
        <header>
          <label>
            <Search size={14} />
            <Input
              aria-label="搜索联系人"
              placeholder="搜索"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <Button aria-label="发起聊天" onClick={() => list(!contacts)}>
            <Plus size={17} />
          </Button>
        </header>
        {fs && <h3>{contacts ? '通讯录' : '消息'}</h3>}
        <div className="ma-list">
          {contacts
            ? Object.keys(people)
                .filter((n) => n !== '张宁' && n.includes(query))
                .map((name) => (
                  <Button key={name} onClick={() => choose(name)}>
                    <img src={pic(name)} alt="" />
                    <b>{name}</b>
                  </Button>
                ))
            : results.map((c) => (
                <Button aria-label={c.name} key={c.name} aria-pressed={c === t} onClick={() => choose(c.name)}>
                  <span>
                    <img src={c.avatar} alt="" />
                    {!!c.unread && <i className="mac-unread">{c.unread}</i>}
                  </span>
                  <div>
                    <time>{c.time}</time>
                    <b>{c.name}</b>
                    <small>{last(c)}</small>
                  </div>
                </Button>
              ))}
          {!contacts && !results.length && <p>未找到相关会话</p>}
        </div>
      </aside>
      <section>
        <header>
          {!wx && <img src={t.avatar} alt="" />}
          <b>{t.name}</b>
          {t.team && <small>4 人</small>}
          <span />
          {!wx && (
            <Button aria-label="视频通话" onClick={() => m.dial(t.team ? '夏澄' : t.name)}>
              <Video />
            </Button>
          )}
          <Button aria-label="聊天详情" onClick={() => show(tray === 'info' ? undefined : 'info')}>
            <Ellipsis />
          </Button>
        </header>
        {tray === 'info' && (
          <div className="ma-filter">
            <Search size={16} />
            <Input
              autoFocus
              aria-label="查找聊天记录"
              value={history}
              onChange={(e) => find(e.target.value)}
              placeholder="查找聊天记录"
            />
            <Button
              onClick={() => {
                find('');
                show(undefined);
              }}
            >
              完成
            </Button>
          </div>
        )}
        <div
          className="ma-log"
          ref={log}
          onPointerDown={() => {
            if (tray !== 'info') show(undefined);
          }}
        >
          <time>今天 {t.time}</time>
          {t.items.map((item, i) =>
            tray === 'info' && !item.text.includes(history) ? null : (
              <article key={i} data-self={!!item.mine}>
                {!sms && <img src={item.mine ? self : item.sender ? pic(item.sender) : t.avatar} alt="" />}
                <div>
                  {t.team && <small>{item.sender ?? '张宁'}</small>}
                  <Card m={m} item={item} />
                </div>
              </article>
            ),
          )}
        </div>
        <div className="ma-compose">
          {tray && tray !== 'info' && (
            <div className="ma-picker">
              {tray === 'emoji'
                ? Array.from('😊😄😆😉😅😍😋😎🥰🥹🤔😴😂😭🥳👏👍🌅📷🎉').map((sym) => (
                    <Button
                      key={sym}
                      onClick={() => {
                        change(draft + sym);
                        editor.current?.focus();
                      }}
                    >
                      {sym}
                    </Button>
                  ))
                : photos.slice(0, 6).map((p, i) => (
                    <Button key={p.name} aria-label={'发送' + p.name} onClick={() => send(i)}>
                      <img src={p.src} alt="" />
                    </Button>
                  ))}
            </div>
          )}
          {script && (
            <Glass variant="regular" className="ma-script">
              <GlassInput autoFocus aria-label="演示台词" value={line} onValueChange={write} maxLength={300} />
              <div>
                <span>{rate} 字/秒</span>
                <Stepper size="sm" aria-label="打字速度" min={1} max={20} value={rate} onValueChange={setRate} />
                <GlassButton
                  size="sm"
                  variant="filled"
                  aria-label="开始打字"
                  disabled={!line.trim()}
                  onClick={() => {
                    perform(true);
                    edit(false);
                    editor.current?.focus();
                  }}
                >
                  开始打字
                </GlassButton>
                <GlassButton size="sm" aria-label="关闭演示" onClick={() => edit(false)} icon={<X />} />
              </div>
            </Glass>
          )}
          <div>
            <Button aria-label="表情" onClick={() => show(tray === 'emoji' ? undefined : 'emoji')}>
              <Smile />
            </Button>
            <Button aria-label="发送图片" onClick={() => show(tray === 'photo' ? undefined : 'photo')}>
              <Image />
            </Button>
            <Button
              title="演示打字"
              aria-label={running ? '停止打字' : '演示打字'}
              onClick={() => (running ? perform(false) : edit(!script))}
            >
              {running ? '停止' : <Sparkles />}
            </Button>
            {wx && (
              <>
                <span />
                <Button aria-label="语音通话" onClick={() => m.dial(t.name, true)}>
                  <Phone />
                </Button>
                <Button aria-label="视频通话" onClick={() => m.dial(t.name)}>
                  <Video />
                </Button>
              </>
            )}
          </div>
          <Textarea
            ref={editor}
            value={draft}
            aria-label="消息内容"
            readOnly={running}
            placeholder={wx ? '' : sms ? 'iMessage 信息' : '发送给 ' + t.name}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                send();
              }
            }}
          />
          <Button className="ma-send" aria-label="发送" disabled={!draft.trim() || running} onClick={() => send()}>
            {wx ? '发送' : <Send size={16} />}
          </Button>
        </div>
      </section>
    </div>
  );
}

export function FaceTime({ m }: { m: Mac }) {
  const c = m.call;
  const [contact, choose] = useState<string | null>(null);
  const [mode, setMode] = useState('video');
  const [muted, mute] = useState(false);
  const [camera, setCamera] = useState(true);
  const [sea, flip] = useState(false);
  const [picker, pick] = useState(false);
  const time = c ? elapsed(Math.max(0, (m.now - c.started) / 1000)) : '';
  useEffect(() => {
    if (!c) mute(false);
    setCamera(true);
    flip(false);
    pick(false);
  }, [c?.name]);
  if (c)
    return (
      <section className="ma-call">
        <img src={pic(c.name)} className="ma-call-bg" alt="" />
        {sea && c.phase === 'live' && !c.audioOnly ? (
          <video src="/iphone/clips/4119.mp4" autoPlay muted playsInline loop />
        ) : (
          <div>
            <img className="ma-remote" src={pic(c.name)} alt="" />
            <h1>{c.name}</h1>
            <p>
              {c.phase === 'dialing' && <Spinner size="sm" aria-label="呼叫中" />}
              {c.phase === 'incoming' ? 'FaceTime 来电' : c.phase === 'dialing' ? '正在呼叫…' : time}
            </p>
          </div>
        )}
        {sea && (
          <strong>
            {c.name}　{time}
          </strong>
        )}
        {!c.audioOnly && camera && <img className="ma-local" src={self} alt="本机画面" />}
        <footer data-theme="dark">
          {c.phase === 'incoming' ? (
            <GlassButton
              icon={<Video />}
              variant="filled"
              tint="#2bc958"
              aria-label="接听视频"
              onClick={m.answer}
            />
          ) : (
            <>
              <GlassButton
                icon={muted ? <MicOff /> : <Mic />}
                aria-label="静音"
                aria-pressed={muted}
                onClick={() => mute(!muted)}
              />
              {!c.audioOnly && (
                <>
                  <GlassButton
                    icon={camera ? <Video /> : <VideoOff />}
                    aria-label="切换摄像头"
                    aria-pressed={!camera}
                    onClick={() => setCamera(!camera)}
                  />
                  <GlassButton
                    icon={<Camera />}
                    aria-label="切换对方画面"
                    disabled={c.phase !== 'live'}
                    onClick={() => flip(!sea)}
                  />
                </>
              )}
            </>
          )}
          <GlassButton variant="filled" tint="#ff3b32" icon={<PhoneOff />} aria-label="挂断" onClick={m.end} />
        </footer>
      </section>
    );
  const CallPicker = m.area.width * m.area.scale < 630 ? Sheet : Modal;
  return (
    <section className="ma-ft" data-theme="dark">
      <header>
        <h2>FaceTime 通话</h2>
        <GlassButton size="md" onClick={m.ring}>
          模拟来电
        </GlassButton>
        <GlassButton
          size="md"
          variant="filled"
          tint="#28b84c"
          onClick={() => pick(!picker)}
          icon={<Plus size={16} />}
        >
          新建通话
        </GlassButton>
      </header>
      <CallPicker
        title="新建通话"
        open={picker}
        onOpenChange={(open) => {
          pick(open);
          if (!open) mute(false);
        }}
        data-theme="dark"
      >
        <div className="ma-newcall">
          <Combobox
            aria-label="联系人"
            placeholder="输入姓名"
            icon={<Search />}
            empty="未找到联系人"
            value={contact}
            onValueChange={choose}
            items={Object.keys(people)
              .filter((name) => name !== '张宁')
              .map((value) => ({ value }))}
          />
          <RadioGroup
            aria-label="通话方式"
            orientation="horizontal"
            value={mode}
            onValueChange={setMode}
            items={[
              { label: '视频通话', value: 'video' },
              { label: '语音通话', value: 'audio' },
            ]}
          />
          <label>
            <Checkbox checked={muted} onCheckedChange={mute} />
            接通时静音
          </label>
          <GlassButton
            icon={mode === 'audio' ? <Phone /> : <Video />}
            variant="filled"
            tint="#22ac49"
            disabled={!contact}
            onClick={() => {
              if (contact) m.dial(contact, mode === 'audio');
            }}
          >
            发起通话
          </GlassButton>
        </div>
      </CallPicker>
      <h3>最近通话</h3>
      <div>
        {m.recent.map((name, i) => (
          <Button key={name} aria-label={'呼叫' + name} onClick={() => m.dial(name)}>
            <img src={pic(name)} alt="" />
            <b>
              {name}
              <small>{['今天', '昨天', '星期五', '10月13日'][i] ?? '10月12日'}</small>
            </b>
            <Video size={17} fill="white" />
          </Button>
        ))}
      </div>
    </section>
  );
}

const letters = [
  [
    '海边照相馆',
    '存储卡已修复，请到店领取',
    '张宁，你好！\n\n你上周送来的存储卡已经成功修复。附件是其中一张照片，请确认是否可以正常查看。\n\n今天营业到 18:00，请带上取件单。\n\n海边照相馆',
    0,
  ],
  ['夏澄', '找到了我们的毕业照', '这是我们最后一次坐在教室里。你还记得你坐哪儿吗？', 1],
  ['阿泽', '今晚外景的参考图', '这张光线挺好，下午见。', 6],
] as const;
export function Mail({ m }: { m: Mac }) {
  const [i, set] = useState(0);
  const [from, title, body, id] = letters[i];
  return (
    <MacLayout
      className="ma-mail"
      label="邮件边栏"
      sidebar={
        <>
          <h3>
            <Inbox size={18} />
            收件箱
          </h3>
          {letters.map(([name, subject], n) => (
            <Button key={name} aria-pressed={n === i} onClick={() => set(n)}>
              <b>{name}</b>
              {subject}
            </Button>
          ))}
        </>
      }
    >
      <ScrollArea>
        <article>
          <h2>{title}</h2>
          <strong>{from}</strong>
          <small>收件人：张宁</small>
          <p>{body}</p>
          <Button aria-label="查看附件" onClick={() => m.preview(id)}>
            <img src={photos[id].src} alt="" />
          </Button>
          <Button onClick={() => m.chat('wechat', from)}>
            <MessageCircle size={16} />
            在微信中回复
          </Button>
        </article>
      </ScrollArea>
    </MacLayout>
  );
}
