import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessmentFiles, collectAssessments, examEntry} from '../scripts/course-assessments.mjs';
import {matchMasterCredits} from '../scripts/master-assessments.mjs';
import {collectFaculty} from '../scripts/faculty.mjs';

test('winter grids and credit sheets are separate from untimed lists and consultation sheets', () => {
  const links=[
    'Расписание консультаций 2 курс','Бакалавриат ПМИ','Расписание зачётов группы 220 и 242',
    'Бакалавриат ПМИ 3 курс','Магистратура 1 и 2 курс','Магистратура 1 курс 3 поток',
    'НЕинтегрированная магистратура 2 курс','Расписание зачётов магистратуры',
  ].map((label,i)=>({url:i+'.pdf',label}));
  assert.deepEqual(assessmentFiles([...links,...links]).map(f=>[f.kind,f.course]),[
    ['credit',2],['exam',3],['master',5],['master',8],['masterCredit',5],
  ]);
});

test('winter exam names use the course and leave room codes out of titles', () => {
  const bare={date:'2027-01-06',time:'09:00',room:'',subject:'МА'};
  assert.equal(examEntry(bare,1).subject,'Математический анализ I');
  assert.equal(examEntry(bare,2).subject,'Математический анализ III');
  assert.deepEqual(examEntry({...bare,subject:'УМФ П-8,8а'},3),
    {...bare,subject:'Уравнения математической физики',room:'П-8,8а',lecturer:''});
  assert.equal(examEntry({...bare,subject:'Новый предмет'},3).subject,'Новый предмет');
});

test('integrated master credits require matching stream, lecturer and subject, excluding commissions', () => {
  const name='История и методология прикладной математики и информатики';
  const info={page:1,lessons:[{title:name,detail:'доцент Разборов Алексей Геннадьевич'}]};
  const groups={610:info,611:{...info,page:2},613:{page:1,lessons:[{title:name,detail:'Иванов И.И.'}]},830:info};
  const item=(str,x,y)=>({str,x,y,width:18});
  const inputs=[item('Магистратура',200,545),item('2 курс',262,572),item('Предмет',256,611),
    item('23.12',159,687),item('11.00',190,691),item(name+'. 1 поток',216,690),item('Разборов А.Г.',326,691)];
  assert.deepEqual(matchMasterCredits(inputs,groups),[{group:'610',name,control:['зачёт']}]);
  assert.deepEqual(matchMasterCredits([...inputs,item('КОМИССИЯ',216,699)],groups),[]);
});

test('a session is reused within the day unless a document, group or day changes', async () => {
  const item=(str,y)=>({str,width:50,height:5,transform:[1,0,0,1,20,500-y]});
  const pdf={view:[0,0,500,500],getOperatorList:()=>({fnArray:[]}),
    getTextContent:()=>({items:[item('Расписание зачетов с 21.12.26 по 26.12.26',21),item('101',40),item('Практикум',53)]})};
  const pdfjs={OPS:{},getDocument:()=>({promise:{numPages:1,getPage:()=>pdf,destroy(){}}})};
  let calls=0;
  const args={page:{title:'Зима',season:'winter',year:2026},pdfjs,groups:{101:{page:1}},
    links:[{url:'a.pdf',label:'Расписание зачётов 1 курса'}],now:()=> '2026-12-26T14:00:00Z',
    download:async ()=>{calls++;return new Uint8Array(0);}};
  const session=await collectAssessments(args);
  assert.equal(session.lists['101'][0].name,'Практикум на ЭВМ');
  assert.equal(calls,1);
  const previous={session,checkedAt:args.now()};
  assert.equal(await collectAssessments({...args,previous}),session);
  assert.equal(calls,1);
  await collectAssessments({...args,previous,links:[{...args.links[0],url:'b.pdf'}]});
  await collectAssessments({...args,previous,groups:{101:{page:1},102:{page:1}}});
  await collectAssessments({...args,previous,now:()=> '2026-12-27T01:00:00Z'});
  assert.equal(calls,4);
});

test('a failed PDF cannot erase previous assessments', async t=>{
  const session={title:'Зима',season:'winter',year:2026,lists:{201:[{name:'Операционные системы'}]}};
  const exams='<h1>Зимняя сессия 2026/2027</h1><a href="/sites/cmc/files/docs/z.pdf">Бакалавриат ПМИ 2 курс</a>';
  t.mock.method(console,'warn',()=>{});
  const updated=await collectFaculty({previous:{session},groups:{201:{page:1}},download:async url=>{
    if(url.endsWith('.pdf')) throw Error('unavailable');
    return Buffer.from(url.endsWith('/exams')?exams:'');
  }});
  assert.equal(updated.session,session);
  assert.match(updated.errors.session,/проверить документы/);
});
