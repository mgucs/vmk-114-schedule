import {createContext,useContext,useEffect,useInsertionEffect,useState,type ReactNode,type ComponentProps} from 'react';

type Kit=typeof import('./glass-sliders');
const Context=createContext<Kit|null>(null);
export const useGlassControls=()=>useContext(Context);

export function GlassControlsProvider({children}:{children:ReactNode}){
  const [kit,setKit]=useState<Kit|null>(null);
  // Async CSS stays in the document once loaded. Enable it before glassy-liquid
  // measures, and only while its React controls are actually mounted.
  useInsertionEffect(()=>{
    if(!kit)return;
    const root=document.documentElement;
    root.setAttribute('data-glass-controls','');
    return ()=>root.removeAttribute('data-glass-controls');
  },[kit]);
  useEffect(()=>{
    const root=document.documentElement;
    const plain=matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)');
    let wanted=false;
    const sync=()=>{
      wanted=root.dataset.style==='glass' && !plain.matches;
      if(!wanted){setKit(null);return;}
      import('./glass-sliders').then(m=>{if(wanted)setKit(m);}).catch(()=>setKit(null));
    };
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(root,{attributes:true,attributeFilter:['data-style']});
    plain.addEventListener('change',sync);
    return ()=>{wanted=false;observer.disconnect();plain.removeEventListener('change',sync);};
  },[]);
  return <Context.Provider value={kit}>{children}</Context.Provider>;
}

export function Action(props:ComponentProps<'button'>){
  return <button {...props}/>;
}
