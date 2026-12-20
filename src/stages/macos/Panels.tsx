import { useState } from 'react';
import { SIMULATOR_PATH } from '../registry';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Slider } from 'glisse';
import { Bluetooth, Moon, Pause, Play, Search, SkipForward, Sun, Video, Volume2, Wifi, X } from 'lucide-react';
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
    <div className="mac-popover mac-search" data-grid={grid && !q}>
      <label>
        <Search size={25} />
        <Input
          autoFocus
          aria-label="搜索应用和文件"
          placeholder={grid ? '搜索应用' : '聚焦搜索'}
          value={q}
          onChange={(e) => {
            search(e.target.value);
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
                ?.querySelectorAll('button')
                [n]?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
      </label>
      <section>
        {results.map((item, i) => (
          <Button key={i} data-current={active === i} onPointerMove={() => set(i)} onClick={item.open}>
            <img src={item.src} alt="" />
            {item.title}
          </Button>
        ))}
        {!results.length && <p>无结果</p>}
      </section>
    </div>
  );
}
function Control({ m, mode }: { m: Mac; mode: Panel }) {
  const s = m.settings;
  return (
    <div className="mac-popover mac-controls">
      {mode !== 'sound' && (
        <div className="mac-toggles">
          {(['wifi', 'bluetooth', 'focus', 'dark'] as const).map((key, i) => {
            const Icon = [Wifi, Bluetooth, Moon, Sun][i];
            return (
              <Button key={key} aria-pressed={s[key]} onClick={() => m.change({ [key]: !s[key] })}>
                <Icon />
                <span>
                  {['无线局域网', '蓝牙', '专注模式', '深色模式'][i]}
                  <small>{s[key] ? (key === 'wifi' ? 'Studio Wi-Fi' : '已开启') : '已关闭'}</small>
                </span>
              </Button>
            );
          })}
        </div>
      )}
      {mode === 'control' && (
        <section>
          <strong>显示器</strong>
          <div>
            <Sun size={16} />
            <Slider
              aria-label="亮度"
              value={s.brightness}
              onValueChange={(brightness) => m.change({ brightness })}
              min={20}
              max={100}
            />
          </div>
        </section>
      )}
      {mode !== 'network' && (
        <>
          <section>
            <strong>声音</strong>
            <div>
              <Volume2 size={16} />
              <Slider
                aria-label="音量"
                value={s.volume}
                onValueChange={(volume) => m.change({ volume })}
                min={0}
                max={100}
              />
            </div>
          </section>
          <div className="mac-now">
            <Button onClick={() => m.open('music')}>
              <img src={photos[songs[m.song].art].src} alt="" />
              <b>
                {songs[m.song].title}
                <small>{songs[m.song].artist}</small>
              </b>
            </Button>
            <Button aria-label={m.playing ? '暂停音乐' : '播放音乐'} onClick={() => m.play(!m.playing)}>
              {m.playing ? <Pause /> : <Play />}
            </Button>
            <Button aria-label="下一首" onClick={() => m.track(m.song + 1)}>
              <SkipForward />
            </Button>
          </div>
        </>
      )}
      <Button onClick={() => m.open('settings')}>系统设置…</Button>
    </div>
  );
}
type Action = [string, () => void, string?];
export function Panels({ m, panel, point }: { m: Mac; panel: Panel; point: { x: number; y: number } }) {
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
    const left = panel === 'context' ? point.x : (el?.offsetLeft ?? 6);
    return (
      <div
        className="mac-popover mac-drop"
        style={{
          left: Math.min(left, m.area.width - 241),
          top: panel === 'context' ? Math.min(point.y, m.area.height - 295) : 28,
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
      </div>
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
      return menu([
        ['新建访达窗口', () => m.files('最近使用')],
        [
          '新建备忘录',
          () => {
            m.writeNotes([...m.notes, '']);
            m.documentAt(m.notes.length);
          },
        ],
        ...focusWindow,
      ]);
    case 'edit':
      return menu([
        ['查找…', () => m.setPanel('spotlight')],
        ['编辑备忘录', () => m.open('notes')],
        ['编辑拍摄安排', () => m.meeting()],
      ]);
    case 'context':
      return menu([...appearance, spotlight, desk]);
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
            <Button key={n.at} onClick={() => m.chat(n.app, n.name)}>
              <img src={icon(n.app)} alt="" />
              <b>
                {n.name}
                <small>{n.text}</small>
              </b>
            </Button>
          ))}
          <Button onClick={m.meeting}>
            <img src={icon('calendar')} alt="" />
            <b>
              外景拍摄<small>今天 17:30　青岛 · 栈桥</small>
            </b>
          </Button>
          <Button onClick={m.ring}>
            <Video size={24} />
            模拟 FaceTime 来电
          </Button>
          {!!m.notices.length && <Button onClick={() => m.notify([])}>清除通知</Button>}
        </div>
      );
    case 'downloads':
      return (
        <div className="mac-popover mac-downloads">
          {[0, 1, 6].map((i) => (
            <Button key={i} onClick={() => m.preview(i)}>
              <img src={photos[i].src} alt="" />
              {photos[i].name}
            </Button>
          ))}
          <Button onClick={() => m.files('下载')}>在访达中打开</Button>
        </div>
      );
    case 'about':
      return (
        <div className="mac-popover mac-about">
          <Button aria-label="关闭关于本机" onClick={() => m.setPanel(undefined)}>
            <X size={18} />
          </Button>
          <img src={wallpapers[m.settings.wallpaper]} alt="" />
          <h2>MacBook Pro</h2>
          <small>14 英寸，2024 年</small>
          <p>Apple M4 Pro　·　24 GB</p>
          <strong>macOS Tahoe 26.0</strong>
        </div>
      );
  }
}
