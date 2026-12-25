import {createContext,useContext,useEffect,useInsertionEffect,useState,type ReactNode,type ComponentProps} from 'react';

type Kit=typeof import('./liquid-glass/kit');
const Selected=createContext(false);
export const useLiquidStyle=()=>useContext(Selected);
const Context=createContext<Kit|null>(null);
export const useLiquid=()=>useContext(Context);

export function LiquidProvider({children}:{children:ReactNode}){
  const [selected,setSelected]=useState(()=>document.documentElement.hasAttribute('data-liquid'));
  const [kit,setKit]=useState<Kit|null>(null);
  // Async CSS stays in the document once loaded. Enable it before Droplet
  // measures, and only while its React controls are actually mounted.
  useInsertionEffect(()=>{
    if(!kit)return;
    const root=document.documentElement;
    root.setAttribute('data-liquid-kit','');
    return ()=>root.removeAttribute('data-liquid-kit');
  },[kit]);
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

export function Action(props:ComponentProps<'button'>){
  const kit=useLiquid();
  return kit ? <kit.GlassButton {...props}/> : <button {...props}/>;
}
