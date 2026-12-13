import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';

const {browser,base}=await setup();
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7500);
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await page.goto(base);
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'114',exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  await page.reload();
  await page.getByRole('button',{name:'Группа 114, сменить'}).waitFor();
  assert.equal(await dialog.count(),0);
  assert.equal(await page.locator('html').getAttribute('data-style'),'glass');
  const nav=page.getByRole('navigation',{name:'Разделы'});
  await nav.getByRole('button',{name:'Сессия'}).tap();
  await page.locator('section.session').waitFor();
  await nav.getByRole('button',{name:'Календарь'}).tap();
  await page.locator('.term-pager .slide.current').getByText(/декабрь/i).first().waitFor();
  await page.locator('.term-pager .slide.current [aria-label="Предыдущий месяц"]').click();
  await page.locator('.term-pager .slide.current').getByText(/ноябрь/i).first().waitFor();
  await nav.getByRole('button',{name:'Календарь'}).focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('section.session').waitFor();
  await nav.getByRole('button',{name:'Полезное'}).tap();
  await page.locator('main h1').getByText('Полезное').waitFor();
  await nav.getByRole('button',{name:'Расписание'}).tap();
  const more=async name=>{
    await page.getByRole('button',{name:'Ещё',exact:true}).tap();
    await dialog.getByRole('button',{name}).tap();
  };
  for (const [label,title] of [[/Сколько пар/,/Сколько пар/],['В календарь','В календарь телефона'],['Иконка приложения','Иконка приложения']]) {
    await more(label);
    await page.getByRole('dialog',{name:title}).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS onboarding, calendar, section navigation and secondary dialogs');
} finally {await browser.close();}
