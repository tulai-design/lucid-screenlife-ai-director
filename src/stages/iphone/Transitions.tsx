import { useRef, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react';
import './transitions.css';

export const slide = {duration:.32, ease:[.22,.72,.24,1] as const};
type Direction = 'push'|'pop'|'tab';
type FrameProps = {
  children:ReactNode; className:string; direction:Direction; attributes?:Record<string,string|boolean>;
};
const variants={
  start:(direction:Direction)=>direction==='tab'?{x:0,opacity:.65}:{x:direction==='pop'?-98:393,opacity:1},
  end:{x:0,opacity:1},
  exit:(direction:Direction)=>direction==='tab'?{x:0,opacity:0}:{x:direction==='pop'?393:-98,opacity:1},
};
function Frame({children,className,direction,attributes}:FrameProps){
  const present=useIsPresent();
  return <motion.div className={className+' ip-scene'} {...attributes} inert={!present}
    custom={direction} variants={variants} initial="start" animate="end" exit="exit"
    transition={direction==='tab'?{duration:.14}:slide}>{children}</motion.div>;
}

// A leaving page stays visible during a transition but must not receive gestures.
export function Scenes({token,depth,...rest}:Omit<FrameProps,'direction'> & {token:string;depth:number}){
  const reduce=useReducedMotion();
  const previous=useRef({token,depth,direction:'tab' as Direction});
  if(previous.current.token!==token) {
    const before=previous.current.depth;
    previous.current={token,depth,direction:before===depth?'tab':before<depth?'push':'pop'};
  }
  const {direction}=previous.current;
  if(reduce)return <div className={rest.className} {...rest.attributes} key={token}>{rest.children}</div>;
  return <div className="ip-stack" data-move={direction}>
    <AnimatePresence initial={false} custom={direction}>
      <Frame key={token} {...rest} direction={direction}/>
    </AnimatePresence>
  </div>;
}
