import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Button as GlassButton, ContextMenu, Glass, type MenuEntry } from 'glisse';
import { AnimatePresence, motion } from 'motion/react';
import {
  BatteryFull,
  CirclePlay,
  Minus,
  Moon,
  PhoneOff,
  Plus,
  Search,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  apps,
  elapsed,
  fit,
  hour,
  icon,
  people,
  photos,
  self,
  songs,
  wallpapers,
  weekdays,
  type App,
  type WindowState,
} from './desktop';
import { useMac, type Mac, type Panel } from './useMac';
import { Panels } from './Panels';
import { Chat, FaceTime, Mail } from './Communication';
import { Finder, Preview, Photos, Notes, Calendar, Settings } from './Workspace';
import { Safari, Music } from './Media';
import './mac.css';

function AppView({ m, id }: { m: Mac; id: App }) {
  switch (id) {
    case 'finder':
      return <Finder m={m} />;
    case 'preview':
      return <Preview m={m} />;
    case 'notes':
      return <Notes m={m} />;
    case 'photos':
      return <Photos m={m} />;
    case 'calendar':
      return <Calendar m={m} />;
    case 'settings':
      return <Settings m={m} />;
    case 'mail':
      return <Mail m={m} />;
    case 'facetime':
      return <FaceTime m={m} />;
    case 'messages':
    case 'feishu':
    case 'wechat':
      return <Chat m={m} app={id} />;
    case 'safari':
      return <Safari m={m} />;
    case 'music':
      return <Music m={m} />;
  }
}
function MacWindow({ m, win, z, reduce }: { m: Mac; win: WindowState; z: number; reduce: boolean }) {
  const { id } = win;
  const { width, height, scale } = m.area;
  const rect = win.zoom ? { x: 0, y: 27, w: width, h: height - 112 } : fit(win, m.area);
  const [dragging, drag] = useState(false);
  const start = useRef<{ x: number; y: number; rect: typeof rect; resize: boolean } | undefined>(undefined);
  const zoom = () => m.send({ type: 'zoom', id });
  function down(e: PointerEvent<HTMLElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    const el = e.target as Element;
    if (!e.currentTarget.contains(el) || el.closest('dialog,[role=menu]')) return;
    m.send({ type: 'focus', id });
    const resize = !!el.closest('.mac-resize');
    if (
      !resize &&
      (el.closest('button,input,textarea,a,[role=slider]') ||
        e.clientY - e.currentTarget.getBoundingClientRect().top > 50 * scale)
    )
      return;
    if (win.zoom) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, rect, resize };
    drag(true);
  }
  function move(e: PointerEvent<HTMLElement>) {
    const from = start.current;
    if (!from || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const dx = (e.clientX - from.x) / scale,
      dy = (e.clientY - from.y) / scale;
    const r = from.rect;
    m.send({
      type: 'arrange',
      id,
      rect: fit(
        from.resize
          ? { ...r, w: Math.min(width - r.x, r.w + dx), h: Math.min(height - 85 - r.y, r.h + dy) }
          : { ...r, x: r.x + dx, y: r.y + dy },
        m.area,
      ),
    });
  }
  function release() {
    start.current = undefined;
    drag(false);
  }
  const dockTarget = m.dock.tiles.find((tile) => tile.id === id)?.x ?? 0;
  const minimized = {
    y: height - rect.y - rect.h / 2 - 41,
    x: width / 2 + dockTarget - rect.x - rect.w / 2,
    scale: 0.09,
    opacity: 0,
  };
  return (
    <motion.section
      data-id={id}
      data-active={m.active === id}
      data-mini={!!win.mini}
      data-drag={dragging}
      className="mac-window"
      role="dialog"
      aria-label={apps[id]}
      inert={!!win.mini}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: 10 + z }}
      initial={reduce ? false : { scale: 0.91, opacity: 0, y: 21 }}
      animate={win.mini ? minimized : { opacity: 1, scale: 1, x: 0, y: 0 }}
      exit={{ scale: 0.94, opacity: 0 }}
      transition={reduce ? { duration: 0 } : { duration: win.mini ? 0.31 : 0.23, ease: [0.2, 0.75, 0.3, 1] }}
      onDoubleClick={(e) => {
        if (
          !(e.target as Element).closest('button,input,textarea') &&
          e.clientY - e.currentTarget.getBoundingClientRect().top < 50 * scale
        )
          zoom();
      }}
      onPointerDownCapture={down}
      onPointerMove={move}
      onPointerUp={release}
      onLostPointerCapture={release}
      onPointerCancel={release}
    >
      <div className="mac-lights">
        <Button aria-label="关闭窗口" onClick={() => m.send({ type: 'close', id })}>
          <X />
        </Button>
        <Button aria-label="最小化" onClick={() => m.send({ type: 'minimize', id })}>
          <Minus />
        </Button>
        <Button aria-label={win.zoom ? '还原窗口' : '缩放窗口'} onClick={zoom}>
          <Plus />
        </Button>
      </div>
      <AppView id={id} m={m} />
      {!win.zoom && (
        <Button
          className="mac-resize"
          aria-label="调整窗口大小"
          onKeyDown={(e) => {
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            m.send({
              type: 'arrange',
              id,
              rect: fit(
                {
                  ...rect,
                  w: rect.w + (e.key === 'ArrowRight' ? 20 : e.key === 'ArrowLeft' ? -20 : 0),
                  h: rect.h + (e.key === 'ArrowDown' ? 20 : e.key === 'ArrowUp' ? -20 : 0),
                },
                m.area,
              ),
            });
          }}
        />
      )}
    </motion.section>
  );
}

function Dock({ m, reduce }: { m: Mac; reduce: boolean }) {
  const { width, tiles, pitch, gap } = m.dock;
  const [pointer, pointAt] = useState<number>();
  const [menu, setMenu] = useState<string>();
  const magnify = m.settings.magnify && !reduce && !m.panel && !menu;
  // Use resting positions to avoid moving the hover target under the mouse.
  const spread = magnify && pointer !== undefined ? Math.min(27, (m.area.width - width) / 2 - 6) : 0;
  const shift = (x: number) => Math.tanh((x - (pointer ?? 0)) / (pitch * 1.25));
  const left = spread * shift(-width / 2);
  const right = spread * shift(width / 2);
  return (
    <nav
      className="mac-dock"
      aria-label="程序坞"
      data-labels={!m.panel && !menu}
      style={{ width, '--pitch': pitch + 'px', '--divider': -gap / 2 + 'px' } as CSSProperties}
      onPointerMove={(e) => {
        if (!magnify || e.pointerType !== 'mouse') return;
        const bounds = e.currentTarget.getBoundingClientRect();
        pointAt((e.clientX - bounds.left - bounds.width / 2) / m.area.scale);
      }}
      onPointerLeave={() => pointAt(undefined)}
      onPointerCancel={() => pointAt(undefined)}
    >
      <Glass
        className="mac-dock-glass"
        variant="clear"
        style={{
          transform: 'translateX(' + (left + right) / 2 + 'px) scaleX(' + (1 + (right - left) / width) + ')',
        }}
      />
      {tiles.map(({ id, x, divider }) => {
        const label =
          id === 'apps' ? '应用程序' : id === 'downloads' ? '下载' : id === 'trash' ? '废纸篓' : apps[id];
        const run =
          id === 'finder' ||
          m.stack.some((w) => w.id === id) ||
          (id === 'music' && m.playing) ||
          (id === 'facetime' && !!m.call);
        const badge = id in apps ? m.unread(id as App) : 0;
        const offset = shift(x);
        const zoom = ((1 - offset * offset) * spread) / 27;
        const launch = () => {
          if (id === 'apps' || id === 'downloads') m.toggle(id);
          else if (id === 'trash') m.files('废纸篓');
          else m.open(id);
        };
        const win = m.stack.find((w) => w.id === id);
        const actions: MenuEntry[] = [{ label: win ? '显示窗口' : '打开', onSelect: launch }];
        if (id === 'downloads') actions.push({ label: '在访达中打开', onSelect: () => m.files('下载') });
        if (win && !win.mini)
          actions.push({ label: '最小化', onSelect: () => m.send({ type: 'minimize', id: win.id }) });
        if (win) actions.push({ label: '关闭窗口', onSelect: () => m.send({ type: 'close', id: win.id }) });
        actions.push(
          'separator',
          {
            label: m.settings.magnify ? '关闭放大' : '打开放大',
            onSelect: () => m.change({ magnify: !m.settings.magnify }),
          },
          { label: '程序坞设置…', onSelect: () => m.open('settings') },
        );
        return (
          <ContextMenu
            key={id}
            className="mac-dock-slot"
            items={actions}
            aria-label={label + '快捷菜单'}
            onOpenChange={(open) => {
              if (open) {
                m.setPanel(undefined);
                pointAt(undefined);
                setMenu(id);
              } else setMenu((current) => (current === id ? undefined : current));
            }}
            style={{ left: 'calc(50% + ' + (x + offset * spread) + 'px)', '--mag': zoom } as CSSProperties}
          >
            <Button
              className="mac-dock-icon"
              aria-label={label}
              aria-expanded={id === 'apps' || id === 'downloads' ? m.panel === id : undefined}
              data-open={run}
              data-app={id}
              data-divider={divider}
              onClick={launch}
            >
              <span>
                {id === 'calendar' ? (
                  <span className="mac-date-icon">
                    <b>周{weekdays[m.date.getDay()]}</b>
                    {m.date.getDate()}
                  </span>
                ) : (
                  <img src={icon(id)} alt="" />
                )}
                {!!badge && <i>{badge}</i>}
              </span>
              <em aria-hidden="true">{label}</em>
            </Button>
          </ContextMenu>
        );
      })}
    </nav>
  );
}
function Apple() {
  return (
    <svg width="16" height="19" viewBox="0 0 22 25" fill="currentColor">
      <path d="M15.6.5c.2 2.6-2.1 5.2-4.6 5.1C10.8 3.2 13 .7 15.6.5ZM19.8 8.6c-4.1 2.4-3 8 1 9.4-1.2 3-3.3 6.2-5.4 6.2-1.4 0-2.4-1-4.1-1-1.8 0-2.8 1-4.1 1C4.6 24.2 1 17.7 1 13c0-4.1 2.6-7 6.1-7 1.4 0 3 1.1 4.1 1.1 1 0 2.7-1.2 4.5-1.2 1.7 0 3.2.8 4.1 2.7Z" />
    </svg>
  );
}
const menus = [
  ['file', '文件'],
  ['edit', '编辑'],
  ['view', '显示'],
  ['go', '前往'],
  ['window', '窗口'],
  ['help', '帮助'],
] as const;
function Bar({ m }: { m: Mac }) {
  const app = apps[m.active ?? 'finder'];
  const d = m.date;
  const item = (id: Panel, label: string, children: React.ReactNode = label) => (
    <Button key={id} data-menu={id} aria-label={label} aria-expanded={m.panel === id} onClick={() => m.toggle(id)}>
      {children}
    </Button>
  );
  return (
    <header className="mac-menubar" aria-label="菜单栏">
      {item('apple', '苹果菜单', <Apple />)}
      {item('app', app + '菜单', <b>{app}</b>)}
      {menus.map(([id, name]) => item(id, name))}
      <span />
      {m.call && (
        <Button className="mac-in-call" onClick={() => m.open('facetime')}>
          <Video size={15} />
          {m.call.phase === 'live' ? elapsed(Math.max(0, m.now - m.call.started) / 1000) : 'FaceTime'}
        </Button>
      )}
      {m.playing && item('sound', '正在播放', <CirclePlay size={17} />)}
      {m.settings.focus && <Moon size={15} fill="currentColor" />}
      {item('battery', '电池', <BatteryFull size={23} />)}
      {item(
        'network',
        '无线局域网',
        m.settings.wifi ? <Wifi size={18} strokeWidth={2.7} /> : <WifiOff size={16} />,
      )}
      {item('spotlight', '聚焦搜索', <Search size={16} strokeWidth={2.5} />)}
      {item(
        'control',
        '控制中心',
        <svg viewBox="0 0 20 17" width="17" fill="none" stroke="currentColor" strokeWidth="1.65">
          <rect x="1" y="1" width="18" height="6.1" rx="3" />
          <rect x="1" y="10" width="18" height="6.1" rx="3" />
          <circle cx="4.6" cy="4" r=".9" fill="currentColor" />
          <circle cx="15.2" cy="13.1" r=".9" fill="currentColor" />
        </svg>,
      )}
      {item(
        'notifications',
        '通知中心',
        <>
          {d.getMonth() + 1}月{d.getDate()}日 周{weekdays[d.getDay()]}　{hour(d)}
        </>,
      )}
    </header>
  );
}
function Desktop({ m }: { m: Mac }) {
  const [selected, set] = useState('');
  const entries: [string, string, () => void][] = [
    ['秋日影像计划', icon('folder'), () => m.files('桌面')],
    [photos[0].name, photos[0].src, () => m.preview(0)],
    ['拍摄清单', icon('notes'), () => m.documentAt(0)],
  ];
  const file = entries.find(([name]) => name === selected);
  const actions: MenuEntry[] = file
    ? [
        { label: '打开“' + file[0] + '”', onSelect: file[2] },
        { label: '在访达中显示', onSelect: () => m.files('桌面') },
        'separator',
      ]
    : [{ label: '新建备忘录', onSelect: m.newNote }, 'separator'];
  actions.push(
    { label: '更改墙纸…', onSelect: () => m.open('settings') },
    {
      label: m.settings.widgets ? '隐藏小组件' : '显示小组件',
      onSelect: () => m.change({ widgets: !m.settings.widgets }),
    },
    {
      label: m.settings.dark ? '使用浅色外观' : '使用深色外观',
      onSelect: () => m.change({ dark: !m.settings.dark }),
    },
    'separator',
    { label: '聚焦搜索', onSelect: () => m.toggle('spotlight') },
    { label: '显示桌面', onSelect: () => m.send({ type: 'desktop' }) },
  );
  return (
    <ContextMenu
      className="mac-desktop"
      aria-label="桌面快捷菜单"
      items={actions}
      onOpenChange={(open) => {
        if (open) m.setPanel(undefined);
      }}
      onPointerDownCapture={(e) => {
        const target = e.target as Element;
        if (e.currentTarget.contains(target)) set(target.closest('[data-file]')?.getAttribute('data-file') ?? '');
      }}
    >
      {m.settings.widgets && (
        <div className="mac-widgets">
          <Button aria-label="日历小组件" onClick={m.meeting}>
            <span>星期{weekdays[m.date.getDay()]}</span>
            <strong>{m.date.getDate()}</strong>
            <b>
              外景拍摄
              <br />
              <small>17:30 – 19:00</small>
            </b>
          </Button>
          <Button aria-label="照片小组件" onClick={() => m.preview(6)}>
            <img src={photos[6].src} alt="" />
          </Button>
        </div>
      )}
      <div className="mac-files">
        {entries.map(([name, src, action]) => (
          <Button
            key={name}
            data-file={name}
            aria-pressed={name === selected}
            onClick={(e) => {
              set(name);
              if (!e.detail || e.detail === 2 || m.area.scale < 0.75) action();
            }}
          >
            <img src={src} alt="" />
            <span>{name}</span>
          </Button>
        ))}
      </div>
    </ContextMenu>
  );
}
function Alerts({ m }: { m: Mac }) {
  const n = m.notices[0];
  if (m.call?.phase === 'incoming')
    return (
      <Glass className="mac-alert mac-ring" variant="regular">
        <img src={peoplePhoto(m.call.name)} alt="" />
        <b>
          {m.call.name}
          <small>FaceTime 视频通话</small>
        </b>
        <GlassButton variant="filled" tint="#ff3b32" icon={<PhoneOff />} aria-label="拒接" onClick={m.end} />
        <GlassButton
          variant="filled"
          tint="#28c866"
          icon={<Video fill="white" />}
          aria-label="接听"
          onClick={m.answer}
        />
      </Glass>
    );
  if (n && !m.settings.focus && m.now - n.at < 4600 && m.panel !== 'notifications')
    return (
      <Glass className="mac-alert" variant="regular" key={n.at}>
        <Button onClick={() => m.chat(n.app, n.name)}>
          <img src={icon(n.app)} alt="" />
          <b>
            {n.name}
            <small>{n.text}</small>
          </b>
        </Button>
        <Button aria-label="关闭通知" onClick={() => m.notify(m.notices.slice(1))}>
          <X size={14} />
        </Button>
      </Glass>
    );
  return null;
}
function peoplePhoto(name: string) {
  return people[name as keyof typeof people] ?? self;
}
export default function MacStage() {
  const m = useMac();
  const [motionPreference] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'));
  const [reduce, setReduce] = useState(motionPreference.matches);
  useEffect(() => {
    const update = () => setReduce(motionPreference.matches);
    motionPreference.addEventListener('change', update);
    return () => motionPreference.removeEventListener('change', update);
  }, [motionPreference]);
  const { area, active, panel } = m;
  const { dark, brightness, wallpaper } = m.settings;
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
      if (m.locked) {
        if (e.key === 'Enter' || e.key === ' ') m.lock(false);
        return;
      }
      if (e.key === 'Escape') {
        m.setPanel(undefined);
        return;
      }
      if (!e.metaKey && !e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') {
        e.preventDefault();
        m.toggle('spotlight');
      }
      if (k === ',') {
        e.preventDefault();
        m.open('settings');
      }
      if ((k === 'w' || k === 'm') && active) {
        e.preventDefault();
        m.send({ type: k === 'w' ? 'close' : 'minimize', id: active });
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, m.locked, area]);
  return (
    <main
      className="mac"
      data-dark={dark}
      data-theme={dark ? 'dark' : 'light'}
      style={{ width: area.width, height: area.height, transform: 'scale(' + area.scale + ')' }}
      onPointerDownCapture={(e) => {
        if (panel && !(e.target as Element).closest('.mac-popover,.mac-menubar,.mac-dock,dialog'))
          m.setPanel(undefined);
      }}
    >
      <img className="mac-wall" src={wallpapers[wallpaper]} alt="" />
      <audio
        ref={m.audio}
        src={songs[m.song].src}
        preload="metadata"
        onTimeUpdate={(e) => m.seek(e.currentTarget.currentTime)}
        onDurationChange={(e) =>
          m.duration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
        }
        onEnded={() => m.track(m.song + 1)}
      />
      <div inert={m.locked} className="mac-session">
        <Desktop m={m} />
        <AnimatePresence>
          {m.stack.map((win, i) => (
            <MacWindow key={win.id} m={m} win={win} z={i} reduce={reduce} />
          ))}
        </AnimatePresence>
        <Bar m={m} />
        <Dock m={m} reduce={reduce} />
        {panel && <Panels m={m} key={panel} panel={panel} />}
        <Alerts m={m} />
      </div>
      {m.locked && (
        <div className="mac-lock">
          <p>
            {m.date.getMonth() + 1}月{m.date.getDate()}日 星期{weekdays[m.date.getDay()]}
          </p>
          <strong>{hour(m.date)}</strong>
          <Button onClick={() => m.lock(false)} aria-label="解锁">
            <img src={self} alt="" />
            张宁<small>点按以解锁</small>
          </Button>
        </div>
      )}
      <div className="mac-dim" style={{ opacity: (100 - brightness) / 110 }} />
    </main>
  );
}
