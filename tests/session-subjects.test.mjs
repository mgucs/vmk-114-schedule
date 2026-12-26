import assert from 'node:assert/strict';
import test from 'node:test';
import {sessionSubjects} from '../lib/session-subjects.ts';

test('one row per subject and control, even with repeated attempts and commissions',()=>{
  const [credits,exams,commissions]=sessionSubjects(null,'114',2026,'winter');
  const names=category=>category.subjects.map(s=>s.name);
  assert.deepEqual(names(credits),[
    'Алгебра и геометрия','Английский язык','Безопасность жизнедеятельности',
    'Математический анализ','Практикум на ЭВМ',
  ]);
  assert.equal(names(exams).length,4);
  assert(names(exams).includes('Алгебра и геометрия'));
  assert.equal(names(commissions).length,4);
  const algebra=credits.subjects.find(row=>row.name==='Алгебра и геометрия');
  assert.deepEqual(algebra.dates,['2026-12-21','2026-12-25']);
  assert.deepEqual(algebra.retakes,['2026-12-26']);
  assert.deepEqual(exams.subjects.find(row=>row.name==='Алгебра и геометрия').dates,['2027-01-06']);
  assert.deepEqual(commissions.subjects.find(row=>row.name==='Алгебра и геометрия').dates,['2026-12-29']);
  assert.deepEqual(sessionSubjects(null,'114',2026,'spring'),[]);
});

test('official controls keep both assessments and graded credits, scoped to the group',()=>{
  const view={lists:{
    301:[{name:'Практикум',short:'Практ.',control:['зачёт','экзамен'],datesByControl:{'зачёт':['2026-12-26','2026-12-23','2026-12-26','2026-12-40','2026-01-07']}},{name:'Практикум ',control:['зачёт с оценкой']}],
    501:[{name:'Семинар',control:['зачёт']}],
  },exams:{301:[{subject:'Практ.',date:'2027-01-11'}]},credits:{}};
  assert.deepEqual(sessionSubjects(view,'301',2026,'winter'),[
    {label:'Зачёты',subjects:[{name:'Практикум',graded:true,dates:['2026-12-23','2026-12-26']}]},
    {label:'Экзамены',subjects:[{name:'Практикум',graded:false,dates:['2027-01-11']}]},
  ]);
  assert.deepEqual(sessionSubjects(view,'501',2026,'winter'),[
    {label:'Зачёты',subjects:[{name:'Семинар',graded:false,dates:[]}]},
  ]);
  for (const group of ['201','302','401','502','601','730']) {
    assert.deepEqual(sessionSubjects(view,group,2026,'winter'),[]);
  }
});

test('a missing list falls back to matching grid rows without mixing semesters or years',()=>{
  const view={lists:{},credits:{601:[
    {subject:'Англ. язык',date:'2026-05-20'},
    {subject:'Английский язык',date:'2026-05-21'},
    {subject:'Семинар',date:'2025-12-20'},
    {subject:'Физика',date:'2026-12-20'},
  ]},exams:{601:[{subject:'История',date:'2026-01-05'}]}};
  assert.deepEqual(sessionSubjects(view,'601',2025,'spring'),[
    {label:'Зачёты',subjects:[{name:'Английский язык',graded:false,dates:['2026-05-20','2026-05-21']}]},
  ]);
  assert.deepEqual(sessionSubjects(view,'601',2025,'winter'),[
    {label:'Зачёты',subjects:[{name:'Семинар',graded:false,dates:['2025-12-20']}]},
    {label:'Экзамены',subjects:[{name:'История',graded:false,dates:['2026-01-05']}]},
  ]);
});
