import {Action} from '@/components/glass-controls';
import type {announcedSession} from '../lib/announced-credits.mjs';
import {lazy,useEffect,useState} from 'react';
import {Palette} from 'lucide-react';
import {readStorage,readTheme,storageKeys,writeStorage} from '../lib/storage.mjs';
import {THEMES,STYLES} from '../lib/appearance';
import {Deferred} from './deferred';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './ui/dialog';

const ThemeSettings=lazy(()=>import('./personal').then(m=>({default:m.ThemeSettings})));
const CalendarExport=lazy(()=>import('./personal').then(m=>({default:m.CalendarExport})));
const loadStyle=()=>document.documentElement.dataset.style || 'glass';
function applyStyle(style:string){
  document.documentElement.dataset.style=style;
}
function applyTheme(choice:string,style=loadStyle()){
  const name=choice==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'midnight':'snow'):choice;
  const theme=THEMES.find(t=>t[0]===name)||THEMES.find(t=>t[0]==='paper')!;
  document.documentElement.dataset.themeChoice=choice;
  document.documentElement.dataset.theme=theme[0];
  document.documentElement.dataset.scheme=theme[2];
  applyStyle(style);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme[3][0]);
}
function useStyleChoice() {
  const [style,setStyle]=useState(loadStyle);
  function pickStyle(name:string){
    if(!STYLES.some(s=>s[0]===name))return;
    setStyle(name);writeStorage(storageKeys.style,name);
    applyStyle(name);
  }
  return [style,pickStyle] as const;
}
export function ThemeButton() {
  // Use the pre-paint choice even when localStorage can be read but not written.
  const [choice,setChoice]=useState(()=>document.documentElement.dataset.themeChoice || readTheme() || 'winter-evening');
  const [style,pickStyle]=useStyleChoice();
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    // Legacy Liquid Glass resolves to glass in index.html.
    if(readStorage(storageKeys.style)==='liquid')writeStorage(storageKeys.style,'glass');
    applyTheme(choice,style);
    if(choice!=='auto')return;
    const media=matchMedia('(prefers-color-scheme: dark)'),follow=()=>applyTheme('auto',style);
    media.addEventListener('change',follow);return()=>media.removeEventListener('change',follow);
  },[choice,style]);
  function pick(name:string){setChoice(name);writeStorage(storageKeys.theme,name);}
  return <>
    <Action className="icon-button" aria-label="Оформление" title="Оформление" onClick={()=>setOpen(true)}><Palette size={18}/></Action>
    {open && <Deferred onClose={()=>setOpen(false)}><ThemeSettings setOpen={setOpen} choice={choice} pick={pick} style={style} pickStyle={pickStyle}/></Deferred>}
  </>;
}

// The app icon: the phone takes it when the site is added to the home screen, from the links index.html points at
// the chosen icon (manifest-<icon>.webmanifest for Android, apple-touch-icon-<icon>.png for iPhone). It is chosen
// rarely, so it lives in «Ещё» (a row with the current icon) and not in «Оформление».
const ICONS=[['night','Ночь','МГУ ночью'],['day','День','МГУ днём'],['sunset','Закат','МГУ на закате'],['emblem','Эмблема','Эмблема МГУ'],['vmk','ВМК','Знак ВМК']] as const;
const iconSrc=(key:string)=>`${import.meta.env.BASE_URL}icons/icon-${key}-192.png`;
export function useIconPicker(){
  const [open,setOpen]=useState(false),[changed,setChanged]=useState(false);
  const [icon,setIcon]=useState(()=>{const k=readStorage(storageKeys.icon);return ICONS.some(i=>i[0]===k)?k!:'night';});
  function choose(key:string){
    setIcon(key);setChanged(true);writeStorage(storageKeys.icon,key);
    const base=import.meta.env.BASE_URL;
    document.querySelector('link[rel=manifest]')?.setAttribute('href',`${base}manifest-${key}.webmanifest`);
    document.querySelector('link[rel=apple-touch-icon]')?.setAttribute('href',`${base}icons/apple-touch-icon-${key}.png`);
  }
  return {button:<button className="more-with-thumb" onClick={()=>{setChanged(false);setOpen(true);}}>Иконка приложения<img className="more-thumb" src={iconSrc(icon)} alt="" width={28} height={28} decoding="async"/></button>,
    dialog:<Dialog open={open} onOpenChange={setOpen}><DialogContent className="changes-dialog icon-sheet">
      <DialogTitle>Иконка приложения</DialogTitle>
      <DialogDescription>{changed?'Готово. Чтобы иконка сменилась, добавь сайт на экран «Домой» заново.':'Для сайта на экране «Домой».'}</DialogDescription>
      <div className="icon-row" role="radiogroup" aria-label="Иконка приложения">{ICONS.map(([key,short,label])=><button key={key} role="radio" aria-checked={icon===key} aria-label={label} onClick={()=>choose(key)}>
        <img src={iconSrc(key)} alt="" width={60} height={60} loading="lazy" decoding="async"/><span>{short}</span></button>)}</div>
    </DialogContent></Dialog>};
}

export function useCalendarExport(schedule:{group:number;year:number;lessons:unknown[];term?:{end:string}[]|null},subgroups:Record<string,string>,credits:ReturnType<typeof announcedSession>){
  const [open,setOpen]=useState(false);
  return {button:<button onClick={()=>setOpen(true)}>В календарь</button>,
    dialog:open && <Deferred onClose={()=>setOpen(false)}><CalendarExport credits={credits} schedule={schedule} subgroups={subgroups} setOpen={setOpen}/></Deferred>};
}
