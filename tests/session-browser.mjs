import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {root,setup} from './browser-config.mjs';

const snapshot=JSON.parse(await readFile(root+'/source.json','utf8'));
snapshot.faculty={archive:[{
  title:'Зимняя сессия 2025/26',season:'winter',year:2025,exams:{},credits:{},
  lists:{114:[{name:'Практикум на ЭВМ',control:['зачёт с оценкой']}]},
  sources:[
    {label:'Перечень ПМИ',url:'https://cs.msu.ru/pmi.pdf',groups:['114']},
    {label:'Перечень ФИИТ',url:'https://cs.msu.ru/fiit.pdf',groups:['141']},
  ],
}]};
const {browser,base}=await setup((name,res)=>{
  if(name!=='source.json')return false;
  res.end(JSON.stringify(snapshot));
  return true;
});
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
    // The entire session pane slides in on the first visit. Its transform
    // also affects the panel's bounding box during that transition.
    await page.waitForFunction(()=>{
      const pager=document.querySelector('.session-pager');
      const pane=pager?.closest('[data-dock-pane]');
      return pager && [...(pane?.getAnimations()??[]),...pager.getAnimations({subtree:true})]
        .every(a=>a.playState!=='running');
    });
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
  const subjects=()=>panel.locator('.session-subjects strong').allTextContents();
  const credits=await subjects();
  assert.equal(credits.length,new Set(credits).size);
  assert(credits.includes('Алгебра и геометрия') && credits.includes('Практикум на ЭВМ'));
  assert.equal(await page.locator('.session .agenda-day,.session .agenda-gap').count(),0);
  const datesOf=subject=>panel.locator('li').filter({has:page.getByText(subject,{exact:true})}).locator('time').evaluateAll(nodes=>nodes.map(el=>el.dateTime));
  assert.deepEqual(await datesOf('Алгебра и геометрия'),['2026-12-21','2026-12-25','2026-12-26']);
  assert.deepEqual(await datesOf('Практикум на ЭВМ'),['2026-12-21','2026-12-24','2026-12-26']);
  await panel.getByText('21, 24, 26 декабря',{exact:true}).waitFor();
  const first=await panel.locator('.session-subjects li').first().boundingBox();
  await swipe(first.x+first.width-16,first.y+first.height/2,-190);
  await expectPage('Экзамены');
  const exams=await subjects();
  assert(exams.includes('История России') && exams.includes('Алгебра и геометрия'));
  assert(!exams.includes('Практикум на ЭВМ'));
  assert.deepEqual(await datesOf('Алгебра и геометрия'),['2027-01-06']);
  await swipe(310,320,-155,0,true);
  await expectPage('Экзамены');
  await swipe(310,320,-155);
  await expectPage('Комиссии');
  assert((await subjects()).includes('Английский язык'));
  assert.deepEqual(await datesOf('Английский язык'),['2026-12-28']);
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
    const lens=document.querySelector('.session-controls vmk-glass-segmented')?.shadowRoot?.querySelector('[part=lens]');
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
  await page.locator('.session-compare button').first().click();
  await page.getByText('К текущей сессии',{exact:false}).waitFor();
  assert.equal(await page.locator('.session time').count(),0);
  assert.equal(await page.locator('.session-subjects strong').innerText(),'Практикум на ЭВМ');
  assert.equal(await page.locator('.session-subjects small').innerText(),'Зачёт с оценкой');
  assert.equal(await page.locator('.session-sources a').getAttribute('href'),'https://cs.msu.ru/pmi.pdf');
  await page.getByText('К текущей сессии',{exact:false}).click();
  await expectPage('Зачёты');
  assert.deepEqual(await subjects(),credits);
  assert.deepEqual(errors,[]);
  console.log('PASS session subjects, archive, gestures, glass, keyboard and reduced motion');
} finally { await browser.close(); }
