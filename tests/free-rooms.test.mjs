import {test} from 'node:test';
import assert from 'node:assert/strict';
import {availableRooms,roomSchedule} from '../lib/free-rooms.mjs';
import {findRoom} from '../lib/map-route.mjs';

const term=[
  {start:'2026-11-30',end:'2026-12-06',odd:true},
  {start:'2026-12-07',end:'2026-12-13',odd:false},
];
const lesson=(room,overrides={})=>({id:'0-10:30',day:0,start:'10:30',end:'12:05',title:'Предмет',detail:'',room,rule:null,...overrides});
const table=(group,lessons)=>({schedule:{year:2026,groups:{[group]:{page:1,lessons}}}});
const courses=(lessons,session)=>({1:{...table('114',lessons),faculty:{term,session}}});
const ids=(day,from='11:00',to='12:00')=>availableRooms(day,from,to).map(r=>r.id);

test('one inventory covers all courses and subgroups, with canonical map names only',()=>{
  const data=courses([lesson('612'),lesson('П-8а, 526-б'),lesson('вне корпуса'),lesson('681')]);
  data[2]=table('201',[lesson('',{detail:'Иванов А.А. 523, 574\nПетров Б.Б. 609 МЗ-2'})]);
  data[7]=table('730',[lesson('609'),lesson('П-8А'),lesson('786')]);
  const monday=roomSchedule(data,'2026-11-30');
  assert.equal(monday.mode,'classes');
  assert.deepEqual(ids(monday),[]);
  assert.deepEqual(ids(monday,'12:05','12:06'),['МЗ-2','П-8А','523','526б','574','609','612','786']);
  const before=availableRooms(monday,'09:05','10:30');
  assert(before.every(r=>findRoom(r.id).floor===r.floor && r.until==='10:30'));
  assert.deepEqual(ids(monday,'09:05','10:31'),[]);
  assert.deepEqual(ids(monday,'09:05','14:00'),[]);
});

test('date restrictions, alternate weeks, cancellations and rescheduled lessons affect occupancy',()=>{
  const data=courses([
    lesson('612',{rule:{dates:['2026-12-07']}}),
    lesson('614',{rule:{until:'2026-12-01'}}),
    lesson('607',{day:2,id:'2-08:45',start:'08:45',end:'10:20',title:'Алгоритмы и алгоритмические языки'}),
    lesson('616',{title:'Занятия закончены'}),
  ]);
  data[3]=table('341',[lesson('523'),lesson('574',{id:'0-10:30-2'})]);
  assert.deepEqual(ids(roomSchedule(data,'2026-11-30')),['574','607','612']);
  assert.deepEqual(ids(roomSchedule(data,'2026-12-07')),['523','607','614']);
  assert(ids(roomSchedule(data,'2026-12-02'),'09:00','10:00').includes('607'));
  assert(availableRooms(roomSchedule(data,'2026-12-02'),'09:00','10:00').every(r=>r.until===null));
});

test('a session on a holiday overrides the holiday and blocks halls, labs and rooms with missing end times',()=>{
  const date='2027-01-05';
  const data=courses([lesson('П-5, П-6, П-13, П-14, МЗ-0, МЗ-2, 503, 504, 609')],{
    season:'winter',year:2026,
    exams:{114:[{date,time:'09:00',room:'П-5,6,13,14'}]},
    credits:{201:[{date,time:'10:00',room:'МЗ+'}]},
    roomBookings:[{date,room:'503'},{date,room:'504',time:'13:00',end:'14:00'}],
  });
  const day=roomSchedule(data,date);
  assert.equal(day.mode,'session');
  assert.deepEqual(ids(day,'09:00','10:00'),['МЗ-0','МЗ-2','504','609']);
  assert.deepEqual(availableRooms(day,'11:00','13:00'),[{id:'504',floor:5,until:'13:00'},{id:'609',floor:6,until:null}]);
  assert.deepEqual(ids(day,'13:00','13:01'),['609']);
  assert.deepEqual(ids(day,'14:00','24:00'),['504','609']);
});

test('announced commissions reserve halls and unknown days do not yield a list of free rooms',()=>{
  const data=courses([lesson('П-13, 612')]);
  assert.deepEqual(ids(roomSchedule(data,'2026-12-29')),['612']);
  for(const [date,mode] of [['2026-12-06','closed'],['2026-12-31','closed'],['2027-02-01','unknown'],['2026-11-31','unknown'],['','unknown']]) {
    const schedule=roomSchedule(data,date);
    assert.equal(schedule.mode,mode);
    assert.deepEqual(ids(schedule),[]);
  }
});

test('the earliest later booking wins, unknown lesson endings stay blocked, invalid intervals are ignored',()=>{
  const data=courses([lesson('612',{start:'15:00',end:'15:00',endUnknown:true}),lesson('612')]);
  const day=roomSchedule(data,'2026-11-30');
  assert.equal(availableRooms(day,'08:30','09:00')[0].until,'10:30');
  assert.equal(availableRooms(day,'12:05','15:00')[0].until,'15:00');
  for(const [from,to] of [['17:00','18:00'],['10:00','10:00'],['14:01','14:00'],['08:00','08:75']]) {
    assert.deepEqual(ids(day,from,to),[]);
  }
});
