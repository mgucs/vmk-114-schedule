import {createElement} from 'react';
import {springs} from 'glassy-liquid';
import {GlassTab,GlassSegment,GlassSwitch} from 'glassy-liquid/react';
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
  el?.removeAttribute('defer-hydration');
}

export function GlassTabs<T extends string>({options,value,onValueChange,navigation,size,panelId,'aria-label':label}:TabsProps<T>) {
  const select=(key:string)=>{
    const item=options.find(o=>o.value===key);
    // The element compares its live value. A rapid return can precede
    // React committing the intermediate choice.
    if(item)onValueChange(item.value);
  };
  if(navigation)return <nav className="tabs dock glass-controls" aria-label={label}>
    {createElement('vmk-glass-dock',{
      'aria-label':label,role:'tablist',value,'defer-hydration':'',ref:bindSelector,
      onchoice:(event:CustomEvent<string>)=>select(event.detail)
    },options.map(item=>{
      const Icon=icons[item.value as keyof typeof icons];
      return <GlassTab key={item.value} role="tab" value={item.value} aria-label={item.label}>
        <span className="dock-glyph" aria-hidden="true"><Icon/><Icon weight="fill"/></span>
        <span className="dock-label">{item.label}</span>
      </GlassTab>;
    }))}
  </nav>;
  // Rebuild measurements when the choices themselves change (e.g. courses).
  // Changing the active value must keep the same lens and animation alive.
  const control=createElement('vmk-glass-segmented',{
    key:JSON.stringify(options),'aria-label':label,role:'tablist',value,'data-size':size,
    'defer-hydration':'',ref:bindSelector,onchoice:(event:CustomEvent<string>)=>select(event.detail)
  },options.map((item,i)=><GlassSegment key={item.value} role="tab" value={item.value} aria-label={item.label}
    id={panelId?panelId+'-tab-'+i:undefined} aria-controls={panelId?panelId+'-panel-'+i:undefined}>
    <span className="dock-label">{item.label}</span>
  </GlassSegment>));
  return panelId?<div className="session-controls">{control}</div>:control;
}

type CheckProps={label:string; checked:boolean; onChange:(value:boolean)=>void};
export function Switch({label,checked,onChange}:CheckProps){
  return <label className="stats-toggle"><GlassSwitch aria-label={label} checked={checked} onCheckedChange={onChange}/>{label}</label>;
}
export const Checkbox=Switch;
