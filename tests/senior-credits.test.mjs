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

test('Общая ячейка даты над двумя строками, отдельные группы и несколько попыток', () => {
  const shape = {
    horizontal:[8,14,20,26,32,38].map(y0=>({x0:y0===14?15:1,x1:50,y0})),
    vertical:[1,15,35,50].map(x0=>({x0,y0:4,y1:38})),
  };
  const items = [
    {x:25,y:2,str:'Расписание зачетов 3 курс 2 поток'},
    {x:8,y:6,str:'Дата'}, {x:25,y:6,str:'Предмет'}, {x:42,y:6,str:'№ гр.'},
    {x:8,y:13,str:'21.12'}, {x:8,y:16,str:'понед.'},
    {x:25,y:11,str:'Алгебра'}, {x:42,y:11,str:'311'},
    {x:25,y:17,str:'Анализ'}, {x:42,y:17,str:'312'},
    {x:8,y:23,str:'22.12'}, {x:25,y:23,str:'Алгебра'},
    {x:8,y:29,str:'28.12'}, {x:25,y:29,str:'Алгебра КОМИССИЯ'},
    {x:25,y:35,str:'Без даты'},
  ];
  const rows=creditRows(items,shape,2026);
  const groups={311:{page:2},312:{page:2}};
  const entries=assignCredits([...rows.reverse(),...rows],groups);
  const dates=(group,name)=>entries.find(e=>e.group===group && e.name===name)?.dates;
  assert.deepEqual(dates('311','Алгебра'),['2026-12-21','2026-12-22']);
  assert.deepEqual(dates('312','Алгебра'),['2026-12-22']);
  assert.deepEqual(dates('312','Анализ'),['2026-12-21']);
  assert.equal(dates('311','Без даты'),undefined);
  assert.equal(entries.length,5);
});

test('Занятость следует колонкам аудитории и времени, комиссии сохраняются отдельно',()=>{
  const shape={
    horizontal:[8,14,20,26,32].map(y0=>({x0:1,x1:61,y0})),
    vertical:[1,13,25,37,49,61].map(x0=>({x0,y0:4,y1:32})),
  };
  const items=[{x:31,y:2,str:'Расписание зачетов 4 курс 1 поток'}];
  const row=(y,...values)=>values.forEach((str,k)=>items.push({x:7+12*k,y,str}));
  row(6,'Дата','Время','Предмет','Ауд.','№ гр.');
  row(11,'19.12','9.00–10.30','ООП','П-8а','401');
  row(17,'21.12','уточняется','ООП','510','401');
  row(23,'23.12','11.00','СКиПОД','','401');
  row(29,'28 .12','9.00','СКиПОД КОМИССИЯ','П-13','401');
  const rows=creditRows(items,shape,2026);
  const entries=assignCredits([...rows,...rows],{401:{page:1},402:{page:1}});
  assert.deepEqual(entries,[
    {group:'401',name:'ООП',control:['зачёт'],dates:['2026-12-19','2026-12-21'],roomBookings:[
      {date:'2026-12-19',time:'09:00',end:'10:30',room:'П-8а'},
      {date:'2026-12-21',room:'510'},
    ]},
    {group:'401',name:'СКиПОД',control:['зачёт'],dates:['2026-12-23']},
    {group:'401',roomBookings:[{date:'2026-12-28',room:'П-13',time:'09:00'}]},
  ]);
});
