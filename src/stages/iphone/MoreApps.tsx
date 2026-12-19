import { useRef, useState } from 'react';
import { Calculator as Calc, ChevronLeft, ChevronRight, Clock, Lightbulb, List, MapPin, Pause, Play, Search, Timer, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { apps, duration, grid, hm, photos, type Device } from './phone';
import { Icon } from './SpringBoard';
import { AudioApps } from './AudioApps';
import { Safari } from './Safari';

function ClockApp({state: s,dispatch,date,now}:Device) {
  const [timer, showTimer] = useState(!!s.alarm);
  const [seconds, set] = useState(60);
  const left = s.alarm ? Math.max(0,Math.ceil((s.alarm-now)/1000)) : seconds;
  return <div className="ip-page-body ip-clock"><h1>{timer ? '计时器' : '世界时钟'}</h1>
    {timer ? <div className="ip-timer">
      <strong>{duration(left)}</strong>
      {!s.alarm && <label>秒数 <Input type="number" min={1} max={5999} value={seconds || ''} onChange={e => set(Math.max(0,Math.min(5999,Math.floor(+e.target.value))))} /></label>}
      <Button disabled={!left} aria-pressed={!!s.alarm} onClick={() => dispatch({type:'patch',value:{alarm:s.alarm ? null : Date.now()+seconds*1000}})}>{s.alarm ? '取消' : '开始'}</Button>
    </div> : <div className="ip-scroll">{['北京','东京','伦敦','纽约','悉尼'].map((city,i) => {
      const time = new Date(date.getTime()+[0,1,-7,-12,2][i]*36e5);
      return <p key={city}><span><small>{time.getDate()===date.getDate() ? '今天' : '昨天'}</small>{city}</span>{hm(time)}</p>;
    })}</div>}
    <div className="ip-tabbar"><Button aria-pressed={!timer} onClick={() => showTimer(false)}><Clock />世界时钟</Button>
      <Button aria-pressed={timer} onClick={() => showTimer(true)}><Timer />计时器</Button></div></div>;
}
function Calculator() {
  const [num, set] = useState('0');
  const [op, choose] = useState('');
  const [base, save] = useState(0);
  const [done, mark] = useState(false);
  const [history, record] = useState<string[]>([]);
  const [panel, toggle] = useState<'history'|'options'>();
  const [expression, show] = useState('');
  function format(n: string) {
    if (!/^-?\d+(\.\d*)?$/.test(n)) return n;
    const [integer, decimal] = n.split('.');
    return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (decimal === undefined ? '' : '.' + decimal);
  }
  function press(k:string) {
    if (k === 'AC') { set('0'); save(0); choose(''); mark(false); show(''); return; }
    if (num==='错误') return;
    if (k === '±' || k === '%') { set(String(k === '%' ? +num/100 : -num)); return; }
    if ('÷×−+='.includes(k)) {
      const n = +num;
      const result = !op || done ? n : op === '÷' ? base/n : op === '×' ? base*n : op === '−' ? base-n : base+n;
      const resultText = Number.isFinite(result) ? String(+result.toPrecision(10)) : '错误';
      if (op && !done) {
        const text = format(String(base)) + op + format(num);
        record([text + ' = ' + format(resultText), ...history]);
        show(k === '=' ? text : '');
      }
      save(result); set(resultText);
      choose(k === '=' ? '' : k); mark(true);
    } else {
      const old = done ? '0' : num;
      show('');
      if (k === '.' && old.includes('.')) return;
      if (old.length < 10) set(old==='0' && k!=='.' ? k : old+k);
      mark(false);
    }
  }
  const value = format(num);
  return <div className="ip-calc">
    <Button aria-label="计算历史" onClick={() => toggle('history')}><List /></Button>
    <small>{op ? format(String(base)) + op : expression}</small>
    <output style={{fontSize:Math.min(74, 550/value.length)}}>{value}</output>
    <div>{['AC','±','%','÷',...'789×456−123+'].map(k =>
      <Button aria-pressed={op===k && done} key={k} onClick={() => press(k)}>{k}</Button>)}
      <Button aria-label="计算器选项" onClick={() => toggle('options')}><Calc size={32} /></Button>
      {['0','.','='].map(k => <Button key={k} onClick={() => press(k)}>{k}</Button>)}
    </div>
    {panel && <section className="ip-scroll"><Button aria-label="关闭" onClick={() => toggle(undefined)}><X /></Button>
      {panel === 'history' ? <><h2>历史记录</h2>{history.length ? history.map((v,i) => <p key={i}>{v}</p>) : '没有历史记录'}</>
        : <><h2>基本计算器</h2><Button onClick={() => { record([]); toggle(undefined); }}>清除历史记录</Button></>}</section>}
  </div>;
}
const devices = ['张宁的 iPhone', 'AirPods Pro', '相机包', 'MacBook Air'];
const places = ['栈桥','青岛站','大学路','小鱼山公园'];
function MapApp({state}:Device) {
  const [location, set] = useState(0);
  const [q, search] = useState('');
  const find = state.app==='findmy';
  const items = find ? devices : places;
  return <div className="ip-page-body ip-map">
    <div className="ip-mapview" style={{ backgroundPosition: (location*50)+'px 0' }}>
      <span><MapPin fill={find ? '#007aff' : '#ff3b30'} />{items[location]}</span>
    </div>
    <h1>{find ? '设备' : '地图'}</h1>
    <label className="ip-filter"><Search size={18} /><Input placeholder={find ? '搜索设备' : '搜索地点'} value={q} onChange={e => search(e.target.value)} /></label>
    <div className="ip-scroll">{items.map((p,i) => p.toLowerCase().includes(q.toLowerCase()) &&
      <Button key={p} className="ip-row" onClick={() => set(i)}><MapPin color={location===i ? '#007aff' : undefined} />{p}
        {find && <span>{places[i]}</span>}</Button>)}</div>
  </div>;
}
const stories = {
  mail: [['海边照相馆','取件通知','您的存储卡已修复，找回照片 47 张。请在本周营业时间内带取件单到店领取。'],
    ['阿泽','毕业十周年聚会','六月十日傍晚，老地方见。记得带上那台相机。']],
  books: [['骑车去看日落吧','第一章　机房','周五放学，张宁最后一个离开机房。\n\n夏澄坐在他的课桌上，手里拎着一个打气筒。\n\n“报告张宁同学，我的车胎，气很足。”\n\n“倒是你，还要我给你打几次气，才敢约我去看日落呀？”']],
  health: [['步数','今天 · 3,280 步','过去 7 天平均每天 5,621 步。今天上午走了 2.3 公里。'],['睡眠','昨晚 · 7 小时 36 分钟','23:40 入睡，07:16 起床。']],
  wallet: [['交通卡','琴岛通　¥ 36.50','今天 08:40　青岛站　−2.00 元\n昨天 17:20　人民会堂　−2.00 元']],
};
function Reader({id}: {id:keyof typeof stories}) {
  const [index, select] = useState<number>();
  const [q, search] = useState('');
  const item = index !== undefined ? stories[id][index] : undefined;
  return <div className={'ip-page-body ip-reader ip-' + id}>
    {item ? <><div className="ip-nav"><Button onClick={() => select(undefined)}><ChevronLeft />{apps[id]}</Button></div>
      <article><h2>{item[0]}</h2><b>{item[1]}</b><p>{item[2]}</p></article></> :
      <><h1>{id==='mail' ? '收件箱' : apps[id]}</h1>
        <label className="ip-filter"><Search size={18} /><Input placeholder="搜索" value={q} onChange={e => search(e.target.value)} /></label>
        {stories[id].map((row,i) => row.join(' ').includes(q) && <Button key={i} className="ip-note" onClick={() => select(i)}><b>{row[0]}</b><span>{row[1]}</span></Button>)}
      </>}
  </div>;
}
function VideoPlayer() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, set] = useState(false);
  return <div className="ip-page-body ip-tv"><h1>视频</h1>
    <video ref={ref} playsInline poster="/wallpapers/win7-default.webp" src="/win7/boot.mp4" preload="metadata" onPlay={() => set(true)} onPause={() => set(false)} />
    <Button onClick={() => { const el = ref.current!; if (el.paused) void el.play(); else el.pause(); }}>
      {playing ? <Pause /> : <Play />}电脑开机录像
    </Button></div>;
}
export function MoreApps(d:Device) {
  const {state:s,dispatch,date}=d;
  const id=s.app!;
  const [lights, toggle] = useState([true, false, false, true]);
  const [q,search] = useState('');
  if (id==='calculator') return <Calculator />;
  if (id==='safari') return <Safari />;
  if (id==='clock') return <ClockApp {...d} />;
  if (id==='maps' || id==='findmy') return <MapApp {...d} />;
  if (id==='music' || id==='podcasts' || id==='memos') return <AudioApps {...d} />;
  if (id==='tv') return <VideoPlayer />;
  if (id==='house') return <div className="ip-page-body ip-house"><h1>我的家</h1>
    <h2>常用配件</h2><div>{['客厅吊灯','玄关灯','卧室台灯','书房落地灯'].map((name,i) =>
      <Button key={name} aria-pressed={lights[i]} onClick={() => toggle(lights.map((v,k) => k===i ? !v : v))}>
        <Lightbulb /><span>{name}<small>{lights[i] ? '开' : '关'}</small></span>
      </Button>)}</div></div>;
  if (id==='files') return <div className="ip-page-body"><h1>最近项目</h1><div className="ip-scroll">
    {s.gallery.map((src,i) => <Button key={i} className="ip-row" onClick={() => { dispatch({type:'patch',value:{photo:src}}); dispatch({type:'open',app:'photos'}); }}>
      <img width="44" height="44" src={src} alt="" />IMG_{String(s.gallery.length-i).padStart(4,'0')}.JPG<ChevronRight /></Button>)}</div></div>;
  if (id==='appstore') return <div className="ip-page-body"><h1>App Store</h1>
    <label className="ip-filter"><Search size={18} /><Input placeholder="搜索 App" value={q} onChange={e => search(e.target.value)} /></label>
    <div className="ip-scroll">{grid.filter(k => k!==id && apps[k].includes(q)).map(k => <Button key={k} className="ip-row" onClick={() => dispatch({type:'open',app:k})}>
      <Icon date={date} id={k} />{apps[k]}<b>打开</b></Button>)}</div></div>;
  return <Reader id={id as keyof typeof stories} />;
}
