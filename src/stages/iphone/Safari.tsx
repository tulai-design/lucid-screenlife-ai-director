import { useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Copy, Search, Share, ShieldHalf, UserRound, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { photos } from './phone';

const sites = [
  { title:'青岛市气象台', slug:'weather', color:'#0e6fd5', image:photos[2], heading:'今天，沿海多云', body:'气温 18 到 23 摄氏度。午后局部有阵雨，傍晚转晴。沿海一线风力较大，请关注天气变化。' },
  { title:'海边照相馆', slug:'film', color:'#202421', image:photos[0], heading:'让每一张底片重新见光', body:'胶卷冲洗、旧相机维修、照片修复。\n周一到周六 09:00 — 18:00 营业，周日休息。' },
  { title:'青岛栈桥', slug:'pier', color:'#ae7951', image:photos[1], heading:'这个夏天，到海边走走', body:'日落时间 19:15。沿太平路向西走，到栈桥入口和朋友碰面。过了观景台，右手边就是回澜阁。' },
  { title:'列车时刻表', slug:'rail', color:'#426155', image:photos[6], heading:'晚班车时刻有调整', body:'自 6 月 10 日起，夏季末班车延长至 22:30。请提前准备好车票。' },
];
const url = (i:number) => sites[i].slug + '.example';
export function Safari() {
  const [history, setHistory] = useState([-1]);
  const [cursor, move] = useState(0);
  const [panel, setPanel] = useState<'share' | 'tabs' | 'bookmarks'>();
  const [query, search] = useState('');
  const [favorites, save] = useState([1,2]);
  const index = history[cursor];
  const site = sites[index];
  function visit(i:number) {
    if (index !== i) { setHistory([...history.slice(0,cursor+1),i]); move(cursor+1); }
    setPanel(undefined); search('');
  }
  const results = sites.map((_,i)=>i).filter(i => [sites[i].title,sites[i].heading,sites[i].body,url(i)].join(' ').includes(query.trim()));
  const row = (i:number) => <Button className="ip-web-row" key={i} onClick={() => visit(i)}>
    <img src={sites[i].image} alt="" /><span><b>{sites[i].heading}</b><small>{sites[i].title}</small>{url(i)}</span>
  </Button>;
  return <div className="ip-page-body ip-web">
    {panel ? <div className="ip-web-sheet ip-scroll">
      <Button aria-label="关闭面板" onClick={() => setPanel(undefined)}><X /></Button>
      {panel === 'share' && site && <><h2>{site.title}</h2>
        <Button className="ip-row" onClick={() => { save(favorites.includes(index) ? favorites.filter(i => i!==index) : [index,...favorites]); setPanel(undefined); }}>
          <BookOpen />{favorites.includes(index) ? '从阅读列表移除' : '添加到阅读列表'}</Button></>}
      {panel === 'tabs' && <><h2>打开的页面</h2><Button className="ip-row" onClick={() => visit(-1)}>起始页</Button>
        {[...new Set(history)].filter(i=>i>=0).map(row)}</>}
      {panel === 'bookmarks' && <><h2>阅读列表</h2>{favorites.map(row)}</>}
    </div> : query ? <div className="ip-web-sheet ip-scroll"><h2>搜索结果</h2>{results.map(row)}{!results.length && '没有匹配的本地网页'}</div>
      : site ? <article className="ip-scroll"><img src={site.image} alt="" /><h2>{site.heading}</h2><p>{site.body}</p></article>
      : <div className="ip-scroll ip-web-start">
        <h2><UserRound size={21} fill="white" />个人收藏</h2>
        <div>{sites.map((item,i) => <Button key={i} onClick={() => visit(i)}><b style={{background:item.color}}>{item.title[0]}</b>{item.title}</Button>)}</div>
        <h2>隐私报告</h2>
        <p><ShieldHalf size={24} />此设备仅浏览本地网页，不会将搜索内容发送到网络。</p>
        <h2>阅读列表</h2>{favorites.map(row)}
      </div>}
    <footer>
      <form onSubmit={e => { e.preventDefault(); if (results.length) visit(results[0]); }}>
        <Search size={18} /><Input aria-label="浏览器搜索" placeholder={site ? url(index) : '搜索或输入网站'} value={query}
          onChange={e => { search(e.target.value); setPanel(undefined); }} />
        {query && <Button type="button" aria-label="清空搜索" onClick={() => search('')}><X size={16} /></Button>}
      </form>
      <div>
        <Button disabled={cursor===0} aria-label="后退" onClick={() => { move(cursor-1); setPanel(undefined); search(''); }}><ChevronLeft /></Button>
        <Button disabled={cursor===history.length-1} aria-label="前进" onClick={() => { move(cursor+1); setPanel(undefined); search(''); }}><ChevronRight /></Button>
        <Button disabled={!site} aria-label="分享" onClick={() => setPanel('share')}><Share /></Button>
        <Button aria-label="书签" onClick={() => setPanel('bookmarks')}><BookOpen /></Button>
        <Button aria-label="标签页" onClick={() => setPanel('tabs')}><Copy /></Button>
      </div>
    </footer>
  </div>;
}
