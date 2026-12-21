import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Input, SearchField, ScrollArea, Slider, Toolbar, Glass, TabBar, Button as GlassButton } from 'glisse';
import { MacLayout, Locations } from './MacLayout';
import { Button } from '../../components/ui/button';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Heart,
  History,
  Home,
  ListMusic,
  LockKeyhole,
  Music2,
  PanelLeft,
  Pause,
  Play,
  Plus,
  RotateCw,
  Search,
  SkipBack,
  SkipForward,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import { elapsed, photos, songs } from './desktop';
import type { Mac } from './useMac';
import './media.css';

const sites = [
  { title: '起始页', url: '', image: 0, subtitle: '', body: '' },
  {
    title: '海边照相馆',
    url: 'haibian.example',
    image: 0,
    subtitle: '老照片修复 · 胶片冲印 · 证件照',
    body: '从一张旧底片里，找回那天的光。\n\n营业时间　周一至周日 09:00 – 18:00\n地址　青岛市市南区海岸路 17 号\n到店取件请出示取件单或预留姓名。',
  },
  {
    title: '青岛 · 栈桥',
    url: 'qingdao.example',
    image: 10,
    subtitle: '沿着海岸线，步行到城市的尽头。',
    body: '从青岛站南侧出站，沿太平路向东步行约十分钟。傍晚的海面会渐渐变成橙色，顺着长堤往南走，回头就能看见整片老城。',
  },
  {
    title: '夏末晴空',
    url: 'sound.example',
    image: 4,
    subtitle: '天台乐队的夏日歌单',
    body: '从放学铃声到第一班列车。三首歌，一次回到学校的旅行。',
  },
  {
    title: '秋日影像计划',
    url: 'studio.example',
    image: 6,
    subtitle: '拍摄日程更新 · 10 月 21 日',
    body: '今天 17:30 栈桥集合。请提前准备相机、三脚架和存储卡。\n\n下一个镜头，拍下告别时那双挥动的手。',
  },
  {
    title: '一趟慢车',
    url: 'train.example',
    image: 11,
    subtitle: '城市来信　第 12 期',
    body: '从海边到家，一共七站。列车开过一排弯着腰的树。坐在靠窗的位置，我终于听清了她那天没说完的话。',
  },
  {
    title: '旧时光相簿',
    url: 'album.example',
    image: 1,
    subtitle: '青葱岁月 · 高三二班',
    body: '毕业那天，黑板上还留着最后一道没讲完的题。我们把相机放在讲台上，以为这只是一张再普通不过的照片。',
  },
];
type Page = { id: number; q?: string };
type Tab = { entries: Page[]; step: number };
const fresh = (id = 0): Tab => ({ entries: [{ id }], step: 0 });
export function Safari({ m }: { m: Mac }) {
  const [tabs, set] = useState<Tab[]>([fresh(m.site.index)]);
  const [index, pick] = useState(0);
  const [sidebar, side] = useState(false);
  const { bookmarks, setBookmarks: save } = m;
  const [editing, edit] = useState<string>();
  const [revision, reload] = useState(0);
  const tab = tabs[index],
    page = tab.entries[tab.step],
    site = sites[page.id];
  const tabBar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabBar.current
      ?.querySelector('.lg-tab[data-selected]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index, tabs.length]);
  const seen = useRef(m.site.key);
  useEffect(() => {
    if (m.site.key === seen.current) return;
    seen.current = m.site.key;
    navigate(m.site.index);
  }, [m.site.key]);
  function replace(t: Tab) {
    set(tabs.map((v, i) => (i === index ? t : v)));
    edit(undefined);
  }
  function navigate(id: number, q?: string) {
    replace({ entries: [...tab.entries.slice(0, tab.step + 1), { id, q }], step: tab.step + 1 });
  }
  function submit() {
    const text = editing?.trim() ?? '';
    const id = sites.findIndex(
      (s) => s.url === text.replace(/^https?:\/\//, '').replace(/\/$/, '') || s.title === text,
    );
    if (id !== -1) navigate(id);
    else navigate(0, text);
  }
  const matches = sites
    .slice(1)
    .filter((s) => (s.body + s.title + s.url + s.subtitle).toLowerCase().includes(page.q?.toLowerCase() ?? ''));
  const starred = bookmarks.includes(page.id);
  const address = page.q ?? site.url;
  const openRelated = () => {
    if (page.id === 3) {
      m.track(0);
      m.open('music');
    } else if (page.id === 4) m.meeting();
    else if (page.id === 1) m.chat('wechat', '海边照相馆');
    else m.preview(site.image);
  };
  const title = (p: Page) => p.q ?? sites[p.id].title;
  return (
    <div className="ma-web">
      <header>
        <Toolbar
          aria-label="Safari 工具栏"
          items={[
            [{ label: '显示书签', icon: <PanelLeft />, onSelect: () => side(!sidebar), pressed: sidebar }],
            [
              {
                label: '后退',
                icon: <ChevronLeft />,
                disabled: tab.step === 0,
                onSelect: () => replace({ ...tab, step: tab.step - 1 }),
              },
              {
                label: '前进',
                icon: <ChevronRight />,
                disabled: tab.step === tab.entries.length - 1,
                onSelect: () => replace({ ...tab, step: tab.step + 1 }),
              },
            ],
            <Input
              key="address"
              icon={page.id ? <LockKeyhole /> : <Search />}
              trailing={
                <Button aria-label="重新载入" onClick={() => reload(revision + 1)}>
                  <RotateCw size={14} />
                </Button>
              }
              aria-label="地址与搜索"
              value={editing ?? address}
              placeholder="搜索本地网页或输入网址"
              onFocus={(e) => {
                edit(address);
                e.target.select();
              }}
              onBlur={() => edit(undefined)}
              onValueChange={edit}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') {
                  submit();
                  e.currentTarget.blur();
                }
                if (e.key === 'Escape') e.currentTarget.blur();
              }}
            />,
            [
              {
                label: '收藏网页',
                icon: <Star />,
                disabled: !page.id,
                pressed: starred,
                onSelect: () => save(starred ? bookmarks.filter((id) => id !== page.id) : [...bookmarks, page.id]),
              },
              {
                label: '新建标签页',
                icon: <Plus />,
                onSelect: () => {
                  pick(tabs.length);
                  set([...tabs, fresh()]);
                },
              },
            ],
          ]}
        />
      </header>
      {tabs.length > 1 && (
        <div className="ma-tabs">
          <div className="ma-tab-strip">
            <TabBar
              ref={tabBar}
              style={{ '--tab-count': tabs.length } as CSSProperties}
              aria-label="标签页"
              value={String(index)}
              onValueChange={(v) => pick(Number(v))}
              items={tabs.map((t, i) => ({ value: String(i), label: title(t.entries[t.step]) }))}
            />
          </div>
          <GlassButton
            size="sm"
            icon={<X />}
            aria-label="关闭标签页"
            onClick={() => {
              set(tabs.filter((_, i) => i !== index));
              pick(Math.min(index, tabs.length - 2));
            }}
          />
        </div>
      )}
      <div>
        {sidebar && (
          <aside>
            <Button onClick={() => navigate(0)}>
              <Home size={16} />
              起始页
            </Button>
            <h4>个人收藏</h4>
            {bookmarks.map((id) => (
              <Button key={id} onClick={() => navigate(id)}>
                <Bookmark size={15} />
                {sites[id].title}
              </Button>
            ))}
            <h4>历史记录</h4>
            {tab.entries
              .slice(1)
              .reverse()
              .map((p, i) => (
                <Button key={i} onClick={() => navigate(p.id, p.q)}>
                  <History size={15} />
                  {title(p)}
                </Button>
              ))}
          </aside>
        )}
        <section className="ma-browser" key={address + revision}>
          {page.q ? (
            <div className="ma-results">
              <h2>“{page.q}” 的搜索结果</h2>
              {!matches.length && <p>本地网页中没有相关内容。试试“栈桥”或“相机”。</p>}
              {matches.map((s) => (
                <Button key={s.url} onClick={() => navigate(sites.indexOf(s))}>
                  <small>{s.url}</small>
                  <b>{s.title}</b>
                  {s.subtitle}
                </Button>
              ))}
            </div>
          ) : page.id === 0 ? (
            <div className="ma-start">
              <h2>个人收藏</h2>
              <div>
                {bookmarks.map((id) => (
                  <Button key={id} onClick={() => navigate(id)}>
                    <img src={photos[sites[id].image].src} alt="" />
                    {sites[id].title}
                  </Button>
                ))}
              </div>
              <h2>经常访问</h2>
              <section>
                {[2, 1, 3].map((id) => (
                  <Button key={id} onClick={() => navigate(id)}>
                    <img src={photos[sites[id].image].src} alt="" />
                    <b>{sites[id].title}</b>
                    {sites[id].url}
                  </Button>
                ))}
              </section>
            </div>
          ) : (
            <article>
              <div
                style={{
                  backgroundImage: 'linear-gradient(transparent,#0009),url(' + photos[site.image].src + ')',
                }}
              >
                <h1>{site.title}</h1>
                <p>{site.subtitle}</p>
              </div>
              <p>{site.body}</p>
              <Button onClick={openRelated}>
                {page.id === 1
                  ? '微信联系照相馆'
                  : page.id === 3
                    ? '在音乐中播放'
                    : page.id === 4
                      ? '在日历中打开'
                      : '打开照片'}{' '}
                <ChevronRight size={15} />
              </Button>
            </article>
          )}
        </section>
      </div>
    </div>
  );
}

const library = ['主页', '最近添加', '艺人', '歌曲', '喜欢的歌曲'];
export function Music({ m }: { m: Mac }) {
  const [tab, set] = useState(0);
  const [query, filter] = useState('');
  const { favoriteSongs: hearts, setFavoriteSongs: like } = m;
  const song = songs[m.song];
  const ids = songs
    .map((_, i) => i)
    .filter((i) => (tab !== 4 || hearts.includes(i)) && (songs[i].title + songs[i].artist).includes(query));
  if (tab === 1) ids.reverse();
  if (tab === 2) ids.sort((a, b) => songs[a].artist.localeCompare(songs[b].artist));
  const rows = library.map((label, i) => {
    const Icon = [Home, Clock, Disc3, Music2, Heart][i];
    return {
      label,
      icon: <Icon />,
      active: i === tab,
      select: () => {
        set(i);
        filter('');
      },
    };
  });
  return (
    <MacLayout
      className="ma-music"
      label="音乐边栏"
      sidebar={
        <>
          <SearchField aria-label="搜索音乐" value={query} onValueChange={filter} placeholder="搜索" />
          <Locations rows={rows.slice(0, 1)} />
          <Locations title="资料库" rows={rows.slice(1)} />
        </>
      }
    >
      <section>
        <footer className="ma-transport">
          <Toolbar
            aria-label="音乐播放"
            items={[
              [
                { label: '上一首', icon: <SkipBack />, onSelect: () => m.track(m.song - 1) },
                {
                  label: m.playing ? '暂停' : '播放',
                  icon: m.playing ? <Pause /> : <Play />,
                  onSelect: () => m.play(!m.playing),
                },
                { label: '下一首', icon: <SkipForward />, onSelect: () => m.track(m.song + 1) },
              ],
            ]}
          />
          <Glass className="ma-playing" variant="regular">
            <img src={photos[song.art].src} alt="" />
            <div>
              <b>{song.title}</b>
              <small>{m.call ? '通话中，音乐已暂停' : song.artist}</small>
              <div>
                <time>{elapsed(m.position)}</time>
                <Slider
                  min={0}
                  max={m.length || 1}
                  step={0.1}
                  aria-label="播放进度"
                  value={Math.min(m.position, m.length)}
                  onValueChange={m.scrub}
                />
                <time>{elapsed(m.length)}</time>
              </div>
            </div>
          </Glass>
          <Glass className="ma-volume" variant="regular">
            <Volume2 size={16} />
            <Slider
              min={0}
              max={100}
              value={m.settings.volume}
              onValueChange={(volume) => m.change({ volume })}
              aria-label="音乐音量"
            />
          </Glass>
          <GlassButton aria-label="播放列表" icon={<ListMusic />} onClick={() => set(tab === 3 ? 0 : 3)} />
        </footer>
        <ScrollArea foot={86}>
          <div className="ma-library">
            <h1>{query ? '搜索结果' : library[tab]}</h1>
            {!tab && !query && (
              <>
                <Button className="ma-album" onClick={() => m.track(1)}>
                  <img src={photos[4].src} alt="" />
                  <small>精选歌单</small>
                  <b>骑车去看日落吧</b>
                  <span>天台乐队</span>
                  <i>
                    <Play size={14} fill="currentColor" />
                    播放
                  </i>
                </Button>
                <h2>最近播放</h2>
                <section className="ma-covers">
                  {[m.song, ...ids.filter((i) => i !== m.song)].map((i) => (
                    <Button key={i} onClick={() => m.track(i)}>
                      <img src={photos[songs[i].art].src} alt="" />
                      <b>{songs[i].title}</b>
                      <small>{songs[i].artist}</small>
                    </Button>
                  ))}
                </section>
                <h2>歌曲</h2>
              </>
            )}
            {ids.map((i) => (
              <div key={i} className="ma-song" data-current={i === m.song}>
                <Button onClick={() => m.track(i)}>
                  <img src={photos[songs[i].art].src} alt="" />
                  {songs[i].title}
                  <small>{songs[i].artist}</small>
                </Button>
                <Button
                  aria-label={'喜欢' + songs[i].title}
                  aria-pressed={hearts.includes(i)}
                  onClick={() => like(hearts.includes(i) ? hearts.filter((k) => k !== i) : [...hearts, i])}
                >
                  <Heart fill={hearts.includes(i) ? 'currentColor' : 'none'} size={16} />
                </Button>
              </div>
            ))}
            {!ids.length && <p>没有歌曲</p>}
          </div>
        </ScrollArea>
      </section>
    </MacLayout>
  );
}
