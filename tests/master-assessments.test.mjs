import test from 'node:test';
import assert from 'node:assert/strict';
import {masterAssessments} from '../scripts/master-assessments.mjs';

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
    [90,70,'28.12.26 10.00 д/в СМОИ 506'],[180,70,'ПМСА П-13'],
    [90,90,'101мф'],[180,90,'104вм']
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2026),[
    {group:'501',name:'Современные методы обработки изображений',control:['экзамен']},
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2025),[]);
});

test('Rotated non-integrated exam list keeps common subjects within the course and credits within the group',async()=>{
  const groups={130:{label:'130'},501:{label:'101мф'},730:{label:'130 ПОВС'},731:{label:'131 БД'},830:{label:'230 ПОВС'}};
  const source=pdf([
    [0,10,'1 курс ОБНОВЛЕНО 11.12.2026'],
    [0,20,'название'],[100,20,'преподаватель'],[140,20,'отчетность'],[165,20,'группа'],
    [0,40,'Философия науки'],[140,40,'экз'],[165,40,'1 курс'],[210,40,'11.01.2027'],
    [0,55,'Технологии'],[0,65,'баз данных'],[140,60,'зачёт'],[165,60,'130повс'],[210,60,'23.12.2026'],
  ],true);
  assert.deepEqual(await masterAssessments(source,[],groups,2026),[
    {group:'730',name:'Философия науки',control:['экзамен']},
    {group:'731',name:'Философия науки',control:['экзамен']},
    {group:'730',name:'Технологии баз данных',control:['зачёт']},
  ]);
  assert.deepEqual(await masterAssessments(source,[],groups,2025),[]);
});
