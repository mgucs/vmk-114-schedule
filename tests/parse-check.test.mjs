import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import * as pdfjs from '../public/vendor/pdf.mjs';
import {parseAll, readQualifiers} from '../public/parser.mjs';
import {checkTable, lessonWarnings} from '../lib/parse-check.mjs';
import {groupSchedule, ruleActive, teacherRows} from '../lib/schedule-model.mjs';
import {applyAnnouncedLessons} from '../lib/announced-lessons.mjs';
import {lessonsOn} from '../lib/day-glance.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../public/vendor/pdf.worker.mjs', import.meta.url).href;

test('qualifier dates exist in the calendar, including the next academic-year February', () => {
  const q = (text, year=2026) => readQualifiers(text, year, '10:30', '12:05').rule;
  for (const text of ['с 31 сентября Алгебра', 'до 31.02 Алгебра', 'только 31.09 Алгебра', 'с 29 февраля Алгебра'])
    assert.equal(q(text), null, text);
  assert.deepEqual(q('с 29 февраля Алгебра', 2027), {from:'2028-02-29'});
  assert.deepEqual(q('до 30.09 Алгебра'), {until:'2026-09-30'});
  assert.equal(q('только 31.09, 30.09 Алгебра'), null, 'a malformed list is not partially accepted');
});

test('dates and times written into a subject line', () => {
  const q = (text, start='10:30', end='12:05') => readQualifiers(text, 2026, start, end);
  const cases = [
    ['16.50-18.20 Физическая культура', 'Физическая культура', '16:50', '18:20', null, '16:20', '17:55'],
    ['с 12.15 Конс. Практикум на ЭВМ', 'Конс. Практикум на ЭВМ', '12:15', '14:25', null, '12:50', '14:25'],
    ['с 11.00 Русский язык', 'Русский язык', '11:00', '12:05', null],
    ['с 10.09 История России', 'История России', '10:30', '12:05', {from:'2026-09-10'}],
    ['10.09 История России', 'История России', '10:30', '12:05', {from:'2026-09-10'}],
    ['с октября Основы', 'Основы', '10:30', '12:05', {from:'2026-10-01'}],
    ['с 3 октября 9.00 Основы российской государственности', 'Основы российской государственности', '09:00', '10:20', {from:'2026-10-03'}, '08:45', '10:20'],
    // The same cell copied into the next row keeps that row's time.
    ['с 3 октября 9.00 Основы российской государственности', 'Основы российской государственности', '10:30', '12:05', {from:'2026-10-03'}],
    ['5, 12, 19, 26.09 Алгебра и геометрия', 'Алгебра и геометрия', '10:30', '12:05', {dates:['2026-09-05','2026-09-12','2026-09-19','2026-09-26']}],
    ['Алгебра (только 5.09, 12.09 и 3.10)', 'Алгебра', '10:30', '12:05', {dates:['2026-09-05','2026-09-12','2026-10-03']}],
    ['12 и 19 сентября Алгебра', 'Алгебра', '10:30', '12:05', {dates:['2026-09-12','2026-09-19']}],
    ['только 7 ноября Алгебра', 'Алгебра', '10:30', '12:05', {dates:['2026-11-07']}],
    ['Английский язык до 15 октября', 'Английский язык', '10:30', '12:05', {until:'2026-10-15'}],
    ['с 15.10 по 20.12 Английский язык', 'Английский язык', '10:30', '12:05', {from:'2026-10-15', until:'2026-12-20'}],
    ['с 12 января Алгебра', 'Алгебра', '10:30', '12:05', {from:'2027-01-12'}],
    ['Практикум на ЭВМ', 'Практикум на ЭВМ', '10:30', '12:05', null],
  ];
  for (const [text, title, start, end, rule, rowStart, rowEnd] of cases)
    assert.deepEqual(q(text, rowStart, rowEnd), {title, start, end, rule}, text);
  assert.equal(ruleActive({from:'2026-10-15', until:'2026-12-20'}, '2026-12-21'), false);
  assert.equal(ruleActive({until:'2026-10-15'}, '2026-10-15'), true);
});

test('every saved VMK PDF parses without a single doubtful place', async () => {
  for (const name of ['schedule.pdf', 'schedule-2409.pdf', 'schedule-2909.pdf', 'schedule-0110.pdf']) {
    const {groups} = await parseAll(pdfjs, await readFile(new URL(`./fixtures/${name}`, import.meta.url)));
    assert.deepEqual(checkTable(groups), [], name);
  }
});

test('27 November grid agrees with the four PDF pages, including rooms and both FIIT consultations', async () => {
  const table = await parseAll(pdfjs, await readFile(new URL('./fixtures/schedule-2711.pdf', import.meta.url)));
  const counts = Object.fromEntries(Object.entries(table.groups).map(([group,{lessons}])=>[
    group, Array.from({length:6},(_,day)=>lessons.filter(l=>l.day===day).length).join(''),
  ]));
  // Entries read from the PDF columns, Monday through Saturday, including interfaculty courses.
  assert.deepEqual(counts, {
    101:'543530',102:'543540',103:'554530',104:'534550',105:'544530',106:'454532',107:'544530',
    108:'554530',109:'554440',110:'544550',111:'544550',112:'544450',113:'544530',114:'354432',
    115:'534450',116:'454540',117:'544440',118:'344352',119:'454450',120:'324550',141:'754540',142:'754560',
  });
  assert.deepEqual(checkTable(table.groups), []);
  const lab = (group,id) => teacherRows(table.groups[group].lessons.find(l=>l.id===id).detail);
  assert.deepEqual(lab('104','0-14:35'), [{teacher:'Гуляев Д.А.',room:'МЗ-1',note:''},{teacher:'Кулагин А.В.',room:'МЗ-0',note:''}]);
  assert.deepEqual(lab('109','1-14:35'), [{teacher:'Грацианова Т.Ю.',room:'248',note:''},{teacher:'Елисеева М.',room:'',note:''}]);
  assert.deepEqual(lab('118','1-14:35'), [{teacher:'Потапова Н.М.',room:'785',note:''},{teacher:'Перцева З.Н.',room:'71',note:''}]);
  for (const group of ['141','142']) {
    const rows = table.groups[group].lessons.filter(l=>l.day===0 && l.start==='14:35' && l.type==='consultation');
    assert.deepEqual(rows.map(l=>[l.title,l.detail,l.room]), [
      ['Консультация. Алгебра и аналитическая геометрия','Мокроусов Илья Сергеевич','510'],
      ['Консультация. Математический анализ','Фоменко Татьяна Николаевна','510'],
    ]);
  }

  const adjusted = applyAnnouncedLessons(table);
  assert.strictEqual(adjusted.groups['113'],table.groups['113']);
  const schedule = groupSchedule(adjusted,'114');
  assert.equal(lessonsOn(schedule,'2026-11-25')[0].title,'Алгоритмы и алгоритмические языки');
  assert.ok(lessonsOn(schedule,'2026-12-01').some(l=>l.title==='Алгоритмы и алгоритмические языки'));
  for (const date of ['2026-12-02','2026-12-09','2026-12-16']) {
    const [first,second] = lessonsOn(schedule,date);
    assert.deepEqual([first.title,first.start,first.end,first.room,first.detail], ['Линейная алгебра','09:00','10:20','','']);
    assert.equal(second.start,'10:30');
    assert.ok(!lessonsOn(schedule,date).some(l=>l.title==='Алгоритмы и алгоритмические языки'));
  }
  assert.strictEqual(applyAnnouncedLessons(adjusted),adjusted);
});

test('the self-check catches what a misread PDF looks like', () => {
  const l = (o) => ({id:'5-08:45', day:5, start:'08:45', end:'10:20', title:'Алгебра', detail:'', room:'', type:'class', rule:null, raw:'', ...o});
  assert.match(lessonWarnings(l({title:'с 3 октября 9.00 Основы'}), '101').join(), /цифры/);
  assert.match(lessonWarnings(l({id:'5-08:45-2', title:'Ляховенко О.И.'}), '101').join(), /инициалы|две записи/);
  assert.match(lessonWarnings(l({title:'актикум на ЭВМ'}), '110').join(), /маленькой буквы/);
  assert.deepEqual(lessonWarnings(l({id:'5-08:45-2'}), '141'), [], 'ФИИТ alternates by weeks');
  assert.match(lessonWarnings(l({rule:{from:'2026-15-12'}}), '110').join(), /несуществующая дата/);
  assert.deepEqual(lessonWarnings(l({title:'Русский язык 142 /1'}), '142'), []);
  assert.match(lessonWarnings(l({title:'Русский язык 142 /1'}), '141').join(), /цифры/);
  const overlap = checkTable({'101':{page:1, lessons:[l({}), l({id:'5-09:00', start:'09:00', title:'Матанализ'})]}});
  assert.match(overlap[0].text, /пересекается/);
});
