import {createElement,startTransition,useOptimistic} from 'react';
import {springs} from 'glassy-liquid';
import {GlassTab,GlassSegmented,GlassSegment,GlassSwitch} from 'glassy-liquid/react';
import {CalendarDotsIcon} from '@phosphor-icons/react/dist/csr/CalendarDots';
import {ClockIcon} from '@phosphor-icons/react/dist/csr/Clock';
import {GraduationCapIcon} from '@phosphor-icons/react/dist/csr/GraduationCap';
import './glass-dock';
import './glass-sliders.css';
export {GlassSlider} from 'glassy-liquid/react';

// Slightly damp the shared glass controls on release. Keep their finger
// tracking and input latency independent of the settling motion.
Object.assign(springs.snap,{bounce:0.18});
Object.assign(springs.release,{bounce:0.27});

type Choice<T> = {value:T; label:string};
type TabsProps<T> = {
  'aria-label':string; options:Choice<T>[]; value:T; onValueChange:(value:T)=>void;
  navigation?:boolean; size?:'sm'|'lg'; panelId?:string;
};
const icons = {schedule:ClockIcon,calendar:CalendarDotsIcon,session:GraduationCapIcon};

// Keep a drag inside the selector when Chromium starts a horizontal pan
// on a slotted label. Scope the non-passive listener to the control itself.
function hold(e:TouchEvent){
  if(e.cancelable && e.touches.length===1)e.preventDefault();
}
function bindSelector(el:HTMLElement|null){
  el?.addEventListener('touchstart',hold,{passive:false});
}

// Release once the kit has applied the slotted tabs' values.
function bindDock(el:HTMLElement|null){
  bindSelector(el);
  el?.removeAttribute('defer-hydration');
}

export function GlassTabs<T extends string>({options,value,onValueChange,navigation,size,panelId,'aria-label':label}:TabsProps<T>) {
  // A slow section may finish rendering after a newer tap. Keep the
  // web component on the latest gesture throughout the transition.
  const [picked,pick]=useOptimistic(value);
  function openSection(key:string){
    const item=options.find(o=>o.value===key);
    if(item)startTransition(()=>{pick(item.value);onValueChange(item.value);});
  }
  const select=(key:string)=>{
    const item=options.find(o=>o.value===key);
    if(item && item.value!==value)onValueChange(item.value);
  };
  if(navigation)return <nav className="tabs dock glass-controls" aria-label={label}>
    {createElement('vmk-glass-dock',{
      'aria-label':label,role:'tablist',value:picked,'defer-hydration':'',ref:bindDock,
      onchoice:(event:CustomEvent<string>)=>openSection(event.detail)
    },options.map(item=>{
      const Icon=icons[item.value as keyof typeof icons];
      return <GlassTab key={item.value} role="tab" value={item.value} aria-label={item.label}>
        <span className="dock-glyph" aria-hidden="true"><Icon/><Icon weight="fill"/></span>
        <span className="dock-label">{item.label}</span>
      </GlassTab>;
    }))}
  </nav>;
  const control=<GlassSegmented defer-hydration="" ref={bindSelector} aria-label={label} data-size={size} value={value} onValueChange={select}>
    {options.map((item,i)=><GlassSegment key={item.value} value={item.value} onClick={e=>{if(e.detail===0)select(item.value);}}
      id={panelId?panelId+'-tab-'+i:undefined} aria-controls={panelId?panelId+'-panel-'+i:undefined}>{item.label}</GlassSegment>)}
  </GlassSegmented>;
  return panelId?<div className="session-controls">{control}</div>:control;
}

type CheckProps={label:string; checked:boolean; onChange:(value:boolean)=>void};
export function Switch({label,checked,onChange}:CheckProps){
  return <label className="stats-toggle"><GlassSwitch aria-label={label} checked={checked} onCheckedChange={onChange}/>{label}</label>;
}
export const Checkbox=Switch;
