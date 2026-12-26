import test from 'node:test';
import assert from 'node:assert/strict';
import {masterAssessments,matchMasterCredits} from '../scripts/master-assessments.mjs';

// Tiny PDF.js text and line fixtures. No network or exam PDFs required.
function pdf(rows,rotate=false) {
  const page={
    view:[0,0,300,200],
    getViewport:()=>({convertToViewportPoint:(x,y)=>rotate?[y,x]:[x,y]}),
    getTextContent:()=>({items:rows.map(([x,y,str])=>({str, width:10, transform:[1,0,0,1,...(rotate?[y,x]:[x,y])]}))}),
    getOperatorList:()=>{
      const rects=[0,80,160].flatMap(x=>[40,60,80,100].map(y=>[x,200-y-20,80,20]));
      return {fnArray:[1,3],argsArray:[[rects.map(()=>2),rects.flat()],[]]};
    },
  };
  return {OPS:{constructPath:1,rectangle:2,fill:3},getDocument:()=>({promise:{numPages:1,getPage:()=>page,destroy(){}}})};
}

test('Master exam grids require matching department headers at both ends of a column and the right year',async()=>{
  const groups={101:{label:'101'},501:{label:'101мф',lessons:[{title:'Современные методы обработки изображений'}]},503:{label:'103 втм'}};
  const source=pdf([
    [0,10,'ЗИМНЯЯ ЭКЗАМЕНАЦИОННАЯ СЕССИЯ'],[0,20,'2026/2027'],
    [90,50,'101'],[102,50,'мф'],[180,50,'103втм'],
    [5,70,'25–29.12.2026'],[90,70,'28.12.26 10.00 д/в СМОИ 506'],[180,70,'ПМСА П-13'],
    [90,90,'101мф'],[180,90,'104вм']
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2026),[
    {group:'501',name:'Современные методы обработки изображений',control:['экзамен'],dates:['2026-12-28'],
      roomBookings:[{date:'2026-12-28',room:'506',time:'10:00'}]},
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2025),[]);
});

test('Master exam dates follow the physical row including split PDF dates',async()=>{
  const groups={501:{label:'101мф'},503:{label:'103 втм'}};
  const source=pdf([
    [0,10,'ЗИМНЯЯ ЭКЗАМЕНАЦИОННАЯ СЕССИЯ'],[0,20,'2026/2027'],
    [90,50,'101мф'],[180,50,'103втм'],
    [5,68,'0'],[15,68,'6.01.2'],[25,68,'7'],[5,75,'ср.'],[90,70,'СМОИ 506'],[180,70,'ПМСА П-13'],
    [90,90,'101мф'],[180,90,'103втм'],
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2026),[
    {group:'501',name:'СМОИ',control:['экзамен'],dates:['2027-01-06'],roomBookings:[{date:'2027-01-06',room:'506'}]},
    {group:'503',name:'ПМСА',control:['экзамен'],dates:['2027-01-06'],roomBookings:[{date:'2027-01-06',room:'П-13'}]},
  ]);
});

test('A published default exam time only applies to cells without their own time',async()=>{
  const groups={501:{label:'101мф'},503:{label:'103 втм'}};
  const source=pdf([
    [0,10,'ЗИМНЯЯ ЭКЗАМЕНАЦИОННАЯ СЕССИЯ'],[0,20,'2026/2027'],[0,30,'НАЧАЛО ЭКЗАМЕНОВ 9.00'],
    [90,50,'101мф'],[180,50,'103втм'],
    [5,68,'06.01.27'],[90,70,'СМОИ 506'],[180,70,'11.00 ПМСА П-13'],
    [90,90,'101мф'],[180,90,'103втм'],
  ]);
  const rows=await masterAssessments(source,[],groups,2026);
  assert.deepEqual(rows.flatMap(r=>r.roomBookings),[
    {date:'2027-01-06',room:'506',time:'09:00'},
    {date:'2027-01-06',room:'П-13',time:'11:00'},
  ]);
});

test('Rotated non-integrated exam list keeps common subjects within the course and credits within the group',async()=>{
  const groups={130:{label:'130'},501:{label:'101мф'},730:{label:'130 ПОВС'},731:{label:'131 БД'},830:{label:'230 ПОВС'}};
  const source=pdf([
    [0,10,'1 курс ОБНОВЛЕНО 11.12.2026'],
    [0,20,'название'],[100,20,'преподаватель'],[140,20,'отчетность'],[165,20,'группа'],
    [0,40,'Философия науки'],[140,40,'экз'],[165,40,'1 курс'],[210,40,'28 декабря 10:00'],
    [0,55,'Технологии'],[0,65,'баз данных'],[140,60,'зачёт'],[165,60,'130повс'],[210,60,'23.12.2026, 17:00,'],
    [0,80,'Сети'],[140,80,'экз'],[165,80,'130повс'],[210,76,'12.01.2027, 13.01.2027'],[210,83,'16:00, ауд. 682'],
    [0,100,'Анализ'],[140,100,'экз'],[165,100,'131бд'],[210,100,'08.01.2026, 11:00, ауд. 508'],
    [0,120,'Алгебра'],[140,120,'экз'],[165,120,'131бд'],[210,120,'11.01.2027'],
  ],true);
  assert.deepEqual(await masterAssessments(source,[],groups,2026),[
    {group:'730',name:'Философия науки',control:['экзамен'],dates:['2026-12-28']},
    {group:'731',name:'Философия науки',control:['экзамен'],dates:['2026-12-28']},
    {group:'730',name:'Технологии баз данных',control:['зачёт'],dates:['2026-12-23']},
    {group:'730',name:'Сети',control:['экзамен'],dates:['2027-01-12','2027-01-13'],
      roomBookings:[{date:'2027-01-12',room:'682',time:'16:00'},{date:'2027-01-13',room:'682',time:'16:00'}]},
    {group:'731',name:'Анализ',control:['экзамен']},
    {group:'731',name:'Алгебра',control:['экзамен'],dates:['2027-01-11']},
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2025),[]);
});

test('Multiple dated credit attempts are combined without commissions or another stream',()=>{
  const name='История и методология прикладной математики и информатики';
  const info={page:1,lessons:[{title:name,detail:'Разборов А.Г.'}]};
  const groups={610:info,611:{...info,page:2}};
  const item=(str,x,y)=>({str,x,y,width:18});
  const row=(day,y,stream)=>[item(day+'.12',159,y-4),item('11.00',190,y),item(name+'. '+stream+' поток',216,y),item('Разборов А.Г.',326,y)];
  const inputs=[item('Магистратура',200,545),item('2 курс',262,572),item('Предмет',256,611),
    item('Ауд.',411,611),...row('22',650,1),item('П-14',408,650),...row('23',690,1),item('526-б',409,689),
    ...row('25',730,2),...row('29',770,1),item('КОМИССИЯ',216,777),item('П-8',412,770)];
  assert.deepEqual(matchMasterCredits(inputs,groups,2026),[
    {group:'610',name,control:['зачёт'],dates:['2026-12-22','2026-12-23'],
      roomBookings:[{date:'2026-12-22',room:'П-14',time:'11:00'},{date:'2026-12-23',room:'526б',time:'11:00'}]},
    {group:'611',name,control:['зачёт'],dates:['2026-12-25']},
  ]);
});
