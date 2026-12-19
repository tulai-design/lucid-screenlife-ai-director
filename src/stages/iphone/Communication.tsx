import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronLeft, ChevronRight, Clock3, ContactRound, Delete, Grip, LockKeyhole, MessageCircle, Mic, MicOff, Phone, PhoneOff, Plus, Search, SquarePen, Volume2, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Avatar } from './SpringBoard';
import { contacts, duration, hm, songs, type Device, type Message } from './phone';
import { usePhoneInput } from './Keyboard';
import './communication.css';

function ActionButtons({ device: { dispatch, date }, answer }: { device: Device; answer: boolean }) {
  return <>
    <Button className="ip-hangup" aria-label={answer ? '拒绝' : '挂断'} onClick={() => dispatch({ type: 'hangup', time: hm(date) })}><PhoneOff fill="currentColor" /></Button>
    {answer && <Button className="ip-pickup" aria-label="接听" onClick={() => dispatch({ type: 'answer', now: Date.now() })}><Phone fill="currentColor" /></Button>}
  </>;
}
function elapsed(now: number, start: number) { return duration(Math.max(0, Math.floor((now - start) / 1000))); }
export function Island(d: Device & { hud: string }) {
  const { state: s, dispatch, now, hud } = d;
  const c = s.call;
  const incoming = c?.phase === 'incoming' && !c.expanded;
  const active = c && !c.expanded;
  const mode = incoming ? 'ring' : active ? 'call' : hud ? 'hud' : s.alarm ? 'timer' : s.playing && s.app !== s.source ? 'music' : s.locked ? 'lock' : 'rest';
  return <div className="ip-island" data-mode={mode}>
    {incoming ? <>
      <Button className="ip-caller" onClick={() => dispatch({ type: 'expand' })}><Avatar name={c.name} /><span><small>手机</small>{c.name}</span></Button>
      <ActionButtons device={d} answer />
    </> : active ? <Button className="ip-current-call" aria-label="返回通话" onClick={() => dispatch({ type: 'expand' })}>
      <Phone size={15} fill="currentColor" />{c.phase === 'dialing' ? '呼叫中' : elapsed(now, c.start)}<i>ııılılıı</i></Button>
      : mode === 'hud' ? <b>{hud}</b>
      : mode === 'timer' ? <Button aria-label="查看计时器" onClick={() => dispatch({ type: 'open', app: 'clock' })}><Clock3 size={17} />{duration(Math.max(0, Math.ceil((s.alarm! - now)/1000)))}</Button>
      : mode === 'music' ? <Button aria-label="正在播放" onClick={() => dispatch({ type: 'open', app: s.source })}><img src={songs[s.song].art} alt="" /><i>ııılılıı</i></Button>
      : <>{s.locked && <LockKeyhole size={14} fill="#ccc" stroke="white" />}<span className="ip-lens" /></>}
  </div>;
}
function Keypad({ press }: { press: (key: string) => void }) {
  return <div className="ip-keypad">
    {'123456789*0#'.split('').map((key, i) => <Button key={key} aria-label={key} onClick={() => press(key)}>
      {key}<small>{['','ABC','DEF','GHI','JKL','MNO','PQRS','TUV','WXYZ','','+',''][i]}</small></Button>)}
  </div>;
}

export function CallScreen(d: Device) {
  const { state: s, dispatch, now } = d;
  const c = s.call!;
  const [digits, setDigits] = useState<string | null>(null);
  return <div className="ip-call">
    <p>{c.phase === 'active' ? elapsed(now, c.start) : c.phase === 'dialing' ? '正在呼叫…' : '手机'}</p>
    <h2>{digits || c.name}</h2>
    {c.phase === 'incoming' ? <div className="ip-call-answer"><ActionButtons device={d} answer /></div>
      : digits !== null ? <><Keypad press={key => setDigits(digits + key)} /><Button className="ip-hide-dial" onClick={() => setDigits(null)}>隐藏</Button></>
      : <div className="ip-call-controls">
        <Button aria-pressed={c.speaker} onClick={() => dispatch({ type: 'speaker' })}><Volume2 />扬声器</Button>
        <Button aria-pressed={c.muted} onClick={() => dispatch({ type: 'mute' })}>{c.muted ? <MicOff /> : <Mic />}静音</Button>
        <Button onClick={() => setDigits('')}><Grip />键盘</Button>
        <Button onClick={() => { dispatch({ type: 'minimize' }); dispatch({ type: 'thread', name: c.name }); }}><MessageCircle />信息</Button>
        <Button onClick={() => dispatch({ type: 'minimize' })}><ChevronLeft />收起</Button>
        <ActionButtons device={d} answer={false} />
      </div>}
  </div>;
}

export function PhoneApp({ state: s, dispatch, date }: Device) {
  const [tab, setTab] = useState(s.app === 'contacts' ? '通讯录' : '最近通话');
  const [number, setNumber] = useState('');
  const [filter, setFilter] = useState('');
  const [missed, setMissed] = useState(false);
  const call = (name: string) => dispatch(s.call ? { type: 'expand' } : { type: 'call', name, now: Date.now() });
  const face = s.app === 'facetime';
  return <div className="ip-page-body">
    {tab === '拨号键盘' ? <div className="ip-dial">
      <strong>{number}</strong>
      <Keypad press={key => setNumber((number + key).slice(0, 19))} />
      <div><Button className="ip-pickup" aria-label="拨号" onClick={() => number ? call(number) : setNumber(s.calls[0].name)}><Phone fill="white" /></Button>
      {number && <Button className="ip-delete" aria-label="退格" onClick={() => setNumber(number.slice(0, -1))}><Delete /></Button>}</div>
    </div> : <>
      {tab === '最近通话' && !face && <div className="ip-tabs">
        <Button aria-pressed={!missed} onClick={() => setMissed(false)}>所有通话</Button><Button aria-pressed={missed} onClick={() => setMissed(true)}>未接来电</Button>
      </div>}
      <h1>{face ? 'FaceTime 通话' : tab}</h1>
      {tab === '通讯录' && <label className="ip-filter"><Search size={18} /><Input placeholder="搜索" value={filter} onChange={e => setFilter(e.target.value)} /></label>}
      <div className="ip-scroll">
        {(tab === '通讯录' || face ? contacts.filter(n => n.includes(filter) && (!face || !['中国移动','菜鸟驿站'].includes(n))).map(name => ({ name, time: '', missed: false }))
          : s.calls.filter(c => !missed || c.missed)).map(({name, time, missed}, i) =>
          <div className="ip-contact" key={i}>
            <Button onClick={() => call(name)}><Avatar name={name} /><span><b style={{ color: missed ? '#ff3b30' : '' }}>{name}</b>
              <small>{face ? 'FaceTime 音频' : '手机'}</small></span><time>{time}</time><Phone size={21} /></Button>
            <Button aria-label={'给' + name + '发信息'} onClick={() => dispatch({ type: 'thread', name })}><MessageCircle size={22} /></Button>
          </div>)}
      </div>
    </>}
    {!face && <div className="ip-tabbar">
      {(['最近通话', '通讯录', '拨号键盘']).map((title,i) => {
        const Glyph = [Clock3, ContactRound, Grip][i];
        return <Button key={title} aria-pressed={tab === title} onClick={() => setTab(title)}><Glyph size={26} />{title}</Button>;
      })}
    </div>}
  </div>;
}

export function Messages({ state: s, dispatch, date, tools }: Device) {
  const [search, setSearch] = useState('');
  const [compose, setCompose] = useState(false);
  const [selected, select] = useState<string[] | null>(null);
  const [attach, setAttach] = useState(false);
  const [preview, setPreview] = useState<string>();
  const [info, setInfo] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  const current = s.threads.find(t => t.name === s.thread);
  const name = current?.name ?? '';
  const text = typeof s.drafts[name] === 'string' ? s.drafts[name] : '';
  const send = (message: Message) => {
    if (!message.text.trim() && !message.picture) return;
    dispatch({ type: 'send', name, time: hm(date), message });
    setAttach(false);
  };
  const typing = usePhoneInput({value:text,change:value=>dispatch({type:'draft',name,value}),
    tools:current && !info && !preview ? tools : null,submit:()=>send({text}),focus:()=>setAttach(false)});
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [name, current?.messages.length, attach, info, typing.shown]);
  useEffect(() => { setInfo(false); setAttach(false); setPreview(undefined); }, [name]);
  const open = (n: string | null) => {
    if (selected && n) {
      select(selected.includes(n) ? selected.filter(name => name !== n) : [...selected, n]);
      return;
    }
    typing.hide(); setSearch(''); setCompose(false); dispatch({ type: 'thread', name: n });
  };
  if (preview) return <Button className="ip-lightbox" aria-label="关闭照片" onClick={() => setPreview(undefined)}><img src={preview} alt="信息照片" /></Button>;
  if (!current) return <div className="ip-page-body">
    <div className="ip-nav">
      <Button onClick={() => { if (compose) setCompose(false); else select(selected ? null : []); setSearch(''); }}>{compose ? '取消' : selected ? '完成' : '编辑'}</Button>
      {selected ? <Button onClick={() => { dispatch({ type:'read', names:selected.length ? selected : s.threads.map(t => t.name) }); select(null); }}>
        {selected.length ? '标为已读' : '全部已读'}</Button> :
        !compose && <Button aria-label="撰写信息" onClick={() => setCompose(true)}><SquarePen size={24} /></Button>}
    </div>
    <h1>{compose ? '新信息' : '信息'}</h1>
    <label className="ip-filter"><Search size={19} /><Input maxLength={60} placeholder={compose ? '收件人' : '搜索'} value={search} onChange={e => setSearch(e.target.value)}
      onKeyDown={e => { if (compose && e.key === 'Enter' && !e.nativeEvent.isComposing && search.trim()) open(search.trim()); }} /></label>
    <div className="ip-scroll">
      {compose && search.trim() && !s.threads.some(t => t.name === search.trim()) &&
        <Button className="ip-row" onClick={() => open(search.trim())}>发给“{search.trim()}”</Button>}
      {s.threads.filter(t => t.name.includes(search) || (!compose && t.messages.some(m => m.text.includes(search)))).map(t =>
        <Button className="ip-thread" key={t.name} onClick={() => open(t.name)}>
          {selected ? <i className="ip-selection" data-checked={selected.includes(t.name)} /> : t.unread && <i />}<Avatar name={t.name} />
          <span><time>{t.time}<ChevronRight size={17} /></time><b>{t.name}</b>
            <small>{typeof s.drafts[t.name] === 'string' && s.drafts[t.name] ? '草稿：' + s.drafts[t.name] : t.messages.at(-1)?.text || (t.messages.length ? '照片' : '')}</small></span>
        </Button>)}
    </div>
  </div>;
  if (info) return <div className="ip-page-body ip-info">
    <div className="ip-nav"><Button onClick={() => setInfo(false)}><ChevronLeft />返回</Button></div><Avatar name={name} /><h2>{name}</h2>
    <Button className="ip-row" onClick={() => dispatch({ type: 'call', name, now: Date.now() })}><Phone />呼叫</Button>
    <Button className="ip-row" onClick={() => setInfo(false)}><MessageCircle />信息</Button></div>;
  return <div className="ip-chat">
    <header><Button aria-label="返回信息" onClick={() => open(null)}><ChevronLeft size={34} /></Button>
      <Button onClick={() => setInfo(true)}><Avatar name={name} /><span>{name}<ChevronRight size={12} /></span></Button>
      <Button aria-label={'呼叫' + name} onClick={() => dispatch(s.call ? { type: 'expand' } : { type: 'call', name, now: Date.now() })}><Phone size={22} /></Button></header>
    <div className="ip-scroll ip-history" ref={list} onPointerDown={() => typing.hide()}>
      <p>iMessage 信息<br />今天 {current.time}</p>
      {current.messages.map((m, i) => <div key={i} className="ip-entry" data-me={!!m.mine} data-end={!!m.mine !== !!current.messages[i+1]?.mine || i === current.messages.length - 1}>
        {m.picture && <Button onClick={() => setPreview(m.picture)}><img src={m.picture} alt="照片" /></Button>}
        {m.text && <span>{m.text}</span>}
      </div>)}
      {current.messages.at(-1)?.mine && <small>已送达</small>}
    </div>
    <form onSubmit={e => {e.preventDefault(); if (!typing.busy) send({ text });}}>
      <Button type="button" aria-label="添加照片" aria-expanded={attach} onClick={() => { typing.hide(); setAttach(!attach); }}>{attach ? <X /> : <Plus />}</Button>
      <label><Input {...typing.input} aria-label="信息内容" placeholder="iMessage 信息" />
        {text.trim() && !typing.busy ? <Button type="submit" aria-label="发送"><ArrowUp size={20} strokeWidth={3} /></Button> : <Mic size={19} />}</label>
    </form>
    {typing.keyboard}
    {attach && <div className="ip-attachments ip-scroll">{s.gallery.map((src, i) => <Button key={i} onClick={() => send({ picture: src, text })}><img src={src} alt={'照片 ' + (i+1)} /></Button>)}</div>}
  </div>;
}
