import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpenText, ChevronDown, ChevronLeft, ChevronRight, EyeOff, FastForward, FolderOpen, GitFork, LockKeyhole, Palette, Pause, Play, Save, Settings2, Sparkles, Volume2, VolumeX, RotateCcw, AudioLines } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { SIMULATOR_PATH } from '../registry';
import { PlayerAudio } from './audio';
import { advance, snapshot, startRun, type Run } from './engine/run';
import { Library, type Panel } from './Library';
import { Dialogue, effectsOf, Scene, themeStyle } from './Scene';
import { OverlayGrain, TitleAstrolabe, TitleLogo } from './Ornament';
import { cueState, normalGlyphMs, revealTimes, typeset, typingCues } from './engine/typeset';
import { milestone, milestones, preferences, remember, remembered, saves, showcase, slotName, UI_THEMES, write, type Entry, type Preferences } from './progress';
import { loadWork, type Work } from './work';
import './player.css';
import './library.css';
import './effects/effects.css';
import { samples, type Category } from './effects/catalog';
import type { Frame } from './engine/run';

const directory = '/galgame/last-train';
const ReelReview = lazy(() => import('./cut/ReelReview'));

function Back() {
  return <Button asChild variant="ghost" className="vn-back"><a href={SIMULATOR_PATH}><ArrowLeft />模拟器</a></Button>;
}

type Session = { serial: number; previous?: Frame; run: Run; entered: number; restored: boolean; clip?: number; reel: boolean };
function Player({ work, initial, review, initialGallery, onReview }: {
  work: Work; initial: Run; review: boolean; initialGallery: boolean; onReview: () => void;
}) {
  const { story } = work;
  const { manifest } = story;
  const prefix = `lucid:galgame:1:${manifest.id}`;
  const version = `${prefix}:${story.digest}`;
  const [prefs, setPrefs] = useState<Preferences>(() => {
    const stored = preferences(`${prefix}:settings`);
    return { ...stored, typingSound: stored.typingSound ?? manifest.typingSound ?? false };
  });
  const [routes, setRoutes] = useState(() => milestones(story, `${version}:routes`));
  const [session, setSession] = useState<Session>();
  const [suspended, setSuspended] = useState<Entry>();
  const [panel, setPanel] = useState<Panel | undefined>(initialGallery ? 'gallery' : undefined);
  const [preset, setPreset] = useState<string>();
  const [saved, setSaved] = useState(() => saves(story, prefix));
  const [group, changeGroup] = useState<Category>();
  const [remaining, setRemaining] = useState(0);
  const serial = useRef(0);
  const [mode, setMode] = useState<'auto' | 'skip'>();
  const [hidden, setHidden] = useState(false);
  const [notice, setNotice] = useState('');
  const [shown, setShown] = useState(Infinity);
  const [snap, setSnap] = useState(false);
  const pauseAt = useRef<number | undefined>(undefined);
  const timer = useRef(0);
  const stage = useRef<HTMLElement>(null);
  const notify = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(''), 2400);
  }, []);
  const gallery = useMemo(() => showcase(story), [story]);
  const entries = useMemo(() => group ? samples(story, gallery, group) : [], [group, gallery, story]);
  const reel = useMemo(() => work.reel ? showcase(work.reel) : [], [work.reel]);
  const clips = session?.reel ? reel : group ? entries.map(entry => entry.run) : gallery;
  const reduced = !prefs.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const audio = useMemo(() => new PlayerAudio(work.url, notify), [work, notify]);
  useEffect(() => {
    window.speechSynthesis?.getVoices();
    return () => { audio.dispose(); clearTimeout(timer.current); };
  }, [audio]);
  const run = session?.run ?? initial;
  const scene = useMemo(() => {
    const variant = manifest.afterEnding;
    if (session || !variant || !remembered(`${prefix}:endings`).includes(variant.ending)) return run.frame;
    const { world } = run.frame;
    return { ...run.frame, world: { ...world, background: variant.background, actors: variant.hideActors ? {} : world.actors } };
  }, [session, run, manifest, prefix]);
  const { node, prompt } = run.frame;
  const clip = session?.clip;
  const ended = session && prompt.kind === 'end';
  const text = prompt.kind === 'wait' ? '' : prompt.text;
  const direction = prompt.kind === 'say' ? prompt.direction : undefined;
  const line = useMemo(() => typeset(text, direction), [text, direction]);
  const speed = { slow: 86, normal: normalGlyphMs, fast: 23, instant: 0 }[prefs.speed];
  const keys = useMemo(() => prefs.typingSound && !direction?.muteTyping && speed
    ? new Set(typingCues(line, revealTimes(line, speed)).map(key => key.index)) : undefined,
  [line, prefs.typingSound, direction, speed]);
  const { expression, shake } = cueState(line, shown);
  const typing = shown < line.pauses.length;
  const elapsed = () => session ? Math.max(0, Math.round((pauseAt.current ?? performance.now()) - session.entered)) : 0;
  const focus = () => stage.current?.focus({ preventScroll: true });
  function configure(settings: Preferences) {
    audio.configure(settings);
    setPrefs(settings);
    write(`${prefix}:settings`, settings);
    if (!settings.motion || settings.speed === 'instant') setShown(Infinity);
  }
  function navigate(to?: Panel, slot?: string) {
    setPreset(slot);
    if (to && !panel) {
      pauseAt.current = performance.now();
      audio.pause(true);
      setMode(undefined);
      setNotice('');
      setSaved(saves(story, prefix));
    } else if (!to && panel) {
      if (session && pauseAt.current !== undefined) setSession({ ...session, entered: session.entered + performance.now() - pauseAt.current });
      pauseAt.current = undefined;
      audio.pause(false);
    }
    setPanel(to);
    focus();
  }
  function store(slot: string, entry: Entry) {
    const stamp = Date.now(), locked = false;
    const data = snapshot(story, entry.run, entry.elapsed);
    if (!write(`${prefix}:slot:${slot}`, { stamp, data, locked })) {
      notify('无法保存进度，请检查浏览器存储空间');
      return false;
    }
    setSaved(prev => ({ ...prev, [slot]: { stamp, entry, locked } }));
    return true;
  }
  function save(slot: string) {
    const current = saves(story, prefix)[slot];
    if (current?.stamp !== saved[slot]?.stamp || current?.locked !== saved[slot]?.locked) {
      setSaved(saves(story, prefix));
      notify('存档刚刚发生变化，请重新确认');
      return;
    }
    if (slot === 'auto' || saved[slot]?.locked || prompt.kind === 'wait') return;
    if (store(slot, { run, elapsed: elapsed() })) { navigate(); notify(`${slotName(slot)}已保存`); }
  }
  function toggleLock(slot: string) {
    const old = saved[slot];
    if (old) {
      // Keep the original snapshot intact, including saves from a different edition.
      const key = `${prefix}:slot:${slot}`;
      try {
        const raw = JSON.parse(localStorage.getItem(key)!);
        if (!raw || raw.stamp !== old.stamp || !write(key, { ...raw, locked: !old.locked })) notify('无法更改存档锁定状态');
        setSaved(saves(story, prefix));
      } catch { notify('无法更改存档锁定状态'); }
    }
  }
  function show(next: Run, restored = false, offset = 0, index?: number, bonus = false) {
    const { frame } = next;
    pauseAt.current = undefined;
    setPanel(undefined);
    setHidden(false);
    const previous = bonus && index !== undefined ? reel[index-1]?.frame ?? initial.frame : index !== undefined && (group || !session)
      ? gallery.find(item => item.frame.world.background !== next.frame.world.background)?.frame ?? initial.frame
      : run.frame;
    setRemaining(frame.prompt.kind === 'choice' && frame.prompt.timer ? Math.max(0,frame.prompt.timer.ms - offset) : 0);
    setSession({ serial: ++serial.current, previous, run: next, entered: performance.now() - offset, restored, clip: index, reel: bonus });
    const animate = !restored && frame.prompt.kind === 'say' && !reduced;
    setShown(animate && prefs.speed !== 'instant' ? 0 : Infinity);
    setSnap(!animate);
    if (restored || (index === undefined && frame.prompt.kind !== 'say') || (mode === 'skip' && !prefs.skipAll && !remembered(`${version}:read`).includes(frame.node))) setMode(undefined);
    if (next === initial || (index !== undefined && (clip === undefined || group))) audio.stop();
    audio.configure(prefs);
    audio.sync(frame, restored, offset);
    if (index === undefined) {
      setSuspended(undefined);
      if (frame.prompt.kind === 'end') remember(`${prefix}:endings`, frame.node);
      if (frame.prompt.kind === 'choice' || frame.prompt.kind === 'end') {
        const updated = new Map(routes).set(milestone(next), next);
        setRoutes(updated);
        write(`${version}:routes`, [...updated.values()].slice(-100).map(item => snapshot(story, item)));
      }
      if (!restored && frame.prompt.kind === 'choice') store('auto', { run: next, elapsed: 0 });
    }
    focus();
  }
  function title() {
    if (session && clip === undefined && !ended && prompt.kind !== 'wait') setSuspended({ run, elapsed: elapsed() });
    audio.stop();
    setMode(undefined);
    setSession(undefined);
    setShown(Infinity);
    setSnap(false);
    setNotice('');
    focus();
  }
  function watch(index: number, continuous = false) {
    show(clips[index], false, 0, index, !!session?.reel);
    if (continuous) setMode('auto');
  }
  function exitReplay() {
    const last = group && clip !== undefined ? entries[clip]?.code : undefined;
    title();
    navigate('gallery', last);
  }
  function step(option?: string) {
    if (!session || prompt.kind === 'end' || panel) return;
    if (hidden) { setHidden(false); return; }
    if (typing) { setShown(Infinity); setSnap(true); return; }
    const duration = prompt.kind === 'wait' ? prompt.ms : elapsed();
    if (prompt.kind === 'choice' && prompt.timer && duration >= prompt.timer.ms) option = prompt.timer.fallback;
    if (clip !== undefined) {
      if (prompt.kind === 'choice') {
        const selected = prompt.options.find(item => item.id === option && !item.locked);
        if (!selected) return;
        const response = { kind: 'say' as const, text: `你选择了「${selected.text}」。`, direction: { layout: 'center' as const } };
        show({ ...run, frame: { ...run.frame, node: `${node}.${option}`, prompt: response } }, false, 0, clip);
      } else if (clip + 1 < clips.length) watch(clip + 1);
      else exitReplay();
      return;
    }
    if (prompt.kind === 'choice' && !option) return;
    try {
      const next = advance(story, run, { node, elapsed: duration, ...(option ? { option } : {}) });
      if (prompt.kind === 'say') remember(`${version}:read`, node);
      if (option) remember(`${version}:choices`, `${node}/${option}`);
      show(next);
    } catch (error) { setMode(undefined); notify((error as Error).message); }
  }
  function toggleMode(next: 'skip' | 'auto') {
    if (next === 'skip' && !prefs.skipAll && !remembered(`${version}:read`).includes(node)) {
      notify('当前台词尚未读过，可在设置中切换快进范围'); return;
    }
    setMode(mode === next ? undefined : next);
    focus();
  }
  function hide() {
    if (session && prompt.kind === 'choice' && prompt.timer) {
      if (!hidden) pauseAt.current = performance.now();
      else if (pauseAt.current !== undefined) {
        setSession({ ...session, entered: session.entered + performance.now() - pauseAt.current });
        pauseAt.current = undefined;
      }
      audio.pause(!hidden);
    }
    setHidden(!hidden); setMode(undefined); focus();
  }
  useEffect(() => {
    if (!session || panel || hidden) return;
    let id: number;
    if (prompt.kind === 'wait') id = window.setTimeout(() => step(), prompt.ms - elapsed());
    else if (prompt.kind === 'choice' && prompt.timer) {
      const timing = prompt.timer;
      const tick = () => {
        const left = Math.max(0,timing.ms - elapsed());
        setRemaining(left);
        if (!left) step(timing.fallback);
        else id = window.setTimeout(tick,Math.min(100,left));
      };
      id = window.setTimeout(tick,0);
    }
    else if (mode === 'skip') id = window.setTimeout(() => step(), 100);
    else if (typing) {
      id = window.setTimeout(() => {
        let end = shown+1;
        while (line.rates[end] === 0 && !line.pauses[end]) end++;
        for (const span of line.spans) {
          if (span.start >= shown && span.start < end && span.cue?.sound) audio.sound(span.cue.sound);
        }
        if (keys?.has(shown)) audio.type(shown);
        setShown(end);
      }, speed * line.rates[shown] + line.pauses[shown]);
    } else if (mode === 'auto' && prompt.kind === 'say') {
      const schedule = () => { id = audio.speaking ? window.setTimeout(schedule, 100) : window.setTimeout(() => step(), 1250 + text.length * 42); };
      schedule();
    }
    return () => clearTimeout(id);
  }, [session, typing, shown, prefs, panel, hidden, mode, line, keys, speed]);
  useEffect(() => {
    if (review) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape' && panel) navigate();
      else if (panel) return;
      else if (hidden) hide();
      else if (event.key === 'Escape' && clip !== undefined) exitReplay();
      else if (event.key === 'Escape' && session) navigate('settings');
      else if (event.key.toLowerCase() === 'h' && session) hide();
      else if ((event.key === 'Enter' || event.key === ' ') && (event.target as HTMLElement)?.closest('button,a')) return;
      else if (event.key === 'ArrowLeft' || event.key === 'Backspace' || event.key === 'PageUp') {
        if (clip !== undefined) watch(Math.max(0, clip - 1));
        else if (session) navigate('history');
      } else if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') {
        if (!session) show(initial);
        else if (prompt.kind === 'say') step();
      } else if (session && prompt.kind === 'choice' && /^[1-9]$/.test(event.key)) {
        const item = prompt.options[Number(event.key) - 1];
        if (item && !item.locked) step(item.id);
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (review) return null;
  const latest = Object.entries(saved).filter(([, value]) => value.entry).sort((a, b) => b[1].stamp - a[1].stamp)[0]?.[0];
  const chosen = clip === undefined && prompt.kind === 'choice' ? remembered(`${version}:choices`) : [];
  const themeId = prefs.theme ?? 'default';
  const nextTheme = () => {
    const idx = UI_THEMES.findIndex(item => item.id === themeId);
    configure({ ...prefs, theme: UI_THEMES[(idx + 1) % UI_THEMES.length].id });
  };
  const themeButton = <Button variant="ghost" aria-label="切换界面主题" title={`主题：${UI_THEMES.find(t => t.id === themeId)?.name ?? '作品默认'}`} onClick={nextTheme}><Palette /></Button>;
  const sound = <Button variant="ghost" onClick={() => configure({ ...prefs, mute: !prefs.mute })} aria-label={prefs.mute ? '开启声音' : '静音'}>{prefs.mute ? <VolumeX /> : <Volume2 />}</Button>;
  const settings = <Button variant="ghost" aria-label="设置" onClick={() => navigate('settings')}><Settings2 /></Button>;
  return <main ref={stage} tabIndex={-1} aria-label={manifest.title} className="vn" style={themeId === 'default' ? themeStyle(manifest.theme) : undefined}
    data-ui-theme={themeId !== 'default' ? themeId : undefined}
    data-motion={prefs.motion} data-size={prefs.large ? 'large' : 'normal'} data-box={manifest.theme?.dialogue}
    data-urgent={prompt.kind === 'choice' && !!prompt.timer && remaining <= 3000} data-skin={session && direction?.box || undefined} data-snap={snap} data-paused={!!panel} data-restored={session?.restored} data-node={session ? node : 'title'}
    data-screen={!session ? 'title' : prompt.kind} data-layout={session && direction?.layout || 'adv'}>
    <Scene key={session?.serial ?? 'title'} work={work} frame={scene} title={!session} previous={session?.previous}
      expression={session ? expression : undefined} paused={!!panel} snap={snap} reduced={reduced} shake={shake} />
    <OverlayGrain />
    {panel ? <Library key={panel} group={group} changeGroup={changeGroup} entries={entries} reduced={reduced} work={work} panel={panel} preset={preset} navigate={navigate} run={session && clip === undefined ? run : undefined}
      playReel={reel.length ? () => { show(reel[0], false, 0, 0, true); setMode('auto'); } : undefined}
      reviewReel={work.reel ? onReview : undefined}
      saved={saved} save={save} toggleLock={toggleLock} routes={[...routes.values()]} gallery={gallery} watch={watch}
      resume={entry => show(entry.run, true, entry.elapsed)} prefs={prefs} change={configure} /> : hidden ?
      <Button className="vn-forward" aria-label="显示界面" onClick={hide} /> : <>
      <header className="vn-header">
        {clip !== undefined ? <Button className="vn-ghost-nav" onClick={exitReplay} aria-label="返回鉴赏"><ArrowLeft /><span>{group ? '特效图鉴' : '演出鉴赏'}</span></Button> : !session ? <Back /> :
          <Button className="vn-ghost-nav vn-home" onClick={title}><ArrowLeft /><span>标题</span></Button>}
        {(!session || ended || prompt.kind === 'choice' && clip === undefined) && <div className="vn-title-utils">
          {session && <>
            <Button variant="ghost" onClick={() => navigate('history')} aria-label="回退"><BookOpenText /></Button>
            {!ended && <Button variant="ghost" onClick={() => navigate('routes')} aria-label="路线图"><GitFork /></Button>}
            {!ended && <Button variant="ghost" onClick={() => navigate('save')} aria-label="存档"><Save /></Button>}
            <Button variant="ghost" onClick={() => navigate('load')} aria-label="读档"><FolderOpen /></Button>
          </>}
          {(!session || ended) && themeButton}{sound}{settings}
        </div>}
        {clip !== undefined && <div className="vn-title-utils"><Button variant="ghost" onClick={() => watch(clip)} aria-label="重播"><RotateCcw /></Button>{themeButton}{sound}{settings}</div>}
      </header>
      {(!session || ended) && <section className="vn-title">
        <TitleAstrolabe />
        <div className="vn-station"><i />{manifest.chapter}<i /></div>
        {ended ? <>
          <h1>{text}</h1>
          <div className="vn-subtitle">FIN</div>
        </> : <TitleLogo alt={manifest.title} fallback={<>
          <h1>{manifest.title}</h1>
          <div className="vn-subtitle">{manifest.subtitle}</div>
        </>} />}
        {!ended && manifest.caption && <p>{manifest.caption}</p>}
        <nav className="vn-title-menu" aria-label="主菜单">
          {!ended && suspended && <Button className="vn-menu-item is-primary" onClick={() => show(suspended.run, true, suspended.elapsed)}>
            <strong>继续阅读</strong><small>CONTINUE</small>
          </Button>}
          <Button className={suspended ? 'vn-menu-item' : 'vn-menu-item is-primary'} onClick={() => show(initial)}>
            <strong>{ended ? '重新开始' : '开始故事'}</strong><small>{ended ? 'RESTART' : 'NEW GAME'}</small>
          </Button>
          <Button className="vn-menu-item" aria-label={ended ? '查看路线' : '读取存档'} onClick={() => ended ? navigate('routes') : navigate('load', latest)}>
            <strong>{ended ? '查看路线' : '读取存档'}</strong><small>{ended ? 'STORY MAP' : 'LOAD'}</small>
          </Button>
          {ended ? <Button className="vn-menu-item" onClick={title}><strong>返回标题</strong><small>TITLE</small></Button> : <>
            {!!gallery.length && <Button className="vn-menu-item" aria-label="演出鉴赏" onClick={() => { changeGroup(undefined); navigate('gallery'); }}>
              <strong>演出鉴赏</strong><small>SCENE REPLAY</small>
            </Button>}
            <Button className="vn-menu-item" aria-label="路线图" onClick={() => navigate('routes')}>
              <strong>路线图</strong><small>STORY MAP</small>
            </Button>
            <Button className="vn-menu-item" aria-label="偏好设置" onClick={() => navigate('settings')}>
              <strong>偏好设置</strong><small>CONFIG</small>
            </Button>
          </>}
        </nav>
      </section>}
      {session && prompt.kind === 'say' && <>
        <Button className="vn-forward" variant="ghost" aria-label={typing ? '显示完整台词' : '下一句'} onClick={() => step()} />
        <Dialogue key={session.serial} work={work} frame={run.frame} line={line} shown={shown}>
          {!typing && <ChevronDown className="vn-next" aria-hidden="true" />}
        </Dialogue>
        <nav className="vn-bar" aria-label="对话控制">
          {clip !== undefined ? <>
            <Button aria-label="连播" aria-pressed={mode === 'auto'} onClick={() => toggleMode('auto')}>{mode === 'auto' ? <Pause /> : <Play />}</Button>
            <Button aria-label="上一幕" disabled={clip === 0} onClick={() => watch(clip - 1)}><ChevronLeft /></Button>
            <span className="vn-clip-label">{clip + 1} / {clips.length} · {session.reel ? manifest.reel?.title : group ? entries[clip].name : effectsOf(direction)}</span>
            <Button aria-label="下一幕" onClick={() => watch((clip + 1) % clips.length)}><ChevronRight /></Button>
          </> : <>
            <Button onClick={() => navigate('history')} aria-label="回退"><BookOpenText /><span>历史</span></Button>
            <Button onClick={() => navigate('routes')} aria-label="路线图"><GitFork /><span>路线</span></Button>
            <Button onClick={() => navigate('save')} aria-label="存档"><Save /><span>存档</span></Button>
            <Button onClick={() => navigate('load')} aria-label="读档"><FolderOpen /><span>读档</span></Button>
            <i className="vn-bar-sep" aria-hidden="true" />
            <Button className="vn-quick" aria-label="快速存档" onClick={() => navigate('save', 'quick')}><span>快存</span></Button>
            <Button className="vn-quick" aria-label="快速读档" disabled={!saved.quick?.entry} onClick={() => navigate('load', 'quick')}><span>快读</span></Button>
            <Button aria-label="自动" aria-pressed={mode === 'auto'} onClick={() => toggleMode('auto')}>{mode === 'auto' ? <Pause /> : <Play />}<span>自动</span></Button>
            <Button aria-label="快进" aria-pressed={mode === 'skip'} onClick={() => toggleMode('skip')}><FastForward /><span>快进</span></Button>
            {(prompt.voice || prefs.narrate) && <Button onClick={() => { setMode(undefined); audio.speak(run.frame); }}><AudioLines /><span>重听</span></Button>}
            <i className="vn-bar-sep" aria-hidden="true" />
            {settings}
          </>}
          <Button aria-label="隐藏界面" onClick={hide}><EyeOff /><span>隐藏</span></Button>
        </nav>
      </>}
      {session && prompt.kind === 'choice' && <section className="vn-choice" aria-label={text}>
        <h2>{text}</h2>
        {prompt.timer && <div className="vn-timer" role="timer"><span style={{width: `${remaining / prompt.timer.ms * 100}%`}} />
          {Math.ceil(remaining/1000)} 秒后选择「{prompt.options.find(item => item.id === prompt.timer?.fallback)?.text}」</div>}
        {prompt.options.map((item, i) => <Button key={item.id} disabled={!!item.locked} data-option={item.id} onClick={() => step(item.id)}>
          <span className="vn-number">{String(i + 1).padStart(2, '0')}</span>
          <span>{item.text}{item.locked ? <small>{item.locked}</small> : chosen.includes(`${node}/${item.id}`) && <small>已选过</small>}</span>{item.locked ? <LockKeyhole /> : <ArrowRight />}
        </Button>)}
      </section>}
    </>}
    {notice && <div className="vn-notice" role="status">{notice}</div>}
  </main>;
}

export default function GalgameStage() {
  const [loaded, setLoaded] = useState<{ work: Work; initial: Run }>();
  // A direct review never mounts the game or reads its saves. Coming from the gallery keeps a suspended run alive.
  const [view, setView] = useState<'direct' | 'title' | 'review' | 'gallery'>(() => location.hash === '#cut' ? 'direct' : 'title');
  function toggleReview(open: boolean) {
    history.replaceState(history.state, '', location.pathname + location.search + (open ? '#cut' : ''));
    setView(open ? 'review' : 'gallery');
  }
  const [error, setError] = useState('');
  useEffect(() => {
    const request = new AbortController();
    loadWork(directory, request.signal).then(work => {
      if (request.signal.aborted) return;
      document.title = `${work.story.manifest.title} · Galgame`;
      setLoaded({ work, initial: startRun(work.story) });
    }).catch(error => { if (!request.signal.aborted) setError(error.message); });
    return () => request.abort();
  }, []);
  if (!loaded) return <main className="vn vn-loading"><Back /><p role="status">{error || '正在载入故事…'}</p></main>;
  const { work } = loaded;
  const review = view === 'direct' || view === 'review';
  return <>
    {view !== 'direct' && <Player {...loaded} review={review} initialGallery={view === 'gallery'} onReview={() => toggleReview(true)} />}
    {review && <Suspense fallback={<main className="vn vn-loading" role="status">正在载入剪辑…</main>}>
      {work.reel ? <ReelReview story={work.reel} url={work.url} timingUrl={`${directory}/reel.timing.json`} onBack={() => toggleReview(false)} />
        : <main className="vn vn-loading"><Button onClick={() => toggleReview(false)}>返回鉴赏</Button><p role="alert">{work.reelError || '没有可预览的剪辑'}</p></main>}
    </Suspense>}
  </>;
}
