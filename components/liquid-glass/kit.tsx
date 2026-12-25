// The Atom 4.2 uses a live copy of the glyphs inside its refracting lenses.
// No WebGL page capture. https://github.com/zakisheriff/Liquid-Glass
import {memo, startTransition, useLayoutEffect, useRef, type ComponentProps, type ReactNode} from 'react';
import {GlassButton as Button, GlassCard as Card, GlassNav, GlassSegmented,
  GlassSwitch, SPRINGS, createSpring, useRefraction} from '@zakisheriff/liquid-glass';
import {CalendarDotsIcon} from '@phosphor-icons/react/dist/csr/CalendarDots';
import {ClockIcon} from '@phosphor-icons/react/dist/csr/Clock';
import {GraduationCapIcon} from '@phosphor-icons/react/dist/csr/GraduationCap';
import '@zakisheriff/liquid-glass/styles.css';
import './schedule.css';
export {GlassSlider} from '@zakisheriff/liquid-glass';

type Choice<T> = {value:T; label:string};
type TabsProps<T> = {
  'aria-label':string; options:Choice<T>[]; value:T; onValueChange:(value:T)=>void;
  navigation?:boolean; size?:'sm'|'lg'; panelId?:string;
};
const icons = {schedule:ClockIcon,calendar:CalendarDotsIcon,session:GraduationCapIcon};

export function GlassTabs<T extends string>({options,value,onValueChange,navigation,size,panelId,'aria-label':label}:TabsProps<T>) {
  const index=Math.max(0,options.findIndex(o=>o.value===value));
  const select=(i:number)=>{if(options[i] && options[i].value!==value)onValueChange(options[i].value);};
  if(navigation)return <nav className="tabs dock" aria-label={label}>
    <GlassNav aria-label={label} activeIndex={index} onChange={i=>startTransition(()=>select(i))} items={options.map(item=>{
      const Icon=icons[item.value as keyof typeof icons];
      return {label:item.label,icon:<Icon/>,activeIcon:<Icon weight="fill"/>};
    })}/>
  </nav>;
  const control=<GlassSegmented aria-label={label} options={options.map(o=>o.label)} size={size==='sm'?'sm':'md'}
    value={index} onChange={select}/>;
  return panelId?<LinkedTabs id={panelId} count={options.length}>{control}</LinkedTabs>:control;
}

// The kit owns the actual tab buttons. Link the originals to the session pages,
// never the inert copies projected through a lens.
function LinkedTabs({id,count,children}:{id:string;count:number;children:ReactNode}){
  const host=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    host.current?.querySelectorAll(':scope > .lg-track > [role=tab]').forEach((tab,i)=>{
      tab.id=id+'-tab-'+i;
      tab.setAttribute('aria-controls',id+'-panel-'+i);
    });
  },[id,count]);
  return <div ref={host} className="session-controls">{children}</div>;
}

export function GlassButton({className='',children,...props}:ComponentProps<'button'>){
  const icon=className.includes('icon-button') || className==='absence-button' || className==='dismiss-message'
    || (!className && typeof children==='object' && !Array.isArray(children));
  const filled=className==='save-task' || className==='small-primary' || props['aria-pressed']===true;
  // Inside a list, the kit's native touchmove handler would prevent scrolling.
  // Keep the GlassButton markup and material and let scroll cancel the press.
  if(!className.includes('icon-button') && className!=='brand' && className!=='session-books'){
    const variant=filled?'filled':'glass';
    return <button type="button" {...scrollPress} {...props} data-liquid-glass="" data-shimmer=""
      data-icon-only={icon?'':undefined} className={['lg-glass lg-button lg-button--sm','lg-button--'+variant,className].join(' ')}>
      <span className={icon?'lg-button__icon':'lg-button__label'}>{children}</span>
    </button>;
  }
  return <Button {...props} className={className} size={className==='brand'||className.includes('icon-button')?'md':'sm'}
    variant={filled?'filled':'glass'} icon={icon?children:undefined}>{icon?null:children}</Button>;
}

// The Atom press.ts sizing and springs, only while the pointer is down.
// A horizontal or vertical pan cancels via pointercancel without preventDefault.
const active=new WeakMap<HTMLElement,ReturnType<typeof createSpring>>();
function release({currentTarget:el}:React.PointerEvent<HTMLElement>){
  delete el.dataset.pressed;
  const spring=active.get(el);
  spring?.tune(SPRINGS.release);
  spring?.set(1);
}
const scrollPress={
  onPointerDown({currentTarget:el,isPrimary,button}:React.PointerEvent<HTMLElement>){
    if(!isPrimary || button!==0)return;
    const grow=Math.min(.22,Math.max(.07,9/Math.sqrt(el.offsetWidth*el.offsetHeight)));
    const spring=active.get(el)??createSpring(1,SPRINGS.press,scale=>{el.style.scale=scale===1?'':String(scale);});
    active.set(el,spring);
    el.dataset.pressed='';
    spring.tune(SPRINGS.press);
    spring.set(1+grow);
  },
  onPointerUp:release,onPointerCancel:release,onPointerLeave:release
};

// Use the kit's circle and press physics on the numeral, leaving the full
// native date button and the horizontal scroll gesture intact.
export const DayNumber=memo(function DayNumber({children}:{children:ReactNode}){
  const ref=useRef<HTMLElement>(null);
  useRefraction(ref,{kind:'surface',bezel:12});
  return <strong {...scrollPress} ref={ref} data-liquid-glass="" data-shimmer="" data-icon-only=""
    className="lg-glass lg-button lg-button--sm">{children}</strong>;
});

export function GlassCard({className='',...props}:ComponentProps<'div'>) {
  return <Card className={className} padding="var(--panel-padding, 14px)" radius="var(--panel-radius, 26px)"
    role={className.startsWith('lesson ')?'article':undefined} {...props}/>;
}

type CheckProps={label:string; checked:boolean; onChange:(value:boolean)=>void};
export function Switch({label,checked,onChange}:CheckProps){
  return <label className="stats-toggle"><GlassSwitch aria-label={label} checked={checked} onChange={onChange}/>{label}</label>;
}
export const Checkbox=Switch;
