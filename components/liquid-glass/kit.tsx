/// <reference path="./droplet.d.ts" />
// React bindings for GlassKit's documented markup, loaded only by LiquidProvider.
// https://github.com/JUNGHERZ/GlassKit • https://github.com/zakisheriff/Liquid-Glass
// Both MIT, see public/liquid-kit-LICENSE.txt.
import {useId, useRef, useState, type ComponentProps, type ReactNode} from 'react';
import {Check, ChevronDown} from 'lucide-react';
// Zaki Sheriff, Liquid-Glass @ 4ff7143d25643a6e15e51a9f350ec748983a617e, src/engine.
import {usePress} from './press/press';
import {attachDroplet} from '@jungherz-de/glasskit/glasskit-droplet.js';
import '@jungherz-de/glasskit/glasskit.css';
import './schedule.css';

type Choice<T> = {value:T; label:string; icon?:ReactNode};
type TabsProps<T> = {
  'aria-label':string; options:Choice<T>[]; value:T; onValueChange:(value:T)=>void;
  navigation?:boolean; size?:'sm'|'lg'; panelId?:string;
};

// React 19 cleans up this callback ref when the row leaves, including a style change.
function mountDroplet(row:HTMLDivElement|null) {
  if(!row)return;
  const drop=attachDroplet(row);
  return ()=>drop.destroy();
}

export function GlassTabs<T extends string>({options,value,onValueChange,navigation,size,panelId,'aria-label':label}:TabsProps<T>) {
  const block=navigation?'glass-tab-bar':'glass-segmented';
  const variant=navigation?'--floating':size==='sm'?'--sm':'--full';
  const row=<div ref={mountDroplet} role="radiogroup" aria-label={label}
    className={block+' '+block+variant+' '+block+'--droplet'}>
    {options.map((option,i)=>{
      const active=option.value===value;
      return <button type="button" key={option.value} role="radio" aria-checked={active}
        id={panelId && panelId+'-tab-'+i} aria-controls={panelId && panelId+'-panel-'+i}
        className={block+'__item'+(active?' is-active':'')} tabIndex={active?0:-1}
        onClick={()=>{if(!active)onValueChange(option.value);}}
        onKeyDown={event=>{
          if(event.altKey || event.ctrlKey || event.metaKey)return;
          const n=options.length;
          const next=({ArrowLeft:(i+n-1)%n, ArrowRight:(i+1)%n, ArrowUp:(i+n-1)%n, ArrowDown:(i+1)%n,
            Home:0,End:n-1} as Record<string,number>)[event.key];
          if(next===undefined)return;
          event.preventDefault();
          event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus({preventScroll:true});
          onValueChange(options[next].value);
        }}>
        {navigation?<><span className="glass-tab-bar__icon">{option.icon}</span>
          <span className="glass-tab-bar__label">{option.label}</span></>:option.label}
      </button>;
    })}
  </div>;
  return navigation?<nav className="tabs dock" aria-label={label}>{row}</nav>:row;
}

type ButtonProps=ComponentProps<'button'>;
// Keep the press hook off scrollable lists. It intentionally holds a touch while stretching.
function PressButton(props:ButtonProps){
  const button=useRef<HTMLButtonElement>(null);
  usePress(button,{grow:.08,lean:3,stretch:.06});
  return <button {...props} ref={button}/>;
}

export function GlassButton({className='',...props}:ButtonProps){
  const icon=className.includes('icon-button') || className==='absence-button' || className==='dismiss-message';
  const filled=className==='save-task' || className==='small-primary' || props['aria-pressed']===true;
  const Button=className==='brand' || className.includes('icon-button') ? PressButton : 'button';
  return <Button {...props} className={[className,'glass-btn glass-btn--sm',
    filled?'glass-btn--primary':'glass-btn--tertiary',icon?'glass-btn--icon':'glass-btn--auto'].join(' ')}/>;
}

export function GlassCard({className='',...props}:ComponentProps<'div'>) {
  const Container=className.startsWith('lesson ')?'article':'div';
  return <Container className={className+' glass-card glass-card--glow'} {...props}/>;
}

type CheckProps={label:string; checked:boolean; onChange:(value:boolean)=>void};
export function Switch({label,checked,onChange}:CheckProps){
  return <label className="glass-toggle">
    <input type="checkbox" className="glass-toggle__input" role="switch" checked={checked} onChange={e=>onChange(e.target.checked)}/>
    <span className="glass-toggle__track"><span className="glass-toggle__thumb"/></span>
    <span className="glass-toggle__label">{label}</span>
  </label>;
}
export function Checkbox({label,checked,onChange}:CheckProps){
  return <label className="glass-checkbox">
    <input className="glass-checkbox__input" type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/>
    <span className="glass-checkbox__box"><Check aria-hidden="true"/></span>
    <span className="glass-checkbox__label">{label}</span>
  </label>;
}

export function QuestionGroup({title,children}:{title:string;children:ReactNode}){
  const [open,setOpen]=useState(false);
  const id=useId();
  return <div className={'glass-accordion__item'+(open?' is-open':'')}>
    <button className="glass-accordion__trigger" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
      <span>{title}</span><span className="glass-accordion__trigger-icon"><ChevronDown aria-hidden="true"/></span>
    </button>
    <div className="glass-accordion__content" id={id} inert={!open}>
      <div><div className="glass-accordion__body">{children}</div></div>
    </div>
  </div>;
}
