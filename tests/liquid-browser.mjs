import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';

const {browser,base}=await setup();
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00Z'));
  await page.goto(base+'?g=114');
  const dock=page.getByRole('navigation',{name:'Разделы'});
  const style=async (name,key)=>{
    await page.getByRole('button',{name:'Оформление',exact:true}).tap();
    await page.getByRole('option',{name,exact:true}).click();
    await page.waitForFunction(k=>localStorage.getItem('vmk114-style')===k,key);
    if(key==='liquid')await page.locator('.settings-sheet [data-droplet]').first().waitFor({state:'attached'});
    else await page.locator('.settings-sheet input[type=range]').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
  };
  await dock.getByText('Полезное').tap();
  await style('Liquid Glass','liquid');
  await page.locator('.pager > .current .lesson.glass-card').first().waitFor();
  assert.equal(await dock.getByRole('radio').count(),3);
  assert.equal(await dock.getByText('Полезное').count(),0);
  assert.equal(await page.locator('.shell canvas').count(),0);
  assert.equal(await page.locator('.week-strip .current .glass-date-strip__day').count(),7);
  assert.equal(await dock.locator('[data-droplet]').count(),1);
  const view=page.getByRole('radiogroup',{name:'Вид расписания'});
  await view.getByRole('radio',{name:'День'}).press('ArrowRight');
  await page.locator('.pager>.current .week-day.glass-card').first().waitFor();
  await view.getByRole('radio',{name:'День'}).tap();
  await page.locator('.pager>.current .lesson').first().waitFor();
  await page.reload();
  await dock.getByRole('radio',{name:'Календарь'}).tap();
  await page.locator('.term-pager .current .term-cal').waitFor();
  assert(await page.locator('.term-pager .slide[inert] .term-cal').evaluateAll(cards=>
    cards.length>0 && cards.every(card=>card.offsetHeight>200)), 'adjacent months remain drawn during a swipe');
  await page.locator('.term-pager .current [aria-label="Следующий месяц"]').tap();
  await page.locator('.term-pager .current h2').filter({hasText:'Январь'}).waitFor();
  await page.setViewportSize({width:320,height:680});
  await page.waitForFunction(()=>document.querySelector('.term-pager .current h2')?.textContent.includes('Январь'));
  assert(await page.locator('.term-pager .current h2').evaluate(title=>title.scrollWidth<=title.clientWidth+1));
  await page.setViewportSize({width:390,height:844});
  await dock.getByRole('radio',{name:'Сессия'}).tap();
  const switcher=page.getByRole('radiogroup',{name:'Расписание сессии'});
  const src=await switcher.getByRole('radio',{name:'Зачёты'}).boundingBox();
  const dst=await switcher.getByRole('radio',{name:'Экзамены'}).boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,t)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:t==null?[]:[
    {x:src.x+src.width/2+(dst.x-src.x)*t,y:src.y+src.height/2}
  ]});
  await touch('touchStart',0);
  for(let i=1;i<=8;i++)await touch('touchMove',i/8);
  await touch('touchEnd');
  await switcher.getByRole('radio',{name:'Экзамены',checked:true}).waitFor();
  await page.locator('.liquid-session [role=tabpanel]:not([inert]) > .agenda-days .agenda-head').filter({hasText:'Январь'}).first().waitFor();
  await page.getByRole('button',{name:'Билеты',exact:true}).tap();
  await page.locator('.glass-accordion__trigger').first().tap();
  await page.locator('.glass-accordion__item.is-open ol').first().waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await style('Стекло','glass');
  await page.getByRole('tab',{name:'Экзамены',selected:true}).waitFor();
  assert.equal(await dock.getByRole('button').count(),4);
  assert.equal(await dock.locator('button[data-on]').innerText(),'Сессия');
  assert.equal(await page.locator('[data-glass-host] canvas').count(),0);
  assert.equal(await page.locator('[data-droplet],[data-lg-press]').count(),0);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--gl-color-primary')),'');
  assert.equal(await page.locator('html[data-liquid-kit]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS optional Liquid Glass, three sections, months, accordion and return to plain tabs');
}finally{await browser.close();}
