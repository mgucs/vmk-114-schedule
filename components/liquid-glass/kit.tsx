// Only navigation and controls use the glassy-liquid renderer.
// Konsta's iOS ListItem owns the media, title, action and detail slots.
import {startTransition, type MouseEventHandler, type ReactNode} from 'react';
import {GlassTabBar,GlassTab,GlassSegmented,GlassSegment,GlassSwitch} from 'glassy-liquid/react';
import {ListItem} from 'konsta/react';
import {CalendarDotsIcon} from '@phosphor-icons/react/dist/csr/CalendarDots';
import {ClockIcon} from '@phosphor-icons/react/dist/csr/Clock';
import {GraduationCapIcon} from '@phosphor-icons/react/dist/csr/GraduationCap';
import './schedule.css';
export {UserMinusIcon as AbsenceIcon} from '@phosphor-icons/react/dist/csr/UserMinus';
export {GlassSlider} from 'glassy-liquid/react';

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

export function GlassTabs<T extends string>({options,value,onValueChange,navigation,size,panelId,'aria-label':label}:TabsProps<T>) {
  const select=(key:string)=>{
    const item=options.find(o=>o.value===key);
    if(item && item.value!==value)onValueChange(item.value);
  };
  // Bind attributes before the custom elements measure (the React adapter
  // releases defer-hydration in its layout effect). Use VMK's CSS dock shadow
  // so startup never rasterizes the kit's large nine-slice shadow.
  if(navigation)return <nav className="tabs dock" aria-label={label}>
    <GlassTabBar defer-hydration="" shadow="var(--g-drop)" ref={bindSelector} aria-label={label} material="regular" value={value}
      onValueChange={key=>startTransition(()=>select(key))}>
      {options.map(item=>{
        const Icon=icons[item.value as keyof typeof icons];
        return <GlassTab key={item.value} value={item.value} aria-label={item.label}
          onClick={e=>{if(e.detail===0)select(item.value);}}>
          <Icon aria-hidden weight={item.value===value?'fill':'regular'}/>{item.label}
        </GlassTab>;
      })}
    </GlassTabBar>
  </nav>;
  const control=<GlassSegmented defer-hydration="" ref={bindSelector} aria-label={label} data-size={size} value={value} onValueChange={select}>
    {options.map((item,i)=><GlassSegment key={item.value} value={item.value} onClick={e=>{if(e.detail===0)select(item.value);}}
      id={panelId?panelId+'-tab-'+i:undefined} aria-controls={panelId?panelId+'-panel-'+i:undefined}>{item.label}</GlassSegment>)}
  </GlassSegmented>;
  return panelId?<div className="session-controls">{control}</div>:control;
}

type RowProps={
  className:string; title:string; kind?:string; start?:string; end?:string;
  status?:ReactNode; actions?:ReactNode; children?:ReactNode; onClick?:MouseEventHandler<HTMLElement>;
};

export function ScheduleRow({className,title,kind,start,end,status,actions,children,onClick}:RowProps) {
  return <ListItem component="article" className={className} dividers={false} onClick={onClick}
    contentClassName="schedule-row" mediaClassName="schedule-time" innerClassName="schedule-info"
    titleWrapClassName="schedule-title" strongTitle
    media={start?<><time>{start}</time>{end && <time>{end}</time>}</>:<CalendarDotsIcon size={22} aria-hidden/>}
    header={(kind||status||actions)?<div className="schedule-meta">{kind && <span>{kind}</span>}{status}{actions}</div>:null}
    title={<h3>{title}</h3>} innerChildren={children}/>;
}

type CheckProps={label:string; checked:boolean; onChange:(value:boolean)=>void};
export function Switch({label,checked,onChange}:CheckProps){
  return <label className="stats-toggle"><GlassSwitch aria-label={label} checked={checked} onCheckedChange={onChange}/>{label}</label>;
}
export const Checkbox=Switch;
