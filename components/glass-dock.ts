import {define, tapSlop, GlassElement, GlassSurface, onAppearanceChange, resolveAppearance} from 'glassy-liquid';
import {GlassSegmentedElement, GlassTabBarElement} from 'glassy-liquid/components/selector';
import {createTabBarMotion, TAB_BAR, type TabBarFrame} from '@/vendor/tabbar-motion';
import {dockLens} from './dock-lens';

// GlassTabBar's press/drag/release and frame pipeline (bilalgursen/liquid-glass
// 2107a389, MIT). Keep the site's glassy-liquid material, label slots and
// highlight (MIT, public/glass-controls-LICENSE.txt). Only one motion model
// drives the whole bar, both axes of the lens and its optical layer.
// GlassTabBar overlaps its neighbours. GlassSegmented uses a smaller
// inset and lifts 6px on each side so short labels stay inside their cells.
const dock={item:'glass-tab',pad:8,overlap:4,inset:4,lift:TAB_BAR.lift};
const segments={item:'glass-segment',pad:2,overlap:0,inset:2,lift:12};
class ScheduleDock extends GlassElement {
  static glassDefaults={...GlassTabBarElement.glassDefaults,engine:'css',material:'regular',fill:'transparent',specular:0,shadow:'var(--g-drop)'} as const;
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
class ScheduleSegments extends ScheduleDock {
  static hasGlass=false;
  static styles=GlassSegmentedElement.styles;
  protected render(){
    return '<span class="track" part="track"></span>'+super.render();
  }
}
define('vmk-glass-dock',ScheduleDock);
define('vmk-glass-segmented',ScheduleSegments);

function connect(host:ScheduleDock,choose:(key:string)=>void){
  const compact=host instanceof ScheduleSegments;
  const layout=compact?segments:dock;
  const {item,pad,overlap,inset,lift}=layout;
  // Only the bottom bar owns its parent. In a dialog the track is the
  // segmented control itself, so flexing it leaves the dialog stationary.
  const rail=compact?host:host.parentElement!;
  const tabs=Array.from(host.querySelectorAll<HTMLElement>(item));
  const keys=tabs.map(tab=>tab.getAttribute('value')!);
  const lens=host.shadow.querySelector<HTMLElement>('[part=lens]')!;
  const pill=host.shadow.querySelector<HTMLElement>('[part=indicator]')!;
  const optics=dockLens(host.shadow,compact);
  const appearance=()=>{host.dataset.appearance=resolveAppearance(host);};
  appearance();
  const unwatch=onAppearanceChange(appearance);
  const geometry=()=>{
    // An inert pane can have no layout until it is revealed.
    const w=Math.max(host.offsetWidth,2*pad+1),h=Math.max(host.offsetHeight,2*inset+1);
    const column=(w-2*pad)/tabs.length;
    return {w,h,slots:tabs.map((_,i)=>({x:pad+column*(i+.5),w:column+2*overlap}))};
  };
  let size=geometry();
  const motion=createTabBarMotion(size,Math.max(0,keys.indexOf(host.value??'')),layout);
  let lw=0,lh=0;
  function fit(){
    const width=size.slots[0].w,height=size.h-2*inset;
    optics.fit(width,height);
    lw=width+lift;
    lh=height+lift;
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
  function pose(f:TabBarFrame){
    const {bar,lens:shape,up}=f;
    const x=shape.x,y=size.h/2,w=shape.w,h=(size.h-2*inset+shape.grow)*shape.sy;
    const sx=w/lw,sy=h/lh;
    return {
      rail:'translate3d('+bar.x+'px,'+bar.y+'px,0) scale('+bar.sx+','+bar.sy+')',
      lens:'translate3d('+(x-lw/2)+'px,'+(y-lh/2)+'px,0) scale('+sx+','+sy+')',
      pill:optics.transform(x,y,w,h),
      opacity:Math.min(1,up*1.5)
    };
  }
  function draw(f:TabBarFrame){
    const p=pose(f);
    rail.style.transform=(f.moving || motion.held)?p.rail:'';
    lens.style.transform=p.lens;
    lens.style.opacity=String(p.opacity);
    pill.style.transform=p.pill;
    pill.style.opacity=String(1-f.up);
    paintInk(f);
  }
  let magnifying=false;
  function paintInk(f:TabBarFrame){
    const {lens:shape,up}=f;
    const {x,w}=shape,y=size.h/2,sx=w/lw,sy=(size.h-2*inset+shape.grow)*shape.sy/lh;
    let active=motion.selected;
    // The animation starts on the previous resting frame. Its ink must
    // follow the actual lens position even after selection has changed.
    size.slots.forEach((s,i)=>{
      if(Math.abs(x-s.x)<Math.abs(x-size.slots[active].x))active=i;
    });
    highlight(active);
    // A held lens may stand still even while the bar is easing. The
    // foreground is local to the bar, so it only needs a new frame when
    // the lens itself changes.
    const prev=lastFrame;
    const unchanged=prev && prev.up===up && prev.size===f.size &&
      prev.lens.x===x && prev.lens.w===w && prev.lens.sy===shape.sy;
    if(!unchanged){
      const fallback=!optics.draw(x,y,lw,lh,sx,sy,up,f.size) && up>0;
      if(magnifying || fallback)tabs.forEach((tab,i)=>{
        const weight=Math.max(0,1-Math.abs(size.slots[i].x-x)/(w/2));
        tab.style.scale=fallback?String(1+weight*TAB_BAR.magnify*f.size):'';
      });
      magnifying=fallback;
    }
    lastFrame=f;
  }
  let raf=0,last=0;
  function frame(now:number){
    raf=0;
    // Use GlassTabBar's engine clock (engine.ts, 2107a389). Mixing a
    // pointer event's performance.now() with rAF timestamps can yield a
    // zero-length first frame. A late paint must not skip the whole lift.
    const dt=last ? Math.min(1/30,Math.max(0,(now-last)/1000)) : 1/60;
    last=now;
    // Keep the 120 Hz flex solver and submit only the final sample.
    const steps=Math.max(1,Math.round(dt*120));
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
    last=0;
    raf=requestAnimationFrame(frame);
  }
  // A press on a different tab has a known destination from pointerdown.
  // Run that travel on the compositor immediately. A tap changes only the
  // future of the same animations, keeping their start times and velocities.
  // A real drag takes the spring back at the position under the finger.
  const hz=120;
  type Continuation={actions:Animation[];elapsed:number};
  let flight:{cancel:(resume:boolean)=>void;release:(choose:boolean)=>number}|undefined;
  function glide(prior?:Continuation){
    if(!lastFrame || !lens.animate){run();return;}
    cancelAnimationFrame(raf);
    raf=0;
    host.setAttribute('data-moving','');
    const {frames,resume}=motion.planMotion(1/hz);
    const count=frames.length;
    const samples=[lastFrame,...frames];
    const elapsed=prior?.elapsed??0;
    const rim:Keyframe[]=[],base:Keyframe[]=[],track:Keyframe[]=[];
    let lastInk=0;
    for(let i=0;i<=count;i++){
      const f=samples[i],offset=i/count;
      if(f.up>0)lastInk=i;
      const p=pose(f);
      rim.push({offset,transform:p.lens,opacity:p.opacity});
      base.push({offset,transform:p.pill,opacity:1-f.up});
      track.push({offset,transform:p.rail});
    }
    const duration=count*1000/hz;
    const actions=prior?.actions??[];
    function animate(index:number,el:HTMLElement,keys:Keyframe[]){
      const effect=actions[index]?.effect as KeyframeEffect|undefined;
      if(effect){
        // The animation clock is already at this offset. The first new
        // keyframe belongs right here, without resending the played frames.
        effect.updateTiming({duration,delay:elapsed});
        effect.setKeyframes(keys);
      }else actions[index]=el.animate(keys,{duration,fill:'both'});
    }
    animate(0,lens,rim);
    animate(1,pill,base);
    if(actions[2] || track.some(k=>k.transform!==track[0].transform))animate(2,rail,track);
    // Start a press on this document frame. Waiting for the browser to
    // resolve three pending play requests can leave a zero-time first frame.
    if(!prior && motion.held){
      const start=document.timeline.currentTime;
      if(start!==null)for(const action of actions)action.startTime=start;
    }
    const clock=actions[0];
    const at=()=>Math.min(count,Math.max(0,(Number(clock.currentTime)-elapsed)*hz/1000));
    function restore(time:number){
      const index=Math.floor(time);
      if(index<count)resume(index-1);
      return time===index?samples[index]:motion.step((time-index)/hz);
    }
    // Only the pending press can receive pointerup. Once released, another
    // press can still interrupt the flight and pick up the original velocity.
    function release(choose:boolean){
      const played=Number(clock.currentTime);
      lastFrame=restore(at());
      const selected=motion.release(choose);
      glide({actions,elapsed:played});
      return selected;
    }
    function stop(continueHere:boolean){
      clock.onfinish=null;
      cancelAnimationFrame(raf);
      raf=0;
      flight=undefined;
      draw(continueHere?restore(at()):samples[count]);
      for(const action of actions)action.cancel();
      host.removeAttribute('data-moving');
    }
    function ink(){
      const time=at(),i=Math.floor(time),a=samples[i],b=samples[i+1];
      if(!b){stop(false);return;}
      // Use the same linear interpolation as the transform keyframes, even
      // when the display refresh does not divide the spring sample rate.
      const mix=(x:number,y:number)=>x+(y-x)*(time-i);
      paintInk({...a,up:mix(a.up,b.up),size:mix(a.size,b.size),lens:{
        x:mix(a.lens.x,b.lens.x),w:mix(a.lens.w,b.lens.w),
        grow:mix(a.lens.grow,b.lens.grow),sy:mix(a.lens.sy,b.lens.sy)
      }});
      // The remaining recoil is entirely on the compositor.
      raf=time<=lastInk?requestAnimationFrame(ink):0;
    }
    clock.onfinish=()=>{if(clock.playState==='finished')stop(false);};
    flight={cancel:stop,release};
    raf=requestAnimationFrame(ink);
  }
  draw(motion.step(0));
  const observer=new ResizeObserver(()=>{
    if(host.offsetWidth===size.w && host.offsetHeight===size.h)return;
    flight?.cancel(motion.held);
    size=geometry();
    lastFrame=null;
    fit();
    motion.layout(size);
    if(!motion.held)motion.rest(motion.selected);
    draw(motion.step(0));
    if(motion.held)run();
  });
  observer.observe(host);

  let finger=-1,left=0,top=0,startX=0,slop=0,tapping=false;
  const local=(e:PointerEvent)=>({x:e.clientX-left,y:e.clientY-top});
  function move(e:PointerEvent){
    if(e.pointerId!==finger)return;
    // Ignore finger jitter for the entire press, including a long hold.
    if(tapping && Math.abs(e.clientX-startX)<=slop)return;
    tapping=false;
    flight?.cancel(true);
    motion.move(local(e));
    // A settled hold no longer needs a frame loop. Resume on the first drag.
    run();
  }
  function detach(){
    finger=-1;
    window.removeEventListener('pointermove',move);
    window.removeEventListener('pointerup',up);
    window.removeEventListener('pointercancel',up);
    window.removeEventListener('blur',cancel);
  }
  function release(choose:boolean){
    detach();
    if(flight)return flight.release(choose);
    const i=motion.release(choose);
    glide();
    return i;
  }
  function cancel(){release(false);}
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
    commit(release(true));
  }
  function down(e:PointerEvent){
    if(e.button!==0 || finger!==-1)return;
    const wasMoving=!!flight;
    flight?.cancel(true);
    const box=host.getBoundingClientRect();
    left=box.left+box.width/2-(lastFrame?.bar.x??0)-size.w/2;
    top=box.top+box.height/2-(lastFrame?.bar.y??0)-size.h/2;
    const point=local(e);
    // Include the outer padding in the first and last hit targets.
    if(compact)point.x=Math.max(pad,Math.min(size.w-pad-.5,point.x));
    if(!motion.press(point)){if(wasMoving)run();return;}
    finger=e.pointerId;
    window.addEventListener('pointermove',move,{passive:true});
    window.addEventListener('pointerup',up);
    window.addEventListener('pointercancel',up);
    window.addEventListener('blur',cancel);
    startX=e.clientX;
    slop=tapSlop(e);
    tapping=motion.over!==motion.selected;
    if(tapping)glide();
    else run();
  }
  function select(key:string){
    const i=keys.indexOf(key);
    if(i<0 || i===motion.selected || motion.held)return;
    flight?.cancel(true);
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
    const i=tabs.indexOf((e.target as Element).closest(item) as HTMLElement);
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
    flight?.cancel(false);
    observer.disconnect();
    rail.style.transform='';
    unwatch();
    glass.destroy();
    optics.destroy();
  }};
}
