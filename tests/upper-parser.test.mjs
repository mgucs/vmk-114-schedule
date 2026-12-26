import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as pdfjs from '../public/vendor/pdf.mjs';
import {parseUpper} from '../scripts/upper-parser.mjs';
import {coursePdf, groupSchedule, ruleActive, validSchedule, validTable} from '../lib/schedule-model.mjs';

const pdf = course => readFile(new URL('../public/'+coursePdf(course),import.meta.url));
const lesson = (group,id) => group.lessons.find(l=>l.id===id);

// The archive files advance on each successful sync. Keep the structural
// checks running on every edition, and only pin individual cells to their PDF.
const autumn = {
  3: ['4adc1b674538',26, groups => {
    const physics = groups[301].lessons.filter(l=>l.day===2 && /Физика волновых/.test(l.title));
    assert.deepEqual(physics.map(l=>[l.start,l.end,l.room]), [['10:30','13:25','П-8а']]);
    assert.equal(lesson(groups[311],'0-14:35').type,'consultation');
    assert.equal(lesson(groups[317],'0-12:50-2').title,'Статистическая физика');
    assert.equal(lesson(groups[321],'1-12:50').rule.from,'2026-09-08');
    assert.equal(lesson(groups[325],'0-12:50').start,'13:10');
    assert.equal(lesson(groups[392],'2-08:45').room,'609');
    assert.equal(groups[342].page,4);
  }],
  4: ['3e3f18452a19',26, groups => {
    assert.equal(lesson(groups[401],'1-12:15').room,'685, П-8а');
    assert.equal(lesson(groups[420],'1-18:00').end,'19:35');
    const consultation=lesson(groups[441],'2-10:30');
    assert.deepEqual([consultation.start,consultation.end],['12:00','14:35']);
    assert.equal(groups[442].page,4);
    assert.equal(groups[492].page,2);
  }],
  5: ['e3ae6a847c3b',26, groups => {
    assert.equal(groups[501].label,'101мф');
    assert.equal(groups[592].label,'192ибкб');
    assert(Object.values(groups).every(g=>g.page<4)); // last page is a blank 2022 template
    assert.match(lesson(groups[504],'5-16:20').detail,/Плиева/);
    assert(lesson(groups[507],'0-19:40').endUnknown);
    assert.equal(groups[581].lessons.filter(l=>l.day===0 && l.start==='08:45').length,1);
  }],
  6: ['4aa39c89188e',25, groups => {
    assert.equal(groups[601].label,'201мф');
    assert.equal(groups[620].label,'220 иит_иабд');
    assert.match(lesson(groups[608],'5-12:15').sourceNote,/обрезана/);
    assert.match(lesson(groups[610],'2-10:30').sourceNote,/13:00 и 13:25/);
    assert(lesson(groups[622],'3-18:00').endUnknown);
    const late=lesson(groups[692],'0-14:35');
    assert.deepEqual([late.rule.from,late.start,late.endUnknown],['2026-09-14','18:50',true]);
  }],
  7: ['6c82b01cef8f',14, groups => {
    assert.equal(groups[730].label,'130 ПОВС');
    assert.equal(groups[831].lessons.length,4);
    const on = (name,date) => groups[name].lessons.filter(l=>
      l.day===new Date(date).getUTCDay()-1 && ruleActive(l.rule,date));
    assert.equal(on(733,'2026-09-10')[0].room,'Дистанционно');
    assert.match(on(733,'2026-10-01')[0].room,/Трубецкая/);
    assert.equal(on(733,'2026-12-24')[0].end,'19:50');
    assert.equal(on(735,'2026-09-17').length,1);
    assert.equal(on(735,'2026-09-24').length,2);
    assert.equal(on(833,'2026-12-14').length,3);
    assert.equal(on(833,'2026-12-21').length,2);
  }]
};

for (const course of [3,4,5,6,7]) test('Upper timetable PDF '+course+' produces usable, distinct groups',async()=>{
  const bytes = await pdf(course);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const data = await parseUpper(pdfjs,bytes,course);
  const table = {...data,hash,sourceDate:'27.11.2026',sourceUrl:'https://cs.msu.ru/sites/cmc/files/docs/test.pdf',savedAt:'2026-12-01T00:00:00Z'};
  assert(validTable(table,course));
  for (const [id,group] of Object.entries(data.groups)) {
    assert(validSchedule(groupSchedule(table,id)),id);
    assert(group.label.startsWith(String(course===7 ? +id-600 : course>=5 ? +id-400 : +id)) || group.label===id);
  }
  const [prefix,count,check] = autumn[course];
  if (hash.startsWith(prefix)) {
    assert.equal(data.year,2026);
    assert.equal(Object.keys(data.groups).length,count);
    check(data.groups);
  }
});

test('Reject a wrong course instead of mapping its groups into a different cohort',async()=>{
  await assert.rejects(parseUpper(pdfjs,await pdf(3),4),/PDF другого курса/);
  await assert.rejects(parseUpper(pdfjs,await pdf(1),5),/PDF другого курса/);
});
