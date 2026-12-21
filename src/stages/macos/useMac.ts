import { useEffect, useReducer, useRef, useState } from 'react';
import {
  baseTime,
  conversations,
  dockLayout,
  hour,
  initialNotes,
  people,
  replies,
  songs,
  windows,
  type App,
  type IM,
  type Item,
  type Thread,
} from './desktop';

type Call = { name: string; phase: 'incoming' | 'dialing' | 'live'; started: number; audioOnly?: boolean };
export type Folder = '最近使用' | '桌面' | '下载' | '图片' | '音乐' | '应用程序' | '废纸篓';
type Notice = { app: IM; name: string; text: string; at: number };
export type Panel =
  | 'apple'
  | 'app'
  | 'file'
  | 'edit'
  | 'view'
  | 'go'
  | 'window'
  | 'help'
  | 'control'
  | 'notifications'
  | 'spotlight'
  | 'apps'
  | 'downloads'
  | 'about'
  | 'sound'
  | 'network'
  | 'battery';
function viewport() {
  const scale = Math.min(1, innerWidth / 970, innerHeight / 650);
  return { width: innerWidth / scale, height: innerHeight / scale, scale };
}
export function useMac() {
  const [area, resize] = useState(viewport);
  const [stack, send] = useReducer(windows, []);
  const active = stack.filter((w) => !w.mini).at(-1)?.id;
  const [panel, setPanel] = useState<Panel>();
  const [locked, lock] = useState(false);
  const [settings, setSettings] = useState({
    dark: false,
    wallpaper: 0,
    brightness: 100,
    volume: 45,
    wifi: true,
    bluetooth: true,
    focus: false,
    magnify: false,
    widgets: true,
  });
  const change = (patch: Partial<typeof settings>) => setSettings((s) => ({ ...s, ...patch }));
  const [start] = useState(Date.now);
  const [now, tick] = useState(start);
  const date = new Date(baseTime + now - start);
  const [folder, browse] = useState<Folder>('最近使用');
  const [photo, showPhoto] = useState(0);
  const [notes, writeNotes] = useState(initialNotes);
  const [note, selectNote] = useState(0);
  // Keep edits in this desktop session even if a window closes.
  const [events, setEvents] = useState<Record<string, string>>({
    '9/21': '外景拍摄',
    '9/24': '同学聚会',
    '9/16': '取存储卡',
    '9/8': '看展',
  });
  const [favoritePhotos, setFavoritePhotos] = useState([0, 6]);
  const [favoriteSongs, setFavoriteSongs] = useState([0, 1]);
  const [bookmarks, setBookmarks] = useState([1, 2, 3, 4, 5, 6]);
  const [day, selectDay] = useState(21);
  const [month, setMonth] = useState(9);
  const [site, setSite] = useState({ index: 0, key: 0 });
  const [call, setCall] = useState<Call>();
  const [recent, record] = useState(['夏澄', '阿泽', '妈妈', '小江']);
  const [threads, inbox] = useState(conversations);
  const [current, choose] = useState<Record<IM, string>>({
    wechat: '夏澄',
    feishu: '秋日影像计划',
    messages: '夏澄',
  });
  const [notices, notify] = useState<Notice[]>([]);
  const [song, pick] = useState(0);
  const [playing, play] = useState(false);
  const [position, seek] = useState(0);
  const [length, duration] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const onResize = () => resize(viewport());
    window.addEventListener('resize', onResize);
    const loop = window.setInterval(() => tick(Date.now()), 500);
    const pending = timers.current;
    return () => {
      window.removeEventListener('resize', onResize);
      clearInterval(loop);
      pending.forEach((id) => clearTimeout(id));
    };
  }, []);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    if (!playing || call) {
      el.pause();
      return;
    }
    void el.play().catch((e) => {
      if (e.name !== 'AbortError') play(false);
    });
    return () => el.pause();
  }, [playing, song, call]);
  useEffect(() => {
    if (audio.current) audio.current.volume = settings.volume / 100;
  }, [settings.volume]);
  useEffect(() => {
    if (call?.phase === 'dialing' && now - call.started >= 1800) setCall({ ...call, phase: 'live', started: now });
  }, [call, now]);

  function toggle(which: Panel) {
    setPanel((p) => (p === which ? undefined : which));
  }
  function open(id: App) {
    setPanel(undefined);
    send({ type: 'open', id, area });
  }
  function files(value: Folder) {
    browse(value);
    open('finder');
  }
  function preview(i: number) {
    showPhoto(i);
    open('preview');
  }
  function newNote() {
    writeNotes([...notes, '']);
    documentAt(notes.length);
  }
  function documentAt(i: number) {
    selectNote(i);
    open('notes');
  }
  function meeting() {
    setMonth(9);
    selectDay(21);
    open('calendar');
  }
  function website(index: number) {
    setSite((s) => ({ index, key: s.key + 1 }));
    open('safari');
  }
  function follow(item: Item) {
    if (item.photo !== undefined) preview(item.photo);
    if (item.link === 'notes') documentAt(0);
    if (item.link === 'calendar') meeting();
    if (item.link === 'safari') website(1);
  }
  function track(i: number) {
    const next = (i + songs.length) % songs.length;
    if (next === song && audio.current) audio.current.currentTime = 0;
    seek(0);
    pick(next);
    play(true);
  }
  function scrub(n: number) {
    if (audio.current) audio.current.currentTime = n;
    seek(n);
  }
  function dial(name = '夏澄', audioOnly = false) {
    if (!call) setCall({ name, phase: 'dialing', started: Date.now(), audioOnly });
    open('facetime');
  }
  function ring() {
    setPanel(undefined);
    if (!call) setCall({ name: '夏澄', phase: 'incoming', started: Date.now() });
  }
  function answer() {
    if (call) setCall({ ...call, phase: 'live', started: Date.now() });
    open('facetime');
  }
  function end() {
    if (call) record((list) => [call.name, ...list.filter((n) => n !== call.name)]);
    setCall(undefined);
  }
  function editChat(app: IM, name: string, fn: (t: Thread) => Thread, pin = false) {
    inbox((old) => {
      const list = old[app].map((t) => (t.name === name ? fn(t) : t));
      if (pin) list.sort((a, b) => Number(b.name === name) - Number(a.name === name));
      return { ...old, [app]: list };
    });
  }
  function chat(app: IM, name: string) {
    open(app);
    inbox((old) =>
      old[app].some((t) => t.name === name)
        ? old
        : {
            ...old,
            [app]: [
              { name, avatar: people[name as keyof typeof people] ?? people.夏澄, time: hour(date), items: [] },
              ...old[app],
            ],
          },
    );
    choose((s) => ({ ...s, [app]: name }));
    editChat(app, name, (t) => ({ ...t, unread: 0 }));
    notify((list) => list.filter((n) => n.app !== app || n.name !== name));
  }
  const reading = useRef({ active, current, locked });
  useEffect(() => {
    reading.current = { active, current, locked };
  }, [active, current, locked]);
  useEffect(() => {
    if (locked || !(active === 'wechat' || active === 'feishu' || active === 'messages')) return;
    const name = current[active];
    notify((list) => list.filter((n) => n.app !== active || n.name !== name));
    editChat(active, name, (t) => ({ ...t, unread: 0 }));
  }, [active, current, locked]);
  function message(app: IM, t: Thread, item: Item) {
    const name = t.name;
    editChat(
      app,
      name,
      (c) => ({ ...c, draft: '', items: [...c.items, { ...item, mine: true }], time: hour(date) }),
      true,
    );
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      const view = reading.current;
      const visible = !view.locked && view.active === app && view.current[app] === name;
      const text =
        item.photo !== undefined
          ? '这张拍得真好。'
          : app === 'feishu'
            ? '收到，现场见。'
            : replies[t.items.filter((i) => i.mine).length % replies.length];
      const at = Date.now();
      editChat(
        app,
        name,
        (c) => ({
          ...c,
          time: hour(new Date(baseTime + at - start)),
          unread: visible ? 0 : (c.unread ?? 0) + 1,
          items: [...c.items, { text, sender: c.team ? '夏澄' : undefined }],
        }),
        true,
      );
      if (!visible) notify((list) => [{ app, name, text, at }, ...list].slice(0, 12));
    }, 2600);
    timers.current.add(timer);
  }
  const unread = (id: App) =>
    id === 'wechat' || id === 'feishu' || id === 'messages'
      ? threads[id].reduce((n, t) => n + (t.unread ?? 0), 0)
      : 0;
  return {
    area,
    dock: dockLayout(
      area.width,
      stack.some((w) => w.id === 'preview'),
    ),
    stack,
    active,
    send,
    panel,
    setPanel,
    toggle,
    locked,
    lock,
    settings,
    change,
    now,
    date,
    folder,
    files,
    photo,
    preview,
    events,
    setEvents,
    favoritePhotos,
    setFavoritePhotos,
    favoriteSongs,
    setFavoriteSongs,
    bookmarks,
    setBookmarks,
    open,
    notes,
    writeNotes,
    note,
    documentAt,
    newNote,
    day,
    selectDay,
    month,
    setMonth,
    meeting,
    website,
    site,
    follow,
    call,
    recent,
    dial,
    ring,
    answer,
    end,
    song,
    playing,
    play,
    position,
    length,
    track,
    scrub,
    audio,
    seek,
    duration,
    threads,
    current,
    chat,
    message,
    editChat,
    notices,
    notify,
    unread,
  };
}
export type Mac = ReturnType<typeof useMac>;
