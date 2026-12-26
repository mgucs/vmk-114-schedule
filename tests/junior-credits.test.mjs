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

const line = (y0,x0=0) => ({x0,x1:400,y0});
test('attempts use the date cell boundaries, not the nearest printed date or time slot',()=>{
  const rows=[
    header(18),item('113',231,23),item('114',252,23),
    item('21.12',210,42),item('Мат.анализ',231,31),item('Алгебра и',252,31),
    item('Практикум',252,56),item('Практикум',252,57),
    item('22.12',210,65),item('Мат.анализ',252,63),
    item('25.12',210,83),item('Мат.анализ',252,78),item('Алгебра и',252,88),
    item('26.12',210,102),item('ЭКЗАМЕН',252,100),item('ИСТОРИЯ',252,103),
  ];
  const lines=[line(25),line(45,220),line(60),line(75),line(95),line(110)];
  const entries=juniorCreditRows(rows,{114:{}},2026,lines);
  assert.deepEqual(entries.map(c=>[c.name,c.dates]),[
    ['Алгебра и геометрия',['2026-12-21','2026-12-25']],
    ['Математический анализ',['2026-12-22','2026-12-25']],
    ['Практикум на ЭВМ',['2026-12-21']],
  ]);
});

test('international dates can include a weekday, ambiguous or missing borders do not supply dates',()=>{
  const rows=[
    item('Зачеты. Группа 120. ОСЕНЬ 2026',290,78),
    item('Дата',80,117),item('Время',152,117),item('Дисциплина',265,117),
    item('21.12 понед.',80,195),item('Практикум на ЭВМ',265,165),
    item('22.12',80,260),item('23.12',80,300),item('БЖД',265,260),
    item('24.12 четверг',80,390),item('Русский язык',265,398),
  ];
  const entries=juniorCreditRows(rows,{120:{}},2026,[line(140),line(230),line(330)]);
  assert.deepEqual(entries.map(c=>[c.name,c.dates]),[
    ['Практикум на ЭВМ',['2026-12-21']],
    ['Безопасность жизнедеятельности',undefined],
    ['Русский язык',undefined],
  ]);
});

test('bookings stay in the individual subject row and group column, with multiple labs or split times',()=>{
  const rows=[
    header(18),item('209',231,23),item('210',252,23),
    item('23.12',210,42),item('10.00 ауд. 679',231,30),
    item('14',245,31),item('.35 ауд. 582',254,31),item('Практикум',252,35),
    item('10.00 ауд. 779, 780',252,51),item('Мат. анализ',252,55),
    item('24.12',210,70),item('Англ. язык',252,71),item('15.00',252,72),
    item('Шабловский А.А..786 16.00',252,74),item('Перцева З.Е. 73',252,77),
    item('25.12',210,93),item('Обыкнов. диф.',252,91),item('210',252,95),
  ];
  const lines=[line(25),line(45,220),line(60),line(85),line(110)];
  const entries=juniorCreditRows(rows,{210:{}},2026,lines);
  const [{roomBookings:math},{roomBookings:lab},{roomBookings:english},{roomBookings:ode}]=entries;
  assert.deepEqual(lab,[{date:'2026-12-23',room:'582',time:'14:35'}]);
  assert.deepEqual(math,['779','780'].map(room=>({date:'2026-12-23',room,time:'10:00'})));
  assert.deepEqual(english,['786','73'].map(room=>({date:'2026-12-24',room})));
  assert.equal(ode,undefined);
});

test('international bookings require an explicit room column and support paired computer labs',()=>{
  const rows=[
    item('Зачеты. Группа 242. ОСЕНЬ 2026',290,78),
    item('Дата',80,117),item('Время',152,117),item('Дисциплина',265,117),item('Ауд.',364,117),
    item('22.12',80,195),item('Практикум',265,165),item('10:30',152,165),item('МЗ-2 и 3',364,165),
    item('29.12',80,283),item('Офисные технологии',265,289),item('248',364,287),item('671',483,287),
  ];
  const [lab,office]=juniorCreditRows(rows,{242:{}},2026,[line(140),line(230),line(330)]);
  assert.deepEqual(lab.roomBookings,['МЗ-2','МЗ-3'].map(room=>({date:'2026-12-22',room,time:'10:30'})));
  assert.deepEqual(office.roomBookings,[{date:'2026-12-29',room:'248'}]);
});
