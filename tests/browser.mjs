import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {root,setup} from './browser-config.mjs';

const snapshot=JSON.parse(await readFile(root+'/source.json','utf8'));
const shell=JSON.parse(await readFile(root+'/precache.json','utf8'));
const optional=/^(map\/|vendor\/pdf|assets\/(campus-map|pdf-viewer|session|personal|useful|term-calendar|term-stats)-)/;
assert(!Object.keys(shell).some(name=>optional.test(name)));
const requests=[];
let mode='ok', served=structuredClone(snapshot);
const {browser,base}=await setup((name,res)=>{
  requests.push(name);
  if(mode==='offline'){res.writeHead(503);res.end();return true;}
  if(name!=='source.json')return false;
  if(mode==='unavailable')res.writeHead(503);
  res.end(JSON.stringify(mode==='corrupt'?{schema:2}:served));
  return true;
});
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(9000);
  page.on('pageerror',error=>errors.push(error.message));
  const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const current=page.locator('.pager .slide.current');
  const dialog=page.getByRole('dialog');
  const close=async()=>{await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});};
  const more=async name=>{await btn('Ещё').click();await dialog.getByRole('button',{name}).click();};
  const status=async()=>{await btn('Ещё').click();await page.locator('.more-status').click();await page.getByRole('dialog',{name:'Актуальность расписания'}).waitFor();};
  const refresh=async()=>{
    await status();
    await btn('Обновить',dialog).click();
    await btn('Обновить',dialog).waitFor();
    await close();
  };
  // Simulate the old worker's mandatory cache. Preserve matching plans without another download.
  await page.goto(base+'favicon.svg');
  await page.evaluate(async base=>{
    const url=base+'map/f1.jpg';
    const old=await caches.open('vmk114-shell-legacy');
    const plan=await fetch(url);
    const digest=await crypto.subtle.digest('SHA-256',await plan.clone().arrayBuffer());
    const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('').slice(0,16);
    await old.put(url,plan);
    await old.put(base+'precache.json',Response.json({'map/f1.jpg':hash}));
    await old.put(base+'cache-created',new Response('1'));
  },base);
  requests.length=0;
  await page.clock.setFixedTime(new Date('2026-09-25T06:10:00Z'));
  await page.goto(base+'?g=114');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.waitForFunction(()=>!!JSON.parse(localStorage.getItem('vmk-v2'))?.syncedAt);
  await status();
  await dialog.getByText('работает',{exact:true}).waitFor();
  assert(await dialog.getByRole('link',{name:'История проверок'}).isVisible());
  await close();
  assert(requests.includes('latest.pdf'));
  assert.equal(await page.locator('.message').count(),0,'no update notification for the bundled schedule');
  assert(!requests.some(name=>optional.test(name)), 'loading the schedule must not fetch optional assets');
  assert(await page.evaluate(async()=>{
    const old=await caches.open('vmk114-shell-legacy');
    const optional=await caches.open('vmk114-optional-v1');
    return !(await old.match('map/f1.jpg')) && !!await optional.match('map/f1.jpg',{ignoreSearch:true});
  }));
  assert.equal(await page.locator('html').getAttribute('data-theme'),'msu');
  assert.match(await page.locator('.now-bar').innerText(),/1 ч 20 мин/);
  assert.equal(await current.locator('.lesson.current').count(),1);
  await more('Подгруппа');
  await page.getByLabel('Практикум на ЭВМ',{exact:true}).selectOption({label:'Панфёров А.А.'});
  await btn('Сохранить выбор').click();
  await page.reload();
  await current.locator('.room').filter({hasText:'682'}).waitFor();
  assert.equal(await current.locator('.room').filter({hasText:'613'}).count(),0);
  await btn('Группа 114, сменить').click();
  await btn('142',dialog).click();
  await page.reload();
  await btn('Группа 142, сменить').click();
  await btn('114',dialog).click();
  await current.locator('.absence-button').first().click();
  await current.locator('.lesson').first().locator('h3').click();
  const task='Подготовить вопросы к занятию';
  await page.getByLabel('Домашнее задание').fill(task);
  await btn('Сохранить').click();
  await more('Задания · 1');
  await btn('Отметить выполненным').click();
  await close();
  await more('Пропуски');
  await dialog.locator('time[datetime="2026-09-25"]').waitFor();
  await close();
  console.log('PASS initial requests, clock, group selection, subgroups, absences and homework');

  await current.locator('button.room').first().click();
  await page.locator('.campus-map').waitFor();
  await page.getByLabel('Поиск на карте').fill('диетка');
  await page.getByRole('option',{name:/Диетка/}).first().click();
  await page.getByRole('tab',{name:'3D',exact:true}).click();
  await page.locator('.scene-view[data-model-ready=true]').waitFor();
  await page.getByRole('tab',{name:'PDF',exact:true}).click();
  await page.waitForFunction(async()=> (await (await caches.open('vmk114-optional-v1')).keys()).some(r=>r.url.includes('.jpg')&&!r.url.includes('f1.jpg')));
  await page.locator('.map-back').click();
  const model=requests.find(n=>n.endsWith('.glb')), plan=requests.find(n=>n.endsWith('.jpg')&&n.startsWith('map/'));
  assert(model && plan);
  const hits=()=>requests.filter(n=>n===model||n===plan).length;
  const before=hits();
  const checkMap=()=>page.evaluate(async names=>Promise.all(names.map(async name=>(await (await fetch(name,{cache:'reload'})).arrayBuffer()).byteLength)),[model,plan]);
  const sizes=await checkMap();
  assert(sizes.every(size=>size>1000));
  assert.equal(hits(),before,'cache hits must not reach the server');
  const pdf=async()=>{
    await more('PDF расписания');
    await dialog.locator('canvas').first().waitFor();
    await btn('Закрыть',dialog).click();
  };
  await pdf();
  mode='offline';await context.setOffline(true);
  await page.reload();
  await current.locator('.absence-button[aria-pressed=true]').waitFor();
  await current.locator('.homework-button.has-task').click();
  assert.equal(await page.getByLabel('Домашнее задание').inputValue(),task);
  await page.keyboard.press('Escape');
  await pdf();
  assert.deepEqual(await checkMap(),sizes);
  await page.getByRole('navigation').getByRole('tab',{name:'Сессия'}).click();
  await page.getByText(/Раздел не загрузился/).waitFor();
  await page.getByRole('navigation').getByRole('tab',{name:'Расписание'}).click();
  await current.locator('.lesson.current').waitFor();
  console.log('PASS on-demand models, plans and PDF.js, offline reload and unavailable section recovery');

  mode='ok';await context.setOffline(false);
  await page.reload();
  await refresh();
  await page.getByText('Изменений нет',{exact:true}).waitFor();
  await btn('Закрыть уведомление').click();
  const lesson=served.schedule.groups['114'].lessons.find(l=>l.id==='4-10:40');
  lesson.detail='Морозова В.А. 999';lesson.raw=lesson.title+'\n'+lesson.detail;
  served.attemptedAt=served.checkedAt=new Date(Date.parse(snapshot.attemptedAt)+1000).toISOString();
  served.history=[{date:'26.09.2026',previousDate:served.date,detectedAt:served.attemptedAt,pdfChanged:true,
    changes:{'114':[{id:lesson.id,day:4,start:lesson.start,title:lesson.title,before:'x',after:lesson.raw,details:['Аудитория: 507 → 999']}]}}];
  await refresh();
  const changed=current.locator('.room').filter({hasText:'999'});
  await changed.waitFor();
  await page.locator('.message-more').click();
  await dialog.getByText('Расписание от 26.09.2026').waitFor();
  await close();
  for(const failure of ['unavailable','corrupt']){
    mode=failure;await refresh();
    await page.locator('.heading button.status').getByText('Не удалось получить обновления').waitFor({state:'attached'});
    assert.equal(await changed.count(),1);
  }
  mode='ok';served.status='error';served.error='Тест: ВМК недоступен';
  served.attemptedAt=new Date(Date.parse(snapshot.attemptedAt)+2000).toISOString();
  await refresh();
  await page.locator('.heading button.status').getByText('Не удалось проверить ВМК').waitFor({state:'attached'});
  mode='offline';await context.setOffline(true);await page.reload();
  await changed.waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS updated room, history, corrupt data, source failures and last good offline snapshot');
} finally {await browser.close();}
