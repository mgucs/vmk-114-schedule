// Capsule optics adapted from @zakisheriff/liquid-glass 4.2.0 (LensTrack,
// tabbar cut). MIT, Zaki Sheriff, see public/dock-lens-LICENSE.txt.
// Sample the tab strip directly. Even on WebKit this is an ordinary SVG
// filter, independent of support for SVG in backdrop-filter.
const scale=48;

function displacement(width:number,height:number){
  const canvas=document.createElement('canvas');
  canvas.width=width*2;
  canvas.height=height*2;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const image=ctx.createImageData(canvas.width,canvas.height);
  const radius=height/2,bezel=17,magnify=1-1/1.09;
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
    const px=(x+.5)/2-width/2,py=(y+.5)/2-radius;
    const edgeX=Math.max(0,Math.abs(px)-(width/2-radius));
    const distance=Math.hypot(edgeX,py);
    const depth=radius-distance;
    if(depth<=0)continue;
    const bend=depth<bezel ? -.41*bezel*(1-depth/bezel)**2/distance : 0;
    const dx=Math.sign(px)*edgeX*bend-px*magnify;
    const dy=py*(bend-magnify);
    const i=4*(y*canvas.width+x);
    image.data[i]=127.5+255*dx/scale;
    image.data[i+1]=127.5+255*dy/scale;
    // Taper at the rim so a moving stroke never disappears in one pixel.
    image.data[i+3]=255*Math.min(1,depth/3);
  }
  ctx.putImageData(image,0,0);
  return canvas.toDataURL();
}

export function dockLens(shadow:ShadowRoot){
  const slot=shadow.querySelector('slot')!;
  const strip=document.createElement('span');
  strip.style.cssText='display:flex;position:absolute;inset:0;padding:inherit;z-index:1;contain:paint';
  slot.replaceWith(strip);
  strip.append(slot);

  const defs=document.createElementNS('http://www.w3.org/2000/svg','svg');
  defs.style.cssText='position:absolute;width:0;height:0;pointer-events:none';
  defs.setAttribute('aria-hidden','true');
  // WebKit caches feImage coordinates. Pad the map to strip size before
  // offsetting it, then fill the exposed side with neutral displacement.
  defs.innerHTML=`
    <filter id="dock-optics" color-interpolation-filters="sRGB" filterUnits="objectBoundingBox"
            x="0" y="0" width="100%" height="100%">
      <feFlood flood-color="#808080" result="flat"/>
      <feImage x="0" y="0" preserveAspectRatio="none" result="glass"/>
      <feMerge result="padded"><feMergeNode in="flat"/><feMergeNode in="glass"/></feMerge>
      <feOffset in="padded" result="lens"/>
      <feMerge result="map"><feMergeNode in="flat"/><feMergeNode in="lens"/></feMerge>
      <feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="0"/>
    </filter>`;
  shadow.append(defs);
  const map=defs.querySelector('feImage')!;
  const position=defs.querySelector('feOffset')!;
  const warp=defs.querySelector('feDisplacementMap')!;
  let width=0,height=0,active=false,prevX=NaN,prevLift=NaN;
  return (x:number,y:number,w:number,h:number,lift:number)=>{
    if(width!==w || height!==h){
      width=w; height=h; prevX=NaN;
      map.setAttribute('width',String(w));
      map.setAttribute('height',String(h));
      map.setAttribute('y',String(y-h/2));
      const src=displacement(w,h);
      if(src)map.setAttribute('href',src);
    }
    const raised=lift>.01;
    if(active!==raised){
      strip.style.filter=raised?'url(#dock-optics)':'';
      active=raised;
    }
    if(!raised)return;
    if(prevX!==x)position.setAttribute('dx',(x-w/2).toFixed(2));
    const strength=Math.min(1,lift);
    if(prevLift!==strength)warp.setAttribute('scale',(scale*strength).toFixed(2));
    prevX=x; prevLift=strength;
  };
}
