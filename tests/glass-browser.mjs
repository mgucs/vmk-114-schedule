import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';
import {mkdir} from 'node:fs/promises';

const {browser,base}=await setup();
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await context.addInitScript(()=>{
    localStorage.setItem('vmk-group','114');localStorage.setItem('vmk-onboarded','1');
    if(!localStorage.getItem('vmk114-style'))localStorage.setItem('vmk114-style','glass');
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7500);
  await page.clock.setFixedTime(new Date('2026-09-28T07:45:00Z'));
  await page.goto(base);await page.locator('.lesson').first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('html').getAttribute('data-style'),'glass');
  assert.equal((await page.request.get(base+'brand/msu-night.webp')).status(),200);
  const nav=page.getByRole('navigation',{name:'Разделы'});
  const initialDay=await page.locator('.day-button[aria-pressed=true]').getAttribute('aria-label');
  await nav.getByRole('button',{name:'Сессия'}).tap();
  await page.locator('section.session').waitFor();
  await nav.getByRole('button',{name:'Сессия',exact:true}).focus();await page.keyboard.press('ArrowLeft');
  await page.getByRole('heading',{name:'Календарь',exact:true}).waitFor();
  await nav.getByRole('button',{name:'Расписание',exact:true}).click();
  await page.locator('.pager .slide.current .lesson').first().waitFor();
  await page.waitForTimeout(600);
  const cdp=await context.newCDPSession(page);
  const selected=()=>page.locator('.day-button[aria-pressed=true]').getAttribute('aria-label');
  const day=await selected();
  assert.equal(day,initialDay,'arrow keys in the dock must not change the schedule date');
  const area=await page.locator('.pager .slide.current .lesson').first().boundingBox();
  const p={x:area.x+area.width-25,y:area.y+area.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
  for(let i=1;i<=12;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-i*20,y:p.y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForTimeout(700);assert.notEqual(await selected(),day,'touch swipe changes the day');
  console.log('PASS dock taps, keyboard navigation, touch day swipe');

  for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:900});
    await page.waitForTimeout(100);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`no overflow at ${width}`);
    const rect=await nav.boundingBox();assert(rect.x>=0&&rect.x+rect.width<=width,'dock stays in viewport');
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Оформление',exact:true}).click();
  await page.getByRole('radio',{name:'Светлые'}).click();
  await page.getByRole('option',{name:'Снег'}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='snow');
  await page.locator('input[type=range]').focus();await page.keyboard.press('End');
  await page.keyboard.press('Escape');await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'snow');
  assert.equal(await page.evaluate(()=>localStorage.getItem('vmk114-shade')),'100');
  await page.getByRole('button',{name:'Оформление',exact:true}).click();
  await page.getByRole('option',{name:'Минимал'}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.style==='minimal');
  assert.equal(await page.locator('.wallpaper').isVisible(),false);
  await page.getByRole('option',{name:'Стекло'}).click();
  await page.waitForFunction(()=>document.documentElement.dataset.style==='glass');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
  await page.reload();
  await page.locator('.lesson').first().waitFor();
  assert.equal(await page.locator('html').getAttribute('data-glass'),'lite');
  assert.equal(await nav.evaluate(e=>getComputedStyle(e).backdropFilter),'none');
  console.log('PASS mobile/desktop bounds, theme persistence, cleanup, reduced effects');
  await mkdir('test-results/glass',{recursive:true});
  await page.screenshot({path:'test-results/glass/light.png',fullPage:true});
  assert.deepEqual(errors,[]);
  await context.close();
} finally {await browser.close();}
