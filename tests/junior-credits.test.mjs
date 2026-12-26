import {test} from 'node:test';
import assert from 'node:assert/strict';
import {juniorCreditRows} from '../scripts/junior-credits.mjs';

const item = (str,cx,y) => ({str,cx,y,width:60});
const header = y => item('Расписание зачетов с 21.12.26 по 26.12.26',280,y);

test('junior credits stay in their column and stream, without exam notices or duplicated attempts', () => {
  const page = [
    header(18), item('101',231,23), item('102',252,23), item('103',274,23),
    item('БЖД',230,31),item('Мат.анализ',252,31),item('10.00 Англ. язык',273,45),
    item('ЭКЗАМЕН',231,55),item('ИСТОРИЯ',231,57),item('Мат.анализ',252,87),
    header(211), item('108',231,215), item('109',252,215),
    item('Практикум',231,236),item('на ЭВМ',231,239),
  ];
  const groups = {101:{},102:{},103:{},108:{}};
  const credits = juniorCreditRows(page,groups,2026);
  assert.deepEqual(credits.map(c=>[c.group,c.name]),[
    ['101','Безопасность жизнедеятельности'], ['102','Математический анализ'],
    ['103','Английский язык'], ['108','Практикум на ЭВМ'],
  ]);
  assert.ok(credits.every(c=>c.control[0]==='зачёт'));
  assert.deepEqual(juniorCreditRows(page,groups,2025),[]);
});

test('international student sheets use only the labelled subject column and group', () => {
  const page = [
    item('ЗАЧЕТЫ. ОСЕННИЙ СЕМЕСТР 2026г. ГРУППА 220',295,78),
    item('Дисциплина',265,117),item('ТВиМС',265,165),item('ОДУ',265,223),
    item('иностранный язык',265,321),item('(русский)',265,339),item('БЖД',469,397),
  ];
  const credits = juniorCreditRows(page,{220:{},242:{}},2026);
  assert.deepEqual(credits.map(c=>[c.group,c.name]),[
    ['220','Русский язык'],['220','Обыкновенные дифференциальные уравнения'],
    ['220','Теория вероятностей и математическая статистика'],
  ]);
  assert.deepEqual(juniorCreditRows(page,{242:{}},2026),[]);
  assert.deepEqual(juniorCreditRows(page,{220:{}},2027),[]);
});
