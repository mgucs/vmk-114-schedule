import {Action,useGlassControls} from './glass-controls';
import type {announcedSession} from '../lib/announced-credits.mjs';
import React,{useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {CalendarPlus} from 'lucide-react';
import {STYLES,THEMES} from '../lib/appearance';
import {storageKeys,writeStorage} from '../lib/storage.mjs';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './ui/dialog';
import {calendarFile} from '../lib/calendar.mjs';
import {eventsOf} from '../lib/events.mjs';
import {LIQUID_DEFAULT,applyLiquid,loadLiquid} from '../lib/liquid.mjs';

// «Жидкое стекло»: matte ↔ clear, applied live while the thumb moves and saved when it is let go.
export function LiquidSlider(){
  const kit=useGlassControls();
  const [value,setValue]=useState(loadLiquid);
  // The thumb moves with React's state; the photo follows through one variable on the wallpaper (lib/liquid.mjs).
  const change=(v:number)=>{setValue(v);applyLiquid(v);};
  // While the thumb is held, the settings window steps aside (glass.css, data-peek) so the change is seen.
  const peek=(on:boolean)=>{if(on)document.documentElement.setAttribute('data-peek','slider');else document.documentElement.removeAttribute('data-peek');};
  const save=(v:number)=>{peek(false);applyLiquid(v,true);};
  return <div className="liquid-slider">
    <div className="liquid-head"><strong>Фон</strong><span>{value<20?'светлый':value<45?'обычный':value<75?'приглушённый':'тёмный'}</span></div>
    {kit?<div className="background-control" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);peek(true);}} onPointerUp={()=>peek(false)} onPointerCancel={()=>peek(false)}
      onLostPointerCapture={()=>peek(false)}>
      <kit.GlassSlider min={0} max={100} step={1} value={value} aria-label="Фон: от светлого к тёмному" onValueChange={change} onValueCommit={save}/>
    </div>:<input type="range" min={0} max={100} step={1} value={value} aria-label="Фон: от светлого к тёмному"
      style={{'--v':`${value}%`} as React.CSSProperties}
      onPointerDown={()=>peek(true)} onPointerCancel={()=>peek(false)} onLostPointerCapture={()=>peek(false)}
      onChange={e=>change(Number(e.target.value))} onPointerUp={e=>save(Number(e.currentTarget.value))} onKeyUp={e=>save(Number(e.currentTarget.value))} onBlur={e=>save(Number(e.currentTarget.value))}/> }
    <div className="liquid-ends"><span>Светлее</span><Action className="text-button" onClick={()=>{change(LIQUID_DEFAULT);save(LIQUID_DEFAULT);}}>Сбросить</Action><span>Темнее</span></div>
  </div>;
}

const winterViews=[
  {value:'msu',label:'ГЗ МГУ'}, {value:'alley',label:'Аллея'}, {value:'clock',label:'Часы'},
  {value:'lights',label:'Огни'}, {value:'haze',label:'Туман'},
];
function WinterView(){
  const kit=useGlassControls();
  const [view,setView]=useState(()=>document.documentElement.dataset.winterView || 'haze');
  const select=(key:string)=>{
    document.documentElement.dataset.winterView=key;
    writeStorage(storageKeys.winterView,key);
    setView(key);
  };
  return kit?<kit.GlassTabs aria-label="Зимний пейзаж" value={view} options={winterViews} onValueChange={select}/>:
    <div className="scheme-switch winter-views" role="radiogroup" aria-label="Зимний пейзаж">
      {winterViews.map(({value,label})=><button key={value} role="radio" aria-checked={view===value} onClick={()=>select(value)}>{label}</button>)}
    </div>;
}

type Sheet = {setOpen:(open:boolean)=>void};
export function ThemeSettings({choice,pick,style,pickStyle,setOpen}:Sheet & {
  choice:string;pick:(value:string)=>void;style:string;pickStyle:(value:string)=>void;
}){
  // Dark / light / system: the dial shows only that scheme's themes. Switching the scheme puts on its МГУ theme.
  const kit=useGlassControls();
  const schemeOf=(c:string)=>c==='auto'?'auto':(THEMES.find(t=>t[0]===c)?.[2]||'dark');
  const [scheme,setScheme]=useState(()=>schemeOf(choice));
  function chooseScheme(next:'dark'|'light'|'auto'){setScheme(next);if(next==='auto')pick('auto');else if(schemeOf(choice)!==next)pick(next==='dark'?'msu':'msu-light');}
  const themeItems=THEMES.filter(t=>t[2]===scheme).map(([name,label,,c])=>({key:name,title:label,node:<span className="dial-swatch" style={{'--a':c[0],'--b':c[1],'--c':c[2]} as React.CSSProperties}/>}));
  const styleItems=STYLES.map(([name,label])=>({key:name,title:label,node:<span>{label}</span>}));
  return <>
    {/* A sheet at the bottom with no veil: the real page above it is the preview, and changes as the dials turn. */}
    <Dialog open onOpenChange={setOpen}><DialogContent className="changes-dialog settings-sheet">
      <DialogTitle className="sr-only">Оформление</DialogTitle><DialogDescription className="sr-only">Стиль и цветовая тема, сохраняются на этом устройстве</DialogDescription>
      <Dial className="style-dial" label="Стиль" items={styleItems} value={style} onPick={pickStyle}/>
      {kit?<kit.GlassTabs aria-label="Цветовая схема" value={scheme as "dark"|"light"|"auto"} onValueChange={chooseScheme}
        options={[{value:'dark',label:'Тёмные'},{value:'light',label:'Светлые'},{value:'auto',label:'Авто'}]}/>:<div className="scheme-switch" role="radiogroup" aria-label="Тёмные или светлые темы">
        {([['dark','Тёмные'],['light','Светлые'],['auto','Авто']] as const).map(([k,label])=><button key={k} role="radio" aria-checked={scheme===k} onClick={()=>chooseScheme(k)}>{label}</button>)}
      </div>}
      {scheme==='auto'
        ? <p className="dial-name">Как в системе</p>
        : <><Dial key={scheme} className="theme-dial" label="Тема" items={themeItems} value={choice} onPick={pick}/>
          <p className="dial-name">{choice==='winter-evening'
            ? <a href={import.meta.env.BASE_URL+'brand/winter-credits.txt'} target="_blank" rel="noopener noreferrer" title="Авторы фотографий и лицензии">Зимний вечер ⓘ</a>
            : THEMES.find(t=>t[0]===choice)?.[1]||''}</p></>}
      {style==='glass' && choice==='winter-evening' && <WinterView/>}
      {style==='glass' && <LiquidSlider/>}
    </DialogContent></Dialog>
  </>;
}

// A horizontal dial like the iPhone camera's zoom or modes: a native snap scroller; whatever reaches the middle is the
// choice and is applied at once, so the page behind shows it. Items grow toward the middle (--near, 0…1), so the next
// one is seen coming. Item centres are measured once (and on resize), not on every scroll step.
// While a finger (or a wheel) turns it, the settings window steps aside and only this dial stays (data-peek=dial on
// <html>, data-held on the dial; glass.css): the whole page is the preview. A tap on an item does not hide the window,
// and neither does the dial's own placing when the window opens.
function Dial({items,value,onPick,className,label}:{items:{key:string;title:string;node:ReactNode}[];value:string;onPick:(key:string)=>void;className:string;label:string}) {
  const ref=useRef<HTMLDivElement>(null),centers=useRef<number[]>([]),at=useRef(value),frame=useRef(0);
  const pick=useRef(onPick);pick.current=onPick;
  const keys=items.map(x=>x.key).join();
  useLayoutEffect(()=>{
    const el=ref.current;if(!el)return;
    const kids=()=>[...el.children] as HTMLElement[];
    const measure=()=>{centers.current=kids().map(k=>k.offsetLeft+k.offsetWidth/2);};
    function paint(){
      frame.current=0;const mid=el!.scrollLeft+el!.clientWidth/2;let best=0,gap=Infinity;
      kids().forEach((k,i)=>{const d=Math.abs(centers.current[i]-mid);k.style.setProperty('--near',Math.max(0,1-d/140).toFixed(3));if(d<gap){gap=d;best=i;}});
      const key=items[best]?.key;
      if(key&&key!==at.current){at.current=key;navigator.vibrate?.(3);pick.current(key);}
    }
    measure();
    const i=Math.max(0,items.findIndex(x=>x.key===value));
    el.scrollLeft=centers.current[i]-el.clientWidth/2;at.current=items[i]?.key;paint();
    const root=document.documentElement;let touching=false,wheelAt=0,idle=0;
    const show=()=>{root.removeAttribute('data-peek');el.removeAttribute('data-held');};
    const settle=()=>{clearTimeout(idle);idle=window.setTimeout(()=>{if(!touching)show();},450);};
    const scroll=()=>{
      if(touching || performance.now()-wheelAt<300){el.setAttribute('data-held','');root.setAttribute('data-peek','dial');}
      if(el.hasAttribute('data-held'))settle();
      if(!frame.current)frame.current=requestAnimationFrame(paint);
    };
    const down=()=>{touching=true;clearTimeout(idle);},up=()=>{touching=false;if(el.hasAttribute('data-held'))settle();},wheel=()=>{wheelAt=performance.now();};
    el.addEventListener('scroll',scroll,{passive:true});
    el.addEventListener('touchstart',down,{passive:true});el.addEventListener('touchend',up);el.addEventListener('touchcancel',up);
    el.addEventListener('wheel',wheel,{passive:true});
    const resize=new ResizeObserver(()=>{measure();paint();});resize.observe(el);
    return()=>{el.removeEventListener('scroll',scroll);el.removeEventListener('touchstart',down);el.removeEventListener('touchend',up);el.removeEventListener('touchcancel',up);
      el.removeEventListener('wheel',wheel);resize.disconnect();cancelAnimationFrame(frame.current);clearTimeout(idle);if(el.hasAttribute('data-held'))show();};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[keys]);
  const center=(i:number)=>{const el=ref.current;if(el)el.scrollTo({left:centers.current[i]-el.clientWidth/2,behavior:'smooth'});};
  return <div className={`dial ${className}`} ref={ref} role="listbox" aria-label={label}>
    {items.map((x,i)=><button key={x.key} role="option" aria-selected={x.key===value} aria-label={x.title} onClick={()=>center(i)}>{x.node}</button>)}
  </div>;
}

// All classes of the group in the phone's calendar. The subscription (calendar/<group>.ics, scripts/after-build.mjs)
// updates itself, and the calendar's lock-screen widget shows the next class; the file keeps the chosen subgroup.
export function CalendarExport({schedule,subgroups,credits,setOpen}:Sheet & {
  schedule:{group:number;label?:string;year:number;lessons:unknown[];term?:{end:string}[]|null};
  subgroups:Record<string,string>; credits:ReturnType<typeof announcedSession>;
}){
  const end=useMemo(()=>new Date((schedule.term?.at(-1)?.end||`${schedule.year}-12-31`)+'T12:00:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'}),[schedule.term,schedule.year]);
  const [done,setDone]=useState(false);
  const feed=`webcal://${location.host}${import.meta.env.BASE_URL}calendar/${schedule.group}.ics`;
  // Android has no webcal handler: Google Calendar adds a subscription by its address.
  const android=/Android/i.test(navigator.userAgent);
  const subscribe=android?`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(feed)}`:feed;
  function download(){
    const url=URL.createObjectURL(new Blob([calendarFile(schedule,subgroups,new Date(),{credits,events:eventsOf(String(schedule.group))})],{type:'text/calendar;charset=utf-8'}));
    const filename=(schedule.label || String(schedule.group)).replace(/[\\/\s]+/g,'-');
    const link=Object.assign(document.createElement('a'),{href:url,download:`vmk-${filename}.ics`});
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);setDone(true);
  }
  const chosen=Object.values(subgroups).filter(Boolean).length;
  return <Dialog open onOpenChange={setOpen}><DialogContent className="changes-dialog"><DialogTitle>В календарь телефона</DialogTitle>
      <DialogDescription>Пары группы {schedule.label || schedule.group} до {end} с аудиториями и преподавателями. Праздничные дни пропущены. Объявления без времени занимают весь день.{credits.length>0 && ' Включены объявленные события сессии.'}</DialogDescription>
      <ul className="calendar-notes">
        <li>Подписка обновляется сама, когда ВМК меняет расписание. {android?'Откроется Google Календарь — нажми «Добавить».':'Виджет «Календарь» на экране блокировки покажет следующую пару.'}</li>
        <li>В подписке все подгруппы. {chosen?'Файл учитывает твою подгруппу, но сам не обновляется.':'Файл — разовая копия, сам не обновляется.'}</li>
      </ul>
      <a className="save-task" href={subscribe} target={android?'_blank':undefined} rel="noreferrer"><CalendarPlus size={16}/> Подписаться</a>
      <button className="calendar-file" onClick={download}>{done?'Скачать файл ещё раз':'Скачать файл .ics'}</button>
    </DialogContent></Dialog>;
}
