import {define, GlassElement, GlassSurface, onAppearanceChange, resolveAppearance} from 'glassy-liquid';
import {GlassTabBarElement} from 'glassy-liquid/components/selector';
import {createTabBarMotion, TAB_BAR, type TabBarFrame} from '@/vendor/tabbar-motion';
import {dockLens} from './dock-lens';

// GlassTabBar's press/drag/release and frame pipeline (bilalgursen/liquid-glass
// 2107a389, MIT). Keep the site's glassy-liquid material, label slots and
// highlight (MIT, public/glass-controls-LICENSE.txt). Only one motion model
// drives the whole bar, both axes of the lens and its optical layer.
const ROW_IN=8, OVER=4;
class ScheduleDock extends GlassElement {
  static glassDefaults={...GlassTabBarElement.glassDefaults,engine:'css',material:'regular',shadow:'var(--g-drop)'} as const;
  static styles=GlassTabBarElement.styles;
  static extraAttributes=['value'];
  static delegatesFocus=false;
  private driver?:ReturnType<typeof connect>;
  protected render(){
    return '<span class="pill" part="indicator"></span><slot></slot><span class="lens" part="lens"></span>';
  }
  get value(){return this.getAttribute('value');}
  set value(value:string|null){if(value!==null && this.value!==value)this.setAttribute('value',value);}
  protected setup(){
    this.driver=connect(this,key=>this.emit('choice',key));
  }
  protected attributeChanged(name:string,_old:string|null,v:string|null){
    if(name==='value' && v!==null)this.driver?.select(v);
  }
  protected teardown(){
    this.driver?.destroy();
    this.driver=undefined;
  }
}
define('vmk-glass-dock',ScheduleDock);

function connect(host:ScheduleDock,choose:(key:string)=>void){
  const rail=host.parentElement!;
  const tabs=Array.from(host.querySelectorAll<HTMLElement>('glass-tab'));
  const keys=tabs.map(tab=>tab.getAttribute('value')!);
  const lens=host.shadow.querySelector<HTMLElement>('[part=lens]')!;
  const pill=host.shadow.querySelector<HTMLElement>('[part=indicator]')!;
  const optics=dockLens(host.shadow);
  const appearance=()=>{host.dataset.appearance=resolveAppearance(host);};
  appearance();
  const unwatch=onAppearanceChange(appearance);
  const geometry=()=>{
    const w=host.offsetWidth,h=host.offsetHeight;
    const column=(w-2*ROW_IN)/tabs.length;
    return {w,h,slots:tabs.map((_,i)=>({x:ROW_IN+column*(i+.5),w:column+2*OVER}))};
  };
  let size=geometry();
  const motion=createTabBarMotion(size,Math.max(0,keys.indexOf(host.value??'')));
  let lw=0,lh=0;
  function fit(){
    const width=size.slots[0].w,height=size.h-2*OVER;
    optics.fit(width,height);
    lw=width+TAB_BAR.lift;
    lh=height+TAB_BAR.lift;
    Object.assign(lens.style,{width:lw+'px',height:lh+'px',borderRadius:lh/2+'px'});
  }
  fit();
  const glass=new GlassSurface(lens,{material:'clear',radius:'capsule',backdrop:false,
    specular:1.1,shadow:'0 10px 26px rgba(0,0,0,.16)',appearance:'light'});
  let current=-1;
  function highlight(i:number){
    if(i===current)return;
    current=i;
    tabs.forEach((tab,j)=>tab.toggleAttribute('data-current',j===i));
  }
  function mark(){
    tabs.forEach((tab,i)=>{
      const selected=i===motion.selected;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex=selected?0:-1;
    });
  }
  mark();
  let lastFrame:TabBarFrame|null=null;
  function draw(f:TabBarFrame){
    const {bar,lens:shape,up}=f;
    const x=shape.x,y=size.h/2,w=shape.w,h=(size.h-2*OVER+shape.grow)*shape.sy;
    const sx=w/lw,sy=h/lh;
    rail.style.transform=f.moving?'translate3d('+bar.x+'px,'+bar.y+'px,0) scale('+bar.sx+','+bar.sy+')':'';
    lens.style.transform='translate3d('+(x-lw/2)+'px,'+(y-lh/2)+'px,0) scale('+sx+','+sy+')';
    lens.style.opacity=String(Math.min(1,up*1.5));
    optics.place(x,y,w,h,up);
    pill.style.opacity=String(1-up);
    let active=motion.selected;
    if(f.moving)size.slots.forEach((s,i)=>{
      if(Math.abs(x-s.x)<Math.abs(x-size.slots[active].x))active=i;
    });
    highlight(active);
    // A held lens may stand still even while the bar is easing. The
    // foreground is local to the bar, so it only needs a new frame when
    // the lens itself changes.
    const prev=lastFrame;
    const unchanged=prev && prev.up===up && prev.size===f.size &&
      prev.lens.x===x && prev.lens.w===w && prev.lens.sy===shape.sy;
    if(!unchanged && !optics.draw(x,y,lw,lh,sx,sy,up,f.size)){
      tabs.forEach((tab,i)=>{
        const weight=Math.max(0,1-Math.abs(size.slots[i].x-x)/(w/2));
        tab.style.scale=up?String(1+weight*TAB_BAR.magnify*f.size):'';
      });
    }
    lastFrame=f;
  }
  let raf=0,last=0;
  function frame(now:number){
    raf=0;
    const dt=Math.max(0,(now-last)/1000);
    last=now;
    // The upstream flex solver estimates acceleration from successive
    // positions. It discards a sample after 50ms. Integrate the *whole*
    // display interval in 120 Hz substeps so that even a 30 Hz display
    // sees the same compression and recoil. Submit just one GPU frame.
    // After tab suspension let the analytical springs settle in one step.
    const steps=dt>1 ? 1 : Math.max(1,Math.round(dt*120));
    const interval=dt/steps;
    let f=motion.step(interval);
    for(let i=1;i<steps;i++)f=motion.step(interval);
    draw(f);
    if(f.moving)raf=requestAnimationFrame(frame);
    else host.removeAttribute('data-moving');
  }
  function run(){
    if(raf)return;
    host.setAttribute('data-moving','');
    last=performance.now();
    raf=requestAnimationFrame(frame);
  }
  draw(motion.step(0));
  const observer=new ResizeObserver(()=>{
    if(host.offsetWidth===size.w && host.offsetHeight===size.h)return;
    size=geometry();
    lastFrame=null;
    fit();
    motion.layout(size);
    if(!motion.held)motion.rest(motion.selected);
    draw(motion.step(0));
  });
  observer.observe(host);

  let finger=-1,left=0,top=0;
  const local=(e:PointerEvent)=>({x:e.clientX-left,y:e.clientY-top});
  function move(e:PointerEvent){
    if(e.pointerId===finger)motion.move(local(e));
  }
  function detach(){
    finger=-1;
    window.removeEventListener('pointermove',move);
    window.removeEventListener('pointerup',up);
    window.removeEventListener('pointercancel',up);
    window.removeEventListener('blur',cancel);
  }
  function cancel(){
    detach();
    motion.release(false);
    run();
  }
  function commit(i:number){
    mark();
    if(host.value!==keys[i]){
      host.value=keys[i];
      choose(keys[i]);
    }
  }
  function up(e:PointerEvent){
    if(e.pointerId!==finger)return;
    if(e.type==='pointercancel'){cancel();return;}
    detach();
    const i=motion.release(true);
    run();
    commit(i);
  }
  function down(e:PointerEvent){
    if(e.button!==0 || finger!==-1)return;
    const box=host.getBoundingClientRect();
    left=box.left+box.width/2-(lastFrame?.bar.x??0)-size.w/2;
    top=box.top+box.height/2-(lastFrame?.bar.y??0)-size.h/2;
    if(!motion.press(local(e)))return;
    finger=e.pointerId;
    window.addEventListener('pointermove',move,{passive:true});
    window.addEventListener('pointerup',up);
    window.addEventListener('pointercancel',up);
    window.addEventListener('blur',cancel);
    run();
  }
  function select(key:string){
    const i=keys.indexOf(key);
    if(i<0 || i===motion.selected || motion.held)return;
    motion.select(i);
    mark();
    run();
  }
  function keydown(e:KeyboardEvent){
    const n=tabs.length,i=motion.selected;
    const next=e.key==='Home'?0:e.key==='End'?n-1:
      e.key==='ArrowRight'?(i+1)%n:e.key==='ArrowLeft'?(i+n-1)%n:
      e.key==='Enter'||e.key===' '?tabs.indexOf(e.target as HTMLElement):-1;
    if(next<0||motion.held)return;
    e.preventDefault();
    select(keys[next]);
    commit(next);
    tabs[next].focus({preventScroll:true});
  }
  function click(e:MouseEvent){
    if(e.detail!==0 || motion.held)return;
    const i=tabs.indexOf((e.target as Element).closest('glass-tab') as HTMLElement);
    if(i>=0){select(keys[i]);commit(i);}
  }
  host.addEventListener('pointerdown',down);
  host.addEventListener('keydown',keydown);
  host.addEventListener('click',click);
  return {select,destroy(){
    detach();
    host.removeEventListener('pointerdown',down);
    host.removeEventListener('keydown',keydown);
    host.removeEventListener('click',click);
    cancelAnimationFrame(raf);
    observer.disconnect();
    rail.style.transform='';
    unwatch();
    glass.destroy();
    optics.destroy();
  }};
}
