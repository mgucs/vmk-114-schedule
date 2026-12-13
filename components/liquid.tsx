import {createContext,useContext,useEffect,useState,type ReactNode,type ComponentProps} from 'react';

type Kit=typeof import('./liquid-glass/kit');
const Selected=createContext(false);
export const useLiquidStyle=()=>useContext(Selected);
const Context=createContext<Kit|null>(null);
export const useLiquid=()=>useContext(Context);

export function LiquidProvider({children}:{children:ReactNode}){
  const [selected,setSelected]=useState(()=>document.documentElement.hasAttribute('data-liquid'));
  const [kit,setKit]=useState<Kit|null>(null);
  useEffect(()=>{
    const root=document.documentElement;
    const plain=matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)');
    let wanted=false;
    const sync=()=>{
      setSelected(root.hasAttribute('data-liquid'));
      wanted=root.hasAttribute('data-liquid') && !plain.matches;
      if(!wanted){setKit(null);return;}
      import('./liquid-glass/kit').then(m=>{if(wanted)setKit(m);}).catch(()=>setKit(null));
    };
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(root,{attributes:true,attributeFilter:['data-liquid']});
    plain.addEventListener('change',sync);
    return ()=>{wanted=false;observer.disconnect();plain.removeEventListener('change',sync);};
  },[]);
  return <Selected.Provider value={selected}><Context.Provider value={kit}>{children}</Context.Provider></Selected.Provider>;
}

// Keep native refs, events and layout for compact actions, using the same layer as GlassButton.
export function Action({children,...props}:ComponentProps<'button'>){
  const kit=useLiquid();
  if(kit && (!props.className || /^(brand|text-button|changes-button|dayhead-back|small-primary|term-open|share-group|save-task)$/.test(props.className)))return <kit.GlassButton tint={.28} asChild size="sm"><button {...props}>{children}</button></kit.GlassButton>;
  return <button {...props} data-glass-host={kit?'':undefined}>
    {kit && <kit.GlassLayer tint={.28}/>}{children}
  </button>;
}
