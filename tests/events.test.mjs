import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EVENTS, eventsOf, eventsOn} from '../lib/events.mjs';
import {announcedCredits, announcedTime} from '../lib/announced-credits.mjs';

test('announced events: a real date, a known kind, a group and a title each', () => {
  for (const e of EVENTS) {
    assert.match(e.date, /^20\d\d-\d\d-\d\d$/, e.title);
    assert.equal(new Date(e.date + 'T12:00:00Z').toISOString().slice(0, 10), e.date, e.title);
    assert.ok(['test', 'colloquium', 'extra', 'quiz'].includes(e.kind), e.title);
    assert.match(e.group, /^\d{3}$/, e.title);
    assert.ok(e.title && e.subject, e.date);
  }
});
test('events belong to their group only, in date order', () => {
  for (const group of new Set(EVENTS.map(e => e.group))) {
    const list = eventsOf(group);
    assert.ok(list.every(e => e.group === group));
    assert.deepEqual(list.map(e => e.date), list.map(e => e.date).sort());
    for (const e of list) assert.ok(eventsOn(group, e.date).includes(e));
  }
  assert.equal(eventsOf('000').length, 0);
});

test('the algorithms colloquium appears for group 114 on 1 December', () => {
  assert.ok(eventsOn('114','2026-12-01').some(event=>event.kind==='colloquium' && event.subject==='Алгоритмы и алгоритмические языки'));
  assert.deepEqual(eventsOn('113','2026-12-01'),[]);
});

test('December tests appear on their announced dates for group 114', () => {
  assert.deepEqual(eventsOn('114','2026-12-05').map(e=>e.title),['Контрольная по матанализу']);
  assert.deepEqual(eventsOn('114','2026-12-12').map(e=>e.title),['Контрольная по линейной алгебре']);
  assert.deepEqual(eventsOn('113','2026-12-05'),[]);
});

test('group 114 December announcement is scoped to this year and yields to the official credits', () => {
  const entries = announcedCredits('114',2026);
  assert.equal(entries.length,14);
  assert.deepEqual(entries.filter(e=>e.date==='2026-12-26').map(announcedTime),['10:00–12:00','14:00']);
  assert.deepEqual(announcedCredits('114',2026,[{date:'2026-12-21'}]),entries.filter(e=>e.retake || e.commission));
  assert.deepEqual(announcedCredits('113',2026),[]);
  assert.deepEqual(announcedCredits('114',2025),[]);
});

test('group 114 math announcements and December rooms match the group notices',()=>{
  for (const [day,kind] of [[16,'extra'],[18,'quiz'],[19,'test']]) {
    const date='2026-12-'+day;
    assert.deepEqual(eventsOn('114',date).map(e=>[e.kind,e.subject]),[[kind,'Математический анализ']]);
    assert.deepEqual(eventsOn('113',date),[]);
  }
  const entries=announcedCredits('114',2026);
  assert.deepEqual(entries.filter(e=>e.commission).map(e=>[e.date,e.time,e.room]),[
    ['2026-12-28','09:00','П-13, МЗ'],['2026-12-28','14:00','783'],
    ['2026-12-29','09:00','П-13'],['2026-12-30','10:00','П-14']]);
  assert.deepEqual(entries.filter(e=>e.subject==='БЖД').map(e=>[e.date,announcedTime(e),e.room]),[['2026-12-23','14:00–16:00','614']]);
  assert.deepEqual(entries.filter(e=>e.teacher==='Буничева А.Я.').map(e=>e.room),['609','607']);
  assert.deepEqual(entries.filter(e=>e.teacher==='Морозова В.А.').map(e=>e.room),['612','612','612']);
  assert.equal(entries.find(e=>e.teacher==='Шабловский А.А.').room,'786');
});

test('math exam questions retain the original numbering in nine topic sections', async()=>{
  const {examQuestionLists}=await import('../lib/exam-questions.ts');
  const sheets=examQuestionLists.filter(l=>l.group==='114' && l.season==='winter' && l.year===2026);
  const math=sheets.find(l=>l.subject==='Математический анализ');
  assert.equal(math.sections.length,9);
  let number=1;
  for (const section of math.sections) {
    assert.equal(section.start,number);
    number+=section.questions.length;
  }
  assert.equal(number-1,42);
  assert.match(math.sections.at(-1).questions.at(-1),/касательных/);
  assert.equal(sheets.find(l=>l.subject==='Алгебра и геометрия').sections.flatMap(s=>s.questions).length,80);
});

test('phone calendar has Moscow times, no guessed commission end and no leaks to other groups', async()=>{
  const {calendarFile}=await import('../lib/calendar.mjs');
  const file=group=>calendarFile({year:2026,group,lessons:[]},{},new Date(),{events:eventsOf(group)}).replaceAll('\r\n ','');
  const ics=file('114');
  assert(ics.includes('DTSTART;VALUE=DATE:20261216'));
  assert(ics.includes('DTSTART;TZID=Europe/Moscow:20261223T140000\r\nDTEND;TZID=Europe/Moscow:20261223T160000'));
  const commission=ics.split('BEGIN:VEVENT').find(s=>s.includes('20261230T100000'));
  assert(commission.includes('П-14') && commission.includes('Комиссия') && !commission.includes('DTEND'));
  assert(!file('113').includes('20261230T100000'));
});

test('January timetable covers each first-year group, with the time overrides for FIIT and history',async()=>{
  const {announcedSession}=await import('../lib/announced-credits.mjs');
  const get=g=>announcedSession(String(g),2026).filter(e=>e.exam);
  for (const g of [...Array.from({length:20},(_,i)=>101+i),141,142]){
    const exams=get(g);
    assert.equal(new Set(exams.map(e=>e.date)).size,g>=140?5:4);
    assert(exams.every(e=>e.room && e.date.startsWith('2027-01-')));
  }
  assert.deepEqual(get(114).map(e=>[e.date,e.time,e.room]),[
    ['2027-01-06','09:00','П-5'],['2027-01-12','09:00','П-6'],
    ['2027-01-17','09:00','П-13'],['2027-01-22','10:00','780']]);
  assert.deepEqual(get(141).map(e=>e.time),['10:00','10:00','10:00','10:00','09:00']);
  assert.equal(get(142)[1].room,'506');
  assert.equal(get(141)[1].room,'526б');
  assert.deepEqual(get(201),[]);
  assert.deepEqual(announcedSession('101',2026,{exams:{101:[{}]}}),[]);
});
