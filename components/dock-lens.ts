import {tabProgram} from '@/vendor/tabbar-lens';

// paintOptions from bilalgursen/liquid-glass, glass-lens.tsx (2107a389).
// MIT, public/liquid-glass-LICENSE.txt. Pack both ink layers together.
// Our Phosphor icons are single paths, so no SVG downloads or decoding.
function raster(bar:HTMLElement,renderer:NonNullable<ReturnType<typeof tabProgram>>){
  const range=document.createRange();
  const rect=bar.getBoundingClientRect();
  const width=bar.offsetWidth,height=bar.offsetHeight;
  const tabs=Array.from(bar.querySelectorAll('glass-tab'));
  if(!rect.width || !rect.height || !width || !height || tabs.length!==3)return;
  // A font can finish loading while the whole bar is flexing. Keep the
  // atlas in untransformed CSS pixels, even if the screen rect is scaled.
  const ux=width/rect.width,uy=height/rect.height;
  // Match GlassTabBar's 2x cap. A 3x screen otherwise shades 2.25 times
  // as many pixels on every pointer movement for this small moving layer.
  const dpr=2;
  const source=document.createElement('canvas');
  source.width=Math.round(width*dpr);
  source.height=Math.round(height*dpr)*2;
  const ctx=source.getContext('2d');
  if(!ctx)return;
  const style=getComputedStyle(bar);
  const colors=[style.color,style.getPropertyValue('--glass-tab-selected').trim()];
  const centers:number[]=[];
  for(const tab of tabs){
    const icons=tab.querySelectorAll<SVGSVGElement>('.dock-glyph svg');
    const label=tab.querySelector<HTMLElement>('.dock-label');
    if(icons.length!==2 || !label)return;
    range.selectNodeContents(label);
    const icon=icons[0].getBoundingClientRect(),box=range.getBoundingClientRect();
    const cx=icon.left+icon.width/2-rect.left;
    centers.push(cx*ux);
    const font=getComputedStyle(label);
    for(const [row,svg] of icons.entries()){
      const path=svg.querySelector('path')?.getAttribute('d');
      if(!path)return;
      ctx.setTransform(dpr,0,0,dpr,0,row*source.height/2);
      ctx.fillStyle=colors[row];
      ctx.font=font.fontStyle+' '+font.fontWeight+' '+font.fontSize+' '+font.fontFamily;
      ctx.letterSpacing=font.letterSpacing==='normal'?'0px':font.letterSpacing;
      ctx.textAlign='left';
      ctx.textBaseline='alphabetic';
      const text=label.textContent??'';
      const mt=ctx.measureText(text);
      const ascent=mt.fontBoundingBoxAscent,descent=mt.fontBoundingBoxDescent;
      const base=Number.isFinite(ascent+descent)?(box.height*uy+ascent-descent)/2:box.height*uy*.8;
      ctx.fillText(text,(box.left-rect.left)*ux,(box.top-rect.top)*uy+base);
      ctx.translate((icon.left-rect.left)*ux,(icon.top-rect.top)*uy);
      ctx.scale(icon.width*ux/svg.viewBox.baseVal.width,icon.height*uy/svg.viewBox.baseVal.height);
      ctx.fill(new Path2D(path));
    }
  }
  return renderer.upload(source,width,height,centers);
}

export function dockLens(shadow:ShadowRoot){
  const bar=shadow.host as HTMLElement;
  // The host's light/standard modes disable live backdrop filters. That
  // rule cannot cross the kit's shadow boundary. Preserve its regular fill.
  const css=document.createElement('style');
  const blur='var(--dock-blur,blur(20px) saturate(1.75))';
  css.textContent=':host>gl-fx>.b{backdrop-filter:'+blur+'!important;-webkit-backdrop-filter:'+blur+'!important}';
  shadow.append(css);
  const pill=shadow.querySelector<HTMLElement>('[part=indicator]')!;
  let pillWidth=0,pillHeight=0;
  const strip=document.createElement('span');
  strip.style.cssText='display:flex;position:absolute;inset:0;padding:inherit;z-index:1;will-change:opacity';
  const slot=shadow.querySelector('slot')!;
  slot.replaceWith(strip);
  strip.append(slot);

  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;opacity:0;will-change:opacity';
  let renderer:ReturnType<typeof tabProgram>,ready=false;
  // Keep the WebGL layer attached across gestures. Creating a new
  // compositing layer on press and retiring it on release hit both edges
  // of the gesture, even when the program and texture were already warm.
  let showing=false;
  function showCanvas(on:boolean){
    if(showing===on)return;
    showing=on;
    canvas.style.opacity=on?'1':'0';
    strip.style.opacity=on?'0':'';
  }
  function refresh(){
    showCanvas(false);
    ready=false;
    try{
      renderer??=tabProgram(canvas);
      ready=!!renderer && !!raster(bar,renderer);
      // Compile the actual draw path before the first press.
      if(ready){
        if(!canvas.parentNode)shadow.append(canvas);
        renderer!.render(0,0,1,1,1,1,0,0);
      }
    }catch{
      // The kit's native magnification remains available without WebGL.
      renderer?.destroy();
      renderer=undefined;
    }
  }
  if(document.fonts.status==='loading')document.fonts.addEventListener('loadingdone',refresh,{once:true});
  const resize=new ResizeObserver(refresh);
  resize.observe(bar);
  const theme=new MutationObserver(refresh);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-scheme']});
  function lost(e:Event){
    e.preventDefault();
    showCanvas(false);
    ready=false;
    renderer=undefined;
  }
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',refresh);
  return {
    // The resting inset is 4px all the way around, with circular ends.
    // The lens grows another 8px per edge, as in GlassTabBar.
    fit(w:number,h:number){
      pillWidth=w;
      pillHeight=h;
      pill.style.width=w+'px';
      pill.style.height=h+'px';
      pill.style.borderRadius=h/2+'px';
    },
    place(x:number,y:number,w:number,h:number,lift:number){
      if(lift>=1 || !pillWidth || !pillHeight)return;
      const move='translate3d('+(x-pillWidth/2)+'px,'+(y-pillHeight/2)+'px,0)';
      pill.style.transform=w===pillWidth && h===pillHeight ? move : move+' scale('+w/pillWidth+','+h/pillHeight+')';
    },
    draw(x:number,y:number,w:number,h:number,sx:number,sy:number,lift:number,size:number){
      if(!renderer || !ready)return false;
      if(lift<.015){showCanvas(false);return true;}
      if(!renderer.render(x,y,w,h,sx,sy,lift,size)){showCanvas(false);return false;}
      showCanvas(true);
      return true;
    },
    destroy(){
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',refresh);
      css.remove();
      document.fonts.removeEventListener('loadingdone',refresh);
      theme.disconnect();
      resize.disconnect();
      showCanvas(false);
      canvas.remove();
      renderer?.destroy();
      strip.replaceWith(slot);
    }
  };
}
