import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';

const {browser,base}=await setup();
try {
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(9500);
  await page.clock.setFixedTime(new Date('2026-12-26T18:20:00Z'));
  await page.goto(base+'?g=114');
  await page.locator('vmk-glass-dock').waitFor({state:'attached'});
  await page.getByRole('button',{name:'Оформление',exact:true}).tap();
  await page.getByRole('option',{name:'Зимний вечер'}).tap();
  const views=page.getByRole('tablist',{name:'Зимний пейзаж'});
  await views.waitFor();
  const checkPicture=async name=>{
    await page.locator('.glass-campus').waitFor({state:'attached'});
    await page.waitForFunction(name=>getComputedStyle(document.querySelector('.glass-campus')).backgroundImage.includes('winter-'+name+'.webp'),name);
    await page.locator('.wallpaper[data-baked]').waitFor({state:'attached'});
    if (name==='lights' || name==='haze') {
      const {height,display,quality}=await page.locator('.wallpaper canvas').evaluate(c=>({
        height:c.height,display:c.clientHeight,quality:document.documentElement.dataset.glass
      }));
      // On a portrait screen the landscape image runs out of source pixels before 3×.
      const sourceHeight=name==='haze'?2048:3072;
      assert.equal(height,quality==='lite'?display*2:Math.min(display*3,sourceHeight));
    }
  };
  await checkPicture('night');
  await page.setViewportSize({width:320,height:740});
  assert(await views.locator('.dock-label').evaluateAll(nodes=>nodes.length===5 && nodes.every(n=>n.scrollWidth<=n.parentElement.clientWidth+1)));
  for(const [label,name] of [['Часы','clock'],['Огни','lights'],['Туман','haze'],['ГЗ МГУ','night'],['Аллея','alley']]){
    await views.getByRole('tab',{name:label}).tap();
    await checkPicture(name);
  }
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.setViewportSize({width:390,height:844});
  await page.reload();
  await checkPicture('alley');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'winter-evening');
  const tier=await page.locator('html').getAttribute('data-glass');
  await page.evaluate(()=>{document.documentElement.dataset.glass='lite';});
  const snow=await page.locator('.wallpaper').evaluate(el=>getComputedStyle(el,'::after').transform);
  await page.waitForFunction(first=>{
    const layer=getComputedStyle(document.querySelector('.wallpaper'),'::after');
    return layer.display!=='none' && layer.transform!=='none' && layer.transform!==first;
  },snow);
  await page.evaluate(t=>{document.documentElement.dataset.glass=t;},tier);
  console.log('PASS winter backgrounds, saved selection and moving snow in lite mode');

  const pager=page.locator('main > .pager');
  // The archived test fixture has no end-of-term calendar and opens on Monday 28th.
  await page.locator('.week-strip [data-date="2026-12-26"]').evaluate(e=>e.click());
  await page.locator('.week-strip .current [data-date="2026-12-26"]').waitFor();
  await pager.locator('.current .day[aria-label="26 декабря"]').waitFor();
  // Check during the transition too. Waiting for scrollend hid the iOS offset.
  const offsets=await pager.evaluate(async el=>{
    document.querySelector('.week-strip .current [data-date="2026-12-27"]').click();
    const offsets=[];
    for(let i=0;i<18;i++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const card=el.querySelector('.current .day[aria-label="27 декабря"] .empty');
      if(!card)continue;
      const a=el.getBoundingClientRect(),b=card.getBoundingClientRect();
      offsets.push(Math.abs(b.left+b.right-a.left-a.right)/2);
    }
    return offsets;
  });
  assert(offsets.length>0&&Math.max(...offsets)<1,'the 27 December card must stay centred from its first frame');
  assert(await page.locator('.week-strip .current .winter-marks').first().isVisible());
  assert((await page.request.get(base+'brand/winter-forest.webp')).ok());
  await page.getByRole('tab',{name:'Неделя',exact:true}).tap();
  await pager.locator('.current .week-day .event-line time').first().waitFor();
  for(const width of [320,390,1024]){
    await page.setViewportSize({width,height:844});
    await page.waitForFunction(()=>document.querySelector('main > .pager .current .week-day')?.clientWidth<=innerWidth);
    assert(await pager.locator('.current .week-day').evaluateAll(days=>days.length===7 && days.every(day=>day.scrollWidth<=day.clientWidth+1)));
  }
  await page.locator('.dayhead-back[data-on]').tap();
  await pager.locator('.current .week-day[aria-label="28 декабря"]').waitFor();
  assert.equal(await page.locator('.dayhead-back[data-on]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS December 26–27 alignment, week layout and return to the next assessment');
} finally {await browser.close();}
