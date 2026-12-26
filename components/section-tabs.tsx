import {useGlassControls} from './glass-controls';
import {Fragment,useLayoutEffect,useRef,useSyncExternalStore,type ReactNode} from 'react';
import {CalendarClock,CalendarRange,GraduationCap} from 'lucide-react';

const items=[['schedule','Расписание',CalendarClock],['calendar','Календарь',CalendarRange],['session','Сессия',GraduationCap]] as const;
// The campus map is not a section: it opens from a room (page.tsx, openRoom) and goes back where it came from.
export type Section=typeof items[number][0];
const sectionIndex=(s:Section)=>items.findIndex(i=>i[0]===s);

// Home needs to know when the map opens and closes. Only the glass
// panels need to subscribe to switches between the three dock targets.
// Outside glass, Home still renders just the selected section.
export function createNavigation(){
  let current:Section|'map'='schedule';
  let direction:'left'|'right'|undefined;
  const listeners=new Set<()=>void>();
  return {
    subscribe(listen:()=>void){
      listeners.add(listen);
      return ()=>{listeners.delete(listen);};
    },
    current:()=>current,
    screen:():'map'|'panels'=>current==='map' ? 'map' : 'panels',
    direction:()=>direction,
    show(next:Section|'map'){
      if(next===current)return;
      direction=current==='map'||next==='map'?undefined:sectionIndex(next)>sectionIndex(current)?'right':'left';
      current=next;
      listeners.forEach(listen=>listen());
    }
  };
}

type Navigation=ReturnType<typeof createNavigation>;
export function Sections({navigation,keepMounted,pages}:{navigation:Navigation;keepMounted:boolean;pages:Record<Section,ReactNode>}){
  const active=useSyncExternalStore(navigation.subscribe,navigation.current);
  if(active==='map')return null;
  const direction=navigation.direction();
  // The page elements come from Home. On a dock gesture React reuses them
  // verbatim, including the native scroll positions and the measured tabs.
  return <>
    <SectionTabs value={active} onChange={navigation.show}/>
    {items.map(([name])=>{
      if(!keepMounted && name!==active)return null;
      if(!keepMounted && name==='schedule')return <Fragment key={name}>{pages.schedule}</Fragment>;
      const Panel=name==='schedule'?'div':'main';
      return <Panel key={name} className={name==='schedule'?undefined:'session-main pane'}
        data-dock-pane={keepMounted?name:undefined} inert={active!==name}
        aria-hidden={active!==name || undefined} data-enter={keepMounted && active===name?direction:undefined}>
        {pages[name]}
      </Panel>;
    })}
  </>;
}

// In the plain themes, the CSS lens starts moving before the next page mounts.
export function SectionTabs({value,onChange}:{value:Section;onChange:(value:Section)=>void}) {
  const kit=useGlassControls();
  const index=sectionIndex(value);
  const nav=useRef<HTMLElement>(null),lens=useRef<HTMLSpanElement>(null);
  const shown=useRef(-1);
  // Lens and colours to section i, without React.
  function show(i:number,glide=true){
    const el=lens.current;if(!el||i===shown.current)return;
    if(!glide||shown.current<0){el.style.transition='none';el.style.transform=`translateX(${i*100}%)`;el.getBoundingClientRect();el.style.transition='';}
    else el.style.transform=`translateX(${i*100}%)`;
    nav.current?.querySelectorAll('button').forEach((b,k)=>b.toggleAttribute('data-on',k===i));
    shown.current=i;
  }
  useLayoutEffect(()=>{if(kit)shown.current=-1;else show(index,shown.current>=0);},[index,kit]);
  function pick(i:number){
    if(i===index)return;
    show(i);
    const name=items[i][0];
    requestAnimationFrame(()=>setTimeout(()=>onChange(name)));
  }
  if(kit)return <kit.GlassTabs navigation aria-label="Разделы" value={value} onValueChange={onChange}
    options={items.map(([name,label])=>({value:name,label}))}/>;
  return <nav ref={nav} className="tabs dock" aria-label="Разделы"
    onKeyDown={e=>{const keys=['ArrowLeft','ArrowRight','Home','End'];if(!keys.includes(e.key))return;e.preventDefault();e.stopPropagation();const last=items.length-1,n=e.key==='Home'?0:e.key==='End'?last:(index+(e.key==='ArrowRight'?1:last))%items.length;pick(n);e.currentTarget.querySelectorAll('button')[n].focus();}}>
    <span className="dock-lens" ref={lens} style={{width:"calc((100% - 12px) / "+items.length+")"}} aria-hidden="true"/>
    {items.map(([name,label,Icon],i)=><button key={name} aria-pressed={value===name} onClick={()=>pick(i)}><Icon strokeWidth={1.8}/><span>{label}</span></button>)}
  </nav>;
}
