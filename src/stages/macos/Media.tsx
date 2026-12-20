import { useEffect, useRef, useState } from 'react';
import { Slider } from 'glisse';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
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
        <Button aria-label="显示书签" onClick={() => side(!sidebar)}>
          <PanelLeft />
        </Button>
        <div>
          <Button
            aria-label="后退"
            disabled={tab.step === 0}
            onClick={() => replace({ ...tab, step: tab.step - 1 })}
          >
            <ChevronLeft />
          </Button>
          <Button
            aria-label="前进"
            disabled={tab.step === tab.entries.length - 1}
            onClick={() => replace({ ...tab, step: tab.step + 1 })}
          >
            <ChevronRight />
          </Button>
        </div>
        <label>
          {page.id ? <LockKeyhole size={12} /> : <Search size={15} />}
          <Input
            aria-label="地址与搜索"
            value={editing ?? address}
            placeholder="搜索本地网页或输入网址"
            onFocus={(e) => {
              edit(address);
              e.target.select();
            }}
            onBlur={() => edit(undefined)}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') {
                submit();
                e.currentTarget.blur();
              }
              if (e.key === 'Escape') e.currentTarget.blur();
            }}
          />
          <Button aria-label="重新载入" onClick={() => reload(revision + 1)}>
            <RotateCw size={14} />
          </Button>
        </label>
        <Button
          aria-label="收藏网页"
          disabled={!page.id}
          onClick={() => save(starred ? bookmarks.filter((id) => id !== page.id) : [...bookmarks, page.id])}
        >
          <Star fill={starred ? 'currentColor' : 'none'} />
        </Button>
        <Button
          aria-label="新建标签页"
          onClick={() => {
            pick(tabs.length);
            set([...tabs, fresh()]);
          }}
        >
          <Plus />
        </Button>
      </header>
      {tabs.length > 1 && (
        <div className="ma-tabs">
          {tabs.map((t, i) => (
            <section key={i} data-current={i === index}>
              <Button
                aria-label="关闭标签页"
                onClick={() => {
                  set(tabs.filter((_, n) => n !== i));
                  pick(i < index ? index - 1 : Math.min(tabs.length - 2, index));
                }}
              >
                <X size={12} />
              </Button>
              <Button onClick={() => pick(i)}>{title(t.entries[t.step])}</Button>
            </section>
          ))}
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
  return (
    <div className="ma-music">
      <aside className="ma-side">
        <label>
          <Search size={14} />
          <Input placeholder="搜索" aria-label="搜索音乐" value={query} onChange={(e) => filter(e.target.value)} />
        </label>
        {library.map((v, i) => {
          const Icon = [Home, Clock, Disc3, Music2, Heart][i];
          return (
            <div key={v}>
              {i === 1 && <h4>资料库</h4>}
              <Button
                aria-pressed={i === tab}
                onClick={() => {
                  set(i);
                  filter('');
                }}
              >
                <Icon size={17} />
                {v}
              </Button>
            </div>
          );
        })}
      </aside>
      <section>
        <header>
          <Button aria-label="上一首" onClick={() => m.track(m.song - 1)}>
            <SkipBack />
          </Button>
          <Button aria-label={m.playing ? '暂停' : '播放'} onClick={() => m.play(!m.playing)}>
            {m.playing ? <Pause /> : <Play />}
          </Button>
          <Button aria-label="下一首" onClick={() => m.track(m.song + 1)}>
            <SkipForward />
          </Button>
          <div className="ma-playing">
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
          </div>
          <div className="ma-volume">
            <Volume2 size={16} />
            <Slider
              min={0}
              max={100}
              value={m.settings.volume}
              onValueChange={(volume) => m.change({ volume })}
              aria-label="音乐音量"
            />
          </div>
          <Button aria-label="播放列表" onClick={() => set(tab === 3 ? 0 : 3)}>
            <ListMusic />
          </Button>
        </header>
        <div>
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
      </section>
    </div>
  );
}
