import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {allCourses,COURSE_IDS,PARSER_VERSION,courseFor,coursePdf,groupSchedule,isFiit,validSnapshot} from '../lib/schedule-model.mjs';
import {sessionAgenda} from '../lib/announced-credits.mjs';
import {checkSource,readMetadata} from '../scripts/source-check.mjs';

const read = path=>readFile(new URL('../public/'+path,import.meta.url));
const courses = allCourses(JSON.parse(await read('source.json')));
const page = '<h2>Бакалавриат и интегрированные магистры</h2>Расписание обновлено 17.11.2026'
  + '<a href="/sites/cmc/files/c3.pdf">301–328, 341</a>'
  + '<h2>Магистратура и второе высшее образование</h2>Расписание обновлено 28.09.2026'
  + '<a href="/sites/cmc/files/c7.pdf">Магистратура (неинтегрированная). Расписание занятий осенний семестр</a>';

test('each group routes to exactly one verified timetable and matching PDF', async()=>{
  assert.deepEqual(Object.keys(courses).map(Number),COURSE_IDS);
  const known=new Set();
  for(const id of COURSE_IDS) {
    const snapshot=courses[id];
    assert(validSnapshot(snapshot,id));
    assert.equal(createHash('sha256').update(await read(coursePdf(id))).digest('hex'),snapshot.hash);
    for(const [name,value] of Object.entries(snapshot.schedule.groups)) {
      assert(!known.has(name));
      known.add(name);
      assert.equal(courseFor(courses,name),id);
      assert.equal(groupSchedule(snapshot.schedule,name).label,value.label || name);
    }
  }
  assert.equal(isFiit('391'),false);
  assert.equal(isFiit('342'),true);
  assert.equal(isFiit('591'),false);
});

test('masters have their own section and the same PDF origin restrictions',()=>{
  assert.equal(readMetadata(page,3).date,'17.11.2026');
  assert.equal(readMetadata(page,7).date,'28.09.2026');
  assert.throws(()=>readMetadata(page.replace('/sites/cmc/files/c7','https://other.invalid/sites/cmc/files/c7'),7));
  assert.throws(()=>readMetadata(page,8));
});

test('unchanged bytes reuse the parsed table, a changed or failed document keeps the last valid result on error',async()=>{
  const previous={...courses[3],parseWarnings:[],schedule:{...courses[3].schedule,parserVersion:PARSER_VERSION}};
  const pdf=await read(coursePdf(3));
  let parses=0;
  const parse=async()=>{parses++;throw Error('invalid PDF grid');};
  const check=(bytes,prior=previous)=>checkSource({course:3,page,previous:prior,reuse:true,parse,fetcher:async()=>new Response(bytes)});
  const fresh=await check(pdf);
  assert.equal(fresh.snapshot.status,'ok');
  assert.equal(parses,0);
  assert.equal(fresh.snapshot.schedule.groups,previous.schedule.groups);
  assert.equal(fresh.snapshot.date,'17.11.2026');
  const failed=await check(Buffer.concat([pdf,Buffer.from('change')]));
  assert.equal(failed.snapshot.status,'error');
  assert.equal(failed.snapshot.schedule,previous.schedule);
  assert.equal(failed.pdf,null);
  assert.equal(parses,1);
  await check(pdf,{...previous,schedule:{...previous.schedule,parserVersion:-1}});
  assert.equal(parses,2);
  await check(pdf,{...previous,parseWarnings:[{group:'301',id:'',text:'Incomplete column'}]});
  assert.equal(parses,3);
});

test('an official exam replaces the announcement in the calendar, group commissions remain',()=>{
  const exam={subject:'Алгебра и геометрия',date:'2027-01-06',time:'09:00',room:'П-5'};
  const agenda=sessionAgenda('114',2026,{exams:{114:[exam]}});
  assert.equal(agenda.filter(e=>e.exam).length,1);
  assert.equal(agenda.find(e=>e.exam).room,'П-5');
  assert(agenda.some(e=>e.commission));
});
