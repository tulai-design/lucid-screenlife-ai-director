import { useState, type ReactNode } from 'react';
import {
  AtSign, Bell, ChevronLeft, ChevronRight, CirclePlay, Clock3, CloudUpload, Ellipsis, FileVideo, Flame, Heart, History,
  Image, Layers3, Mail, Menu, MessageCircle, MessageSquare, Moon, Plus, Search, Send, Settings, ShoppingBag, Sparkles,
  Star, ThumbsUp, Trophy, UserRoundPlus, UsersRound, Video, X, type LucideIcon,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { usePhoneInput } from './Keyboard';
import { clipFile, clips, selfPhoto, type Reaction, type VideoApp } from './social';
import { duration, type Device } from './phone';
import './video-pages.css';

export type Page = '首页'|'推荐'|'我'|'我的'|'播放'|'朋友'|'发布'|'消息'|'动态'|'会员购'|'消息中心'|'作者主页'|
  '青岛'|'关注'|'商城'|'经验'|'菜单'|'我的收藏'|'喜欢'|'稍后再看'|'历史记录'|'私信'|'系统通知'|'粉丝'|'互动消息'|
  '搜索'|'排行榜'|'每周必看'|'商品详情'|'创作中心'|'我的作品'|'设置'|'我的赞'|'发布图文'|'图文详情';
export type Scene = {page:Page;id?:number};
type Props=Device & {
  app:VideoApp; scene:Scene; select:(id:number)=>void; visit:(page:Page,id?:number)=>void; back:()=>void;
  root:(page?:Page)=>void; query:string; search:(v:string)=>void; cards:(items:number[])=>ReactNode;
  update:(value:Reaction,id:number)=>void;
};
const ids=clips.map((_,i)=>i);
const popular=[1,4,0,5,3,2,7,6];
const shop=['落日海岸 · 风景明信片','橘猫午睡 · 亚克力挂件','夏日花火 · 限定海报','列车旅行 · 插画本','晚安城市 · 桌垫','海的颜色 · 艺术微喷'];
const newMessages=['到家了和我说一声。','分享了一个视频','新相机拍的怎么样？','这段路真的很美。','几点到？','视频已经发给你了。','谢谢你的喜欢！','下次见。'];
function Head({title,back,right}:{title:string;back:()=>void;right?:ReactNode}){
  return <div className="ip-v-head"><Button data-go-back aria-label="返回" onClick={back}><ChevronLeft size={27}/></Button>
    <b>{title}</b>{right}</div>;
}
function Tiles({items,visit}:{items:[Page,LucideIcon,string?][];visit:Props['visit']}){
  return <div className="ip-v-tiles">{items.map(([page,Icon,label])=>
    <Button key={page} onClick={()=>visit(page)}><Icon size={23} strokeWidth={1.7}/>{label??page}</Button>)}</div>;
}
function Library({d,items}:{d:Props;items:number[]}){
  if(!items.length)return <p className="ip-v-empty">暂无相关视频</p>;
  if(d.app==='bilibili')return d.cards(items);
  return <div className="ip-dy-works">{items.map(i=>
    <Button key={i} aria-label={clips[i].title} onClick={()=>d.select(i)}>
      <img src={clipFile(clips[i].id)} alt=""/><span><Heart size={14}/>{clips[i].likes}</span>
    </Button>)}</div>;
}
function Follow({d,i}:{d:Props;i:number}){
  const on=!!d.state.feeds[d.app].reactions[i]?.following;
  return <Button className="ip-v-follow" aria-pressed={on} onClick={()=>d.update({following:!on},i)}>{on?'已关注':'+ 关注'}</Button>;
}
function Profiles({d,list}:{d:Props;list:number[]}){
  return <>{list.map(i=><div key={i} className="ip-v-person">
    <Button onClick={()=>d.visit('作者主页',i)}><img src={clips[i].avatar} alt=""/><span>{clips[i].author}<small>{clips[i].tag} · 记录生活</small></span></Button>
    <Follow d={d} i={i}/>
  </div>)}</>;
}
function Profile(d:Props){
  const {app,scene,visit,back,state,select}=d;
  const dy=app==='douyin', me=scene.page!=='作者主页', id=scene.id??0, clip=clips[id];
  const feed=state.feeds[app], posted=feed.published??[];
  const [tab,set]=useState(0);
  const count=ids.filter(i=>feed.reactions[i]?.following).length;
  const tabs=me?['作品','收藏','喜欢']:dy?['作品','推荐','喜欢']:['主页','动态','投稿'];
  const items=me?tab===0?[5,4,3,6,7]:ids.filter(i=>tab===1?feed.reactions[i]?.saved:feed.reactions[i]?.liked):
    tab===0?[id,...ids.filter(v=>v!==id).slice(0,4)]:tab===1?popular.slice(0,4):[id,7,2].filter((v,i,a)=>a.indexOf(v)===i);
  return <div className="ip-scroll ip-v-profile" data-me={me}>
    <div className="ip-v-cover" style={{backgroundImage:'linear-gradient(#0004,#0001,#0005),url('+clipFile(me?51500:clip.id)+')'}}>
      <div>{me?<Button onClick={()=>visit('朋友')}><UserRoundPlus size={18}/>添加朋友</Button>:<Button data-go-back aria-label="返回" onClick={back}><ChevronLeft/></Button>}
        <Button aria-label="搜索视频" onClick={()=>visit('搜索')}><Search/></Button><Button aria-label="更多菜单" onClick={()=>visit('菜单')}><Menu/></Button></div>
      <section><img src={me?selfPhoto:clip.avatar} alt=""/>
        <b>{me?'张宁':clip.author}<small>{dy?'抖音号：':'UID：'}{me?'61020816':'3010'+clip.id}</small></b></section>
    </div>
    <div className="ip-v-bio">
      <div><span><strong>{me?'126':'12.8万'}</strong> 获赞</span>
        <Button onClick={()=>visit('关注')}><strong>{me?count:36}</strong> 关注</Button>
        <Button onClick={()=>visit('粉丝')}><strong>{me?3:'1.8万'}</strong> 粉丝</Button></div>
      <p>{me?'骑车、拍照，偶尔去海边。':clip.remark}</p><small>IP属地：山东</small> <small>青岛</small>
      {me?<Tiles visit={visit} items={[[ '商城',ShoppingBag,'抖音商城'],['历史记录',History,'观看历史'],['创作中心',Sparkles,'创作者中心'],['我的收藏',Star,'我的收藏'],['菜单',Layers3,'全部功能']]}/>:
        <div><Follow d={d} i={id}/><Button className="ip-v-dm" onClick={()=>visit('私信',id)}><Send size={16}/> 私信</Button></div>}
    </div>
    <div className="ip-v-tabs">{tabs.map((t,i)=><Button key={t} aria-pressed={tab===i} onClick={()=>set(i)}>{t}{i===0&&dy?' '+(items.length+(me?posted.length:0)):''}</Button>)}</div>
    {me&&tab===0&&<Publications {...d}/>}
    <Library d={d} items={items}/>
  </div>;
}

function BiliMe({visit,state,app,dispatch}:Props){
  const count=ids.filter(i=>state.feeds[app].reactions[i]?.following).length;
  return <div className="ip-scroll ip-bv-me">
    <div><Button aria-label="消息中心" onClick={()=>visit('消息中心')}><Mail/></Button><Button aria-label="夜间模式" onClick={()=>dispatch({type:'setting',key:'dark'})}><Moon/></Button>
      <Button aria-label="设置" onClick={()=>visit('设置')}><Settings/></Button></div>
    <Button onClick={()=>visit('我的作品')}><img src={selfPhoto} alt=""/><span>张宁 <em>年度大会员</em><small>硬币：25.0　B 币：0.0</small></span>空间<ChevronRight size={15}/></Button>
    <nav><Button onClick={()=>visit('我的作品')}><strong>{state.feeds[app].published?.length??0}</strong>动态</Button>
      <Button onClick={()=>visit('关注')}><strong>{count}</strong>关注</Button><Button onClick={()=>visit('粉丝')}><strong>3</strong>粉丝</Button></nav>
    <div className="ip-bv-vip"><b>我的大会员</b><small>年度大会员 · 高清看视频</small><Sparkles size={33}/></div>
    <Tiles visit={visit} items={[[ '我的作品',FileVideo,'我的视频'],['历史记录',History],['我的收藏',Star],['稍后再看',Clock3]]}/>
    <h3>创作中心<Button onClick={()=>visit('发布')}><CloudUpload size={16}/> 发布</Button></h3>
    <Tiles visit={visit} items={[[ '创作中心',Sparkles,'创作首页'],['我的作品',FileVideo,'稿件管理'],['我的赞',ThumbsUp,'我的赞'],['互动消息',MessageSquare,'互动管理']]}/>
    <h3>推荐服务</h3>
    <Tiles visit={visit} items={[[ '排行榜',Trophy],['每周必看',Flame],['会员购',ShoppingBag],['消息中心',Mail],
      ['关注',UsersRound,'我的关注'],['粉丝',Heart,'我的粉丝'],['系统通知',Bell],['设置',Settings]]}/>
  </div>;
}

function Discover(d:Props){
  const {app,visit,scene,select,state,update}=d;
  const dy=app==='douyin',reactions=state.feeds[app].reactions;
  const [tab,set]=useState(0);
  const followed=ids.filter(i=>reactions[i]?.following);
  const items=tab===0?[...followed,...ids.filter(i=>!followed.includes(i))]:tab===1?[2,0,3,6]:[5,7,1,4];
  return <>
    <div className="ip-v-tabs"><Button aria-label="查看关注" onClick={()=>visit('关注')}><UsersRound size={21}/></Button>
      {(dy?['朋友','同城','推荐']:['综合','视频','图文']).map((t,i)=><Button key={t} aria-pressed={i===tab} onClick={()=>set(i)}>{t}</Button>)}
      <Button aria-label="搜索视频" onClick={()=>visit('搜索')}><Search size={21}/></Button></div>
    <div className="ip-scroll ip-v-timeline"><div className="ip-v-stories">{items.slice(0,5).map(i=><Button key={i} onClick={()=>visit('作者主页',i)}>
      <img src={clips[i].avatar} alt=""/>{clips[i].author}</Button>)}</div>
      {items.map(i=><article key={i}>
        <div className="ip-v-person"><Button onClick={()=>visit('作者主页',i)}><img src={clips[i].avatar} alt=""/><span>{clips[i].author}<small>{i+1}小时前 · 发布了{tab===2?'动态':'视频'}</small></span></Button><Follow d={d} i={i}/></div>
        <p>{clips[i].title}　<em>#{clips[i].tag}#</em></p>
        <Button className="ip-v-preview" aria-label={'播放 '+clips[i].tag} onClick={()=>select(i)}><img src={clipFile(clips[i].id)} alt=""/>{tab!==2&&<><CirclePlay/><small>{duration(clips[i].time)}</small></>}</Button>
        <nav><Button onClick={()=>visit('私信',i)}><Send/>私信</Button><Button onClick={()=>select(i)}><MessageSquare/>评论</Button>
          <Button aria-pressed={!!reactions[i]?.liked} onClick={()=>update({liked:!reactions[i]?.liked},i)}><ThumbsUp/>{clips[i].likes+Number(!!reactions[i]?.liked)}</Button></nav>
      </article>)}
    </div>
  </>;
}
function Inbox(d:Props){
  const {app,visit,back,state}=d,dy=app==='douyin';
  const feed=state.feeds[app],inbox=feed.inbox??{};
  const [q,change]=useState('');
  const typing=usePhoneInput({value:q,change,tools:d.tools,action:'搜索',submit:()=>typing.hide(),sample:'夏澄'});
  const entries=[...new Set([...Object.keys(inbox).map(Number).filter(i=>inbox[i].length),...ids])].filter(i=>clips[i].author.includes(q));
  return <>
    {dy?<div className="ip-v-head"><Button aria-label="添加朋友" onClick={()=>visit('朋友')}><UserRoundPlus/></Button><b>消息</b>
      <Button onClick={()=>visit('关注')}>我的关注</Button></div>:<Head title="消息中心" back={back} right={<Button aria-label="设置" onClick={()=>visit('设置')}><Settings size={21}/></Button>}/>}
    {dy&&<label className="ip-v-find"><Search size={17}/><Input aria-label="搜索私信" {...typing.input} placeholder="搜索"/></label>}
    <div className="ip-scroll ip-v-inbox" onPointerDown={typing.hide}>
      {!q&&<>{dy?<div className="ip-v-stories">{ids.slice(0,5).map(i=><Button key={i} onClick={()=>visit('私信',i)}>
        <img src={clips[i].avatar} alt=""/>{clips[i].author}</Button>)}</div>:
        <Tiles visit={visit} items={[[ '互动消息',MessageCircle,'回复我的'],['粉丝',AtSign,'@我'],['我的赞',Heart,'收到的赞'],['系统通知',Bell]]}/>}
        {dy&&(['粉丝','互动消息','系统通知'] as const).map((v,i)=>{
          const Icon=[UsersRound,Heart,Bell][i];
          return <Button className="ip-v-inbox-cell" onClick={()=>visit(v)} key={v}>
            <span style={{background:['#438cff','#fa366b','#ff9c24'][i]}}><Icon fill="white"/></span>
            <b>{v}<small>{['3 人关注了你','夏澄的相册赞了你的作品','你的作品发布成功'][i]}</small></b><ChevronRight color="var(--secondary)" size={18}/></Button>;
        })}
        {!dy&&<h3>最近消息</h3>}</>}
      {entries.map(i=><Button key={i} className="ip-v-inbox-cell" aria-label={'私信 '+clips[i].author} onClick={()=>visit('私信',i)}>
        <img src={clips[i].avatar} alt=""/><b>{clips[i].author}<small>{inbox[i]?.at(-1)?.text??newMessages[i]}</small></b>
        <time>{inbox[i]?.length?'刚刚':i<2?'09:3'+i:'昨天'}{i<2&&!inbox[i]&&<i>1</i>}</time></Button>)}
      {!entries.length&&<p>没有找到相关会话</p>}
    </div>{typing.keyboard}
  </>;
}

function Direct(d:Props){
  const {app,visit,back,scene,state,tools,dispatch}=d;
  const inbox=state.feeds[app].inbox??{},id=scene.id??0;
  const [value,change]=useState('');
  function submit(){
    if(!value.trim())return;
    dispatch({type:'feed',app,value:{inbox:{...inbox,[id]:[...(inbox[id]??[]),{text:value,mine:true}]}}});
    change('');
  }
  const typing=usePhoneInput({value,change,tools,submit,sample:'等我到了给你发消息。'});
  return <>
    <Head title={clips[id].author} back={back} right={<Button aria-label="作者主页" onClick={()=>visit('作者主页',id)}><Ellipsis/></Button>}/>
    <div className="ip-scroll ip-v-dms" onPointerDown={typing.hide} ref={el=>{if(el)el.scrollTop=el.scrollHeight;}}>
      <time>昨天 18:32</time>
      {[{text:'下次一起去拍照吧。'},{text:'好呀，周末吧！',mine:true},{text:newMessages[id]},...(inbox[id]??[])].map((m,i)=>
        <div key={i} data-mine={!!m.mine}><img src={m.mine?selfPhoto:clips[id].avatar} alt=""/><span>{m.text}</span></div>)}
    </div>
    <div className="ip-v-entry"><Input aria-label="私信内容" {...typing.input} placeholder="发消息…"/>
      <Button disabled={!value.trim()||typing.busy} onClick={submit}>发送</Button></div>{typing.keyboard}
  </>;
}

function SearchPage(d:Props){
  const {back,app,query,search,tools}=d;
  const dy=app==='douyin';
  const [filter,choose]=useState('综合');
  const typing=usePhoneInput({value:query,change:search,action:'搜索',tools,submit:()=>typing.hide(),sample:'日落'});
  const results=ids.filter(i=>[clips[i].tag,clips[i].title,clips[i].author].join(' ').includes(query.trim()));
  function find(text:string){search(text);typing.hide();}
  return <>
    <div className="ip-v-query"><Button aria-label="返回" data-go-back onClick={back}><ChevronLeft size={26}/></Button>
      <label className="ip-v-find"><Search size={16}/><Input aria-label="搜索关键词" placeholder="一起去看海" {...typing.input}/>
        {query&&<Button aria-label="清除搜索" onClick={()=>search('')}><X size={16}/></Button>}</label>
      <Button onClick={()=>find(query||'海')}>搜索</Button></div>
    <div className="ip-scroll ip-v-searchpage">
      {query?<><div className="ip-v-tabs">{['综合','视频','用户'].map(t=>
        <Button key={t} aria-pressed={filter===t} onClick={()=>choose(t)}>{t}</Button>)}</div>
        {filter==='用户'?<Profiles d={d} list={results}/>:<Library d={d} items={results}/>}</>:
      <><h3>猜你想搜</h3><div>{ids.slice(0,6).map(i=><Button key={i} onClick={()=>find(clips[i].tag)}>{clips[i].tag}</Button>)}</div>
        <h3><Flame size={19} fill="currentColor"/>{dy?'抖音热榜':'哔哩哔哩热搜'}</h3>
        {popular.map((i,k)=><Button className="ip-v-rank" key={i} onClick={()=>find(clips[i].tag)}><strong>{k+1}</strong>{clips[i].tag}{k<3&&<em>热</em>}<small>{clips[i].plays}</small></Button>)}</>}
    </div>{typing.keyboard}
  </>;
}

function Publish(d:Props){
  const {app,state,dispatch,back,tools,scene,root,visit}=d;
  const photos=state.gallery;
  const [value,change]=useState('');
  function submit(){
    const item={text:value.trim(),picture:photos[scene.id??0]};
    dispatch({type:'feed',app,value:{published:[item,...(state.feeds[app].published??[])]}});
    root(app==='douyin'?'我':'我的作品');
  }
  const typing=usePhoneInput({value,change,tools,submit,action:'发布',sample:'和朋友一起看海。'});
  if(scene.page==='发布')return <>
    <Head title="最近项目" back={back}/>
    <div className="ip-scroll ip-v-picker">{photos.map((src,i)=><Button key={src} aria-label={'选择照片 '+(i+1)} onClick={()=>visit('发布图文',i)}>
      <img src={src} alt=""/><i/></Button>)}</div>
  </>;
  return <>
    <Head title={app==='douyin'?'发布图文':'发动态'} back={back}/>
    <div className="ip-scroll ip-publish"><Input aria-label="作品描述" {...typing.input} placeholder="添加作品描述…"/>
      <img alt="" src={photos[scene.id??0]}/><p>公开 · 所有人可见</p></div>
    <Button className="ip-v-post" onClick={submit} disabled={typing.busy}>发布</Button>{typing.keyboard}
  </>;
}
function Publications({app,state,visit}:Props){
  const posts=state.feeds[app].published??[];
  return posts.length?<div className="ip-dy-works">{posts.map((p,i)=>
    <Button key={i} aria-label={'图文 '+(i+1)} onClick={()=>visit('图文详情',i)}><img src={p.picture} alt=""/><span><Image size={15}/>{p.text||'图文'}</span></Button>)}</div>:null;
}
function Catalog(d:Props){
  const {app,visit,scene,back,select}=d;
  const dy=app==='douyin', store=scene.page==='商城'||scene.page==='会员购';
  const items=store?ids.slice(0,6):scene.page==='青岛'?[0,2,5,7]:popular;
  return <>
    {dy?<Head title={scene.page==='商城'?'抖音商城':scene.page} back={back} right={<Button aria-label="搜索视频" onClick={()=>visit('搜索')}><Search size={22}/></Button>}/>:<div className="ip-v-head"><b>会员购</b></div>}
    <div className="ip-scroll ip-v-catalog">
      {store?<div className="ip-shop-banner"><small>夏日限定 · 第 01 弹</small><b>海边放映会</b><img src={clipFile(4119)} alt=""/></div>:
        <Button className="ip-v-find" onClick={()=>visit('搜索')}><Search size={16}/>记录美好生活</Button>}
      <section>{items.map(i=><Button key={i} aria-label={store?shop[i]:clips[i].title} onClick={()=>store?visit('商品详情',i):select(i)}>
        <img alt="" src={clipFile(clips[i].id)}/><b>{store?shop[i]:clips[i].title}</b>
        {store?<strong>¥ {19+i*5}.00</strong>:<small><img src={clips[i].avatar} alt=""/>{clips[i].author}<Heart size={14}/>{clips[i].likes}</small>}
      </Button>)}</section>
    </div>
  </>;
}
export function VideoPages(d:Props){
  const {app,scene,state,back,visit,select,dispatch,root}=d;
  const page=scene.page, i=scene.id??0;
  const dy=app==='douyin';
  const feed=state.feeds[app],post=feed.published?.[i];
  const follows=ids.filter(k=>feed.reactions[k]?.following);
  const menu:[Page,LucideIcon][]=[['历史记录',History],['我的收藏',Star],['喜欢',Heart],['关注',UsersRound],['创作中心',Video],['设置',Settings]];
  const lists:Partial<Record<Page,number[]>>={
    历史记录:feed.history??[],稍后再看:feed.later??[],我的收藏:ids.filter(k=>feed.reactions[k]?.saved),
    喜欢:ids.filter(k=>feed.reactions[k]?.liked),排行榜:popular,每周必看:[5,3,6],我的作品:[5,4,3,6,7],
  };
  function content(){
    if(lists[page])return <>{page==='我的作品'&&<Publications {...d}/>}<Library d={d} items={lists[page]!}/></>;
    switch(page){
      case '关注':return <>{!!follows.length&&<Profiles d={d} list={follows}/>}<h3>推荐关注</h3><Profiles d={d} list={ids.filter(k=>!follows.includes(k))}/></>;
      case '粉丝':return <Profiles d={d} list={[2,1,0]}/>;
      case '系统通知':case '互动消息':case '我的赞':return [0,1,2].map(k=><div key={k} className="ip-v-person">
        <Button onClick={()=>page==='系统通知'?visit('我的作品'):visit('作者主页',k)}>
          <img src={page==='系统通知'?'/iphone/icons/'+app+'.png':clips[k].avatar} alt=""/>
          <span>{page==='系统通知'?['作品发布成功','本周创作周报','新版本功能介绍'][k]:clips[k].author}
            <small>{page==='互动消息'?clips[k].remark:page==='我的赞'?'赞了你的作品':'来自系统通知'}　昨天</small></span></Button>
        <Button aria-label={'查看作品 '+k} onClick={()=>select(k)}><img src={clipFile(clips[k].id)} alt=""/></Button>
      </div>);
      case '菜单':return menu.map(([dest,Icon])=><Button key={dest} className="ip-row" onClick={()=>visit(dest)}><Icon size={21}/>{dest}<ChevronRight size={16}/></Button>);
      case '创作中心':return <><div className="ip-creator"><strong>张宁</strong><p>作品 {5+(feed.published?.length??0)}　粉丝 3　获赞 126</p>
        <Button onClick={()=>visit('发布')}><Plus size={18}/>发布作品</Button></div><h3>稿件管理</h3><Publications {...d}/><Library d={d} items={[5,4,3,6,7]}/></>;
      case '设置':return <><Button className="ip-row" aria-pressed={state.prefs.dark} onClick={()=>dispatch({type:'setting',key:'dark'})}><Moon/>深色模式<span>{state.prefs.dark?'开':'关'}</span></Button>
        <Button className="ip-row" onClick={()=>visit('历史记录')}><History/>观看历史<ChevronRight/></Button></>;
      case '图文详情':case '商品详情':return <div className="ip-item-detail"><img alt="" src={post&&page==='图文详情'?post.picture:clipFile(clips[i].id)}/>
        {page==='商品详情'?<><strong>¥ {19+i*5}.00</strong><h3>{shop[i]}</h3><p>夏日限定系列 · 海边照相馆</p></>:<><h3>张宁</h3><p>{post?.text}</p></>}</div>;
    }
  }
  switch(page){
    case '搜索': return <SearchPage {...d}/>;
    case '我的':return <BiliMe {...d}/>;
    case '我':case '作者主页':return <Profile {...d}/>;
    case '发布':case '发布图文':return <Publish {...d}/>;
    case '私信':return <Direct {...d}/>;
    case '消息':case '消息中心':return <Inbox {...d}/>;
    case '朋友':case '动态':return <Discover {...d}/>;
    case '商城':case '会员购':case '经验':case '青岛': return <Catalog {...d}/>;
    default:return <><Head title={page} back={back}/><div className="ip-scroll ip-v-secondary">{content()}</div></>;
  }
}
