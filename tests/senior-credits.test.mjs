import assert from 'node:assert/strict';
import test from 'node:test';
import {assignCredits, creditRows} from '../scripts/senior-credits.mjs';

test('Ограничение группы в названии зачёта ФИИТ и исключение комиссии', () => {
  const shape = {
    horizontal:[8,14,20].map(y0=>({x0:1,x1:30,y0})),
    vertical:[1,15,30].map(x0=>({x0,y0:4,y1:20})),
  };
  const items = [
    {x:15,y:2,str:'Расписание зачетов 3 курс бакалавры ФИИТ'},
    {x:8,y:6,str:'Предмет'}, {x:24,y:6,str:'№ гр.'},
    {x:8,y:10,str:'Элементы функционального'}, {x:8,y:12,str:'анализа 341'},
    {x:8,y:18,str:'Алгебра КОМИССИЯ'},
  ];
  const rows = creditRows(items,shape);
  assert.deepEqual(assignCredits(rows,{341:{page:4},342:{page:4}}),[
    {group:'341',name:'Элементы функционального анализа',control:['зачёт']},
  ]);
});

test('Зачёты ограничены потоком и группой, не повторяются по числу попыток', () => {
  const row = {course:'4',page:1,name:'ООП',scope:'401,402,409, 441/2'};
  const groups = {401:{page:1},404:{page:1},409:{page:1},441:{page:4},301:{page:1}};
  assert.deepEqual(assignCredits([row,row],groups).map(e=>e.group),['401','409']);
  assert.deepEqual(assignCredits([{...row,scope:'4/1+ 4/2+323,442'}],groups).map(e=>e.group),['401','404','409']);
});
