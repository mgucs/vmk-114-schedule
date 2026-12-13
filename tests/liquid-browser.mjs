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
    if(key==='liquid')await page.locator('.settings-sheet [data-glass-host]').first().waitFor({state:'attached'});
    else await page.locator('.settings-sheet input[type=range]').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
  };
  await dock.getByText('Полезное').tap();
  await style('Liquid Glass','liquid');
  await page.locator('.pager.kit-pager .current .lesson').first().waitFor();
  assert.equal(await dock.getByRole('radio').count(),3);
  assert.equal(await dock.getByText('Полезное').count(),0);
  await page.reload();
  await dock.getByRole('radio',{name:'Календарь'}).tap();
  await page.locator('.term-pager .current [aria-label="Следующий месяц"]').tap();
  await page.locator('.term-pager .current h2').filter({hasText:'Январь'}).waitFor();
  await dock.getByRole('radio',{name:'Сессия'}).tap();
  await page.getByRole('radio',{name:'Экзамены'}).tap();
  await page.locator('.liquid-session [data-glass-carousel-item] div:not([inert]) > .agenda-days .agenda-head').filter({hasText:'Январь'}).first().waitFor();
  await page.getByRole('button',{name:'Билеты',exact:true}).tap();
  await page.locator('[data-glass-accordion-item] button').first().tap();
  await page.locator('[data-glass-accordion-item] ol').first().waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await style('Стекло','glass');
  await page.getByRole('tab',{name:'Экзамены',selected:true}).waitFor();
  assert.equal(await dock.getByRole('button').count(),4);
  assert.equal(await dock.locator('button[data-on]').innerText(),'Сессия');
  assert.equal(await page.locator('[data-glass-host] canvas').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS optional Liquid Glass, three sections, months, accordion and return to plain tabs');
}finally{await browser.close();}
