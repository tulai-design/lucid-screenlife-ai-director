import './iphone.css';
import { useEffect, useReducer, useRef, useState, type PointerEvent } from 'react';
import { ChevronLeft, Lock, LockOpen, Maximize, Minimize, MessageCirclePlus, PhoneIncoming, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { SIMULATOR_PATH } from '../registry';
import { ControlCenter, Home, Icon, LockScreen, Notification, Spotlight, Status } from './SpringBoard';
import { CallScreen, Island, Messages, PhoneApp } from './Communication';
import { Apps } from './Apps';
import { MessengerApp } from './MessengerApp';
import { VideoApps } from './VideoApps';
import { apps, hero, hm, initialPhone, reducePhone, songs, wallpaper, type App, type Device } from './phone';

function fit(clean: boolean) {
  const width = window.visualViewport?.width ?? innerWidth;
  const height = window.visualViewport?.height ?? innerHeight;
  const mobile = width < 630 || width - height * 431 / 888 < 410;
  const w = clean ? 393 : 431, h = clean ? 852 : 888;
  return { mobile, scale: Math.max(.1, Math.min((width - (clean ? 0 : mobile ? 12 : 60)) / w, (height - (clean ? 0 : mobile ? 64 : 42)) / h)) };
}

function Application(device: Device) {
  const id = device.state.app;
  if (id === 'qq' || id === 'wechat') return <MessengerApp {...device} app={id} />;
  if (id === 'douyin' || id === 'bilibili') return <VideoApps {...device} app={id} />;
  if (id === 'messages') return <Messages {...device} />;
  if (id === 'phone' || id === 'contacts' || id === 'facetime') return <PhoneApp {...device} />;
  return <Apps {...device} />;
}

function Switcher(device: Device) {
  const {state, dispatch, date} = device;
  const [first, setFirst] = useState(0);
  const start = useRef(0);
  const close = (id: App) => {
    if (state.app === id) dispatch({type:'home'});
    const recent = state.recent.filter(app => app !== id);
    dispatch({type:'patch', value:{recent, panel: recent.length ? 'switcher' : null}});
  };
  return <div className="ip-overlay ip-switcher" onScroll={e => {
    const width = e.currentTarget.firstElementChild?.clientWidth ?? 275;
    setFirst(Math.floor(Math.abs(e.currentTarget.scrollLeft) / (width + 12)));
  }}>
    {state.recent.map((id, i) => <section key={id}>
      <header><Icon date={date} id={id} />{apps[id]}
        <Button aria-label={'关闭' + apps[id]} onClick={() => close(id)}><X size={17} /></Button>
      </header>
      <div className="ip-preview" inert>
        {Math.abs(first-i) <= 2 && <Application {...device} preview tools={null} state={{ ...state, app:id, panel:null }} />}
      </div>
      <Button aria-label={'切换到' + apps[id]} onClick={() => dispatch({type:'open', app:id})}
        onPointerDown={e => { start.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerUp={e => {
          if (start.current - e.clientY > e.currentTarget.getBoundingClientRect().height * .12) close(id);
        }} />
    </section>)}
  </div>;
}

export default function IPhoneStage() {
  const [s, send] = useReducer(reducePhone, initialPhone);
  const [clean, setClean] = useState(() => new URLSearchParams(location.search).get('screen') === '1');
  const [{ mobile, scale }, resize] = useState(() => fit(clean));
  const [start] = useState(Date.now);
  const [now, setNow] = useState(start);
  const date = new Date(2025, 5, 10, 9, 41, 0, now - start);
  const music = useRef<HTMLAudioElement>(null);
  const [tools,setTools] = useState<HTMLSpanElement|null>(null);
  const ring = useRef<HTMLAudioElement>(null);
  const [hud, setHud] = useState('');
  const [error, setError] = useState('');
  const [incoming, setIncoming] = useState(0);
  const [replied, setReplied] = useState(false);
  const [replyAt, setReplyAt] = useState(0);
  const last = s.threads.find(t => t.name === hero)?.messages.at(-1);
  const normal = !s.panel && !s.locked && !s.call?.expanded;
  const device = { state:s, dispatch:send, date, now, player:music, tools:normal ? tools : null };
  const time = hm(date);
  const opened = normal && s.app === 'messages' ? s.thread : null;
  useEffect(() => {
    for (const app of ['qq','wechat'] as const) {
      const {chats,current} = s.inboxes[app];
      for (const c of chats) {
        if (c.due && c.due <= now) {
          send({type:'chatReply', app, name:c.name, time});
          if (app==='qq' && !c.muted && !s.inboxes.qq.quiet && !s.prefs.silent && !s.prefs.focus && !s.call) {
            const sound = new Audio('/sounds/qq2010/msg.wav');
            sound.volume = s.prefs.volume;
            void sound.play().catch(() => {});
          }
        }
        if (normal && s.app===app && current===c.name && c.unread) send({type:'chat',app,name:c.name});
      }
    }
  }, [s.inboxes,s.app,s.call,s.prefs,normal,now,time]);
  useEffect(() => {
    if (opened && s.threads.some(t => t.name === opened && t.unread)) send({ type: 'read', names: [opened] });
  }, [opened, s.threads]);
  useEffect(() => {
    const update = () => resize(fit(clean));
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, [clean]);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (!hud && !error && !s.banner) return;
    const timer = setTimeout(() => {
      setHud(''); setError('');
      send({ type: 'patch', value: { banner: null } });
    }, s.banner ? 3800 : 1900);
    return () => clearTimeout(timer);
  }, [s.banner, hud, error]);
  useEffect(() => {
    const player = music.current!;
    if (s.playing) void player.play().catch(ex => {
      if (ex.name !== 'AbortError') {
        send({ type: 'patch', value: { playing: false } });
        setError('无法播放');
      }
    });
    else player.pause();
  }, [s.playing, s.song]);
  useEffect(() => {
    music.current!.volume = s.prefs.volume;
    ring.current!.volume = s.prefs.volume;
  }, [s.prefs.volume]);
  useEffect(() => {
    const el = ring.current!;
    if (s.call?.phase === 'incoming' && !s.prefs.silent && !s.prefs.focus) void el.play().catch(() => {});
    else { el.pause(); el.currentTime = 0; }
  }, [s.call?.phase, s.prefs.silent, s.prefs.focus]);
  useEffect(() => {
    if (s.call?.phase !== 'dialing') return;
    const timer = setTimeout(() => send({ type: 'answer', now: Date.now() }), 2200);
    return () => clearTimeout(timer);
  }, [s.call?.phase]);
  useEffect(() => {
    if (last?.mine && !replied && !replyAt) setReplyAt(Date.now() + 2900);
  }, [last, replied, replyAt]);
  useEffect(() => {
    if (replyAt && now >= replyAt) {
      send({ type: 'receive', name: hero, time, message: { text: '那这次，换我给你拍一张吧。' } });
      setReplyAt(0); setReplied(true);
    }
    if (s.alarm && now >= s.alarm) {
      send({ type: 'patch', value: { alarm: null } }); setHud('计时结束');
      if (!s.prefs.silent) void ring.current?.play().catch(() => {});
    }
    if (s.call?.phase === 'incoming' && now - s.call.start > 30000) send({ type: 'hangup', time });
  }, [replyAt, now, time, s.alarm, s.call]);

  function home() {
    if (s.call?.expanded) return send({ type: 'minimize' });
    if (s.panel) return send({ type: 'patch', value: { panel: null } });
    if (s.locked) return send({ type: 'unlock' });
    send({ type: 'home' });
  }
  function lock() {
    if (s.call?.expanded) send({ type: 'minimize' });
    send({ type: s.locked ? 'unlock' : 'lock' });
  }
  function receive() {
    const lines = ['今晚一起去海边吗？','我到栈桥了。','抬头看。'];
    send({ type: 'receive', name: hero, time, message: { text: lines[incoming % lines.length] } });
    setIncoming(i => i + 1);
    if (!s.prefs.silent && !s.prefs.focus) {
      const chime = new Audio('/galgame/last-train/se-chime.mp3');
      chime.volume = s.prefs.volume;
      void chime.play().catch(() => {});
    }
  }
  function volume(delta: number) {
    const volume = Math.max(0, Math.min(1, s.prefs.volume + delta));
    send({ type: 'prefs', value: { volume } }); setHud('音量 ' + Math.round(volume * 100) + '%');
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (clean) setClean(false);
        else home();
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Home') home();
      if (e.key === 'l') lock();
      if (!s.app && normal && e.key.startsWith('Arrow')) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') send({ type: 'patch', value: { page: e.key === 'ArrowRight' ? 1 : 0 } });
        if (e.key === 'ArrowDown') send({ type: 'patch', value: { panel: 'search' } });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const drag = useRef<{ x: number; y: number; top: number; left: number; at: number } | null>(null);
  const ignoreClick = useRef(false);
  function down(e: PointerEvent<HTMLDivElement>) {
    ignoreClick.current = false;
    if (!e.isPrimary || (e.target as Element).closest('input,textarea,[role="slider"],.ip-level,.ip-seek,.ip-switcher')) return;
    const box = e.currentTarget.getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, top: (e.clientY - box.top) / scale, left: (e.clientX - box.left) / scale, at: Date.now() };
  }
  function slide(e: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (!e.isPrimary || !from || s.app || !normal || from.top < 60 || from.top > 812) return;
    const dx = (e.clientX - from.x) / scale;
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - from.y) / scale) return;
    const edge = s.page === 0 ? dx > 0 : dx < 0;
    e.currentTarget.style.setProperty('--drag-x', (edge ? dx * .18 : dx) + 'px');
    e.currentTarget.dataset.dragging = 'true';
  }
  function stopSlide(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.style.removeProperty('--drag-x');
    delete e.currentTarget.dataset.dragging;
    drag.current = null;
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (!e.isPrimary) return;
    stopSlide(e);
    if (!from) return;
    const dx = (e.clientX - from.x) / scale, dy = (e.clientY - from.y) / scale;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 32) return;
    ignoreClick.current = true;
    if (Math.abs(dy) > Math.abs(dx)) {
      if (dy < 0 && (from.top > 812 || s.locked || s.panel === 'notifications')) {
        if (from.top > 812 && normal && s.recent.length && Date.now() - from.at > 380) send({ type: 'patch', value: { panel: 'switcher' } });
        else home();
      } else if (dy > 0 && from.top < 60 && !s.call?.expanded)
        send({ type: 'patch', value: { panel: from.left > 255 ? 'control' : 'notifications' } });
      else if (dy > 0 && !s.app && normal) send({ type: 'patch', value: { panel: 'search' } });
    } else if (s.locked && dx < 0) send({ type: 'open', app: 'camera' });
    else if (normal && !s.app) send({ type: 'patch', value: { page: dx < 0 ? 1 : 0 } });
    else if (normal && s.app === 'messages' && s.thread && dx > 0 && from.left < 45) send({ type: 'thread', name: null });
    else if (normal && dx>0 && from.left<45 && s.app && ['qq','wechat','douyin','bilibili'].includes(s.app)) {
      const actions=e.currentTarget.querySelectorAll<HTMLButtonElement>('.ip-content .ip-app [data-go-back]:not([inert] *)');
      actions[actions.length-1]?.click();
    }
    else if (normal && s.app === 'photos' && s.photo && from.top < 725) {
      const next = s.gallery.indexOf(s.photo) + (dx < 0 ? 1 : -1);
      if (s.gallery[next]) send({ type: 'patch', value: { photo: s.gallery[next] } });
    }
  }
  const screen = s.locked || s.panel === 'notifications';
  const darkPage = s.app && (s.prefs.dark || ['camera','weather','clock','calculator','tv','podcasts','house','douyin'].includes(s.app) || (s.app === 'photos' && s.photo));
  return <main className="ip-stage" data-mobile={mobile} data-clean={clean} data-wall={s.prefs.wall} style={{ '--wall': 'url(' + wallpaper(s.prefs.wall) + ')' } as React.CSSProperties}>
    <nav className="ip-tools" aria-label="模拟器操作">
      {!clean && <Button asChild><a href={SIMULATOR_PATH}><ChevronLeft size={18} />模拟器</a></Button>}
      <span ref={setTools} className="ip-typing-tool" />
      {!clean && <>
        <Button aria-label="模拟收到信息" title="模拟收到信息" onClick={receive}><MessageCirclePlus /></Button>
        <Button aria-label="模拟来电" title="模拟来电" disabled={!!s.call}
          onClick={() => send({ type: 'call', name: hero, incoming: true, now: Date.now() })}><PhoneIncoming /></Button>
        <Button aria-label={s.locked ? '解锁手机' : '锁定手机'} title="锁定或解锁 (L)" onClick={lock}>{s.locked ? <LockOpen /> : <Lock />}</Button></>}
      <Button aria-label={clean ? '显示机身' : '仅显示屏幕'} title={clean ? '显示机身' : '仅显示屏幕'}
        onClick={() => setClean(!clean)}>{clean ? <Minimize /> : <Maximize />}</Button>
    </nav>
    <div className="ip-hardware" style={{ transform: 'scale(' + scale + ')' }}>
      {!clean && <>
        <Button className="ip-side" aria-label="静音" onClick={() => { setHud(s.prefs.silent ? '响铃' : '静音'); send({ type: 'setting', key: 'silent' }); }} />
        <Button className="ip-side" aria-label="调高音量" onClick={() => volume(.0625)} />
        <Button className="ip-side" aria-label="调低音量" onClick={() => volume(-.0625)} />
        <Button className="ip-side" aria-label="侧边按钮" onClick={lock} />
        <Button className="ip-side" aria-label="相机控制" onClick={() => send({ type: 'open', app: 'camera' })} /></>}
      <div className="ip-screen" data-dark={s.prefs.dark} data-white={!!(screen || s.panel || !s.app || darkPage || s.call?.expanded)}
        onPointerDown={down} onPointerMove={slide} onPointerUp={up} onPointerCancel={stopSlide} onPointerLeave={stopSlide}
        onClickCapture={e => {
          if (ignoreClick.current && e.detail) {
            ignoreClick.current = false;
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          const tile = (e.target as Element).closest('.ip-app-icon,.ip-widget');
          if (tile) {
            const box = e.currentTarget.getBoundingClientRect();
            const origin = tile.firstElementChild!.getBoundingClientRect();
            const x = (origin.left + origin.width / 2 - box.left) / scale;
            const y = (origin.top + origin.height / 2 - box.top) / scale;
            e.currentTarget.style.setProperty('--launch', x + 'px ' + y + 'px');
          } else e.currentTarget.style.removeProperty('--launch');
        }}>
        <div className="ip-content" inert={!normal}>
          {s.app ? <section key={s.app} className="ip-app" data-app={s.app} aria-label={apps[s.app]}><Application {...device} /></section> : <Home {...device} />}
        </div>
        {screen && !s.call?.expanded && s.panel !== 'control' && <LockScreen {...device} />}
        {s.panel === 'control' && <ControlCenter {...device} />}
        {s.panel === 'search' && <Spotlight {...device} />}
        {s.panel === 'switcher' && <Switcher {...device} />}
        {s.call?.expanded && <CallScreen {...device} />}
        <Status {...device} />
        <Island {...device} hud={error || hud} />
        {normal && s.banner && !s.call && <div className="ip-banner"><Notification {...s.banner} device={device} /></div>}
        <Button className="ip-home-bar" data-hidden={!s.app && normal} aria-label={s.locked ? '向上轻扫解锁' : '返回主屏幕'} onClick={home} />
        <div className="ip-dimmer" style={{ opacity: 1 - s.prefs.brightness }} />
      </div>
    </div>
    <audio ref={music} src={songs[s.song].src} preload="none" onEnded={() => send({ type: 'patch', value: { playing: false } })} />
    <audio ref={ring} src="/galgame/last-train/bell.mp3" preload="none" loop={s.call?.phase === 'incoming'} />
  </main>;
}
