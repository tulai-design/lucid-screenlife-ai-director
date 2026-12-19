import { useState, type ReactNode } from 'react';
import {
  Aperture, Bookmark, Boxes, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, CircleUserRound, Clapperboard,
  Cloud, CreditCard, Eye, Folder, Image, Mail, MapPin, MessageCircle, Moon, Newspaper, Phone, Plus, QrCode, ScanLine,
  Search, Settings, Smile, Smartphone, Star, Tag, UserRound, UserRoundPlus, UsersRound, Video, Wallet, type LucideIcon,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { slide } from './Transitions';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Switch } from '../../components/ui/switch';
import { usePhoneInput } from './Keyboard';
import { apps, type Device } from './phone';
import { clips, clipFile, selfPhoto, type Chat, type Messenger } from './social';
import './chat-pages.css';

type Page = '会话'|'搜索'|'朋友圈'|'个人资料'|'朋友资料'|'朋友权限'|'聊天信息'|'查找聊天记录'|'选择联系人'|'添加朋友'|
  '群聊'|'新的朋友'|'标签'|'公众号'|'侧栏'|'扫一扫'|'状态'|'我的相册'|'收藏'|'设置'|'服务'|'钱包'|'视频号'|
  '表情'|'看一看'|'小程序'|'我的文件'|'关于'|'消息通知'|'收付款';
export type Destination = {page:Page;name?:string};
type Props=Device & {
  app:Messenger; visit:(d:Destination)=>void; back:()=>void; open:(name:string,at?:number)=>void;
};
const profile=(name?:string):Destination=>({page:'个人资料',name});
const iconColor=['#ff962b','#10c56b','#328afe','#4886d3','#7663f2','#fa615b'];
const servicePhoto=clipFile(51500);
const picture=(src:string)=><img className="ip-im-face" src={src} alt=""/>;
function Row({label,icon:Icon,tint,tail,onClick,sub,mark}:{label:string;icon?:LucideIcon;tint?:string;tail?:ReactNode;onClick?:()=>void;sub?:string;mark?:ReactNode}){
  const contents=<>{mark}{Icon&&<Icon color={tint} strokeWidth={1.8} size={23}/>}<span>{label}{sub&&<small>{sub}</small>}</span>
    {tail&&<em>{tail}</em>}{onClick&&<ChevronRight size={17}/>}</>;
  return onClick?<Button className="ip-im-row" aria-label={label} onClick={onClick}>{contents}</Button>:<div className="ip-im-row">{contents}</div>;
}
function Section({children,label}:{children:ReactNode;label?:string}) {
  return <>{label&&<h3 className="ip-im-label">{label}</h3>}<section className="ip-im-block">{children}</section></>;
}
function Head({title,back,extra}:{title:string;back:()=>void;extra?:ReactNode}) {
  return <header><Button data-go-back aria-label="返回" onClick={back}><ChevronLeft size={28}/></Button><b>{title}</b>{extra}</header>;
}
function toggle(label:string,value:boolean|undefined,change:(checked:boolean)=>void){
  return <Row label={label} tail={<Switch aria-label={label} checked={!!value} onCheckedChange={change}/>}/>;
}
function peopleRows(list:Chat[],tap:(c:Chat)=>void,qq=false){
  return list.map((c,i)=><Button key={c.name} aria-label={c.name} className="ip-im-person" onClick={()=>tap(c)}>
    {picture(c.avatar)}<span>{c.name}{qq&&<small>{c.group?'群聊':i%3===2?'[离线]':'[在线]'} {c.group?'':i%2?'今天也是好天气':'等一个晴天。'}</small>}</span>
  </Button>);
}
function Shortcut({label,tint,icon:Icon,action}:{label:string;tint:string;icon:LucideIcon;action:()=>void}){
  return <Button className="ip-im-person" onClick={action}><span style={{background:tint}}><Icon size={25} color="white" /></span><span>{label}</span></Button>;
}

export function ContactList({app,state,visit,open}:Props) {
  const [pane,set]=useState('好友');
  const [expanded,expand]=useState('我的好友');
  const {chats}=state.inboxes[app];
  const contacts=chats.filter(c=>!c.group);
  const show=(c:Chat)=>c.group?open(c.name):visit(profile(c.name));
  if(app==='qq'){
    const labels=['好友','分组','群聊','设备'];
    const groups:Record<string,Chat[]>=pane==='分组'?{'同学':contacts.slice(0,3),'我的好友':contacts.slice(3)}:
      pane==='群聊'?{'我加入的群聊':chats.filter(c=>c.group)}:{'特别关心':contacts.filter(c=>c.starred),'我的好友':contacts};
    return <div className="ip-scroll ip-qq-contacts">
      <Section><Row label="新朋友" onClick={()=>visit({page:'新的朋友'})}/><Row label="群通知" onClick={()=>visit({page:'群聊'})}/></Section>
      <nav>{labels.map(v=><Button key={v} aria-pressed={v===pane} onClick={()=>{set(v);expand(v==='群聊'?'我加入的群聊':'我的好友');}}>{v}</Button>)}</nav>
      {pane==='设备'?<Row icon={Smartphone} label="我的 iPhone" tail="当前设备" />:Object.entries(groups).map(([title,list])=>
        <section key={title}><Button onClick={()=>expand(expanded===title?'':title)} aria-expanded={expanded===title}>
          {expanded===title?<ChevronDown size={18}/>:<ChevronRight size={18}/>}{title}<small>{list.length}</small>
        </Button>{title===expanded && peopleRows(list,show,true)}</section>)}
    </div>;
  }
  const names:Record<string,string>={'阿泽':'A','班长':'B','海边照相馆':'H','妈妈':'M','王老师':'W','小江':'X','小满':'X','夏澄':'X'};
  const grouped:Record<string,Chat[]>={};
  for(const c of contacts) (grouped[c.starred?'星标朋友':names[c.name]??'#']??=[]).push(c);
  const keys=Object.keys(grouped).sort((a,b)=>a==='星标朋友'?-1:b==='星标朋友'?1:a.localeCompare(b));
  return <div className="ip-scroll ip-wx-directory">
    {(['新的朋友','群聊','标签','公众号'] as const).map((page,i)=>
      <Shortcut key={page} label={page} icon={[UserRoundPlus,UsersRound,Tag,UserRound][i]} tint={iconColor[i]} action={()=>visit({page})}/>)}
    {keys.map(k=><section key={k} data-letter={k}><h3>{k}</h3>{peopleRows(grouped[k],show)}</section>)}
    <p className="ip-im-empty">{contacts.length} 个朋友</p>
    <aside>{Array.from('↑ABCDEFGHIJKLMNOPQRSTUVWXYZ#').map(k=><Button key={k} onClick={e=>{
      const list=e.currentTarget.closest('.ip-wx-directory')!;
      if(k==='↑')list.scrollTop=0;
      else list.querySelector('[data-letter="'+(keys.find(v=>v>=k&&v.length===1)??keys.at(-1))+'"]')?.scrollIntoView({block:'start'});
    }}>{k}</Button>)}</aside>
  </div>;
}

export function About({visit,back,state,app,dispatch}:Props){
  const status=state.inboxes[app].status||'在线';
  const reduce=useReducedMotion();
  return <motion.div className="ip-qq-side" initial={{backgroundColor:'#03081000'}} animate={{backgroundColor:'#03081061'}} exit={{backgroundColor:'#03081000'}} transition={reduce?{duration:0}:slide}>
    <Button data-go-back aria-label="收起侧栏" onClick={back}/>
    <motion.aside initial={{x:-312}} animate={{x:0}} exit={{x:-312}} transition={reduce?{duration:0}:slide}>
      <Button onClick={()=>visit(profile())}>{picture(selfPhoto)}<b>张宁<small>☀️ 🌙 ⭐️</small></b><ChevronRight/></Button>
      <Button onClick={()=>visit({page:'状态'})}><span/> {status} <ChevronDown size={14}/></Button>
      <p>骑车去海边。</p>
      <Section>{(['我的相册','收藏','我的文件','钱包','表情'] as const).map((page,i)=><Row key={page} label={page==='收藏'?'我的收藏':page}
        icon={[Image,Bookmark,Folder,Wallet,Smile][i]} onClick={()=>visit({page})}/>)}</Section>
      <footer><Button onClick={()=>visit({page:'设置'})}><Settings/>设置</Button>
        <Button onClick={()=>dispatch({type:'setting',key:'dark'})}><Moon/>{state.prefs.dark?'日间':'夜间'}</Button>
        <Button onClick={()=>visit({page:'状态'})}><CircleUserRound/>状态</Button></footer>
    </motion.aside>
  </motion.div>;
}

export function Browse(d:Props & {me:boolean}){
  if (d.me) return <WechatMe {...d}/>;
  const {app,visit}=d;
  const wx=app==='wechat';
  function row(page:Page,icon:LucideIcon,tint:string,label:string=page,tail?:ReactNode) {
    return <Row label={label} icon={icon} tint={tint} tail={tail} onClick={()=>visit({page})}/>;
  }
  if(!wx)return <div className="ip-scroll ip-im-more ip-qq-discover">
    <Section>{row('朋友圈',Star,'#ffb92e','好友动态',picture(clips[0].avatar))}</Section>
    <Section><nav>{(['我的相册','收藏','我的文件','表情'] as const).map((page,i)=>{
      const Icon=[Image,Star,Cloud,Smile][i];
      return <Button key={page} onClick={()=>visit({page})}><Icon color={iconColor[3-i]} />{page}</Button>;
    })}</nav></Section>
    <Section>{row('视频号',Clapperboard,'#f67357','小世界')}{row('看一看',Newspaper,'#299afa','频道')}{row('小程序',Boxes,'#7777ff')}</Section>
    <Section>{row('钱包',Wallet,'#ff9540','QQ 钱包')}{row('设置',Settings,'#438cef')}</Section>
  </div>;
  return <div className="ip-scroll ip-im-more">
    <Section>{row('朋友圈',Aperture,'#2a9df2','朋友圈',picture(clips[0].avatar))}</Section>
    <Section>{row('视频号',Video,'#ff871a')}{row('视频号',Clapperboard,'#ff654f','直播')}</Section>
    <Section>{row('扫一扫',ScanLine,'#4585ef')}</Section>
    <Section>{row('看一看',Eye,'#ffa025')}{row('搜索',Search,'#f55354','搜一搜')}</Section>
    <Section>{row('小程序',Boxes,'#6263df')}</Section>
  </div>;
}
function WechatMe({app,visit,state}:Props) {
  return <div className="ip-scroll ip-im-more ip-wx-me">
    <div className="ip-wx-id"><Button onClick={()=>visit(profile())} aria-label="个人信息">{picture(selfPhoto)}<span>张宁<small>微信号：zhangning_0610</small></span><QrCode size={17}/><ChevronRight size={19}/></Button>
      <Button onClick={()=>visit({page:'状态'})}>＋ {state.inboxes[app].status||'状态'}</Button></div>
    <Section><Row label="服务" icon={Wallet} tint="#0abd79" onClick={()=>visit({page:'服务'})}/></Section>
    <Section><Row label="收藏" icon={Boxes} tint="#ed6143" onClick={()=>visit({page:'收藏'})}/>
      <Row label="朋友圈" icon={Image} tint="#4594eb" onClick={()=>visit({page:'朋友圈',name:'张宁'})}/>
      <Row label="视频号" icon={Clapperboard} tint="#ff9419" onClick={()=>visit({page:'视频号'})}/>
      <Row label="卡包" icon={CreditCard} tint="#509fee" onClick={()=>visit({page:'钱包'})}/>
      <Row label="表情" icon={Smile} tint="#f6bd2d" onClick={()=>visit({page:'表情'})}/></Section>
    <Section><Row label="设置" icon={Settings} tint="#448bdb" onClick={()=>visit({page:'设置'})}/></Section>
  </div>;
}

function SearchChats({app,state,open,tools,back,visit,chat,add}:Props & {chat?:Chat;add?:boolean}){
  const [q,change]=useState('');
  const {chats}=state.inboxes[app];
  const typing=usePhoneInput({value:q,change,tools,submit:()=>typing.hide(),action:'搜索',sample:'栈桥'});
  const result=chats.filter(c=>c.name.includes(q.trim()));
  const records=(chat?[chat]:chats).flatMap(c=>c.messages.map((m,i)=>({c,m,i}))).filter(({m})=>m.text.includes(q.trim()));
  return <>
    <Head title={chat?'查找聊天记录':add?'添加朋友':'搜索'} back={back}/>
    <label className="ip-im-query"><Search size={18}/><Input aria-label="搜索内容" {...typing.input} autoFocus={!add} placeholder={add?'账号 / 手机号':'搜索'}/></label>
    <div className="ip-scroll" onPointerDown={typing.hide}>
      {!chat&&(!add||q)&&<Section label="联系人">{peopleRows(result,c=>c.group?open(c.name):visit(profile(c.name)),app==='qq')}</Section>}
      {add&&!q&&<><Section>
        <Row label="扫一扫" icon={ScanLine} tint="#3787ff" sub="扫描二维码名片" onClick={()=>visit({page:'扫一扫'})}/>
        <Row label="手机联系人" icon={Smartphone} tint="#1bb85a" sub="添加通讯录中的朋友" onClick={()=>visit({page:'选择联系人'})}/>
        <Row label="雷达加朋友" icon={Aperture} tint="#7454ed" sub="添加身边的朋友" onClick={()=>visit({page:'新的朋友'})}/>
        <Row label="面对面建群" icon={UsersRound} tint="#11ae65" sub="与身边的朋友进入同一个群聊" onClick={()=>visit({page:'群聊'})}/>
        {app==='wechat'&&<Row label="公众号" icon={UserRound} tint="#337fff" sub="获取更多资讯和服务" onClick={()=>visit({page:'公众号'})}/>}
      </Section><p className="ip-im-empty">{app==='wechat'?'我的微信号：zhangning_0610':'我的 QQ 号：10100610'}</p></>}
      {!add&&(chat||q)&&<Section label="聊天记录">{records.map(({c,m,i})=>
        <Row key={c.name+i} label={m.mine?'张宁':m.sender??c.name} sub={m.text||'[图片]'} mark={picture(m.mine?selfPhoto:c.avatar)}
          onClick={()=>open(c.name,i)}/>)}</Section>}
      {!records.length && (chat||!result.length) && <p className="ip-im-empty">没有找到相关结果</p>}
    </div>{typing.keyboard}
  </>;
}

function Profile({app,visit,state,open,dispatch,back,chat}:Props & {chat?:Chat}){
  const me=!chat, wx=app==='wechat';
  const name=chat?.name??'张宁';
  const id=me?(wx?'zhangning_0610':'10100610'):String(15200305+name.charCodeAt(0)*23);
  const photos=state.inboxes[app].posts.filter(p=>p.author===name&&p.picture).slice(0,3);
  return <>
    <Head title={me&&wx?'个人信息':''} back={back} extra={chat?<Button aria-label="更多资料" onClick={()=>visit({page:'聊天信息',name})}>•••</Button>:null}/>
    <div className={'ip-scroll '+(wx?'ip-wx-card':'ip-qq-card')}>
      {!wx&&<div style={{backgroundImage:'url('+clipFile(3024)+')'}} className="ip-qq-wall"/>}
      <div className="ip-card-top">{picture(chat?.avatar??selfPhoto)}<div><b>{name}</b>
        <small>{wx?'微信号：':'QQ：'}{wx&&!me?'wxid_':''}{id}</small><small>{wx?'地区：山东 青岛':'☀️  🌙  ⭐️　青岛'}</small></div></div>
      {chat?<Section><Row label={wx?'朋友资料':'详细资料'} onClick={()=>visit({page:'朋友资料',name})}/>
        <Row label={wx?'朋友权限':'好友设置'} onClick={()=>visit({page:'朋友权限',name})}/></Section>:
        <Section><Row label="名字" tail={name}/><Row label="地区" tail="山东 青岛"/><Row label="个性签名" tail="骑车去海边。"/>
          <Row label="状态" tail={state.inboxes[app].status} onClick={()=>visit({page:'状态'})}/></Section>}
      <Section><Row label={wx?'朋友圈':'QQ 空间'} tail={photos.map((p,i)=><img key={i} src={p.picture} alt=""/>)} onClick={()=>visit({page:'朋友圈',name})}/></Section>
      {chat&&<section className="ip-im-profile-actions">
        <Button onClick={()=>open(name)}><MessageCircle size={19}/>发消息</Button>
        <Button onClick={()=>dispatch({type:'call',name,now:Date.now()})}><Video size={19}/>{wx?'音视频通话':'语音通话'}</Button>
      </section>}
    </div>
  </>;
}

function ChatInfo({chat,app,visit,state,dispatch,open}:Props & {chat:Chat}){
  const {chats,saved=[]}=state.inboxes[app], name=chat.name, wx=app==='wechat';
  const members=chat.group?chats.filter(c=>!c.group).slice(0,wx?4:7):[chat];
  const last=chat.messages.at(-1)!;
  const change=(value:Partial<Chat>)=>dispatch({type:'contact',app,name,value});
  const collected=saved.includes(last);
  return <>
    <Section><div className="ip-im-roster">{members.map(c=><Button key={c.name} onClick={()=>visit(profile(c.name))}>{picture(c.avatar)}{c.name}</Button>)}
      <Button aria-label="选择联系人" onClick={()=>visit({page:'选择联系人'})}><Plus/></Button></div></Section>
    {chat.group&&<Section><Row label="群聊名称" tail={chat.name}/><Row label="群公告" tail={wx?'周六回家吃饭':'十周年聚会定在周五'}/></Section>}
    <Section><Row label="查找聊天记录" onClick={()=>visit({page:'查找聊天记录',name})}/>
      <Row label={collected?'取消收藏最后一条消息':'收藏最后一条消息'} onClick={()=>dispatch({type:'inbox',app,value:{saved:collected?saved.filter(m=>m!==last):[last,...saved]}})}/></Section>
    <Section>{toggle('消息免打扰',chat.muted,muted=>change({muted}))}
      {toggle(wx?'置顶聊天':'置顶',chat.pinned,pinned=>change({pinned}))}
      {!chat.group&&toggle(wx?'设为星标朋友':'特别关心',chat.starred,starred=>change({starred}))}</Section>
    <Section><Row label="语音通话" icon={Phone} onClick={()=>dispatch({type:'call',name,now:Date.now()})}/></Section>
  </>;
}

export function ImPages({dest,...d}:Props & {dest:Destination}){
  const {page,name}=dest;
  const {app,state,visit,back,open,dispatch}=d;
  const {chats,status,saved=[],quiet}=state.inboxes[app];
  const [large,view]=useState('');
  const [category,choose]=useState('');
  const wx=app==='wechat',chat=chats.find(c=>c.name===name);
  if(large)return <Button data-go-back aria-label="关闭预览" className="ip-lightbox" onClick={()=>view('')}><img src={large} alt=""/></Button>;
  if(page==='个人资料')return <Profile {...d} chat={chat}/>;
  if(page==='搜索'||page==='查找聊天记录'||page==='添加朋友')return <SearchChats {...d} add={page==='添加朋友'} chat={chat}/>;
  const gallery=page==='我的文件' ? chats.flatMap(c=>c.messages.flatMap(m=>m.picture?[m.picture]:[])):state.gallery;
  const rows=(list:Chat[])=>peopleRows(list,c=>page==='选择联系人'||c.group ? open(c.name) : visit(profile(c.name)),!wx);
  const statuses=wx?['心情美美','发呆','开心','听歌','忙','摸鱼','旅行','运动','睡觉','休息']:['在线','听歌中','忙碌','离开','请勿打扰','隐身','学习中','游戏中','睡觉中'];
  const title=page==='聊天信息'&&chat?.group?(wx?'聊天信息 (5)':'群聊设置'):page==='关于'?page+apps[app]:page;
  function body(){
    switch(page){
      case '聊天信息':case '朋友权限': return chat&&<ChatInfo {...d} chat={chat}/>;
      case '朋友资料':return <>
        <Section label="备注"><Row label="备注名" tail={name}/><Row label="标签" tail="朋友"/><Row label="描述" tail="在青岛认识的朋友"/></Section>
        <Section label="更多信息"><Row label="我和他的共同群聊" tail={wx?'0 个':'1 个'}/>
          <Row label="签名" tail="好久不见。"/><Row label="来源" tail="通过手机号添加"/><Row label="添加时间" tail="2021年5月"/></Section></>;
      case '群聊':return rows(chats.filter(c=>c.group));
      case '选择联系人':return rows(chats);
      case '新的朋友':return <><Section><Row label="添加朋友" icon={UserRoundPlus} onClick={()=>visit({page:'添加朋友'})}/></Section>
        <Section label="最近三天">{chats.filter(c=>!c.group).slice(0,3).map(c=><Row key={c.name} label={c.name} mark={picture(c.avatar)} sub="来自手机通讯录" tail="已添加" onClick={()=>visit(profile(c.name))}/>)}</Section></>;
      case '标签':return ['朋友','同学','家人'].map((k,i)=>{
        const list=chats.filter(c=>!c.group && (i===0|| (i===1?['班长','小江','阿泽','夏澄'].includes(c.name):c.name==='妈妈')));
        return <section key={k}><Row label={k+' ('+list.length+')'} sub={list.map(c=>c.name).join('、')} onClick={()=>choose(category===k?'':k)}/>{category===k&&rows(list)}</section>;
      });
      case '公众号':return <Section><Row mark={picture(servicePhoto)} label="海边照相馆" sub="拍照、冲印、修复记忆" onClick={()=>open('海边照相馆')}/></Section>;
      case '设置':return <><Section><Row label="个人信息" onClick={()=>visit(profile())}/><Row label={wx?'新消息通知':'消息通知'} onClick={()=>visit({page:'消息通知'})}/></Section>
        <Section>{toggle('深色模式',state.prefs.dark,()=>dispatch({type:'setting',key:'dark'}))}
          <Row label="状态" tail={status} onClick={()=>visit({page:'状态'})}/><Row label="表情" onClick={()=>visit({page:'表情'})}/></Section>
        <Section><Row label={'关于'+apps[app]} onClick={()=>visit({page:'关于'})}/></Section></>;
      case '消息通知':return <Section>{toggle('接收新消息通知',!quiet,on=>dispatch({type:'inbox',app,value:{quiet:!on}}))}</Section>;
      case '关于':return <div className="ip-im-about"><img src={'/iphone/icons/'+app+'.png'} alt=""/>{apps[app]}<small>{wx?'WeChat 8.0.55':'QQ 9.0'}</small></div>;
      case '状态':return <div className="ip-im-status">{statuses.map((v,i)=>
        <Button key={v} aria-pressed={v===status} onClick={()=>{dispatch({type:'inbox',app,value:{status:v}});back();}}>
          <span>{(wx?['🌤️','😶','😄','🎧','💻','🐟','🚲','🏀','🌙','☕']:['🟢','🎧','🔴','🌙','⛔','👻','📚','🎮','💤'])[i]}</span>{v}
        </Button>)}</div>;
      case '收藏':return <Section>{saved.length?saved.map((m,i)=><Row key={i} label={m.text|| (m.picture?'图片':'视频')} mark={m.picture&&picture(m.picture)} sub="来自聊天"
        onClick={()=>{const source=chats.find(c=>c.messages.includes(m));if(source)open(source.name,source.messages.indexOf(m));}}/>):<p className="ip-im-empty">暂无收藏</p>}</Section>;
      case '我的相册':case '我的文件':return <div className="ip-im-album">{gallery.map((src,i)=><Button key={i} aria-label={'查看图片 '+(i+1)} onClick={()=>view(src)}><img src={src} alt=""/></Button>)}</div>;
      case '服务':return <><div className="ip-wx-services"><Button onClick={()=>visit({page:'收付款'})}><ScanLine/>收付款</Button><Button onClick={()=>visit({page:'钱包'})}><Wallet/>钱包<small>¥ 126.00</small></Button></div>
        <Section label="生活服务"><Row label="卡包" icon={CreditCard} onClick={()=>visit({page:'钱包'})}/><Row label="我的票夹" icon={Mail} onClick={()=>visit({page:'钱包'})}/></Section></>;
      case '收付款':case '钱包':return <><div className="ip-balance"><CircleDollarSign size={65} color="#ffb62c"/>零钱<strong>¥ 126.00</strong></div>
        <Section><Row label="银行卡" tail="0 张"/><Row label="优惠券" tail="2 张"/><Row label="账单" tail="本月支出 ¥ 68.00"/></Section></>;
      case '表情':return <div className="ip-im-faces">{Array.from('😄😊🥰😍😇🤩🥳😎🤔🫡🐶🐱🦄🦊🐼😺🌸🌺🍂🍃🌊🍉🌙✨🎈🎵🎁🎉').map(v=>
        <Button key={v} onClick={()=>choose(v)}>{v}</Button>)}{category&&<Button className="ip-face-big" onClick={()=>choose('')}>{category}</Button>}</div>;
      case '扫一扫':return <div className="ip-wx-scan" style={{backgroundImage:'url('+gallery[0]+')'}}><ScanLine size={245} strokeWidth={.25}/>
        <Button onClick={()=>visit({page:'我的相册'})}><Image/>相册</Button></div>;
      case '小程序':return <Section label="最近使用"><Row label="天气" icon={Cloud} tint="#56baff" onClick={()=>dispatch({type:'open',app:'weather'})}/><Row label="地图" icon={MapPin} tint="#4dc573" onClick={()=>dispatch({type:'open',app:'maps'})}/></Section>;
      case '视频号':case '看一看':return <div className="ip-im-stream">{clips.map(c=><section key={c.id}>
        <b>{picture(c.avatar)}{c.author}</b><p>{c.title}</p>
        {page==='视频号'?<Channel id={c.id} enabled={!d.preview&&!state.locked&&!state.panel&&!state.call}/>:<Button onClick={()=>view(clipFile(c.id))}><img src={clipFile(c.id)} alt=""/></Button>}
      </section>)}</div>;
    }
  }
  return <><Head title={title} back={back}/><div key={page} className="ip-scroll ip-im-sub">{body()}</div></>;
}

function Channel({id,enabled}:{id:number;enabled:boolean}){
  const [play,set]=useState(false);
  return <Button aria-label={play?'暂停':'播放'} onClick={()=>set(!play)}>
    {play&&enabled?<video autoPlay muted playsInline loop src={clipFile(id,'mp4')}/>:<><img src={clipFile(id)} alt=""/><span>▶</span></>}
  </Button>;
}
