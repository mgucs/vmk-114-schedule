import {memo,useEffect,useRef} from 'react';
import {GlassOptics} from './glass-optics';

// Shared with isolated style previews; local assets also work offline and on Pages.
// The main building at night for dark themes, by day for light ones: CSS picks one, only that one loads.
const photo = (name:string) => `url('${import.meta.env.BASE_URL}brand/${name}')`;
// The photo is sharp everywhere, under the classes too: their cards carry a dense backing of their own. The soft
// (blurred) copy that used to lie under the classes read as a haze over the building and is gone.
export const WALLPAPER = `<div class="glass-campus" style="--photo-night:${photo('msu-night.webp')};--photo-day:${photo('msu-day.webp')}"></div><div class="glass-dim"></div><div class="glass-atmosphere"></div><div class="glass-horizon"></div>`;

// One object for good: React 19 compares dangerouslySetInnerHTML by the object, and a new {__html} on every render of
// the page rebuilt the photo's layers (and repainted the whole photo) on each turn of the day and each clock tick.
const html = {__html:WALLPAPER};
// WebKit can repaint both full-screen gradients while a small foreground
// control moves. Cache just the existing .glass-horizon paint for phones.
// The photo, its filter and the user-adjustable shade stay on their CSS layers.
function cacheHorizon(wall:HTMLDivElement){
  const horizon=wall.querySelector<HTMLElement>('.glass-horizon')!;
  const root=document.documentElement;
  let timer=0;
  function paint(){
    const width=wall.offsetWidth,height=wall.offsetHeight;
    if(!width || !height || width>=760 || root.dataset.style!=='glass')return;
    const c=document.createElement('canvas');
    c.width=192;
    c.height=Math.round(height/width*c.width);
    const ctx=c.getContext('2d');
    if(!ctx)return;
    const style=getComputedStyle(wall);
    const sky=style.backgroundColor,light=style.getPropertyValue('--lecture').trim();
    if(!CSS.supports('color',light))return;
    // CSS gradients interpolate premultiplied colours. Canvas needs
    // the same RGB at the transparent stop to avoid a dark fringe.
    const clear=(color:string)=>{
      ctx.fillStyle=color;
      ctx.fillRect(0,0,1,1);
      const [r,g,b]=ctx.getImageData(0,0,1,1).data;
      ctx.clearRect(0,0,1,1);
      return 'rgba('+r+','+g+','+b+',0)';
    };
    const skyClear=clear(sky),lightClear=clear(light);
    const w=c.width,h=c.height;
    // The same 100deg linear gradient and the default farthest-corner
    // ellipse at 0% 40% as in glass.css, in the same stacking order.
    const a=10*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),l=(w*dx+h*dy)/2;
    const line=ctx.createLinearGradient(w/2-l*dx,h/2-l*dy,w/2+l*dx,h/2+l*dy);
    line.addColorStop(.2,skyClear);
    line.addColorStop(1,sky);
    ctx.globalAlpha=.45;
    ctx.fillStyle=line;
    ctx.fillRect(0,0,w,h);
    ctx.scale(w,.6*h);
    const glow=ctx.createRadialGradient(0,2/3,0,0,2/3,.6*Math.SQRT2);
    glow.addColorStop(0,light);
    glow.addColorStop(1,lightClear);
    ctx.globalAlpha=.1;
    ctx.fillStyle=glow;
    ctx.fillRect(0,0,1,5/3);
    horizon.style.backgroundImage='url('+c.toDataURL()+')';
    horizon.style.backgroundSize='100% 100%';
  }
  function invalidate(){
    clearTimeout(timer);
    horizon.style.removeProperty('background-image');
    horizon.style.removeProperty('background-size');
    if(root.dataset.style==='glass')timer=window.setTimeout(paint,150);
  }
  const size=new ResizeObserver(invalidate);
  size.observe(wall);
  const theme=new MutationObserver(invalidate);
  theme.observe(root,{attributes:true,attributeFilter:['data-style','data-scheme','data-theme']});
  return ()=>{clearTimeout(timer);size.disconnect();theme.disconnect();};
}
export const Wallpaper = memo(function Wallpaper() {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>cacheHorizon(ref.current!),[]);
  return <>
    <div ref={ref} className="wallpaper" aria-hidden="true" dangerouslySetInnerHTML={html}/>
    <GlassOptics/>
  </>;
});
