import { useEffect, useRef, useState } from 'react';
import { BellOff, Camera, ChevronLeft, CirclePlus, Ellipsis, Image, Menu, Mic, Phone, Plus, Search, Smile,
  MessageSquare, Heart, UserRoundPlus, UsersRound, AudioLines, X, Star, UserRound, Globe, Aperture } from 'lucide-react';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { apps, hm, type Device } from './phone';
import { clipFile, clips, lastText, selfPhoto, unreadCount, type Chat, type ChatMessage, type Messenger } from './social';
import { usePhoneInput } from './Keyboard';
import { AnimatePresence } from 'motion/react';
import { Scenes } from './Transitions';
import './messenger.css';
import { ImPages, About, Browse, ContactList, type Destination } from './ChatPages';

type Props = Device & {app:Messenger};
const face = (src:string) => <img className="ip-im-face" src={src} alt="" />;
function ChatRoom({app,chat,state,dispatch,tools,date,back,visit,jump}: Props & {chat:Chat;back:()=>void;visit:(d:Destination)=>void;jump?:number}) {
  const wx=app==='wechat';
  const [tray,setTray]=useState<'photo'|'face'|'voice'|'more'>();
  const [preview,view]=useState('');
  const list=useRef<HTMLDivElement>(null);
  const value=chat.draft ?? '';
  const change=(draft:string)=>dispatch({type:'compose',app,name:chat.name,draft});
  function send(message:ChatMessage) {
    if (!message.text.trim() && !message.picture) return;
    dispatch({type:'chatSend',app,name:chat.name,message,now:Date.now(),time:hm(date)});
    setTray(undefined);
  }
  const typing=usePhoneInput({value,change,tools:preview ? null : tools,focus:()=>setTray(undefined),submit:()=>send({text:value})});
  useEffect(()=>{
    if (list.current) list.current.scrollTop=list.current.scrollHeight;
  },[typing.shown,chat.messages.length,tray]);
  function toggle(next:typeof tray) { typing.hide();setTray(tray===next?undefined:next); }
  const pictures=<Button aria-label="选择相册照片" onClick={()=>toggle('photo')}><Image /></Button>;
  const emoji=<Button aria-label="打开表情" onClick={()=>toggle('face')}><Smile /></Button>;
  const voice=<Button aria-label="语音短句" onClick={()=>toggle('voice')}>{wx?<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeLinecap="round"><circle cx="14" cy="14" r="12"/><path d="M8 14h1m3-3q3 3 0 6m4-10q6 7 0 14"/></svg>:<Mic />}</Button>;
  const call=()=>dispatch({type:'call',name:chat.name,now:Date.now()});
  useEffect(()=>{
    if(jump!==undefined) list.current?.querySelectorAll('[data-mine]')[jump]?.scrollIntoView({block:'center'});
  },[jump]);
  if (preview) return <Button data-go-back aria-label="关闭大图" className="ip-lightbox" onClick={()=>view('')}><img src={preview} alt="" /></Button>;
  return <>
    <header><Button data-go-back aria-label="返回消息列表" onClick={back}><ChevronLeft size={29} /></Button>
      <b>{chat.name}{chat.group && (app==='qq'?' (42)':' (5)')}</b>
      <Button aria-label="聊天信息" onClick={()=>visit({page:'聊天信息',name:chat.name})}>{wx?<Ellipsis />:<Menu />}</Button>
    </header>

    <div className="ip-scroll ip-im-log" ref={list} onPointerDown={()=>{typing.hide();setTray(undefined);}}>
      <time>{chat.time}</time>
      {chat.messages.map((m,i)=>{
        const sender=state.inboxes[app].chats.find(c=>c.name===m.sender);
        const link=m.video;
        return <div key={i} data-match={i===jump} data-mine={!!m.mine}>
          <Button className="ip-im-who" aria-label={'查看资料 '+(m.mine?'张宁':sender?.name??chat.name)} onClick={()=>
            visit({page:'个人资料',name:m.mine?undefined:sender?.name??chat.name})}>{face(m.mine?selfPhoto:sender?.avatar ?? chat.avatar)}</Button>
          <div>{m.sender && <small>{m.sender}</small>}
            {m.picture && <Button aria-label="查看聊天图片" onClick={()=>view(m.picture!)}><img src={m.picture} alt="" /></Button>}
            {link && <Button className="ip-im-link" onClick={()=>{
              dispatch({type:'feed',app:link.from,value:{index:link.index}});
              dispatch({type:'open',app:link.from});
            }}><img src={clipFile(clips[link.index].id)} alt=""/>{clips[link.index].title}<small>{apps[link.from]}</small></Button>}
            {m.text && <p>{m.text}</p>}
          </div>
        </div>;
      })}
    </div>
    <div className="ip-im-compose">
      {wx && voice}
      <Input {...typing.input} aria-label={apps[app]+'消息'} />
      {wx && emoji}
      {value.trim() && !typing.busy ? <Button className="ip-im-send" onClick={()=>send({text:value})}>发送</Button> :
        wx && <Button aria-label="更多功能" onClick={()=>toggle('more')}><CirclePlus /></Button>}
    </div>
    {!wx && <div className="ip-im-actions">{voice}{pictures}
      <Button aria-label="拍照" onClick={()=>dispatch({type:'open',app:'camera'})}><Camera /></Button>
      <Button aria-label="拨打电话" onClick={call}><Phone /></Button>{emoji}
      <Button aria-label="更多功能" onClick={()=>toggle('more')}><CirclePlus /></Button></div>}
    {tray==='more' && <div className="ip-im-tools">
      <Button onClick={()=>toggle('photo')}><Image/>相册</Button>
      <Button onClick={()=>dispatch({type:'open',app:'camera'})}><Camera/>拍摄</Button>
      <Button onClick={call}><Phone/>语音通话</Button>
      <Button onClick={()=>visit({page:'查找聊天记录',name:chat.name})}><Search/>聊天记录</Button>
    </div>}
    {tray==='photo' && <div className="ip-attachments ip-scroll">{state.gallery.map((picture,i)=>
      <Button aria-label={'发送照片 '+(i+1)} key={picture} onClick={()=>send({text:value,picture})}><img alt="" src={picture}/></Button>)}</div>}
    {tray==='voice' && <div className="ip-im-quick">{['我到啦！','等我一下。','晚上见。'].map(text=>
      <Button key={text} onClick={()=>{change(value+text);setTray(undefined);}}> {text}</Button>)}</div>}
    {tray==='face' && <div className="ip-im-quick">{Array.from('😊😂🥰😎😅😭👍😄🤔😳😋😇😉🤗🥳🙌🌹🌊😴✨😍😱🤣🎂').map(k=>
      <Button key={k} onClick={()=>change(value+k)}>{k}</Button>)}</div>}
    {typing.keyboard}
  </>;
}

function Moments({state,app,dispatch,back,tools,name}:Props & {back:()=>void;name?:string}) {
  const {posts,chats}=state.inboxes[app];
  const [editing,edit]=useState<number>();
  const [draft,write]=useState('');
  const [picture,attach]=useState('');
  const [large,view]=useState('');
  const [album,pick]=useState(false);
  const qq=app==='qq';
  const author=name??'张宁';
  const avatar=(id:string)=>chats.find(c=>c.name===id)?.avatar??selfPhoto;
  const typing=usePhoneInput({value:draft,change:write,tools:editing===undefined?null:tools,submit,
    sample:'今天又去了栈桥。', action:'发表'});
  const save=(next:typeof posts)=>dispatch({type:'posts',app,posts:next});
  function submit(){
    if (!draft.trim() && !picture) return;
    if (editing===-1) save([{author:'张宁',text:draft,picture,time:'刚刚',replies:[]},...posts]);
    else save(posts.map((p,i)=>i===editing ? {...p,replies:[...p.replies,'张宁：'+draft]} : p));
    typing.hide();edit(undefined);write('');attach('');pick(false);
  }
  if(large) return <Button data-go-back className="ip-lightbox" aria-label="关闭照片" onClick={()=>view('')}><img src={large} alt=""/></Button>;
  if(editing===-1) return <>
    <header className="ip-post-head"><Button data-go-back onClick={()=>{edit(undefined);attach('');pick(false);}}>取消</Button>
      <b>{qq?'说说':''}</b><Button className="ip-im-send" disabled={typing.busy||(!picture&&!draft.trim())} onClick={submit}>发表</Button></header>
    <div className="ip-scroll ip-post-compose"><Input {...typing.input} autoFocus aria-label="动态内容" placeholder={qq?'分享新鲜事…':'这一刻的想法…'}/>
      <Button aria-label="动态配图" onClick={()=>{typing.hide();pick(!album);}}>{picture?<img alt="" src={picture}/>:<Plus/>}</Button>
      {album && <div>{state.gallery.map((src,i)=><Button key={src} aria-label={'配图 '+(i+1)} onClick={()=>{attach(src);pick(false);}}><img alt="" src={src}/></Button>)}</div>}
      <p><Globe size={19}/>公开</p>
    </div>{typing.keyboard}
  </>;
  return <>
    <header className="ip-feed-head"><Button data-go-back aria-label="返回动态" onClick={back}><ChevronLeft /></Button><b>{qq?'好友动态':''}</b>
      <Button aria-label="发表动态" onClick={()=>{write('');edit(-1);}}><Camera /></Button></header>
    <div className="ip-scroll ip-im-posts" data-qq={qq}>
      <div style={{backgroundImage:'linear-gradient(#0004,transparent,#0004),url('+clipFile(qq?3024:1926)+')'}}>{author}{face(avatar(author))}</div>
      {qq && <nav><span>相册</span><span>说说</span><span>个性化</span><span>小游戏</span><span>我的</span></nav>}
      {name && !posts.some(p=>p.author===name) && <p className="ip-im-empty">暂无动态</p>}
      {posts.map((p,i)=>(!name||name===p.author)&&<article key={i}>
        {face(chats.find(c=>c.name===p.author)?.avatar ?? selfPhoto)}
        <div><b>{p.author}</b><p>{p.text}</p>{p.picture && <Button className="ip-post-photo" aria-label="查看配图" onClick={()=>view(p.picture!)}><img src={p.picture} alt="" /></Button>}
          <small>{p.time}<Button aria-label="赞动态" aria-pressed={!!p.liked} onClick={()=>save(posts.map((v,k)=>k===i ? {...v,liked:!v.liked} : v))}>
            <Heart size={19} fill={p.liked?'currentColor':'none'} /></Button>
            <Button aria-label="回复动态" onClick={()=>{write('');edit(i);}}><MessageSquare size={18} /></Button></small>
          {p.liked && <p className="ip-im-comment">♡ 张宁</p>}
          {p.replies.map((r,k)=><p className="ip-im-comment" key={k}>{r}</p>)}
        </div>
      </article>)}
    </div>
    {editing!==undefined && <><form className="ip-im-compose" onSubmit={e=>{e.preventDefault();if(!typing.busy) submit();}}>
      <Button data-go-back aria-label="取消编辑" onClick={()=>{typing.hide();edit(undefined);}} type="button"><X /></Button>
      <Input {...typing.input} aria-label="动态内容" autoFocus placeholder="评论" />
      <Button className="ip-im-send" type="submit" disabled={typing.busy}>发表</Button></form>{typing.keyboard}</>}
  </>;
}

function TabIcon({wx,index,active}:{wx:boolean;index:number;active:boolean}) {
  const fill=active?'currentColor':'none';
  if(!wx&&index===2) return <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5"><path d="M14 3A11 11 0 1 0 25 14"/><path d="m18 3 7 7m0-7-7 7"/></svg>;
  if(index===1||index===3)return <svg viewBox="0 0 28 28" fill={fill} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
    <path d="M9 14c-1-2-1-6-.3-8 1.4-4 8-4 9.6 0 .8 2 .7 6-.5 8-.8 1.5-1 3 1 4l5 3c1 .8 1.4 2.3 1 3H2c-.3-.8.1-2.5 1.3-3.2L8 18c2-1 2-2.5 1-4Z"/>
    {wx&&index===1&&<path d="M22 8h5m-5 4h5m-5 4h3"/>}</svg>;
  if(index===0) return <svg viewBox="0 0 28 28" fill={fill} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
    <path d="M8 21 3 24l1.5-5C-3 9 8 1 16 4c6 2 8 7 5 12-2 4-8 7-13 5Z"/>
    {!wx&&<path d="M7 12h.5m4 0h.5m4 0h.5" stroke={active?'var(--bar)':'currentColor'} strokeLinecap="round"/>}
  </svg>;
  const Icon=Globe;
  if(wx && index===2) return <svg viewBox="0 0 28 28" fill={fill} stroke="currentColor"><circle cx="14" cy="14" r="11.5"/>
    <path d="m20 8-4 8-8 4 4-8Z" fill={active?'var(--bar)':'currentColor'} stroke="none"/><circle cx="14" cy="14" r="1.6" fill={active?'currentColor':'var(--bar)'} stroke="none"/></svg>;
  return <Icon fill={fill}/>;
}

export function MessengerApp(d:Props) {
  const {state,app,dispatch}=d;
  const wx=app==='wechat', inbox=state.inboxes[app], unread=unreadCount(inbox);
  const [tab,select]=useState(0);
  const [path,navigate]=useState<Destination[]>([]);
  const [menu,expand]=useState(false);
  const [jump,locate]=useState<number>();
  const tabs=wx ? ['微信','通讯录','发现','我'] : ['消息','联系人','动态'];
  const current=inbox.chats.find(c=>c.name===inbox.current);
  const route=path.at(-1);
  function visit(dest:Destination) { expand(false);navigate(p=>[...p,dest]); }
  function back(){navigate(p=>p.slice(0,-1));}
  function open(name:string|null,at?:number) {
    dispatch({type:'chat',app,name});locate(at);expand(false);
    if(name && !current && at===undefined) navigate(p=>[...p,{page:'会话',name}]);
    else if(!name && route?.page==='会话') back();
    else navigate([]);
  }
  const entry={...d,visit,back,open};
  function content(){
    if (route?.page==='朋友圈') return <Moments {...d} back={back} name={route.name}/>;
    if (route && route.page!=='会话' && route.page!=='侧栏') return <ImPages {...entry} dest={route}/>;
    if (current) return <ChatRoom {...d} key={current.name} chat={current} jump={jump} visit={visit} back={()=>open(null)} />;
    return <>
      {tab!==3 && <header className="ip-im-home-head">
        {!wx && <Button aria-label="个人信息" onClick={()=>visit({page:'侧栏'})}>{face(selfPhoto)}<span>张宁<small>{inbox.status||'在线'} ›</small></span></Button>}
        <b>{wx ? tabs[tab]+(!tab && unread?'('+unread+')':'') : tab ? tabs[tab] : ''}</b>
        <Button aria-label={tab===1?'添加朋友':'发起聊天'} onClick={()=>tab===1?visit({page:'添加朋友'}):expand(!menu)}>
          {tab===1?<UserRoundPlus size={22}/>:wx?<CirclePlus size={23}/>:<Plus size={28}/>}</Button>
      </header>}
      {tab<2 && <Button className="ip-im-search" aria-label={'搜索'+apps[app]} onClick={()=>visit({page:'搜索'})}><Search size={17}/>搜索</Button>}
      {tab===0 ? <div className="ip-scroll ip-im-list">
        {[...inbox.chats].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)).map(c=>
          <Button key={c.name} aria-label={c.name} data-top={!!c.pinned} onClick={()=>open(c.name)}>
            <span>{wx&&c.group?<span className="ip-im-mosaic">{[selfPhoto,...inbox.chats.filter(v=>!v.group).slice(0,3).map(v=>v.avatar)].map(src=>face(src)).map((img,i)=><span key={i}>{img}</span>)}</span>:face(c.avatar)}
              {!!c.unread && wx && <i data-muted={!!c.muted}>{c.muted?'':c.unread}</i>}</span>
            <span><b>{c.name}</b><time>{c.time}</time>
              <small>{c.draft ? '[草稿] '+c.draft : lastText(c)}</small>
              {c.muted?<BellOff size={14}/>:!!c.unread && !wx && <i>{c.unread}</i>}</span>
          </Button>)}
      </div> : tab===1 ? <ContactList {...entry}/> : <Browse {...entry} me={tab===3}/>}
      <footer>{tabs.map((label,i)=><Button aria-label={label} key={label} aria-pressed={tab===i} onClick={()=>select(i)}>
        <TabIcon index={i} active={tab===i} wx={wx}/>{label}
        {!i && !!unread && <i>{unread}</i>}</Button>)}</footer>
      <AnimatePresence>{route?.page==='侧栏' && <About {...entry}/>}</AnimatePresence>
      {menu && <div className="ip-im-menu">
        <Button data-go-back aria-label="收起菜单" onClick={()=>expand(false)}/>
        <div><Button onClick={()=>visit({page:'选择联系人'})}><UsersRound/>发起聊天</Button>
          <Button onClick={()=>visit({page:'添加朋友'})}><UserRoundPlus/>添加朋友</Button>
          <Button onClick={()=>visit({page:'扫一扫'})}><Aperture/>扫一扫</Button>
          <Button onClick={()=>visit({page:wx?'收付款':'我的相册'})}>{wx?<Star/>:<Image/>}{wx?'收付款':'我的相册'}</Button></div>
      </div>}
    </>;
  }
  const token=route?.page==='侧栏'?tabs[tab]:route?.page??(current?'会话':tabs[tab]);
  return <Scenes className="ip-page-body ip-im" token={token+(current?.name??'')+(route?.name??'')}
    depth={path.length||Number(!!current)} attributes={{'data-brand':app,'data-room':!!current,'data-page':token}}>{content()}</Scenes>;
}
