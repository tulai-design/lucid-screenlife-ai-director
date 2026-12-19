import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Scenes, slide } from './Transitions';
import { Smile, Bookmark, ChevronLeft, CircleDollarSign, Orbit, ShoppingBag, Forward, ListVideo, Heart, House, Menu, MessageCircle, MessageSquare,
  Music2, Play, Plus, Search, Star, ThumbsUp, TvMinimalPlay, UserRound, Volume2, VolumeX, X } from 'lucide-react';
import { Slider } from 'radix-ui';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { apps, duration, hm, songs, type Device } from './phone';
import { clipFile, clips, selfPhoto, type Messenger, type Reaction, type VideoApp } from './social';
import { usePhoneInput } from './Keyboard';
import './video.css';
import { VideoPages, type Scene, type Page } from './VideoPages';

type Props = Device & { app:VideoApp };
type Sheet = 'share'|'comments'|'bullets';
const format = (n:number) => n>=10000 ? (n/10000).toFixed(1)+'万' : String(n);

function Conversation({app, tools, index, reaction, update, bullets, close, pull, setPull}:Props & {
  index:number; reaction:Reaction; update:(v:Reaction)=>void; bullets:boolean; close:()=>void;
  pull:number; setPull:(v:number)=>void;
}) {
  const dy=app==='douyin',inline=!dy&&!bullets;
  const reduce=useReducedMotion();
  const [value,change]=useState('');
  const [latest,sort]=useState(false);
  const [reply,respond]=useState('');
  const start=useRef<{y:number;scale:number}|null>(null);
  const clip=clips[index];
  const comments=bullets ? reaction.bullets ?? [] : reaction.comments ?? [];
  const rows=[...comments.map(text=>['张宁',selfPhoto,text]),...[
    ['小江',clips[3].avatar,clip.remark],['夏澄',clips[0].avatar,'好喜欢这个镜头！'],['阿泽',clips[2].avatar,'已经看了好几遍。'],
    ['小满',clips[4].avatar,'是上次说的那个地方吗？'],['晚风',clips[6].avatar,'好想放假啊，想和朋友一起去。'],
    ['橘子汽水',clips[1].avatar,'看了三遍才发现最后一秒的细节。'],
  ]];
  const votes=reaction.votes??[];
  function submit() {
    if (!value.trim()) return;
    const text=(reply?'回复 @'+reply+'：':'')+value.trim();
    update({[bullets ? 'bullets' : 'comments']:[text,...comments]});
    change(''); respond('');
    if(bullets) close(); else {typing.hide();list.current?.scrollTo(0,0);}
  }
  const list=useRef<HTMLDivElement>(null);
  const typing=usePhoneInput({value,change,submit,tools,sample:bullets?'前方高能！':'太好看了！'});
  const easing=reduce?{duration:0}:slide;
  return <motion.div className={'ip-v-comments '+(inline?'ip-bv-comments':'ip-v-sheet')} data-bullets={bullets}
    initial={reduce?false:inline?{x:150,opacity:0}:dy?{top:765,opacity:0}:{y:572,opacity:0}} animate={inline?{x:0,opacity:1}:dy?{top:280+pull,opacity:1}:{y:0,opacity:1}}
    transition={pull?{duration:0}:{...easing,opacity:{duration:reduce?0:.075}}}
    exit={inline?{x:160,opacity:0}:{...(dy?{top:765}:{y:572}),opacity:0,transition:{...easing,opacity:{delay:reduce?0:.14,duration:reduce?0:.14}}}}>
    {inline?<div className="ip-comment-sort"><b>{latest?'最新评论':'热门评论'}</b>
      <Button onClick={()=>sort(!latest)}><ListVideo size={17}/>{latest?'最热':'最新'}</Button></div>:
    <header onPointerDown={e=>{
      if(!dy||(e.target as Element).closest('button'))return;
      start.current={y:e.clientY,scale:e.currentTarget.getBoundingClientRect().width/393};
      e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{const from=start.current;if(from)setPull(Math.min(485,Math.max(0,(e.clientY-from.y)/from.scale)));}}
      onPointerUp={()=>{if(start.current&&pull>76)close();start.current=null;setPull(0);}}
      onPointerCancel={()=>{start.current=null;setPull(0);}}>
      {bullets?'发弹幕':rows.length+' 条评论'}<Button data-go-back aria-label="关闭面板" onClick={close}><X size={21}/></Button></header>}
    {!bullets&&<div className="ip-scroll" ref={list} onPointerDown={typing.hide}>
      {(latest?[...rows.slice(0,comments.length),...rows.slice(comments.length).reverse()]:rows).map(([name,photo,text],i)=>{
        const id=name+text;
        const liked=votes.includes(id);
        const Icon=dy?Heart:ThumbsUp;
        const like=<Button aria-label={'赞评论 '+(i+1)} aria-pressed={liked}
          onClick={()=>update({votes:liked?votes.filter(v=>v!==id):[...votes,id]})}>
          <Icon size={dy?19:16} fill={liked?'currentColor':'none'}/>{(name==='张宁'?0:Math.max(1,82-i*16))+Number(liked)}</Button>;
        const replyBtn=<Button onClick={()=>{respond(name);typing.input.ref.current?.focus();}}>回复</Button>;
        return <div key={id+i}><img src={photo} alt="" /><span><small>{name}{inline&&<em>Lv5</em>}</small>{text}
          <small>{name==='张宁'?'刚刚':'昨天'} · 山东 {dy&&replyBtn}</small>
          {inline&&<nav>{like}{replyBtn}</nav>}</span>{dy&&like}</div>;
      })}
    </div>}
    <div className="ip-v-entry"><Input {...typing.input} aria-label={bullets?'弹幕内容':'评论内容'} autoFocus={bullets}
      placeholder={bullets?'发个友善的弹幕':reply?'回复 @'+reply:dy?'留下你的精彩评论':'发一条友善的评论'}/>
      <Button aria-label="发送" disabled={!value.trim()||typing.busy} onClick={submit}>{value.trim()?'发送':<Smile size={24}/>}</Button></div>
    {typing.keyboard}
  </motion.div>;
}

function Cards({items,select}:{items:number[];select:(i:number)=>void}) {
  return <div className="ip-bv-cards">{items.map(i=>{
    const clip=clips[i];
    return <Button key={i} onClick={()=>select(i)}>
      <span><img src={clipFile(clip.id)} alt=""/><small><TvMinimalPlay size={13}/>{clip.plays}<time>{duration(clip.time)}</time></small></span>
      <b>{clip.title}</b><small><em>UP</em>{clip.author}</small>
    </Button>;
  })}</div>;
}
const indices = clips.map((_,i)=>i);
export function VideoApps(d:Props) {
  const {app,state:s,dispatch,date,preview}=d;
  const dy=app==='douyin';
  const {index,reactions}=s.feeds[app];
  const current=Math.max(0,index);
  const clip=clips[current], r=reactions[current] ?? {};
  const [sheet,show]=useState<Sheet>();
  const reduce=useReducedMotion();
  const [pull,setPull]=useState(0);
  const [heart,burst]=useState<{x:number;y:number;key:number}>();
  const [direction,move]=useState(0);
  const reading=sheet==='comments';
  const compact=dy&&reading;
  const tween=reduce||pull?{duration:0}:slide;
  const [target,to]=useState<Messenger>();
  const [path,navigate]=useState<Scene[]>([]);
  const scene=path.at(-1);
  const page=scene?.page;
  const inPlayer=!page||page==='播放';
  const feed=s.feeds[app];
  const [query,search]=useState('');
  const [categoryPage,switchCategory]=useState(0);
  const [expanded,expand]=useState(false);
  function visit(page:Page,id?:number){
    if(page==='私信'&&id!==undefined&&!feed.inbox?.[id]){
      dispatch({type:'feed',app,value:{inbox:{...feed.inbox,[id]:[]}}});
    }
    navigate(p=>[...p,{page,id}]);
  }
  function root(page?:Page){navigate(page?[{page}]:[]);search('');}
  function back(){
    if(page==='播放')dispatch({type:'feed',app,value:{index:scene?.id??(dy?0:-1)}});
    if(page==='搜索')search('');
    navigate(p=>p.slice(0,-1));
  }
  const [paused,pause]=useState(false);
  const [muted,mute]=useState(true);
  const [barrage,toggle]=useState(true);
  const [progress,tick]=useState(0);
  const [category,filter]=useState('推荐');
  const movie=useRef<HTMLVideoElement>(null);
  const sound=useRef<HTMLAudioElement>(null);
  const touch=useRef(0);
  const wheel=useRef(0);
  const active=inPlayer && index>=0 && !preview && !paused && sheet!=='share' && !s.panel && !s.locked && !s.call;
  useEffect(()=>{
    const v=movie.current, a=sound.current;
    if (!v || !a || !active) return;
    void v.play().catch(err=>{if (err.name!=='AbortError') pause(true);});
    if (!muted && !s.prefs.silent && !s.playing) void a.play().catch(()=>mute(true));
    return ()=>{ v.pause(); a.pause(); };
  },[active,index,muted,s.prefs.silent,s.playing]);
  useEffect(()=>{ if (sound.current) sound.current.volume=s.prefs.volume; },[s.prefs.volume,index]);
  function update(value:Reaction,id=current) {
    dispatch({type:'feed',app,value:{reactions:{...reactions,[id]:{...reactions[id],...value}}}});
  }
  useEffect(()=>{
    if(active && feed.history?.[0]!==current)
      dispatch({type:'feed',app,value:{history:[current,...(feed.history??[]).filter(i=>i!==current)]}});
  },[current,active,feed.history,dispatch,app]);
  function select(i:number) {
    if(!inPlayer)visit('播放',index);
    show(undefined); to(undefined); tick(0); pause(false);expand(false);
    dispatch({type:'feed',app,value:{index:i}});
  }
  function next(delta:number) { move(delta);select((current+delta+clips.length)%clips.length); }
  function close(){setPull(0);show(undefined);to(undefined);}
  function comments() {show(reading?undefined:'comments');}
  const conversation=(bullets=false)=><Conversation key={bullets?'bullet':'comments'} {...d} index={current} reaction={r}
    update={update} bullets={bullets} close={close} pull={pull} setPull={setPull}/>;
  function share(appName:Messenger,name:string) {
    dispatch({type:'chatSend',app:appName,name,time:hm(date),now:Date.now(),
      message:{text:'',video:{from:app,index:current}}});
    dispatch({type:'chat',app:appName,name});
  }
  const topSearch=<Button aria-label="搜索视频" onClick={()=>visit('搜索')}><Search /></Button>;
  const shareBtn=<Button aria-label="分享视频" onClick={()=>show('share')}>{dy?<svg viewBox="0 0 32 32" fill="currentColor"><path d="M2 28C3 16 6 9 19 9V3q0-2 2-1l10 11q1 1 0 2L21 26q-2 2-2-1v-6C12 19 7 20 2 28Z"/></svg>:<Forward fill="currentColor"/>}{dy?324:'分享'}</Button>;
  const savedBtn=<Button aria-label="收藏视频" aria-pressed={!!r.saved} onClick={()=>update({saved:!r.saved})}>
    <Star fill="currentColor" />{dy?format(1632+Number(!!r.saved)):'收藏'}</Button>;
  const commentsBtn=<Button aria-label="查看评论" aria-pressed={dy?undefined:reading} onClick={dy?comments:()=>show('comments')}>
    {dy?<svg viewBox="0 0 36 36" fill="currentColor"><path d="M18 2c22 0 21 26 2 32-3 1-4-.5-2-4C-3 30-4 2 18 2Z"/>{[10,18,26].map(x=><circle key={x} cx={x} cy="16" r="2.2" fill="#666"/>)}</svg>:<MessageCircle/>}{dy?6+(r.comments?.length ?? 0):'评论 '+(6+(r.comments?.length??0))}</Button>;
  const following=<Button aria-label={r.following?'取消关注':'关注作者'} aria-pressed={!!r.following}
    onClick={()=>update({following:!r.following})}>{r.following?'已关注':'+ 关注'}</Button>;
  const bullets=[...(r.bullets ?? []),'好美啊啊啊','这就是夏天吧','来了来了','喜欢这个画面','再看一遍！'];
  const player=index>=0 && <motion.div className="ip-v-player" initial={false} data-compact={compact}
    animate={dy?{top:compact?59*Math.max(0,1-pull/485):0,bottom:compact?Math.max(87,572-pull):87}:undefined} transition={tween}
    onPointerDown={e=>{touch.current=e.clientY;}}
    onPointerUp={e=>{const dyPx=e.clientY-touch.current; if(dy && !reading && Math.abs(dyPx)>40) next(dyPx<0?1:-1);}}
    onWheel={e=>{if (dy && !reading && Math.abs(e.deltaY)>12 && Date.now()-wheel.current>500) {wheel.current=Date.now();next(e.deltaY>0?1:-1);}}}>
    <AnimatePresence initial={false} custom={direction}>
    <motion.video key={current} ref={movie}
      initial={dy&&!reduce?{y:direction*765}:false} animate={{y:0}} variants={{away:(step:number)=>({y:dy&&!reduce?-step*765:0})}}
      exit="away" transition={reduce?{duration:0}:slide} muted playsInline loop preload="metadata" poster={clipFile(clip.id)} src={preview?undefined:clipFile(clip.id,'mp4')}
      onTimeUpdate={e=>{if(e.currentTarget===movie.current)tick(e.currentTarget.currentTime);}} />
    </AnimatePresence>
    <audio ref={sound} loop preload="none" src={preview?undefined:songs[clip.sound].src} />
    <Button className="ip-v-play" aria-label={paused?'播放视频':'暂停视频'} onClick={()=>pause(!paused)}
      onDoubleClick={e=>{
        pause(false);update({liked:true});
        const box=e.currentTarget.getBoundingClientRect();
        if(dy&&!reduce)burst({x:100*(e.clientX-box.left)/box.width,y:100*(e.clientY-box.top)/box.height,key:Date.now()});
      }}>{paused && <Play size={64} fill="white" />}</Button>
    {heart&&<span key={heart.key} className="ip-burst" style={{left:heart.x+'%',top:heart.y+'%'}} onAnimationEnd={()=>burst(undefined)}><Heart size={108} fill="currentColor"/></span>}
    {!dy && barrage && <div className="ip-v-bullets">{bullets.slice(0,6).map((text,i)=>
      <span key={text+i} style={{animationDelay:(i*1.2)+'s',animationPlayState:active?'running':'paused'}}>{text}</span>)}</div>}
    <Button className="ip-v-sound" aria-label={muted?'开启视频声音':'关闭视频声音'} onClick={()=>{
      if (muted && s.playing) dispatch({type:'patch',value:{playing:false}}); mute(!muted);
    }}>{muted?<VolumeX size={18}/>:<Volume2 size={18}/>}</Button>
    {!dy && <Button className="ip-v-back" data-go-back aria-label="返回推荐" onClick={()=>{close();if(page)back();else select(-1);}}><ChevronLeft size={27}/></Button>}
    <Slider.Root className="ip-seek" max={clip.time} step={.05} value={[Math.min(clip.time,progress)]}
      onValueChange={([time])=>{if(movie.current) movie.current.currentTime=time;tick(time);}}>
      <Slider.Track><Slider.Range /></Slider.Track><Slider.Thumb aria-label="视频进度" />
    </Slider.Root>
  </motion.div>;
  const homeItems=category==='热门' ? [1,4,0,5,3,2,7,6] : category==='影视' ? [6,2,7,0] :
    category==='生活' ? [1,2,7,0] : category==='直播' ? [0,1,2,4] : category==='旅行' ? [3,4,6,5] : indices;
  const tabs:Page[]=dy?['首页','朋友','发布','消息','我']:['首页','动态','发布','会员购','我的'];
  const unread=[0,1].filter(i=>!feed.inbox?.[i]).length;
  const bottom=<footer>{tabs.map((v,i)=>{
    const Icon=[House,Orbit,Plus,ShoppingBag,UserRound][i];
    return <Button key={v} aria-label={i===2?dy?'发布作品':'发布视频':v} aria-pressed={i===0?!page:page===v}
      onClick={()=>{
        if(i===0){if(!page&&dy)next(1);root();if(!dy){filter('推荐');select(-1);}}
        else if(i===2)visit('发布');
        else root(v);
      }}>
      {(!dy||i===2)&&<Icon/>}{i!==2&&v}{v==='消息'&&!!unread&&<i>{unread}</i>}</Button>;
  })}</footer>;
  const later=feed.later??[];
  const queued=later.includes(current);
  const watch=!dy && index>=0 && inPlayer;
  const title=page??(watch?'播放':'首页');
  const depth=(page&&tabs.includes(page)&&page!=='发布'?0:path.length)+(watch&&!page?1:0);
  return <Scenes className={'ip-page-body ip-video '+(dy?'ip-dy':'ip-bv')} token={title+'-'+path.length}
    depth={depth} attributes={{'data-page':title,'data-light':dy&&!inPlayer,'data-reading':reading}}>
    {scene&&!inPlayer ? <>
      <VideoPages {...d} key={page} scene={scene} select={select} visit={visit} back={back} update={update} root={root}
        query={query} search={search} cards={items=><Cards items={items} select={select}/>}/>
      {page&&tabs.includes(page)&&page!=='发布'&&bottom}
    </> : dy ? <>
      {player}
      <header>{page?<Button data-go-back aria-label="返回" onClick={back}><ChevronLeft/></Button>:<Button aria-label="打开菜单" onClick={()=>visit('菜单')}><Menu /></Button>}
        {(['青岛','关注','商城','经验'] as const).map(v=><Button key={v} onClick={()=>visit(v)}>{v}</Button>)}
        <Button aria-pressed onClick={()=>next(1)}>推荐</Button>{topSearch}</header>
      <div className="ip-dy-actions">
        <div className="ip-dy-user">
          <Button aria-label="作者主页" onClick={()=>visit('作者主页',current)}><img src={clip.avatar} alt=""/></Button>
          <Button aria-label={r.following?'取消关注':'关注作者'} aria-pressed={!!r.following} onClick={()=>update({following:!r.following})}>{r.following?'✓':'+'}</Button>
        </div>
        <Button aria-label="点赞视频" aria-pressed={!!r.liked} onClick={()=>update({liked:!r.liked})}><Heart fill="currentColor"/>{format(clip.likes+Number(!!r.liked))}</Button>
        {commentsBtn}{savedBtn}{shareBtn}
        <Button aria-label="下一条视频" onClick={()=>next(1)}><img className="ip-dy-disc" src={clipFile(clip.id)} alt=""/></Button>
      </div>
      <div className="ip-dy-caption"><b>@{clip.author}</b><p>{clip.title} <span>#{clip.tag}</span></p><small><Music2 size={14}/>{clip.author}的原声 · {songs[clip.sound].title}</small></div>
      {bottom}
    </> : index<0 ? <>
      <header><Button aria-label="个人主页" onClick={()=>root('我的')}><img src={selfPhoto} alt=""/></Button>
        <Button className="ip-bv-search" onClick={()=>visit('搜索')}><Search size={17} />一起去看海</Button>
        <Button aria-label="我的收藏" onClick={()=>visit('我的收藏')}><Bookmark /></Button>
        <Button aria-label="消息中心" onClick={()=>visit('消息中心')}><MessageSquare /></Button></header>
      <div className="ip-bv-tabs">{['直播','推荐','热门','旅行','影视','生活'].map(c=><Button key={c} aria-pressed={category===c} onClick={()=>{filter(c);switchCategory(n=>n+1);}}>{c}</Button>)}</div>
      <div key={categoryPage} className="ip-scroll">
        {category==='热门'&&<nav className="ip-bv-rank"><Button onClick={()=>visit('排行榜')}>🏆 排行榜</Button><Button onClick={()=>visit('每周必看')}>📺 每周必看</Button></nav>}
        {category==='推荐' && <Button className="ip-bv-feature" onClick={()=>select(2)}>
          <img src={clipFile(4157)} alt=""/><b>把夏天装进镜头里</b><small>夏日影像计划 · 海边的烟花</small></Button>}
        <Cards items={homeItems} select={select} />
      </div>
      {bottom}
    </> : <>
      {player}
      <div className="ip-bv-tabs">
        <Button aria-pressed={!reading} data-go-back={reading||undefined} onClick={close}>简介</Button>{commentsBtn}
        <Button onClick={()=>{toggle(true);show('bullets');}}>发个弹幕</Button>
        <Button aria-label="显示弹幕" aria-pressed={barrage} onClick={()=>toggle(!barrage)}>弹</Button>
      </div>
      {reading?conversation():<div className="ip-scroll ip-bv-info">
        <div className="ip-bv-up"><Button aria-label="作者主页" onClick={()=>visit('作者主页',current)}><img src={clip.avatar} alt=""/><span>{clip.author}<small>12.7万粉丝　186视频</small></span></Button>{following}</div>
        <Button className="ip-bv-title" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{clip.title}<span>{expanded?'⌃':'⌄'}</span></Button>
        <small>▷ {clip.plays}　▤ {bullets.length}　昨天 18:30　{clip.tag}</small>
        {expanded&&<p>{clip.remark}　#{clip.tag}　#生活记录</p>}
        <div className="ip-bv-react">
          <Button aria-label="点赞视频" aria-pressed={!!r.liked} onClick={()=>update({liked:!r.liked})}><ThumbsUp fill="currentColor"/>{format(clip.likes+Number(!!r.liked))}</Button>
          <Button aria-label="投币" aria-pressed={!!r.coin} onClick={()=>update({coin:!r.coin})}><CircleDollarSign />{r.coin?'已投币':'投币'}</Button>
          {savedBtn}<Button aria-label="稍后再看" aria-pressed={queued} onClick={()=>dispatch({type:'feed',app,value:{later:queued?later.filter(i=>i!==current):[current,...later]}})}><ListVideo/>{queued?'已添加':'稍后再看'}</Button>{shareBtn}</div>
        <Cards items={indices.filter(i=>i!==current)} select={select} />
      </div>}
    </>}
    <AnimatePresence>
      {compact && conversation()}
      {(sheet==='share'||sheet==='bullets') && <motion.div key="overlay" className="ip-v-overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={tween}>
      <Button data-go-back aria-label="收起面板" onClick={close}/>
      {sheet==='bullets'?conversation(true):
        <motion.div className="ip-v-sheet" initial={{y:'100%'}} animate={{y:0}} exit={{y:'100%'}} transition={tween}>
          <header>{target?'选择联系人':'分享给'}
            <Button aria-label="关闭面板" onClick={close}><X /></Button></header>
          {target ? <div className="ip-scroll">
            {s.inboxes[target].chats.map(c=><Button className="ip-row" key={c.name} aria-label={'分享给'+c.name} onClick={()=>share(target,c.name)}>
              <img src={c.avatar} alt="" />{c.name}</Button>)}</div> :
            <div className="ip-v-share">{(['wechat','qq'] as const).map(k=>
              <Button key={k} onClick={()=>to(k)}><img src={'/iphone/icons/'+k+'.png'} alt="" />{apps[k]}</Button>)}</div>
          }
        </motion.div>}
    </motion.div>}
    </AnimatePresence>
  </Scenes>;
}
