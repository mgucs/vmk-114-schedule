import {tabProgram} from '@/vendor/tabbar-lens';

// paintOptions from bilalgursen/liquid-glass, glass-lens.tsx (2107a389).
// MIT, public/liquid-glass-LICENSE.txt. Pack both ink layers together.
// Our Phosphor icons are single paths, so no SVG downloads or decoding.
function raster(bar:HTMLElement,compact:boolean){
  const range=document.createRange();
  const rect=bar.getBoundingClientRect();
  const width=bar.offsetWidth,height=bar.offsetHeight;
  const tabs=Array.from(bar.querySelectorAll(compact?'glass-segment':'glass-tab'));
  if(!rect.width || !rect.height || !width || !height || tabs.length<2)return;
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
  const selected=compact?'--glass-segmented-selected':'--glass-tab-selected';
  const colors=[style.color,style.getPropertyValue(selected).trim()||style.color];
  const centers:number[]=[];
  for(const tab of tabs){
    const icons=tab.querySelectorAll<SVGSVGElement>('.dock-glyph svg');
    const label=tab.querySelector<HTMLElement>('.dock-label');
    if(!label || (!compact && icons.length!==2))return;
    range.selectNodeContents(label);
    const item=tab.getBoundingClientRect(),box=range.getBoundingClientRect();
    const cx=item.left+item.width/2-rect.left;
    centers.push(cx*ux);
    const font=getComputedStyle(label);
    for(const [row,color] of colors.entries()){
      ctx.setTransform(dpr,0,0,dpr,0,row*source.height/2);
      ctx.fillStyle=color;
      ctx.font=font.fontStyle+' '+font.fontWeight+' '+font.fontSize+' '+font.fontFamily;
      ctx.letterSpacing=font.letterSpacing==='normal'?'0px':font.letterSpacing;
      ctx.textAlign='left';
      ctx.textBaseline='alphabetic';
      const text=label.textContent??'';
      const mt=ctx.measureText(text);
      const ascent=mt.fontBoundingBoxAscent,descent=mt.fontBoundingBoxDescent;
      const base=Number.isFinite(ascent+descent)?(box.height*uy+ascent-descent)/2:box.height*uy*.8;
      ctx.fillText(text,(box.left-rect.left)*ux,(box.top-rect.top)*uy+base);
      if(compact)continue;
      const svg=icons[row],icon=svg.getBoundingClientRect();
      const path=svg.querySelector('path')?.getAttribute('d');
      if(!path)return;
      ctx.translate((icon.left-rect.left)*ux,(icon.top-rect.top)*uy);
      ctx.scale(icon.width*ux/svg.viewBox.baseVal.width,icon.height*uy/svg.viewBox.baseVal.height);
      ctx.fill(new Path2D(path));
    }
  }
  return {source,width,height,centers};
}

// The dock keeps its own layer. Text selectors share a warm WebGL program
// instead of reserving a context for every dialog or hidden calendar panel.
// A second simultaneous gesture can borrow a separate layer until it rests.
type Ink=NonNullable<ReturnType<typeof raster>>;
function makeLayer(){
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;opacity:0;will-change:opacity';
  let renderer:ReturnType<typeof tabProgram>,texture:Ink|undefined;
  let unavailable=false;
  function restored(){unavailable=false;}
  function lost(e:Event){
    e.preventDefault();
    unavailable=true;
    texture=renderer=undefined;
  }
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restored);
  return {
    canvas,
    prepare(ink:Ink){
      if(unavailable)return false;
      try{
        renderer??=tabProgram(canvas);
        if(!renderer){unavailable=true;return false;}
        if(texture!==ink){
          const {source,width,height,centers}=ink;
          if(!renderer.upload(source,width,height,centers))return false;
          texture=ink;
        }
        return true;
      }catch{
        unavailable=true;
        renderer?.destroy();
        texture=renderer=undefined;
        return false;
      }
    },
    draw(...args:Parameters<NonNullable<typeof renderer>['render']>){
      return renderer?.render(...args);
    },
    destroy(){
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',restored);
      canvas.remove();
      renderer?.destroy();
    }
  };
}
let spare:ReturnType<typeof makeLayer>|undefined;
let selectors=0,borrowed=0;

export function dockLens(shadow:ShadowRoot,compact:boolean){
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

  let ink:Ink|undefined;
  let layer:ReturnType<typeof makeLayer>|undefined;
  if(compact)selectors++;
  function hide(){
    strip.style.opacity='';
    if(!layer)return;
    layer.canvas.style.opacity='0';
    if(compact){
      borrowed--;
      // Keep the most recent layer in place for repeated taps. Only move
      // it when another selector actually borrows it.
      spare?.destroy();
      spare=layer;
      layer=undefined;
    }
  }
  function refresh(){
    try{ink=raster(bar,compact);}catch{ink=undefined;}
    if(!ink){hide();return;}
    // Warm up outside the pointer handler. Leave the dock attached even
    // at rest, and do not disturb a different selector's active texture.
    if(!layer && compact && (spare || borrowed))return;
    const target=layer??makeLayer();
    const ready=target.prepare(ink);
    if(ready && !layer)target.draw(0,0,1,1,1,1,0,0);
    if(!layer && compact){spare=target;return;}
    layer=target;
    if(!ready){hide();return;}
    if(!target.canvas.parentNode)shadow.append(target.canvas);
  }
  if(document.fonts.status==='loading')document.fonts.addEventListener('loadingdone',refresh,{once:true});
  const resize=new ResizeObserver(refresh);
  resize.observe(bar);
  const theme=new MutationObserver(refresh);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-scheme']});
  return {
    // The indicator and the lifted lens have separate circular end caps.
    fit(w:number,h:number){
      pillWidth=w;
      pillHeight=h;
      pill.style.width=w+'px';
      pill.style.height=h+'px';
      pill.style.borderRadius=h/2+'px';
    },
    transform(x:number,y:number,w:number,h:number){
      return 'translate3d('+(x-pillWidth/2)+'px,'+(y-pillHeight/2)+'px,0) scale('+w/pillWidth+','+h/pillHeight+')';
    },
    draw(x:number,y:number,w:number,h:number,sx:number,sy:number,lift:number,size:number){
      if(lift<.015){if(layer?.canvas.style.opacity==='1')hide();return !!ink;}
      if(!ink)return false;
      if(!layer && compact){
        borrowed++;
        layer=spare??makeLayer();
        spare=undefined;
        if(layer.canvas.parentNode!==shadow)shadow.append(layer.canvas);
      }
      // The reference bar is 62px high. Its full optical depth on a
      // 34px segment can pull the first glyph all the way into the rim.
      // Keep GlassSegmented's 12% magnification (the dock uses 16%).
      const depth=compact?lift*Math.min(1,ink.height/62):lift;
      const rise=compact?size*.75:size;
      if(!layer || !layer.prepare(ink) || !layer.draw(x,y,w,h,sx,sy,depth,rise)){
        hide();
        return false;
      }
      if(layer.canvas.style.opacity!=='1'){
        layer.canvas.style.opacity='1';
        strip.style.opacity='0';
      }
      return true;
    },
    destroy(){
      css.remove();
      document.fonts.removeEventListener('loadingdone',refresh);
      theme.disconnect();
      resize.disconnect();
      hide();
      layer?.destroy();
      if(spare?.canvas.parentNode===shadow)spare.canvas.remove();
      if(compact && --selectors===0){
        spare?.destroy();
        spare=undefined;
      }
      strip.replaceWith(slot);
    }
  };
}
