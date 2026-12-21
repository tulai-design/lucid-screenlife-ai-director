import { useState } from 'react';
import { SIMULATOR_PATH } from '../registry';
import { Button } from '../../components/ui/button';
import { Button as GlassButton, Dialog, Glass, Progress, ScrollArea, SearchField, Slider } from 'glisse';
import {
  Bluetooth,
  Moon,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Sun,
  SunDim,
  Video,
  Volume1,
  Volume2,
  Wifi,
  LayoutGrid,
  LockKeyhole,
  Bell,
  Settings2,
  Contrast,
  PanelsTopLeft,
} from 'lucide-react';
import { apps, appIds, icon, photos, songs, wallpapers } from './desktop';
import type { Mac, Panel } from './useMac';

function SearchPanel({ m, grid }: { m: Mac; grid: boolean }) {
  const [q, search] = useState('');
  const list = [
    ...appIds.map((id) => ({ title: apps[id], keywords: id, src: icon(id), open: () => m.open(id) })),
    ...photos.map((p, i) => ({ title: p.name, keywords: '照片', src: p.src, open: () => m.preview(i) })),
    ...m.notes.map((text, i) => ({
      title: text.split('\n')[0] || '新建备忘录',
      keywords: text,
      src: icon('notes'),
      open: () => m.documentAt(i),
    })),
    ...m.threads.wechat.map((t) => ({
      title: t.name,
      keywords: '微信',
      src: t.avatar,
      open: () => m.chat('wechat', t.name),
    })),
  ].filter((x) => (x.title + ' ' + x.keywords).toLowerCase().includes(q.toLowerCase()));
  const [active, set] = useState(0);
  const results = q ? list : list.slice(0, grid ? appIds.length : 5);
  return (
    <Glass variant="regular" className="mac-popover mac-search" data-grid={grid && !q}>
      <SearchField
        size="lg"
        autoFocus
        aria-label="搜索应用和文件"
        placeholder={grid ? '搜索应用' : '聚焦搜索'}
        value={q}
        onValueChange={(text) => {
          search(text);
          set(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') results[active]?.open();
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const n = Math.max(0, Math.min(results.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
            set(n);
            e.currentTarget
              .closest('.mac-search')
              ?.querySelectorAll('section button')
              [n]?.scrollIntoView({ block: 'nearest' });
          }
        }}
      />
      <ScrollArea>
        <section>
          {results.map((item, i) => (
            <Button key={i} data-current={active === i} onPointerMove={() => set(i)} onClick={item.open}>
              <img src={item.src} alt="" />
              {item.title}
            </Button>
          ))}
          {!results.length && <p>无结果</p>}
        </section>
      </ScrollArea>
    </Glass>
  );
}
function Control({ m, mode }: { m: Mac; mode: Panel }) {
  const s = m.settings;
  const full = mode === 'control';
  const track = songs[m.song];
  return (
    <div className="mac-popover mac-controls" data-mode={mode} data-theme="dark">
      {mode !== 'sound' && (
        <>
          <GlassButton
            className="mac-wide"
            aria-label="切换无线局域网"
            aria-pressed={s.wifi}
            onClick={() => m.change({ wifi: !s.wifi })}
          >
            <Wifi />
            <span>
              无线局域网<small>{s.wifi ? 'Studio Wi-Fi' : '已关闭'}</small>
            </span>
          </GlassButton>
          <GlassButton
            className="mac-round"
            aria-label="蓝牙"
            aria-pressed={s.bluetooth}
            icon={<Bluetooth />}
            onClick={() => m.change({ bluetooth: !s.bluetooth })}
          />
          <GlassButton
            className="mac-round"
            aria-label="深色模式"
            aria-pressed={s.dark}
            icon={<Contrast />}
            onClick={() => m.change({ dark: !s.dark })}
          />
        </>
      )}
      {mode !== 'network' && (
        <Glass className="mac-now" variant="clear">
          <Button onClick={() => m.open('music')}>
            <img src={photos[track.art].src} alt="" />
            <b>
              {track.title}
              <small>{track.artist}</small>
            </b>
          </Button>
          {full && m.length > 0 && <Progress aria-label="歌曲进度" max={m.length} value={m.position} />}
          <div className="mac-playback">
            <Button aria-label="上一首" onClick={() => m.track(m.song - 1)}>
              <SkipBack />
            </Button>
            <Button aria-label={m.playing ? '暂停音乐' : '播放音乐'} onClick={() => m.play(!m.playing)}>
              {m.playing ? <Pause /> : <Play />}
            </Button>
            <Button aria-label="下一首" onClick={() => m.track(m.song + 1)}>
              <SkipForward />
            </Button>
          </div>
        </Glass>
      )}
      {full && (
        <>
          <GlassButton className="mac-wide" aria-pressed={s.focus} onClick={() => m.change({ focus: !s.focus })}>
            <Moon />
            <span>专注模式</span>
          </GlassButton>
          <GlassButton
            className="mac-round"
            aria-label="显示桌面"
            icon={<PanelsTopLeft />}
            onClick={() => {
              m.send({ type: 'desktop' });
              m.setPanel(undefined);
            }}
          />
          <GlassButton
            className="mac-round"
            aria-label="小组件"
            aria-pressed={s.widgets}
            icon={<LayoutGrid />}
            onClick={() => m.change({ widgets: !s.widgets })}
          />
          <Glass className="mac-level" variant="clear">
            <b>显示器</b>
            <div>
              <SunDim size={17} />
              <Slider
                aria-label="亮度"
                value={s.brightness}
                onValueChange={(brightness) => m.change({ brightness })}
                min={20}
                max={100}
              />
              <Sun size={17} />
            </div>
          </Glass>
        </>
      )}
      {mode !== 'network' && (
        <Glass className="mac-level" variant="clear">
          <b>声音</b>
          <div>
            <Volume1 size={17} />
            <Slider
              aria-label="音量"
              value={s.volume}
              onValueChange={(volume) => m.change({ volume })}
              min={0}
              max={100}
            />
            <Volume2 size={17} />
          </div>
        </Glass>
      )}
      {full && (
        <>
          <GlassButton
            className="mac-round"
            aria-label="搜索"
            icon={<Search />}
            onClick={() => m.toggle('spotlight')}
          />
          <GlassButton
            className="mac-round"
            aria-label="查看通知"
            icon={<Bell />}
            onClick={() => m.toggle('notifications')}
          />
          <GlassButton
            className="mac-round"
            aria-label="锁定屏幕"
            icon={<LockKeyhole />}
            onClick={() => {
              m.setPanel(undefined);
              m.lock(true);
            }}
          />
          <GlassButton
            className="mac-round"
            aria-label="打开系统设置"
            icon={<Settings2 />}
            onClick={() => m.open('settings')}
          />
        </>
      )}
      {!full && (
        <GlassButton className="mac-pref" onClick={() => m.open('settings')}>
          系统设置…
        </GlassButton>
      )}
    </div>
  );
}
type Action = [string, () => void, string?];
export function Panels({ m, panel }: { m: Mac; panel: Panel }) {
  const a = m.active ?? 'finder';
  const front = (type: 'zoom' | 'close' | 'minimize') => m.send({ type, id: a });
  const showing = m.stack.filter((w) => !w.mini);
  const windows: Action[] = m.stack.map((w) => [apps[w.id], () => m.open(w.id)]);
  const focusWindow: Action[] = m.active
    ? [
        ['最小化', () => front('minimize'), '⌘M'],
        ['缩放', () => front('zoom')],
        ['关闭窗口', () => front('close'), '⌘W'],
      ]
    : [];
  const prefs: Action = ['系统设置…', () => m.open('settings'), '⌘,'];
  const desk: Action = ['显示桌面', () => m.send({ type: 'desktop' })];
  const spotlight: Action = ['聚焦搜索', () => m.toggle('spotlight'), '⌃ 空格'];
  const back: Action = ['返回模拟器列表', () => location.assign(SIMULATOR_PATH)];
  const appearance: Action[] = [
    ['更改墙纸…', () => m.open('settings')],
    [m.settings.widgets ? '隐藏小组件' : '显示小组件', () => m.change({ widgets: !m.settings.widgets })],
    [m.settings.dark ? '使用浅色外观' : '使用深色外观', () => m.change({ dark: !m.settings.dark })],
  ];
  const go: Action[] = [
    ['应用程序', () => m.setPanel('apps')],
    ['桌面', () => m.files('桌面')],
    ['下载', () => m.files('下载')],
    ['图片', () => m.files('图片')],
    spotlight,
  ];
  function menu(items: Action[]) {
    const el = document.querySelector<HTMLElement>('.mac-menubar [data-menu="' + panel + '"]');
    const left = el?.offsetLeft ?? 6;
    return (
      <Glass
        variant="regular"
        className="mac-popover mac-drop"
        style={{
          left: Math.min(left, m.area.width - 241),
          top: 28,
        }}
      >
        {items.map(([text, action, key], i) => (
          <Button
            key={i}
            onClick={() => {
              m.setPanel(undefined);
              action();
            }}
          >
            {text}
            <span>{key}</span>
          </Button>
        ))}
      </Glass>
    );
  }
  switch (panel) {
    case 'apple':
      return menu([
        ['关于本机', () => m.setPanel('about')],
        prefs,
        ['锁定屏幕', () => m.lock(true)],
        desk,
        ['模拟 FaceTime 来电', m.ring],
        back,
      ]);
    case 'app':
      return menu([['关于' + apps[a], () => m.setPanel('about')], prefs, ...focusWindow, back]);
    case 'file':
      return menu([['新建访达窗口', () => m.files('最近使用')], ['新建备忘录', m.newNote], ...focusWindow]);
    case 'edit':
      return menu([
        ['查找…', () => m.setPanel('spotlight')],
        ['编辑备忘录', () => m.open('notes')],
        ['编辑拍摄安排', () => m.meeting()],
      ]);
    case 'view':
      return menu([...appearance, desk]);
    case 'go':
      return menu(go);
    case 'window':
      return menu([
        ...focusWindow,
        ...(showing.length ? [desk] : []),
        ...windows,
        ['打开访达', () => m.open('finder')],
      ]);
    case 'help':
      return menu([spotlight, ['模拟 FaceTime 来电', m.ring], back]);
    case 'battery':
      return menu([['电池  100%　已充满', () => m.open('settings')], prefs]);
    case 'sound':
    case 'network':
    case 'control':
      return <Control m={m} mode={panel} />;
    case 'apps':
    case 'spotlight':
      return <SearchPanel grid={panel === 'apps'} m={m} />;
    case 'notifications':
      return (
        <div className="mac-popover mac-notices">
          <h3>通知中心</h3>
          {m.notices.map((n) => (
            <GlassButton key={n.at} onClick={() => m.chat(n.app, n.name)}>
              <img src={icon(n.app)} alt="" />
              <b>
                {n.name}
                <small>{n.text}</small>
              </b>
            </GlassButton>
          ))}
          <GlassButton onClick={m.meeting}>
            <img src={icon('calendar')} alt="" />
            <b>
              外景拍摄<small>今天 17:30　青岛 · 栈桥</small>
            </b>
          </GlassButton>
          <GlassButton onClick={m.ring}>
            <Video size={24} />
            模拟 FaceTime 来电
          </GlassButton>
          {!!m.notices.length && <GlassButton onClick={() => m.notify([])}>清除通知</GlassButton>}
        </div>
      );
    case 'downloads': {
      const anchor = m.area.width / 2 + m.dock.tiles.find((tile) => tile.id === 'downloads')!.x;
      const left = Math.min(anchor - 120, m.area.width - 252);
      return (
        <Glass
          variant="regular"
          className="mac-popover mac-downloads"
          style={{ left, '--anchor': anchor - left + 'px' } as React.CSSProperties}
        >
          {[0, 1, 6].map((i) => (
            <Button key={i} onClick={() => m.preview(i)}>
              <img src={photos[i].src} alt="" />
              {photos[i].name}
            </Button>
          ))}
          <Button onClick={() => m.files('下载')}>在访达中打开</Button>
        </Glass>
      );
    }
    case 'about':
      return (
        <Dialog
          data-theme={m.settings.dark ? 'dark' : 'light'}
          className="mac-about"
          title="关于本机"
          open
          onOpenChange={(open) => {
            if (!open) m.setPanel(undefined);
          }}
          actions={
            <GlassButton variant="filled" aria-label="关闭关于本机" onClick={() => m.setPanel(undefined)}>
              好
            </GlassButton>
          }
        >
          <img src={wallpapers[m.settings.wallpaper]} alt="" />
          <h2>MacBook Pro</h2>
          <p>14 英寸，2024 年 · Apple M4 Pro · 24 GB</p>
          <strong>macOS Tahoe 26.0</strong>
        </Dialog>
      );
  }
}
