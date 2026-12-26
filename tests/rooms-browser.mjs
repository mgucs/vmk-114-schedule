import assert from 'node:assert/strict';
import {setup} from './browser-config.mjs';

const {browser,base}=await setup();
try {
  const page=await browser.newPage({viewport:{width:320,height:690},isMobile:true,hasTouch:true,locale:'ru-RU',serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(9000);
  // 114 has a confirmed credit in room 612 from 10:00 until 12:00 Moscow time.
  await page.clock.setFixedTime(new Date('2026-12-21T07:15:00Z'));
  await page.goto(base+'?g=114');
  assert.equal(await page.locator('.topbar').getByRole('button',{name:'Свободные аудитории'}).count(),0);
  await page.getByRole('button',{name:'Ещё',exact:true}).tap();
  await page.getByRole('dialog',{name:'Ещё'}).getByRole('button',{name:'Свободные аудитории'}).tap();
  const dialog=page.getByRole('dialog',{name:'Свободные аудитории'});
  const start=dialog.getByLabel('Начало'),end=dialog.getByLabel('Окончание');
  const room=dialog.getByRole('button',{name:/Аудитория 612,/});
  assert.equal(await start.inputValue(),'10:15');
  assert.equal(await end.inputValue(),'11:15');
  await dialog.getByRole('tab',{name:'6',exact:true}).tap();
  assert.equal(await room.count(),0);
  await start.fill('09:00');
  await room.waitFor();
  assert.equal(await end.inputValue(),'10:00');
  assert.match(await room.innerText(),/до 10:00/);
  await end.fill('10:01');
  await room.waitFor({state:'hidden'});
  await dialog.getByLabel('Дата',{exact:true}).fill('2027-02-01');
  await dialog.getByText(/нет данных о занятости/).waitFor();
  await dialog.getByRole('button',{name:'Сейчас'}).tap();
  await start.fill('12:00');
  await room.waitFor();
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await room.tap();
  await page.locator('.campus-map').waitFor();
  assert.equal(await dialog.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS Moscow time, floor filter, room boundaries, missing schedules and room map');
} finally { await browser.close(); }
