import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';

const {browser,base}=await setup();
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('vmk114-style')) {
      localStorage.setItem('vmk114-winter-haze-v1','1');
      localStorage.setItem('vmk114-style','liquid');
      localStorage.setItem('vmk114-shade','62');
    }
  });
  await page.goto(base+'?g=114');
  const dock=page.getByRole('navigation',{name:'Разделы'});
  await dock.locator('vmk-glass-dock [part=lens]').waitFor({state:'attached'});
  assert.equal(await page.locator('html').getAttribute('data-style'),'glass');
  assert.equal(await page.evaluate(()=>localStorage.getItem('vmk114-style')),'glass');
  assert.equal(await page.evaluate(()=>localStorage.getItem('vmk114-shade')),'62');
  assert.equal(await page.locator('[data-liquid],.k-list-item').count(),0);
  assert.equal(await dock.getByRole('tab').count(),3);
  // A tap must animate through the bar even if pointerup precedes the first frame.
  const bar=dock.locator('vmk-glass-dock');
  // At rest the ends of the pill and the track are concentric circles.
  // Non-uniform scale on a taller lens can pass bounding-box checks while
  // leaving a wide gap halfway round each corner.
  const checkInset=async edge=>{
    await page.waitForFunction(()=>{
      const el=document.querySelector('.dock vmk-glass-dock');
      return !el.hasAttribute('data-moving');
    });
    const gaps=await bar.evaluate((el,edge)=>{
      const pill=el.shadowRoot.querySelector('[part=indicator]');
      const track=el.shadowRoot.querySelector('[part=glass]');
      const edgeStyle=getComputedStyle(track,'::after');
      if(edgeStyle.boxShadow==='none' || getComputedStyle(track.querySelector('.r')).opacity!=='0')
        throw Error('Expected an even edge around the stationary dock');
      const a=track.getBoundingClientRect(),b=pill.getBoundingClientRect();
      const style=getComputedStyle(pill);
      const scale=new DOMMatrixReadOnly(style.transform);
      const radius=parseFloat(style.borderTopLeftRadius);
      return [b.top-a.top,a.bottom-b.bottom,edge==='left'?b.left-a.left:a.right-b.right,
        a.height/2-radius*scale.a,a.height/2-radius*scale.d];
    },edge);
    assert(gaps.every(n=>Math.abs(n-4)<.1),'resting inset ('+edge+'): '+gaps);
  };
  await checkInset('left');
  // The three views must be built before switching. Each native scroller,
  // tab strip and its measured layout survives the tap and drag.
  async function capturePages(){
    const selectors=['.pager','.term-pager','.session-pager'];
    await page.waitForFunction(sels=>sels.every(s=>document.querySelector('[data-dock-pane] '+s)),selectors);
    return page.evaluateHandle(sels=>sels.map(s=>document.querySelector('[data-dock-pane] '+s)),selectors);
  }
  async function checkRest(){
    await page.waitForFunction(()=>{
      const bar=document.querySelector('vmk-glass-dock');
      return !bar.hasAttribute('data-moving') && bar.shadowRoot.querySelector('canvas')?.style.opacity==='0';
    });
    assert.equal(await bar.locator('canvas').count(),1);
    assert(await bar.evaluate(el=>el.layer===el.shadowRoot.querySelector('canvas') &&
      !el.shadowRoot.querySelector('slot').parentElement.style.opacity));
  }
  async function rememberLayer(){
    await bar.locator('canvas').waitFor({state:'attached'});
    await bar.evaluate(el=>{el.layer=el.shadowRoot.querySelector('canvas');});
    await checkRest();
  }
  await rememberLayer();
  let built=await capturePages();
  async function checkPanel(name){
    await page.locator('[data-dock-pane="'+name+'"]:not([inert])').waitFor();
    assert.deepEqual(await page.evaluate(nodes=>nodes.map(el=>el.isConnected),built),[true,true,true]);
    assert.deepEqual(await page.locator('[data-dock-pane]:not([inert])').evaluateAll(nodes=>nodes.map(el=>el.dataset.dockPane)),[name]);
    assert.equal(await page.getByRole('main').count(),1);
  }
  await checkPanel('schedule');
  await bar.evaluate(el=>{
    const lens=el.shadowRoot.querySelector('[part=lens]');
    const center=node=>{const r=node.getBoundingClientRect();return r.left+r.width/2;};
    const from=center(el.firstElementChild), to=center(el.lastElementChild);
    // Inspect the native keyframes on pointerup. The browser now drives
    // transform independently of JavaScript and inline style mutations.
    window.addEventListener('pointerup',()=>requestAnimationFrame(()=>{
      const keys=lens.getAnimations()[0]?.effect.getKeyframes()??[];
      const x=keys.map(key=>new DOMMatrix(key.transform).m41);
      el.steps=x.slice(1).map((v,i)=>(v-x[i])/(to-from));
      el.pillAnimated=el.shadowRoot.querySelector('[part=indicator]').getAnimations().length===1;
    }),{once:true});
    // Opening a section must not flash the destination and jump back.
    el.highlights=[];
    el.observer=new MutationObserver(records=>{
      for(const r of records)if(r.oldValue===null)el.highlights.push(r.target.getAttribute('value'));
    });
    el.observer.observe(el,{subtree:true,attributeFilter:['data-current'],attributeOldValue:true});
    el.addEventListener('pointerdown',()=>{
      const start=performance.now();
      function check(){
        const fraction=(center(lens)-from)/(to-from);
        if(fraction>0.1 && fraction<0.9)el.dataset.crossed='';
        else if(performance.now()-start<1000)requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    },{once:true});
  });
  await dock.getByRole('tab',{name:'Сессия'}).tap();
  await dock.locator('vmk-glass-dock[data-crossed]').waitFor({timeout:2000});
  await page.getByRole('heading',{name:'Сессия',exact:true}).first().waitFor();
  await bar.locator('glass-tab[value=session][data-current]').waitFor();
  assert.deepEqual(await bar.evaluate(el=>{el.observer.disconnect();return el.highlights;}),['calendar','session']);
  await checkInset('right');
  const steps=await bar.evaluate(el=>el.steps);
  assert(await bar.evaluate(el=>el.pillAnimated));
  assert(steps.length>12,'native animation covers the whole release');
  assert(steps[0]>0 && steps[0]<.07,'the first frame starts moving without jumping');
  assert(Math.max(...steps.map(Math.abs))<.25,'the travelling lens never skips a quarter of the dock');
  await checkPanel('session');
  // Return before React has committed the first destination. A stale
  // transition must not win when its section finishes rendering.
  await bar.evaluate(el=>{
    for(const key of ['Home','End'])el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
  });
  await page.waitForFunction(()=>{
    const bar=document.querySelector('.dock vmk-glass-dock');
    return bar.shadowRoot.querySelector('canvas')?.style.opacity==='0' &&
      bar.querySelector('[data-current]')?.getAttribute('value')==='session';
  });
  await page.getByRole('heading',{name:'Сессия',exact:true}).first().waitFor();
  await dock.getByRole('tab',{name:'Расписание'}).tap();
  await page.locator('.pager > .current article.lesson .lesson-time').first().waitFor();
  await checkInset('left');
  await checkRest();
  await checkPanel('schedule');
  assert.equal(await page.locator('.week-strip .current .day-button strong').count(),7);
  assert.equal(await dock.locator('vmk-glass-dock [part=lens]').count(),1);
  // A short tap with a little finger jitter must keep the original clock.
  // Starting another animation at pointerup can repeat the last pressed frame.
  const jitterTap=control=>control.evaluate(async el=>{
    const lens=el.shadowRoot.querySelector('[part=lens]');
    const box=el.querySelectorAll('[role=tab]')[1].getBoundingClientRect();
    const fire=(type,dx=0)=>el.dispatchEvent(new PointerEvent(type,{
      bubbles:true,clientX:box.left+box.width/2+dx,clientY:box.top+box.height/2,
      button:0,pointerType:'touch',pointerId:45
    }));
    const center=()=>{const r=lens.getBoundingClientRect();return r.left+r.width/2;};
    fire('pointerdown');
    const clock=lens.getAnimations()[0];
    if(!clock)throw Error('tab press did not start native travel');
    await clock.ready;
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const x=center(),start=clock.startTime,time=clock.currentTime;
    fire('pointermove',2);
    const from=el.value;
    fire('pointerup',2);
    return {from,to:el.value,gap:Math.abs(center()-x),same:clock===lens.getAnimations()[0],
      continued:clock.startTime===start && clock.currentTime>=time};
  });
  const tap=await jitterTap(bar);
  assert.equal(tap.from,'schedule');
  assert.equal(tap.to,'calendar');
  assert(tap.same && tap.continued && tap.gap<.5,'continuous tap '+JSON.stringify(tap));
  await checkPanel('calendar');
  await checkRest();
  await dock.getByRole('tab',{name:'Расписание'}).tap();
  await checkRest();
  await checkPanel('schedule');
  // Reproduce Safari stopping partway between two dates, with an
  // intentionally fractional slide width and no help from native snap.
  const interrupted=await page.addStyleTag({content:'.shell{width:calc(100% - .375px)} .pager{scroll-snap-type:none}'});
  const pager=page.locator('main > .pager');
  await pager.evaluate(el=>{
    el.dispatchEvent(new Event('touchstart'));
    el.scrollBy({left:el.clientWidth*.35,behavior:'instant'});
    el.dispatchEvent(new Event('touchend'));
  });
  await page.waitForFunction(()=>{
    const el=document.querySelector('main > .pager');
    return Math.abs(el.querySelector('.current').getBoundingClientRect().left-el.getBoundingClientRect().left)<1;
  });
  await interrupted.evaluate(el=>el.remove());
  const view=page.getByRole('tablist',{name:'Вид расписания'});
  const day=view.getByRole('tab',{name:'День',exact:true});
  const viewAtRest=()=>page.locator('.dayhead vmk-glass-segmented:not([data-moving])').waitFor();
  await viewAtRest();
  // Only the switch may flex. Its parent also lays out the day heading
  // and date, which must stay put for the entire press.
  const heading=page.locator('.dayhead');
  const before=await heading.boundingBox();
  const dayBox=await day.boundingBox();
  await page.mouse.move(dayBox.x+dayBox.width/2,dayBox.y+dayBox.height/2);
  await page.mouse.down();
  await page.waitForFunction(()=>{
    const el=document.querySelector('.dayhead vmk-glass-segmented');
    const track=el.getBoundingClientRect();
    const lens=el.shadowRoot.querySelector('[part=lens]').getBoundingClientRect();
    return lens.top<track.top-1 && lens.bottom>track.bottom+1 && lens.left<track.left-1 &&
      el.shadowRoot.querySelector('canvas')?.style.opacity==='1';
  });
  const held=await heading.boundingBox();
  assert(Object.keys(before).every(k=>Math.abs(before[k]-held[k])<.5),'holding the lens moved the day heading');
  await page.mouse.up();
  await viewAtRest();
  const weekTap=await jitterTap(view);
  assert.equal(weekTap.from,'day');
  assert.equal(weekTap.to,'week');
  assert(weekTap.same && weekTap.continued && weekTap.gap<.5,'continuous week tap '+JSON.stringify(weekTap));
  await view.getByRole('tab',{name:'Неделя',selected:true}).waitFor();
  await page.locator('.pager>.current .week-day').first().waitFor();
  await viewAtRest();
  await day.tap();
  await view.getByRole('tab',{name:'День',selected:true}).waitFor();
  await page.locator('.pager>.current .lesson').first().waitFor();
  await viewAtRest();
  await view.getByRole('tab',{name:'День'}).press('ArrowRight');
  await page.locator('.pager>.current .week-day').first().waitFor();
  await view.getByRole('tab',{name:'День'}).tap();
  await page.locator('.pager>.current .lesson').first().waitFor();
  // The six-way picker must reach its last slot with the same geometry
  // used for hit testing, the visual highlight and the resting indicator.
  await page.getByRole('button',{name:'Поиск по всем группам'}).tap();
  const days=page.getByRole('tablist',{name:'День недели'});
  await days.getByRole('tab',{name:'Пн',selected:true}).waitFor();
  assert.equal(await days.getByRole('tab').count(),6);
  await days.getByRole('tab',{name:'Сб',exact:true}).tap();
  await days.getByRole('tab',{name:'Сб',selected:true}).waitFor();
  await page.locator('.search-dialog vmk-glass-segmented:not([data-moving]) glass-segment[data-current][value="5"]').waitFor();
  assert(await days.evaluate(el=>{
    const center=node=>{const r=node.getBoundingClientRect();return r.left+r.width/2;};
    return Math.abs(center(el.shadowRoot.querySelector('[part=indicator]'))-center(el.querySelector('[aria-selected=true]')))<1;
  }),'the indicator lands on Saturday');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await built.dispose();
  await page.reload();
  await rememberLayer();
  built=await capturePages();
  const source=await dock.getByRole('tab',{name:'Расписание'}).boundingBox();
  const target=await dock.getByRole('tab',{name:'Календарь'}).boundingBox();
  await page.mouse.move(source.x+source.width/2,source.y+source.height/2);
  await page.mouse.down();
  // The lifted lens intentionally extends beyond the track.
  await page.waitForFunction(()=>{
    const el=document.querySelector('.dock vmk-glass-dock');
    const a=el.getBoundingClientRect(),b=el.shadowRoot.querySelector('[part=lens]').getBoundingClientRect();
    return b.top<a.top-3 && b.bottom>a.bottom+3 && b.left<a.left-3;
  });
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:10});
  await page.waitForFunction(({height,x})=>{
    const lens=document.querySelector('.dock vmk-glass-dock')?.shadowRoot?.querySelector('[part=lens]')?.getBoundingClientRect();
    return lens && lens.height>height && Math.abs(lens.x+lens.width/2-x)<12;
  },{height:source.height,x:target.x+target.width/2});
  // The same high-resolution foreground is visible only during motion.
  assert(await bar.evaluate(el=>{
    const root=el.shadowRoot, canvas=root.querySelector('canvas');
    const gl=canvas?.getContext('webgl2')??canvas?.getContext('webgl');
    return canvas===el.layer && canvas.style.opacity==='1' && gl && gl.getError()===gl.NO_ERROR && canvas.width>=2*el.offsetWidth &&
      canvas.offsetHeight===el.offsetHeight && canvas.getAttribute('aria-hidden')==='true' &&
      root.querySelector('slot').parentElement.style.opacity==='0';
  }));
  await page.mouse.up();
  await page.locator('.term-pager .current .term-cal').waitFor();
  await checkPanel('calendar');
  assert(await bar.evaluate(el=>el.shadowRoot.querySelector('[part=lens]').getAnimations().length===1),
    'calendar drag releases to a native animation');
  await checkRest();
  assert(await bar.evaluate(el=>!el.shadowRoot.querySelector('slot').parentElement.style.opacity));
  assert(await page.locator('.term-pager .slide[inert] .term-cal').evaluateAll(cards=>
    cards.length>0 && cards.every(card=>card.offsetHeight>200)), 'adjacent months remain drawn during a swipe');
  await page.locator('.term-pager .current [aria-label="Следующий месяц"]').tap();
  await page.locator('.term-pager .current h2').filter({hasText:'Январь'}).waitFor();
  await page.setViewportSize({width:320,height:680});
  await page.waitForFunction(()=>document.querySelector('.term-pager .current h2')?.textContent.includes('Январь'));
  assert(await page.locator('.term-pager .current h2').evaluate(title=>title.scrollWidth<=title.clientWidth+1));
  await page.setViewportSize({width:390,height:844});
  // Interrupt a calendar departure during the crossing, then let the
  // second gesture finish. The old animation cannot overwrite the new one.
  await dock.getByRole('tab',{name:'Расписание'}).tap();
  await checkPanel('schedule');
  await dock.getByRole('tab',{name:'Сессия'}).tap();
  await checkPanel('session');
  await checkRest();
  await checkInset('right');
  assert.equal(await bar.getAttribute('value'),'session');
  const switcher=page.getByRole('tablist',{name:'Расписание сессии'});
  const src=await switcher.getByRole('tab',{name:'Зачёты'}).boundingBox();
  const dst=await switcher.getByRole('tab',{name:'Экзамены'}).boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,t)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:t==null?[]:[
    {x:src.x+src.width/2+(dst.x-src.x)*t,y:src.y+src.height/2}
  ]});
  await touch('touchStart',0);
  for(let i=1;i<=8;i++)await touch('touchMove',i/8);
  // Release immediately. A quick flick must commit the target even when the spring is still catching up.
  await touch('touchEnd');
  await switcher.getByRole('tab',{name:'Экзамены',selected:true}).waitFor();
  await page.getByRole('tabpanel',{name:'Экзамены'}).getByText('Алгебра и геометрия',{exact:true}).waitFor();
  await dock.getByRole('tab',{name:'Календарь'}).tap();
  await checkPanel('calendar');
  assert.match(await page.locator('.term-pager .current h2').innerText(),/Январь/);
  await dock.getByRole('tab',{name:'Сессия'}).tap();
  await checkPanel('session');
  await built.dispose();
  await switcher.getByRole('tab',{name:'Экзамены',selected:true}).waitFor();
  await page.getByRole('button',{name:'Билеты',exact:true}).tap();
  await page.locator('.exam-question-subject summary').first().tap();
  await page.locator('.exam-question-subject details[open] ol').first().waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'Оформление',exact:true}).tap();
  await page.locator('.settings-sheet glass-slider').waitFor();
  for(const name of ['Цветовая схема','Зимний пейзаж']){
    const control=await page.getByRole('tablist',{name,exact:true}).boundingBox();
    assert(Math.abs(control.x*2+control.width-page.viewportSize().width)<2,name+' is centered');
  }
  assert.equal(await page.getByRole('option',{name:'Liquid Glass',exact:true}).count(),0);
  await page.getByRole('option',{name:'Карточки',exact:true}).click();
  await page.waitForFunction(()=>localStorage.getItem('vmk114-style')==='cards');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('tab',{name:'Экзамены',selected:true}).waitFor();
  // GlassControlsProvider switches the dock after its theme observer runs.
  await bar.waitFor({state:'detached'});
  assert.equal(await dock.getByRole('button').count(),3);
  assert.equal(await dock.locator('button[data-on]').innerText(),'Сессия');
  assert.equal(await page.locator('[data-glass-host] canvas').count(),0);
  assert.equal(await page.locator('vmk-glass-dock,vmk-glass-segmented').count(),0);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--glass-accent')),'');
  assert.equal(await page.locator('html[data-glass-controls]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS migration to Стекло, three sections, months, accordion and return to plain tabs');
}finally{await browser.close();}
