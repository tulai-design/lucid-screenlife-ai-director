import { useState } from 'react';
import { Airplay, Bluetooth, Camera, Cloud, Flashlight, LockKeyhole, Moon, Music2, Pause, Plane, Play, Search, SkipBack, SkipForward, Sun, Volume2, Wifi, X, RadioTower } from 'lucide-react';
import { Slider } from 'radix-ui';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { apps, avatars, dock, grid, hm, songs, weekdays, type App, type Device } from './phone';
import { lastText, unreadCount, type Messenger } from './social';

function ClockFace({ date }: { date: Date }) {
  const second = date.getSeconds(), minute = date.getMinutes() + second / 60, hour = date.getHours() + minute / 60;
  return <svg className="ip-face" viewBox="0 0 60 60" aria-hidden>
    <rect width="60" height="60" fill="#171719" /><circle cx="30" cy="30" r="26.5" fill="white" />
    {Array.from({ length: 12 }, (_, i) => <text key={i} x={30 + Math.sin(i * Math.PI / 6) * 21.6}
      y={32.55 - Math.cos(i * Math.PI / 6) * 21.6} fontSize="7.3" fontWeight="600" textAnchor="middle" fill="black">{i || 12}</text>)}
    {[hour * 30, minute * 6, second * 6].map((angle, i) => <path key={i} transform={'rotate(' + angle + ' 30 30)'}
      stroke={i === 2 ? '#ff9500' : 'black'} strokeWidth={[2.5, 1.9, .95][i]} strokeLinecap="round" d={'M30 ' + [30,30,35][i] + 'V' + [17,10,5][i]} />)}
    <circle cx="30" cy="30" r="1.8" fill="#ff9500" />
  </svg>;
}
const padded = new Set(['camera','reminders','books','notes','health','maps','music','phone','messages','wallet','podcasts','weather','files']);
export function Icon({ id, date }: { id: App; date: Date }) {
  return <span className="ip-icon" data-id={id} aria-hidden>
    {id === 'calendar' ? <span className="ip-date-icon"><small>周{weekdays[date.getDay()]}</small>{date.getDate()}</span>
      : id === 'clock' ? <ClockFace date={date} />
      : <img className={padded.has(id) ? 'ip-padded' : ''} src={'/iphone/icons/' + id + (id === 'appstore' || id === 'facetime' ? '.svg' : '.png')} alt="" draggable={false} />}
  </span>;
}
export function Avatar({ name }: { name: string }) {
  return <span className="ip-avatar" aria-hidden>{typeof avatars[name] === "string" ? <img src={avatars[name]} alt="" draggable={false} /> : name.slice(-2)}</span>;
}

export function Home(d: Device) {
  const { state: s, dispatch, date } = d;
  const counts: Partial<Record<App,number>> = {
    messages:s.threads.filter(t=>t.unread).length, qq:unreadCount(s.inboxes.qq), wechat:unreadCount(s.inboxes.wechat),
  };
  const launch = (id: App) => dispatch({ type: 'open', app: id });
  const tile = (id: App) => <Button key={id} className="ip-app-icon" aria-label={apps[id]} onClick={() => launch(id)}>
    <Icon id={id} date={date} /><span className="ip-label">{apps[id]}</span>
    {!!counts[id] && <span className="ip-badge">{counts[id]}</span>}
  </Button>;
  return <div className="ip-home">
    <div className="ip-pages" style={{ transform: 'translateX(calc(var(--drag-x, 0px) - ' + s.page * 100 + '%))' }}>
      <div className="ip-page" inert={s.page !== 0}>
        <Button className="ip-widget" aria-label="天气" onClick={() => launch('weather')}>
          <span className="ip-weather-card"><b>青岛</b><strong>23°</strong><Cloud size={20} fill="white" />
            <b>大部多云</b><span><small>最高</small>23° <small>最低</small>18°</span></span>
          <span className="ip-label">天气</span>
        </Button>
        <Button className="ip-widget ip-photo-widget" aria-label="精选照片" onClick={() => {
          dispatch({ type: 'patch', value: { photo: s.gallery[0] } }); launch('photos');
        }}><img src={s.gallery[0]} alt="" draggable={false} /><span className="ip-label">照片</span></Button>
        {grid.slice(0, 16).map(tile)}
      </div>
      <div className="ip-page" inert={s.page !== 1}>{grid.slice(16, -4).map(tile)}</div>
    </div>
    <Button className="ip-search-pill" onClick={() => dispatch({ type: 'patch', value: { panel: 'search' } })}>
      <Search size={12} strokeWidth={3} />搜索
    </Button>
    <div className="ip-dock">{dock.map(tile)}</div>
  </div>;
}

export function Notification({ app = 'messages', name, device: { state: s, dispatch, date } }: { app?: Messenger | 'messages'; name: string; device: Device }) {
  if (app !== 'messages') {
    const chat = s.inboxes[app].chats.find(c => c.name===name);
    if (!chat) return null;
    return <Button className="ip-notice" onClick={() => dispatch({ type:'chat', app, name })}>
      <span className="ip-notice-face"><span className="ip-avatar"><img src={chat.avatar} alt="" /></span><Icon id={app} date={date} /></span>
      <span><strong>{name}</strong><small>{chat.time===hm(date) ? '现在' : chat.time}</small><span>{lastText(chat)}</span></span>
    </Button>;
  }
  const t = s.threads.find(item => item.name === name);
  if (!t) return null;
  return <Button className="ip-notice" onClick={() => dispatch({ type: 'thread', name })}>
    <span className="ip-notice-face"><Avatar name={name} /><Icon id="messages" date={date} /></span>
    <span><strong>{name}</strong><small>{t.time === hm(date) ? '现在' : t.time}</small>
      <span>{t.messages.at(-1)?.text || '发来了一张照片'}</span></span>
  </Button>;
}
export function LockScreen(d: Device) {
  const { state: s, dispatch, date } = d;
  const center = !s.locked;
  const alerts = (['wechat','qq'] as const).flatMap(app => s.inboxes[app].chats.filter(c => c.notified)
    .map(c => <Notification key={app+c.name} app={app} name={c.name} device={d} />));
  return <div className="ip-lock">
    <Button className="ip-lock-time" aria-label={center ? '关闭通知中心' : '解锁'} onClick={() => dispatch({ type: 'unlock' })}>
      <span>{date.getMonth() + 1}月{date.getDate()}日 星期{weekdays[date.getDay()]}</span>
      <strong>{hm(date)}</strong>
    </Button>
    <div className="ip-notifications">
      {s.playing && <div className="ip-lock-player"><img src={songs[s.song].art} alt="" /><b>{songs[s.song].title}</b><MediaControls {...d} /></div>}
      {alerts}
      {s.threads.filter(t => t.unread).map(t => <Notification key={t.name} name={t.name} device={d} />)}
      {center && !alerts.length && !s.threads.some(t => t.unread) && <p>没有更早的通知</p>}
    </div>
    <Button className="ip-shortcut" aria-label="手电筒" aria-pressed={s.prefs.flash}
      onClick={() => dispatch({ type: 'setting', key: 'flash' })}><Flashlight size={26} fill="currentColor" /></Button>
    <Button className="ip-shortcut" aria-label="打开相机" onClick={() => dispatch({ type: 'open', app: 'camera' })}><Camera size={28} fill="white" stroke="#303038" /></Button>
  </div>;
}

export function Status({ state: s, dispatch, date }: Device) {
  const dark = s.locked || s.panel || s.call?.expanded || !s.app;
  return <div className="ip-status" data-light={!!dark}>
    <Button className="ip-time" aria-label="通知中心" onClick={() => dispatch({ type: 'patch', value: { panel: s.panel ? null : 'notifications' } })}>
      {!s.locked && s.panel !== 'notifications' && <>{hm(date)}{s.prefs.focus && <Moon size={12} fill="currentColor" />}</>}
    </Button>
    <Button className="ip-indicators" aria-label="控制中心" onClick={() => dispatch({ type: 'patch', value: { panel: s.panel === 'control' ? null : 'control' } })}>
      {s.prefs.airplane ? <Plane size={17} fill="currentColor" /> :
        <svg width="20" height="14" viewBox="0 0 20 14" fill="currentColor" aria-hidden>{[5,8,11,14].map((h,i) =>
          <rect key={i} x={i*5.45} y={14-h} width="3.6" height={h} rx="1" />)}</svg>}
      {s.prefs.wifi ? <svg width="18" height="14" viewBox="0 0 18 14" fill="currentColor" aria-hidden>
        <path d="M.3 3.7Q9-3.1 17.7 3.7L15.5 6Q9 .9 2.5 6ZM3.8 7.3Q9 3.1 14.2 7.3L12 9.6Q9 7.4 6 9.6ZM7.1 10.9Q9 9.4 10.9 10.9L9 13.2Z" />
      </svg> : s.prefs.cellular && <b>5G</b>}
      <span className="ip-battery">{s.prefs.battery && <b>100</b>}</span>
    </Button>
  </div>;
}

export function Spotlight({ state: s, dispatch, date }: Device) {
  const [value, set] = useState('');
  const results = value ? grid.filter(k => (apps[k] + k).toLowerCase().includes(value.toLowerCase())) : [...new Set<App>([...s.recent, ...dock, 'photos','notes','weather','camera','clock','settings','mail','calendar'])].slice(0,8);
  return <div className="ip-overlay ip-spotlight">
    <div className="ip-scroll"><h3>{value ? '搜索结果' : 'Siri 建议'}</h3>
      <div>{results.map(k => <Button key={k} onClick={() => dispatch({ type: 'open', app: k })}>
        <Icon id={k} date={date} />{apps[k]}</Button>)}</div>
      {!results.length && <p>找不到相关 App</p>}</div>
    <label><Search /><Input placeholder="搜索" aria-label="搜索 App" autoFocus value={value} onChange={e => set(e.target.value)} />
      <Button aria-label="关闭搜索" onClick={() => dispatch({ type: 'patch', value: { panel: null } })}><X /></Button></label>
  </div>;
}
export function MediaControls({ state: s, dispatch }: Device) {
  return <div className="ip-transport">
    <Button aria-label="上一首" onClick={() => dispatch({ type: 'patch', value: { source:'music', song: (s.song + songs.length - 1) % songs.length, playing: true } })}><SkipBack fill="currentColor" /></Button>
    <Button aria-label={s.playing ? '暂停' : '播放'} onClick={() => dispatch({ type: 'patch', value: { playing: !s.playing } })}>
      {s.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</Button>
    <Button aria-label="下一首" onClick={() => dispatch({ type: 'patch', value: { source:'music', song: (s.song + 1) % songs.length, playing: true } })}><SkipForward fill="currentColor" /></Button>
  </div>;
}
export function ControlCenter(d: Device) {
  const { state: s, dispatch } = d;
  const toggles = { airplane: [Plane,'飞行模式'], cellular: [RadioTower,'蜂窝数据'], wifi: [Wifi,'无线局域网'], bluetooth: [Bluetooth,'蓝牙'],
    flash: [Flashlight,'手电筒'], focus: [Moon,'勿扰模式'], dark: [Sun,'深色模式'] } as const;
  const toggle = (key: keyof typeof toggles) => {
    const [Glyph, title] = toggles[key];
    return <Button className={'ip-toggle ip-' + key} aria-label={title} aria-pressed={s.prefs[key]} onClick={() => dispatch({ type: 'setting', key })}>
      <Glyph size={26} />{key === 'focus' && (s.prefs.focus ? '勿扰模式' : '专注模式')}</Button>;
  };
  const slider = (key: 'brightness' | 'volume') => <Slider.Root className="ip-level" orientation="vertical" value={[s.prefs[key]]} max={1}
    min={key === 'brightness' ? .25 : 0} step={.01} onValueChange={([v]) => dispatch({ type: 'prefs', value: { [key]: v } })}>
    <Slider.Track><Slider.Range /></Slider.Track><Slider.Thumb aria-label={key === 'volume' ? '音量' : '亮度'} />
    {key === 'brightness' ? <Sun /> : <Volume2 />}</Slider.Root>;
  return <div className="ip-overlay ip-control">
    <div className="ip-network">{toggle('airplane')}{toggle('cellular')}{toggle('wifi')}{toggle('bluetooth')}</div>
    <div className="ip-control-media"><Button onClick={() => dispatch({ type: 'open', app: s.source })}><img src={songs[s.song].art} alt="" /><Airplay size={17} /></Button>
      <b>{s.playing ? songs[s.song].title : '未在播放'}</b><MediaControls {...d} /></div>
    {toggle('flash')}{toggle('dark')}{slider('brightness')}{slider('volume')}{toggle('focus')}
    {(['clock','calculator','camera','music'] as const).map(k => <Button className="ip-jump" key={k} aria-label={apps[k]} onClick={() => dispatch({ type: 'open', app: k })}>
      {k === 'camera' ? <Camera /> : k === 'music' ? <Music2 /> : <Icon date={d.date} id={k} />}</Button>)}
  </div>;
}
