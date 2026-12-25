import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';

const {browser,base}=await setup();
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7500);
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
  await page.goto(base+'?g=114');
  await page.getByRole('navigation',{name:'Разделы'}).getByRole('tab',{name:'Сессия'}).tap();
  const bar=page.getByRole('tablist',{name:'Расписание сессии'});
  const panel=page.getByRole('tabpanel');
  const expectPage=async label=>{
    await bar.getByRole('tab',{name:label,selected:true}).waitFor();
    await page.getByRole('tabpanel',{name:label}).waitFor();
    assert.equal(await panel.count(),1);
    await page.waitForFunction(()=>document.querySelector('.session-pager')?.getAnimations({subtree:true}).every(a=>a.playState!=='running'));
    const rect=await panel.boundingBox();
    assert(Math.abs(2*rect.x+rect.width-page.viewportSize().width)<2,'selected page aligned');
    assert(Math.abs(rect.height-(await page.locator('.session-window').boundingBox()).height)<2,'no extra space');
  };
  const cdp=await page.context().newCDPSession(page);
  async function swipe(x,y,dx,dy=0,cancel=false) {
    const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',[{x,y}]);
    for(let i=1;i<=10;i++)await touch('touchMove',[{x:x+dx*i/10,y:y+dy*i/10}]);
    if(!dy && y>(await bar.boundingBox()).y+45){
      assert(await page.locator('.session-pager').evaluate(el=>el.hasAttribute('data-dragging')));
      assert.equal(await bar.locator('canvas').count(),0);
    }
    await touch(cancel?'touchCancel':'touchEnd');
  }
  await expectPage('Зачёты');
  assert.equal(await bar.locator('canvas').count(),0);
  await bar.locator('[part=lens]').waitFor({state:'attached'});
  const room=await panel.locator('.agenda-room').first().boundingBox();
  await swipe(room.x+5,room.y+6,-190);
  await expectPage('Экзамены');
  await swipe(310,320,-155,0,true);
  await expectPage('Экзамены');
  await swipe(310,320,-155);
  await expectPage('Комиссии');
  await swipe(310,320,-155);
  await expectPage('Комиссии');
  await swipe(60,300,160);
  await expectPage('Экзамены');
  const pos=await bar.boundingBox();
  // Scrub all the way across the bar with a diagonal finger, then cancel without selecting.
  const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const y=pos.y+pos.height/2;
  await touch('touchStart',[{x:pos.x+pos.width/2,y}]);
  await touch('touchMove',[{x:pos.x+pos.width*.8,y:y+26}]);
  await page.waitForFunction(()=>document.querySelector('.session-controls glass-segment[value="2"]')?.hasAttribute('data-current'));
  // A tab highlights as soon as the lens crosses its midpoint. Allow the
  // spring to catch up with the held finger before checking its left edge.
  await page.waitForFunction(edge=>{
    const lens=document.querySelector('.session-controls glass-segmented')?.shadowRoot?.querySelector('[part=lens]');
    return lens && lens.getBoundingClientRect().x>edge;
  },pos.x+pos.width*.55);
  await touch('touchCancel');
  await expectPage('Экзамены');
  await page.waitForFunction(()=>!document.querySelector('[data-glass-moving],[data-pressed],[data-dragging]'),null,{timeout:650});
  await swipe(pos.x+pos.width/2,pos.y+pos.height/2,-pos.width/3);
  await expectPage('Зачёты');
  await bar.getByText('Комиссии').tap();
  await expectPage('Комиссии');
  await bar.getByRole('tab',{selected:true}).focus();
  await page.keyboard.press('ArrowLeft');
  await expectPage('Экзамены');
  await page.setViewportSize({width:320,height:780});
  await expectPage('Экзамены');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.session-switch').waitFor();
  await bar.getByRole('tab',{selected:true}).focus();
  await page.keyboard.press('Home');
  await expectPage('Зачёты');
  assert.equal(await page.locator('.session-lens').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
  await swipe(100,495,2,-185);
  await page.waitForFunction(()=>scrollY>45);
  assert.equal(await bar.getByRole('tab',{selected:true}).innerText(),'Зачёты');
  await page.waitForSelector('.session-pager[data-pinned]');
  await page.locator('.session-books').click();
  assert(await page.locator('#exam-questions-title').evaluate(el=>document.activeElement===el));
  assert.deepEqual(errors,[]);
  console.log('PASS session page gestures, glass, keyboard, reduced motion and vertical scroll');
} finally { await browser.close(); }
