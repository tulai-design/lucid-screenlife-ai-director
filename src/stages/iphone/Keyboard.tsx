import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';
import { ArrowUp, ChevronsDown, Delete, Globe, Keyboard as Keys, Smile, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { choices, typingFrames, type TypingFrame } from './typing';

type Options = {
  value:string; change:(s:string)=>void; submit:()=>void; tools?:HTMLElement|null;
  focus?:()=>void; sample?:string; action?:string; multiline?:boolean;
};
export function usePhoneInput<T extends HTMLInputElement | HTMLTextAreaElement = HTMLInputElement>({
  value,change,submit,tools,focus,sample='好，五点半见。',action='发送',multiline=false,
}:Options) {
  const reduce=useReducedMotion();
  const ref = useRef<T>(null);
  const [shown,show] = useState(false);
  const [code,compose] = useState('');
  const [mode,setMode] = useState<'zh'|'en'|'123'|'emoji'>('zh');
  const [shift,capitalize] = useState(false);
  const [panel,setPanel] = useState(false);
  const [line,setLine] = useState(sample);
  const [speed,setSpeed] = useState(1);
  const [play,setPlay] = useState<{frames:TypingFrame[];i:number}>();
  const frame = play?.frames[play.i];
  const list = frame ? frame.candidates.map(text=>({text,used:0})) : choices(code);
  const latest = useRef(change);
  useEffect(() => { latest.current=change; });
  useEffect(() => {
    if (!play || !frame || !tools) return;
    const timer = setTimeout(() => {
      if (!frame.code) latest.current(frame.text);
      setPlay(play.i+1 < play.frames.length ? {...play,i:play.i+1} : undefined);
    },frame.hold/speed);
    return () => clearTimeout(timer);
  },[play,frame,speed,tools]);
  const stop = () => {
    if (frame) change(frame.text);
    setPlay(undefined);
  };
  const hide = () => {
    stop(); show(false); compose(''); setPanel(false); ref.current?.blur();
  };
  const insert = (addition:string,remove=false) => {
    const el=ref.current;
    const start=el?.selectionStart ?? value.length, end=el?.selectionEnd ?? start;
    const prefix=value.slice(0,start);
    const left=remove && start===end ? Array.from(prefix).slice(0,-1).join('') : prefix+addition;
    change((left+value.slice(end)).slice(0,2000));
    requestAnimationFrame(()=>el?.setSelectionRange(left.length,left.length));
  };
  function select(index:number) {
    const choice=list[index];
    if (!choice || play) return;
    insert(choice.text); compose(code.slice(choice.used));
  }
  function press(k:string) {
    if (play) { stop(); return; }
    if (k==='Backspace') {
      if (code) compose(code.slice(0,-1)); else insert('',true);
    } else if (k==='Enter') {
      if (code) { insert(code); compose(''); }
      else if (multiline) insert('\n');
      else submit();
    } else if (k===' ' && code) {
      if (list.length) select(0);
      else { insert(code); compose(''); }
    } else if (mode==='zh' && /^[a-z]$/.test(k)) compose((code+k).slice(0,45));
    else {
      insert((code ? list[0]?.text ?? code : '')+k); compose(''); capitalize(false);
    }
  }
  function onKeyDown(e:KeyboardEvent<T>) {
    if (e.nativeEvent.isComposing || e.key==='Process' || e.keyCode===229 || e.metaKey || e.ctrlKey || e.altKey) return;
    if (play) {e.preventDefault();stop();return;}
    if (code && /^[1-9]$/.test(e.key)) {e.preventDefault();select(+e.key-1);return;}
    if ((mode==='zh' && /^[a-z]$/.test(e.key)) || (code && ['Backspace',' ','Enter'].includes(e.key)) || e.key==='Enter') {
      e.preventDefault(); press(e.key);
    }
  }
  const rows = mode==='123' ? ['1234567890','-/:;()¥&@“','。，、？！.'] :
    mode==='emoji' ? ['😀😂🥹😅😉😍🥰😘','😭😳😆🤔😎🥳😴🤗','❤️👍🌊🌅✨🌹'] : ['qwertyuiop','asdfghjkl','zxcvbnm'];
  const busy=!!play || !!code;
  const keyboard = <>
    {tools && createPortal(<>
      <Button title={play?'停止打字':'演示打字'} aria-label={play?'停止打字':'演示打字'}
        onClick={()=>play ? stop() : setPanel(!panel)}><Keys /></Button>
      {panel && <div className="ip-script">
        <header>演示打字<Button aria-label="关闭打字面板" onClick={()=>setPanel(false)}><X /></Button></header>
        <Input aria-label="演示台词" value={line} maxLength={200} autoFocus onFocus={e=>e.target.select()} placeholder="要追加到草稿的台词"
          onChange={e=>setLine(e.target.value)} />
        <div>{[.6,1,1.6].map((v,i)=><Button key={v} aria-pressed={v===speed} onClick={()=>setSpeed(v)}>{['慢速','正常','快速'][i]}</Button>)}
          <Button disabled={!line.trim() || value.length>=2000} onClick={()=>{
            const frames=typingFrames(line.slice(0,2000-value.length)).map(f=>({...f,text:value+f.text}));
            compose('');setMode('zh');setPanel(false);show(true);focus?.();
            ref.current?.focus();setPlay({frames,i:0});
          }}>开始打字</Button>
        </div>
      </div>}
    </>,tools)}
    <AnimatePresence>{shown && <motion.div className="ip-keyboard"
      initial={reduce?false:{height:0,marginBottom:0}} animate={{height:308,marginBottom:-34}} exit={{height:0,marginBottom:0}}
      transition={reduce?{duration:0}:{duration:.28,ease:[.22,.72,.24,1]}}
      onAnimationComplete={()=>{
        const log=ref.current?.closest('.ip-im')?.querySelector('.ip-im-log');
        if(log)log.scrollTop=log.scrollHeight;
      }} data-mode={mode} onMouseDown={e=>e.preventDefault()} onPointerDown={()=>{if(play) stop();}}>
      <div className="ip-predict" key={frame?.code ?? code}>
        {list.length ? list.map((o,i)=><Button key={o.text} onClick={()=>select(i)}>{o.text}</Button>) :
          (mode==='zh' ? ['我','你','好的','是','在','了','的','好'] : ['I','The','OK']).map(word=>
            <Button key={word} onClick={()=>insert(word)}>{word}</Button>)}
      </div>
      {rows.map((row,i)=><div key={i}>
        {i===2 && <Button aria-label="切换大小写" className="ip-modifier" aria-pressed={shift} onClick={()=>{
          if (mode==='zh') setMode('en');
          if (mode==='123' || mode==='emoji') setMode('zh'); else capitalize(!shift);
        }}>{mode==='123' || mode==='emoji' ? '拼音' : <ArrowUp size={23} fill={shift?'currentColor':'none'} />}</Button>}
        {Array.from(shift?row.toUpperCase():row).filter(k=>k!=='️').map(k=><Button key={k} data-symbol={k} data-hit={frame?.key.toLowerCase()===k}
          onClick={()=>press(k)}>{k}</Button>)}
        {i===2 && <Button className="ip-modifier" aria-label="删除一个字" onClick={()=>press('Backspace')}><Delete size={23} /></Button>}
      </div>)}
      <div className="ip-last">
        <Button className="ip-modifier" onClick={()=>{setMode(mode==='123'?'zh':'123');capitalize(false);}}>{mode==='123'?'拼音':'123'}</Button>
        <Button className="ip-modifier" aria-label="表情键盘" onClick={()=>setMode(mode==='emoji'?'zh':'emoji')}><Smile size={23} /></Button>
        <Button data-hit={frame?.key===' '} onClick={()=>press(' ')}>{mode==='zh'?'空格':'space'}</Button>
        <Button className="ip-modifier" data-send={!multiline&&!!value.trim()&&!busy} onClick={()=>press('Enter')}>{code||multiline?'换行':action}</Button>
      </div>
      <div className="ip-lang"><Button aria-label="切换中英文" onClick={()=>{
        compose('');capitalize(false);setMode(mode==='en'?'zh':'en');
      }}><Globe size={24} />{mode==='zh'?'拼音':'ABC'}</Button>
        <Button aria-label="收起键盘" onClick={hide}><ChevronsDown /></Button></div>
    </motion.div>}</AnimatePresence>
  </>;
  return { keyboard,shown,hide,busy, input:{
    ref, value:frame ? frame.text+frame.code : value+code, inputMode:'none' as const, maxLength:2000, readOnly:!!play,
    onKeyDown, spellCheck:false, autoCorrect:"off", autoComplete:'off', onChange:(e:React.ChangeEvent<T>)=>{compose('');change(e.target.value);},
    onFocus:()=>{show(true);focus?.();}, onClick:()=>show(true),
  }};
}
