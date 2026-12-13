import {useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode} from 'react';
import {useLiquid} from './liquid';
import './session-pager.css';

export type SessionPage = {label:string; content:ReactNode};
type Gesture = {
  id:number; x:number; y:number; time:number; width:number; left:number;
  onSwitch:boolean; dragging:boolean; heights:number[];
};

export function SessionPager({pages,initial=0}:{pages:SessionPage[];initial?:number}) {
  const [index,setIndex] = useState(initial);
  const windowRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture|null>(null);
  const id = useId();
  const kit=useLiquid();
  const last = pages.length-1;
  const clamp = (n:number) => Math.max(0,Math.min(last,n));

  // Protect the labels only when the sticky bar overlaps the agenda.
  useEffect(()=>{
    const pager=windowRef.current?.parentElement;
    const heading=pager?.previousElementSibling;
    if(!pager || !heading)return;
    const observer=new IntersectionObserver(([entry])=>{
      pager.toggleAttribute('data-pinned',entry.boundingClientRect.bottom<=0);
    });
    observer.observe(heading);
    return ()=>observer.disconnect();
  },[kit]);

  // Observe the active page after font loads or rotation. Read all heights once at the start of a drag.
  useLayoutEffect(()=>{
    const frame=windowRef.current;
    const panel=frame?.querySelector<HTMLElement>('[role=tabpanel]:not([inert])');
    if(!frame || !panel)return;
    const parent=frame.parentElement!;
    if(parent.getBoundingClientRect().top<0)parent.scrollIntoView({block:'start'});
    const size=()=>{frame.style.height=panel.offsetHeight+'px';};
    size();
    const observer=new ResizeObserver(size);
    observer.observe(panel);
    return ()=>observer.disconnect();
  },[index,kit]);

  function start(e:PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button!==0) return;
    const bar=(e.target as HTMLElement).closest('.session-switch');
    const {width,left}=(bar || windowRef.current!).getBoundingClientRect();
    if(bar){
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const heights=Array.from(windowRef.current!.querySelectorAll<HTMLElement>('[role=tabpanel]'),panel=>panel.offsetHeight);
    gesture.current={heights,id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,width,left,onSwitch:!!bar,dragging:false};
  }

  function move(e:PointerEvent<HTMLDivElement>) {
    const g=gesture.current;
    if(!g || g.id!==e.pointerId)return;
    if(e.pointerType==='mouse' && !(e.buttons&1)){finish(e);return;}
    const el=e.currentTarget, dx=e.clientX-g.x, dy=e.clientY-g.y;
    if(!g.dragging){
      if(g.onSwitch ? Math.abs(dx)<3 : Math.max(Math.abs(dx),Math.abs(dy))<6)return;
      if(!g.onSwitch && Math.abs(dy)>Math.abs(dx)){gesture.current=null;return;}
      if(!g.onSwitch)el.setPointerCapture(e.pointerId);
      g.dragging=true;
      el.dataset.dragging='';
    }
    const position=g.onSwitch ? (e.clientX-g.left)/g.width*pages.length-.5 : index-dx/g.width;
    const bounded=clamp(position);
    // Small resistance at each end. No React renders on pointermove.
    const a=Math.floor(bounded), b=Math.ceil(bounded);
    windowRef.current!.style.height=g.heights[a]+(g.heights[b]-g.heights[a])*(bounded-a)+'px';
    el.style.setProperty('--position',String(bounded+Math.tanh(position-bounded)*.1));
  }

  function finish(e:PointerEvent<HTMLDivElement>) {
    const g=gesture.current;
    if(!g || g.id!==e.pointerId)return;
    gesture.current=null;
    if(!g.dragging && !g.onSwitch)return;
    const el=e.currentTarget;
    delete el.dataset.dragging;
    el.style.removeProperty('--position');

    const dx=e.clientX-g.x;
    const flick=Math.abs(dx)>22 && Math.abs(dx)/(e.timeStamp-g.time || 1)>.38;
    let next=index;
    if(e.type==='pointerup'){
      if(g.onSwitch)next=clamp(Math.floor((e.clientX-g.left)/g.width*pages.length));
      else if(flick || Math.abs(dx)>g.width*.22)next=clamp(index-Math.sign(dx));
    }
    windowRef.current!.style.height=g.heights[next]+'px';
    setIndex(next);
  }

  if(!pages.length)return null;
  if(kit && last>0)return <div className="agenda liquid-session">
    <kit.GlassTabs size="lg" className="w-full" aria-label="Расписание сессии" value={String(index)}
      options={pages.map(({label},i)=>({label,value:String(i)}))} onValueChange={v=>setIndex(Number(v))}/>
    <kit.GlassCarousel aria-label="Страницы сессии" page={index+1} onPageChange={n=>setIndex(n-1)} slideSize="100cqw">
      <kit.GlassCarouselSlides contentClassName="items-start">
        {pages.map(({label,content},i)=><kit.GlassCarouselItem key={label} aria-label={label}>
          <div inert={i!==index} className={i===index?'':'liquid-neighbor'}>{content}</div>
        </kit.GlassCarouselItem>)}
      </kit.GlassCarouselSlides>
    </kit.GlassCarousel>
  </div>;
  if(!last)return <div className="agenda">{pages[0].content}</div>;
  return <div className="agenda session-pager" style={{'--count':pages.length,'--selected':index} as CSSProperties}
    onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={e=>{if(e.target===e.currentTarget)finish(e);}}>
    <div className="session-switch" role="tablist" aria-label="Расписание сессии">
      {pages.map(({label},i)=><button type="button" key={label} role="tab" id={id+'-tab-'+i}
        aria-controls={id+'-panel-'+i} aria-selected={index===i} tabIndex={index===i?0:-1}
        onClick={()=>setIndex(i)}
        onKeyDown={e=>{
          const to=({ArrowLeft:clamp(i-1),ArrowRight:clamp(i+1),Home:0,End:last} as Record<string,number>)[e.key];
          if(to===undefined || e.altKey || e.ctrlKey || e.metaKey)return;
          e.preventDefault();setIndex(to);
          document.getElementById(id+'-tab-'+to)?.focus({preventScroll:true});
        }}><span>{label}</span></button>)}
      <div className="session-lens" aria-hidden="true">
        <div className="session-glass"/>
      </div>
    </div>
    <div ref={windowRef} className="session-window">
      <div className="session-track">
        {pages.map(({label,content},i)=><div key={label} id={id+'-panel-'+i} role="tabpanel"
          aria-labelledby={id+'-tab-'+i} inert={i!==index} tabIndex={i===index?0:-1}>{content}</div>)}
      </div>
    </div>
  </div>;
}
