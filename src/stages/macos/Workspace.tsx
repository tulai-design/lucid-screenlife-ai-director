import { useState } from 'react';
import {
  Button as GlassButton,
  ContextMenu,
  Input,
  Menu,
  ScrollArea,
  SearchField,
  SegmentedControl,
  Select,
  Slider,
  Switch,
  Toolbar,
  ToolbarTitle,
  type MenuEntry,
} from 'glisse';
import { MacLayout, Locations } from './MacLayout';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Grid2X2,
  Image,
  List,
  Monitor,
  Music2,
  Plus,
  RotateCw,
  Settings2,
  Info,
  Share,
  Star,
  Trash,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import type { Mac, Folder as Place } from './useMac';
import { appIds, apps, icon, photos, self, songs, wallpapers, weekdays } from './desktop';
import './workspace.css';

type Props = { m: Mac };
const folders: Place[] = ['最近使用', '应用程序', '桌面', '下载', '图片', '音乐', '废纸篓'];
export function Finder({ m }: Props) {
  const [layout, view] = useState('icons');
  const [q, query] = useState('');
  const [selected, choose] = useState('');
  const [history, record] = useState<Place[]>([]);
  const images = photos.map((p, i) => ({ name: p.name, src: p.src, open: () => m.preview(i) }));
  const docs = m.notes.map((n, i) => ({
    name: (n.split('\n')[0] || '新建备忘录') + '.txt',
    src: icon('notes'),
    open: () => m.documentAt(i),
  }));
  const music = songs.map((n, i) => ({
    name: n.title + '.mp3',
    src: icon('music'),
    open: () => {
      m.track(i);
      m.open('music');
    },
  }));
  const applications = appIds.map((id) => ({ name: apps[id], src: icon(id), open: () => m.open(id) }));
  const items = {
    最近使用: [images[0], ...docs, images[1], ...music.slice(0, 3), images[6], images[7]],
    桌面: [...docs, images[0], images[1], images[6]],
    下载: [images[0], images[1], images[6]],
    图片: images,
    应用程序: applications,
    音乐: music,
    废纸篓: [],
  }[m.folder];
  const shown = q
    ? [...images, ...docs, ...music, ...applications].filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
    : items;
  function go(folder: Place) {
    query('');
    choose('');
    record([...history, m.folder]);
    m.files(folder);
  }
  const file = shown.find((f) => f.name === selected);
  const viewActions: MenuEntry[] = [
    { label: '显示为图标', icon: <Grid2X2 />, onSelect: () => view('icons') },
    { label: '显示为列表', icon: <List />, onSelect: () => view('list') },
    'separator',
    { label: '新建备忘录', icon: <Plus />, onSelect: m.newNote },
  ];
  const actions: MenuEntry[] = file
    ? [{ label: '打开“' + file.name + '”', onSelect: file.open }, 'separator', ...viewActions]
    : viewActions;
  return (
    <MacLayout
      className="ma-work ma-finder"
      label="访达边栏"
      sidebar={
        <Locations
          title="个人收藏"
          rows={folders.map((f, i) => {
            const Icon = [Clock, Grid2X2, Monitor, Download, Image, Music2, Trash][i];
            return { label: f, icon: <Icon />, active: m.folder === f, select: () => go(f) };
          })}
        />
      }
    >
      <section>
        <header>
          <Toolbar
            aria-label="访达工具栏"
            items={[
              [
                {
                  label: '上一个文件夹',
                  icon: <ChevronLeft />,
                  disabled: !history.length,
                  onSelect: () => {
                    query('');
                    choose('');
                    m.files(history.at(-1)!);
                    record(history.slice(0, -1));
                  },
                },
              ],
              <ToolbarTitle key="title" title={q ? '正在搜索' : m.folder} />,
              'spacer',
              <SegmentedControl
                key="view"
                aria-label="显示方式"
                size="sm"
                items={[
                  { value: 'icons', label: <Grid2X2 size={16} /> },
                  { value: 'list', label: <List size={16} /> },
                ]}
                value={layout}
                onValueChange={view}
              />,
              <Menu key="more" aria-label="访达操作" items={viewActions} />,
              <SearchField key="search" aria-label="搜索文件" value={q} onValueChange={query} placeholder="搜索" />,
            ]}
          />
        </header>
        <ScrollArea>
          <ContextMenu
            className="ma-files"
            data-layout={layout}
            items={actions}
            aria-label="文件快捷菜单"
            onPointerDownCapture={(e) => {
              if (e.currentTarget.contains(e.target as Element))
                choose((e.target as Element).closest('[data-file]')?.getAttribute('data-file') ?? '');
            }}
          >
            {shown.map((file, i) => (
              <Button
                key={file.src + file.name + i}
                data-file={file.name}
                aria-pressed={file.name === selected}
                onClick={(e) => {
                  choose(file.name);
                  if (!e.detail || e.detail === 2 || m.area.scale < 0.75) file.open();
                }}
                onKeyDown={(e) => {
                  if (e.key === ' ') {
                    e.preventDefault();
                    file.open();
                  }
                }}
              >
                <img src={file.src} alt="" />
                <span>{file.name}</span>
              </Button>
            ))}
            {!shown.length && <p>{m.folder === '废纸篓' && !q ? '废纸篓是空的' : '没有找到符合条件的项目'}</p>}
          </ContextMenu>
        </ScrollArea>
        <footer>{shown.length} 个项目</footer>
      </section>
    </MacLayout>
  );
}
export function Preview({ m }: Props) {
  const [zoom, set] = useState(1);
  const [rotate, turn] = useState(0);
  const file = photos[m.photo];
  function skip(step: number) {
    set(1);
    turn(0);
    m.preview((m.photo + step + photos.length) % photos.length);
  }
  return (
    <div className="ma-work ma-preview">
      <section>
        <header>
          <Toolbar
            aria-label="预览工具栏"
            items={[
              <ToolbarTitle key="title" title={file.name} />,
              'spacer',
              [
                { label: '上一张', icon: <ChevronLeft />, onSelect: () => skip(-1) },
                { label: '下一张', icon: <ChevronRight />, onSelect: () => skip(1) },
              ],
              <Select
                aria-label="缩放比例"
                key="zoom"
                size="sm"
                value={String(zoom)}
                onValueChange={(value) => set(Number(value))}
                items={Array.from({ length: 11 }, (_, i) => ({
                  value: String(0.5 + i / 4),
                  label: 50 + i * 25 + '%',
                }))}
              />,
              [
                { label: '缩小', icon: <ZoomOut />, disabled: zoom <= 0.5, onSelect: () => set(zoom - 0.25) },
                { label: '放大', icon: <ZoomIn />, disabled: zoom >= 3, onSelect: () => set(zoom + 0.25) },
              ],
              [
                { label: '旋转', icon: <RotateCw />, onSelect: () => turn(rotate + 90) },
                {
                  label: '分享给夏澄',
                  icon: <Share />,
                  onSelect: () => {
                    const chat = m.threads.wechat.find((t) => t.name === '夏澄')!;
                    m.chat('wechat', chat.name);
                    m.message('wechat', chat, { photo: m.photo, text: '' });
                  },
                },
              ],
            ]}
          />
        </header>
        <div className="ma-canvas">
          <img
            key={file.src}
            style={{ width: zoom * 100 + '%', height: zoom * 100 + '%', rotate: rotate + 'deg' }}
            src={file.src}
            alt={file.name}
          />
        </div>
      </section>
    </div>
  );
}
export function Photos({ m }: Props) {
  const { favoritePhotos: fav, setFavoritePhotos: like } = m;
  const [only, set] = useState(false);
  return (
    <MacLayout
      className="ma-work"
      label="照片边栏"
      sidebar={
        <Locations
          title="照片"
          rows={[
            { label: '图库', icon: <Image />, active: !only, select: () => set(false) },
            { label: '个人收藏', icon: <Star />, active: only, select: () => set(true) },
          ]}
        />
      }
    >
      <section>
        <header>
          <b>{only ? '个人收藏' : '所有照片'}</b>
        </header>
        <ScrollArea>
          <div className="ma-photos">
            {photos.map(
              (p, i) =>
                (!only || fav.includes(i)) && (
                  <div key={p.src}>
                    <Button aria-label={p.name} onClick={() => m.preview(i)}>
                      <img src={p.src} alt="" />
                    </Button>
                    <Button
                      aria-label={'收藏' + p.name}
                      aria-pressed={fav.includes(i)}
                      onClick={() => like(fav.includes(i) ? fav.filter((n) => n !== i) : [...fav, i])}
                    >
                      <Star size={16} fill={fav.includes(i) ? 'white' : 'none'} />
                    </Button>
                  </div>
                ),
            )}
          </div>
        </ScrollArea>
        <footer>{only ? fav.length : photos.length} 张照片</footer>
      </section>
    </MacLayout>
  );
}
export function Notes({ m }: Props) {
  const [query, set] = useState('');
  function add() {
    m.newNote();
    set('');
  }
  return (
    <MacLayout
      className="ma-work ma-notes"
      label="备忘录边栏"
      sidebar={
        <>
          <h3>
            备忘录 <small>{m.notes.length}</small>
          </h3>
          {m.notes.map(
            (text, i) =>
              text.includes(query) && (
                <Button key={i} aria-pressed={i === m.note} onClick={() => m.documentAt(i)}>
                  <b>{text.split('\n')[0] || '新建备忘录'}</b>
                  <small>{text.split('\n').slice(1).join(' ') || '无附加文本'}</small>
                </Button>
              ),
          )}
        </>
      }
    >
      <section>
        <header>
          <Toolbar
            aria-label="备忘录工具栏"
            items={[
              [{ label: '新建备忘录', icon: <Plus />, onSelect: add }],
              <ToolbarTitle key="title" title="备忘录" />,
              'spacer',
              <SearchField
                key="search"
                aria-label="搜索备忘录"
                value={query}
                onValueChange={set}
                placeholder="搜索"
              />,
            ]}
          />
        </header>
        <small>2025年10月21日</small>
        <Textarea
          key={m.note}
          autoFocus={!m.notes[m.note]}
          aria-label="备忘录内容"
          value={m.notes[m.note]}
          onChange={(e) => m.writeNotes(m.notes.map((v, i) => (i === m.note ? e.target.value : v)))}
        />
      </section>
    </MacLayout>
  );
}
export function Calendar({ m }: Props) {
  const { month, setMonth: set } = m;
  const { events: items, setEvents: change } = m;
  const [draft, write] = useState('');
  const year = 2025 + Math.floor(month / 12),
    num = (((month % 12) + 12) % 12) + 1;
  const first = new Date(2025, month, 1).getDay();
  const days = new Date(2025, month + 1, 0).getDate();
  const key = month + '/' + m.day;
  function move(step: number) {
    set(month + step);
    m.selectDay(1);
    write('');
  }
  return (
    <MacLayout
      className="ma-work ma-agenda"
      label="日历边栏"
      sidebar={
        <>
          <h3>
            {num}月{m.day}日
          </h3>
          {items[key] ? (
            <div>
              <b>{items[key]}</b>
              {key === '9/21' && (
                <>
                  <p>
                    17:30 – 19:00
                    <br />
                    青岛 · 栈桥
                  </p>
                  <Button onClick={() => m.chat('feishu', '秋日影像计划')}>打开飞书群聊</Button>
                </>
              )}
            </div>
          ) : (
            <p>没有日程</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) {
                change({ ...items, [key]: draft.trim() });
                write('');
              }
            }}
          >
            <Input
              aria-label="日程标题"
              placeholder={items[key] ? '更改日程标题' : '新建日程'}
              value={draft}
              onValueChange={write}
            />
            <GlassButton size="sm" type="submit" disabled={!draft.trim()}>
              {items[key] ? '保存' : '添加'}
            </GlassButton>
          </form>
        </>
      }
    >
      <section>
        <header>
          <Toolbar
            aria-label="日历工具栏"
            items={[
              <ToolbarTitle key="title" title={year + '年 ' + num + '月'} />,
              'spacer',
              [
                { label: '上个月', icon: <ChevronLeft />, onSelect: () => move(-1) },
                {
                  label: '今天',
                  onSelect: () => {
                    m.meeting();
                    write('');
                  },
                },
                { label: '下个月', icon: <ChevronRight />, onSelect: () => move(1) },
              ],
            ]}
          />
        </header>
        <div className="ma-month">
          {Array.from(weekdays).map((v) => (
            <b key={v}>周{v}</b>
          ))}
          {Array.from({ length: 42 }, (_, i) =>
            i < first || i >= days + first ? (
              <span key={i} />
            ) : (
              <Button
                key={i}
                aria-pressed={i - first + 1 === m.day}
                onClick={() => {
                  m.selectDay(i - first + 1);
                  write('');
                }}
              >
                <span>{i - first + 1}</span>
                {items[month + '/' + (i - first + 1)] && <small>{items[month + '/' + (i - first + 1)]}</small>}
              </Button>
            ),
          )}
        </div>
      </section>
    </MacLayout>
  );
}
export function Settings({ m }: Props) {
  const s = m.settings;
  return (
    <MacLayout
      className="ma-work ma-settings"
      label="系统设置边栏"
      sidebar={
        <>
          <section>
            <img src={self} alt="" />
            <b>
              张宁<small>Apple 账户</small>
            </b>
          </section>
          <Locations
            rows={[
              { label: '外观与桌面', icon: <Monitor />, active: true, select: () => m.open('settings') },
              { label: '控制中心', icon: <Settings2 />, select: () => m.toggle('control') },
              { label: '关于本机', icon: <Info />, select: () => m.toggle('about') },
            ]}
          />
        </>
      }
    >
      <section>
        <header>
          <b>外观与桌面</b>
        </header>
        <div>
          <h3>墙纸</h3>
          <nav>
            {wallpapers.map((url, i) => (
              <Button
                key={url}
                aria-label={['浅色墙纸', '深色墙纸', '自然风光'][i]}
                aria-pressed={s.wallpaper === i}
                onClick={() => m.change({ wallpaper: i })}
              >
                <img src={url} alt="" />
              </Button>
            ))}
          </nav>
          <article>
            {(['dark', 'widgets', 'magnify', 'focus', 'wifi', 'bluetooth'] as const).map((key, i) => {
              const label = ['深色外观', '桌面小组件', '程序坞放大', '专注模式', '无线局域网', '蓝牙'][i];
              return (
                <div key={key}>
                  {label}
                  <Switch aria-label={label} checked={s[key]} onCheckedChange={(v) => m.change({ [key]: v })} />
                </div>
              );
            })}
          </article>
          <article>
            <div>
              亮度
              <Slider
                aria-label="屏幕亮度"
                min={20}
                max={100}
                value={s.brightness}
                onValueChange={(brightness) => m.change({ brightness })}
              />
            </div>
          </article>
        </div>
      </section>
    </MacLayout>
  );
}
