import { useState } from 'react';
import { ChevronRight, ChevronLeft, Heart, Check, Plus, Circle, SquarePen, Trash2, RefreshCw, Search, Moon, Sun, Plane, Wifi, Bluetooth, RadioTower, Battery, Image, Bell, Info, Cloud, CloudRain, CloudSun, CalendarDays } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { backgrounds, photos, wallpaper, weekdays, type Device } from './phone';
import { Avatar } from './SpringBoard';
import { MoreApps } from './MoreApps';
import { usePhoneInput } from './Keyboard';
import './apps.css';

function SettingsApp({ state: s, dispatch }: Device) {
  const [page, setPage] = useState('');
  const [q, setQ] = useState('');
  const rows = [
    ['airplane', '飞行模式', Plane, '#ff9500'], ['wifi', '无线局域网', Wifi, '#087fff'],
    ['bluetooth','蓝牙',Bluetooth,'#087fff'], ['cellular','蜂窝网络',RadioTower,'#34c759'],
    ['battery','电池百分比',Battery,'#34c759'], ['dark','深色模式',Moon,'#3b4356'], ['silent','静音模式',Bell,'#ff3b30'],
  ] as const;
  if (page) return <div className="ip-page-body ip-group">
    <div className="ip-nav"><Button onClick={() => setPage('')}><ChevronLeft />设置</Button><b>{page}</b></div>
    {page === '墙纸' ? <div className="ip-wall-grid">{(Object.keys(backgrounds) as (keyof typeof backgrounds)[]).map(id =>
      <Button key={id} aria-pressed={s.prefs.wall === id} onClick={() => dispatch({ type:'prefs', value:{ wall:id } })}>
        <img src={wallpaper(id)} alt={backgrounds[id]} />{s.prefs.wall === id && <Check />}</Button>)}</div>
      : <div className="ip-box">{[['名称','张宁的 iPhone'],['iOS 版本','18.6'],['机型名称','iPhone 16'],['容量','128 GB'],['照片',s.gallery.length],['网络',s.prefs.airplane ? '无服务' : '中国移动']].map(([k,v]) =>
        <div className="ip-row" key={k}>{k}<span>{v}</span></div>)}</div>}
  </div>;
  return <div className="ip-page-body ip-group"><div className="ip-scroll">
    <h1>设置</h1><label className="ip-filter"><Search size={18} /><Input placeholder="搜索" value={q} onChange={e => setQ(e.target.value)} /></label>
    {!q && <div className="ip-box"><Button className="ip-row ip-profile" onClick={() => setPage('关于本机')}><Avatar name="张宁" /><b>张宁<small>Apple 账户、iCloud 和更多</small></b><ChevronRight /></Button></div>}
    {[rows.slice(0,4), rows.slice(4)].map((group,i) => <div className="ip-box" key={i}>
      {group.filter(([,title]) => title.includes(q)).map(([k,title,Glyph,color]) => <label className="ip-row" key={k}>
        <Glyph style={{ background:color }} />{title}<Switch checked={s.prefs[k]} aria-label={title} onCheckedChange={() => dispatch({ type: 'setting', key:k })} />
      </label>)}
    </div>)}
    <div className="ip-box">{(['墙纸','关于本机']).filter(k => k.includes(q)).map((k,i) => {
      const Glyph = k === '墙纸' ? Image : Info;
      return <Button key={k} className="ip-row" onClick={() => setPage(k)}><Glyph style={{ background:i ? '#8e8e93' : '#36b9ce' }} />{k}<ChevronRight /></Button>;
    })}</div>
  </div></div>;
}

function Photos({ state:s, dispatch }: Device) {
  const [liked, filter] = useState(false);
  const [full, expand] = useState(false);
  const items = liked ? s.favorites : s.gallery;
  const pic = s.photo;
  const select = (src: string | null) => dispatch({ type:'patch', value:{ photo:src } });
  const likedPic = pic && s.favorites.includes(pic);
  if (pic) return <div className="ip-photo">
    <div className="ip-nav"><Button aria-label="返回图库" onClick={() => select(null)}><ChevronLeft size={33} /></Button>
      <b>青岛</b><Button aria-label="个人收藏" aria-pressed={!!likedPic} onClick={() => dispatch({ type:'patch', value:{
        favorites:likedPic ? s.favorites.filter(p => p !== pic) : [pic,...s.favorites],
      } })}><Heart fill={likedPic ? '#0a84ff' : 'none'} /></Button></div>
    <Button className="ip-shot" aria-label="缩放照片" onClick={() => expand(!full)}><img src={pic} style={{ objectFit:full ? 'cover' : 'contain' }} alt="预览" /></Button>
    <div className="ip-film">{s.gallery.map((src,i) => <Button key={i} aria-pressed={src===pic} onClick={() => select(src)}><img src={src} alt={'照片 ' + (i+1)} /></Button>)}</div>
  </div>;
  return <div className="ip-page-body"><h1>照片</h1>
    <div className="ip-tabs">{['图库','个人收藏'].map((t,i) => <Button key={t} aria-pressed={!!i===liked} onClick={() => filter(!!i)}>{t}</Button>)}</div>
    <div className="ip-scroll"><div className="ip-library">{items.map((src,i) =>
      <Button key={i} onClick={() => select(src)}><img alt={'照片 ' + (i+1)} src={src} /></Button>)}</div>
      <p className="ip-summary">{items.length} 张照片</p>
    </div></div>;
}
function Camera({ state:s, dispatch }: Device) {
  const [scene, setScene] = useState(1);
  const [zoom, setZoom] = useState(1);
  return <div className="ip-camera"><img className="ip-viewfinder" key={s.gallery.length} src={photos[scene]} style={{ objectPosition:scene === 0 ? '65% center' : 'center', transform:'scale('+zoom+')' }} alt="取景" />
    <div>{[1,2,3].map(z => <Button key={z} aria-pressed={zoom===z} onClick={() => setZoom(z)}>{z}×</Button>)}</div>
    <span>照片</span>
    <footer><Button aria-label="最近照片" onClick={() => { dispatch({type:'patch',value:{photo:s.gallery[0]}}); dispatch({type:'open',app:'photos'}); }}><img src={s.gallery[0]} alt="" /></Button>
      <Button aria-label="拍照" onClick={() => dispatch({type:'capture',src:photos[scene]})} />
      <Button aria-label="切换取景" onClick={() => setScene((scene+1)%photos.length)}><RefreshCw /></Button></footer>
  </div>;
}

function Notes({ state: s, dispatch, tools }:Device) {
  const [index, edit] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const save = (notes:string[]) => dispatch({ type:'patch',value:{notes} });
  const typing = usePhoneInput<HTMLTextAreaElement>({
    value:index===null ? '' : s.notes[index], change:value=>save(s.notes.map((n,i)=>i===index ? value : n)),
    submit:()=>{}, multiline:true, tools:index===null ? null : tools, sample:'今天，终于又见到她了。',
  });
  const add = () => { save(['',...s.notes]); edit(0); };
  return <div className="ip-page-body ip-notes">
    {index !== null ? <><div className="ip-nav"><Button onClick={() => {typing.hide();edit(null);}}><ChevronLeft />备忘录</Button>
      <Button aria-label="删除备忘录" onClick={() => { typing.hide();save(s.notes.filter((_,i) => i!==index)); edit(null); }}><Trash2 size={22} /></Button></div>
      <Textarea {...typing.input} aria-label="正文" placeholder="开始书写" autoFocus={!s.notes[index]} />{typing.keyboard}</>
      : <><h1>备忘录</h1><label className="ip-filter"><Search size={19} /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索" /></label>
        <div className="ip-scroll">{s.notes.map((n,i) => n.includes(q) && <Button className="ip-note" key={i} onClick={() => edit(i)}>
          <b>{n.split('\n')[0] || '新备忘录'}</b><span>{n.split('\n').slice(1).join(' ').trim() || '无附加文本'}</span></Button>)}</div>
        <div className="ip-nav"><small>{s.notes.length} 份备忘录</small><Button aria-label="新建备忘录" onClick={add}><SquarePen size={23} /></Button></div></>}
  </div>;
}
function Reminders({state:s,dispatch}:Device) {
  const [text, set] = useState('');
  return <div className="ip-page-body"><h1 style={{color:'var(--blue)'}}>提醒事项</h1>
    <div className="ip-scroll">{s.reminders.map(({ text, done },i) => <Button key={i} className="ip-row" aria-pressed={done} onClick={() =>
      dispatch({ type:'patch',value:{ reminders:s.reminders.map((r,k) => i===k ? {...r,done:!done} : r) } })}>
      {done ? <Check color="#007aff" /> : <Circle color="#aaa" />} {done ? <s>{text}</s> : text}</Button>)}</div>
    <form className="ip-row" onSubmit={e => { e.preventDefault(); if (text.trim()) { dispatch({type:'patch',value:{reminders:[...s.reminders,{text,done:false}]}}); set(''); } }}>
      <Input value={text} placeholder="新提醒事项" onChange={e => set(e.target.value)} /><Button aria-label="添加提醒" type="submit"><Plus /></Button></form></div>;
}
function Calendar({ date }:Device) {
  const [day, set] = useState(date);
  const y = day.getFullYear(), m = day.getMonth();
  return <div className="ip-page-body ip-calendar"><div className="ip-nav">
    <Button aria-label="上个月" onClick={() => set(new Date(y,m-1,1))}><ChevronLeft /></Button>
    <b>{y}年</b><Button aria-label="下个月" onClick={() => set(new Date(y,m+1,1))}><ChevronRight /></Button></div>
    <h1>{m+1}月</h1><div className="ip-month">{weekdays.split('').map(k => <small key={k}>{k}</small>)}
      {Array.from({length:new Date(y,m+1,0).getDate()},(_,i) => <Button key={i} aria-pressed={day.getDate()===i+1}
        style={i===0 ? { gridColumnStart:new Date(y,m,1).getDay()+1 } : {}} onClick={() => set(new Date(y,m,i+1))}>{i+1}</Button>)}</div>
    <div className="ip-box">{day.toDateString() === date.toDateString() ? '17:30　栈桥见面' : '无日程'}</div>
    <Button onClick={() => set(date)}>今天</Button></div>;
}
function Weather({date}:Device) {
  return <div className="ip-page-body ip-weather"><div className="ip-scroll"><h2>青岛市</h2><strong>23°</strong>
    <p>大部多云<br />最高 23°　最低 18°</p><section>午后有阵雨，傍晚转晴。
      <div>{[23,23,22,21,22,22].map((v,i) => { const Glyph = [Cloud,Cloud,CloudRain,CloudRain,CloudSun,Sun][i];
        return <span key={i}>{i ? (date.getHours()+i)%24+'时' : '现在'}<Glyph />{v}°</span>; })}</div></section>
    <section><small><CalendarDays size={15} /> 10 日天气预报</small>{[23,24,21,22,23,24,25,23,25,26].map((v,i) =>
      <p key={i}>{i ? '周'+weekdays[(date.getDay()+i)%7] : '今天'}{i%3 ? <CloudSun /> : <Cloud />}<span>{v-5}°</span><i />{v}°</p>)}</section></div></div>;
}
export function Apps(d:Device) {
  switch (d.state.app) {
    case 'settings': return <SettingsApp {...d} />;
    case 'photos': return <Photos {...d} />;
    case 'camera': return <Camera {...d} />;
    case 'notes': return <Notes {...d} />;
    case 'reminders': return <Reminders {...d} />;
    case 'calendar': return <Calendar {...d} />;
    case 'weather': return <Weather {...d} />;
    default: return <MoreApps {...d} />;
  }
}
