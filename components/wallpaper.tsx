import {memo,useEffect,useRef} from 'react';
import {GlassOptics} from './glass-optics';

// Shared with isolated style previews; local assets also work offline and on Pages.
// The main building at night for dark themes, by day for light ones: CSS picks one, only that one loads.
const photo = (name:string) => `url('${import.meta.env.BASE_URL}brand/${name}')`;
// The photo is sharp everywhere, under the classes too: their cards carry a dense backing of their own. The soft
// (blurred) copy that used to lie under the classes read as a haze over the building and is gone.
export const WALLPAPER = `<div class="glass-campus" style="--photo-night:${photo('msu-night.webp')};--photo-day:${photo('msu-day.webp')};--winter-night:${photo('winter-night.webp')};--winter-sky:${photo('winter-sky.webp')};--winter-alley:${photo('winter-alley.webp')};--winter-clock:${photo('winter-clock.webp')};--winter-lights:${photo('winter-lights.webp')};--winter-haze:${photo('winter-haze.webp')}"></div><div class="glass-dim"></div><div class="glass-atmosphere"></div><div class="glass-horizon"></div>`;

// One object for good: React 19 compares dangerouslySetInnerHTML by the object, and a new {__html} on every render of
// the page rebuilt the photo's layers (and repainted the whole photo) on each turn of the day and each clock tick.
const html = {__html:WALLPAPER};
const snow = {'--snow-far':photo('snow-far.webp'),'--snow-near':photo('snow-near.webp')} as React.CSSProperties;
// On mobile WebKit a foreground animation can also composite the fixed
// full-screen photo, colour filter and three overlays on every frame.
// Paint the same CSS layers once at rest. The live CSS version stays in
// charge during adjustments, rotation, missing images or a failed decode.
function cacheWallpaper(wall:HTMLDivElement){
  const root=document.documentElement;
  const campus=wall.querySelector<HTMLElement>('.glass-campus')!;
  const dim=wall.querySelector<HTMLElement>('.glass-dim')!;
  const atmosphere=wall.querySelector<HTMLElement>('.glass-atmosphere')!;
  const horizon=wall.querySelector<HTMLElement>('.glass-horizon')!;
  const c=document.createElement('canvas');
  c.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  const picture=new Image();
  let timer=0,revision=0;
  async function paint(id:number){
    const width=wall.offsetWidth,height=wall.offsetHeight;
    if(!width || !height || width>=760 || root.dataset.style!=='glass')return;
    const url=getComputedStyle(campus).backgroundImage.match(/^url\(["']?(.+?)["']?\)$/)?.[1];
    if(!url)return;
    if(picture.src!==url)picture.src=url;
    await picture.decode();
    if(id!==revision)return;
    // Keep the new photos sharp on high-density phones without painting
    // beyond the cover crop, the display resolution or four megapixels.
    const detailed=root.dataset.theme==='winter-evening' && root.dataset.glass!=='lite'
      && (root.dataset.winterView==='lights' || root.dataset.winterView==='haze');
    const limit=detailed? Math.min(3,picture.naturalWidth/width,picture.naturalHeight/height,
      Math.sqrt(4_000_000/(width*height))) : 2;
    const ratio=Math.min(limit,window.devicePixelRatio || 1);
    c.width=Math.round(width*ratio);
    c.height=Math.round(height*ratio);
    const ctx=c.getContext('2d',{alpha:false});
    if(!ctx)return;
    if(detailed)ctx.imageSmoothingQuality='high';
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
    const view=getComputedStyle(campus);
    // Mirror the photo box and both cover offsets, including off-centre subjects.
    const left=campus.offsetLeft*w/width,boxWidth=campus.offsetWidth*w/width;
    const cover=Math.max(boxWidth/picture.naturalWidth,h/picture.naturalHeight);
    const iw=picture.naturalWidth*cover,ih=picture.naturalHeight*cover;
    const x=parseFloat(view.backgroundPositionX)/100,y=parseFloat(view.backgroundPositionY)/100;
    const saturation=Number(view.filter.match(/^saturate\((.+)\)$/)?.[1]??1);
    // Safari versions without Canvas filters get the same CSS saturation
    // matrix applied once on the pre-sized image.
    if('filter' in ctx)ctx.filter=view.filter;
    ctx.drawImage(picture,left+(boxWidth-iw)*x,(h-ih)*y,iw,ih);
    if('filter' in ctx)ctx.filter='none';
    if(ctx.filter===undefined && saturation!==1){
      const pixels=ctx.getImageData(0,0,w,h),d=pixels.data;
      for(let i=0;i<d.length;i+=4){
        const grey=(.213*d[i]+.715*d[i+1]+.072*d[i+2])*(1-saturation);
        d[i]=grey+saturation*d[i];d[i+1]=grey+saturation*d[i+1];d[i+2]=grey+saturation*d[i+2];
      }
      ctx.putImageData(pixels,0,0);
    }
    ctx.globalAlpha=1-Number(view.opacity)*(1-Number(getComputedStyle(dim).opacity));
    ctx.fillStyle=sky;
    ctx.fillRect(0,0,w,h);
    const fog=ctx.createLinearGradient(0,0,0,h);
    fog.addColorStop(0,sky);
    fog.addColorStop(.32,style.getPropertyValue('--wp-wash').trim());
    fog.addColorStop(.65,skyClear);
    fog.addColorStop(1,style.getPropertyValue('--wp-foot').trim());
    ctx.globalAlpha=Number(getComputedStyle(atmosphere).opacity);
    ctx.fillStyle=fog;
    ctx.fillRect(0,0,w,h);
    const strength=Number(getComputedStyle(horizon).opacity);
    // The same 100deg linear gradient and the default farthest-corner
    // ellipse at 0% 40% as in glass.css, in the same stacking order.
    const a=10*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),l=(w*dx+h*dy)/2;
    const line=ctx.createLinearGradient(w/2-l*dx,h/2-l*dy,w/2+l*dx,h/2+l*dy);
    line.addColorStop(.2,skyClear);
    line.addColorStop(1,sky);
    ctx.globalAlpha=.45*strength;
    ctx.fillStyle=line;
    ctx.fillRect(0,0,w,h);
    ctx.scale(w,.6*h);
    const glow=ctx.createRadialGradient(0,2/3,0,0,2/3,.6*Math.SQRT2);
    glow.addColorStop(0,light);
    glow.addColorStop(1,lightClear);
    ctx.globalAlpha=.1*strength;
    ctx.fillStyle=glow;
    ctx.fillRect(0,0,1,5/3);
    wall.append(c);
    wall.setAttribute('data-baked','');
  }
  function reset(){
    revision++;
    clearTimeout(timer);
    c.remove();
    wall.removeAttribute('data-baked');
  }
  function invalidate(){
    reset();
    if(root.dataset.style==='glass')timer=window.setTimeout(()=>paint(revision).catch(()=>{}),220);
    else c.width=c.height=0;
  }
  const size=new ResizeObserver(invalidate);
  size.observe(wall);
  const theme=new MutationObserver(invalidate);
  theme.observe(root,{attributes:true,attributeFilter:['data-style','data-scheme','data-theme','data-glass','data-winter-view']});
  theme.observe(wall,{attributes:true,attributeFilter:['style']});
  return ()=>{reset();size.disconnect();theme.disconnect();};
}
export const Wallpaper = memo(function Wallpaper() {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>cacheWallpaper(ref.current!),[]);
  return <>
    <div ref={ref} className="wallpaper" style={snow} aria-hidden="true" dangerouslySetInnerHTML={html}/>
    <GlassOptics/>
  </>;
});
