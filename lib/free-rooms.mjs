import {findRoom, normalizeRoom} from './map-route.mjs';
import {isFinishedLesson, ruleActive, teacherRows} from './schedule-model.mjs';
import {holidayOn, onThisWeek, weekOf} from './term.mjs';
import {applyAnnouncedLessons} from './announced-lessons.mjs';
import {announcedSession} from './announced-credits.mjs';

const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const byRoom = new Intl.Collator('ru',{numeric:true});
const indexes = new WeakMap();

// "П-5,6,13,14" is a set of lecture halls, "П-14, 506" is a hall and a classroom.
// An unspecified machine lab ("МЗ", "МЗ+") must block all candidate labs.
function roomIds(value, ids) {
  let prefix='';
  for (const part of String(value || '').split(/[,;+/]/)) {
    const code=normalizeRoom(part);
    if (!code) continue;
    if (code==='МЗ') {ids.add('МЗ'); continue;}
    if (/^(П|МЗ)-/.test(code)) prefix=code.split('-')[0]+'-';
    const room=findRoom(code) || (prefix && findRoom(prefix+code));
    if (!room || room.note && /профком|кабинет|заместитель декана/i.test(room.note)) continue;
    ids.add(room.id);
  }
}

// The map also contains offices and staff rooms. Candidates come from actual
// lessons across all courses, including every instructor's subgroup.
function indexCourses(courses) {
  if (indexes.has(courses)) return indexes.get(courses);
  const rooms=new Map(), weekdays=Array.from({length:6},()=>[]), groups=[];
  const year=courses[1]?.schedule.year;
  for (const course of Object.values(courses)) {
    if (course.schedule.year!==year) continue;
    for (const [group,{lessons}] of Object.entries(applyAnnouncedLessons(course.schedule).groups)) {
      groups.push(group);
      for (const lesson of lessons) {
        if (isFinishedLesson(lesson.title)) continue;
        const ids=new Set();
        roomIds(lesson.room,ids);
        for (const row of teacherRows(lesson.detail || '')) {
          roomIds(row.room,ids);
          roomIds(row.note,ids);
          // Some lines wrap before the teacher's initials or the next teacher.
          for (const m of row.teacher.matchAll(/(?:\.\s+|,\s*)(\d{2,3}(?:-?[а-я])?)(?=,|\s|$)/gi)) roomIds(m[1],ids);
        }
        if (!ids.size) continue;
        for (const id of ids) if (id!=='МЗ' && !rooms.has(id)) rooms.set(id,findRoom(id).floor);
        weekdays[lesson.day].push({group,lessons,lesson,ids});
      }
    }
  }
  const inventory=Array.from(rooms,([id,floor])=>({id,floor})).sort((a,b)=>a.floor-b.floor || byRoom.compare(a.id,b.id));
  const index={inventory,weekdays,groups};
  indexes.set(courses,index);
  return index;
}

// The day is a Moscow calendar date. A published exam can be on a holiday
// or Sunday. Outside verified teaching weeks, an empty grid proves nothing.
export function roomSchedule(courses,date) {
  const unknown={mode:'unknown',inventory:[],busy:new Map()};
  const root=courses[1], year=root?.schedule.year;
  const stamp=Date.parse(date+'T12:00:00Z');
  if (!year || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10)!==date
    || date<year+'-09-01' || date>=(year+1)+'-09-01') return unknown;
  const {term,session,archive=[]}=root.faculty || {};
  const {inventory,weekdays,groups}=indexCourses(courses);
  if (!inventory.length) return unknown;
  const busy=new Map();
  function reserve(ids,time,end) {
    const from=clock.test(time)?time:'00:00';
    // Unspecified end of an exam or evening class: no guessed duration.
    const to=clock.test(end) && end>from ? end : '24:00';
    for (const id of ids) {
      if (!busy.has(id)) busy.set(id,[]);
      busy.get(id).push({from,to});
    }
  }
  function assessment(entry) {
    if (entry.date!==date || !entry.room) return;
    const ids=new Set();
    roomIds(entry.room,ids);
    reserve(ids,entry.time,entry.end);
  }
  const sessions=[session,...archive].filter(s=>s && s.year===year);
  for (const s of sessions) {
    for (const grid of [s.exams,s.credits]) for (const entries of Object.values(grid || {})) entries.forEach(assessment);
    s.roomBookings?.forEach(assessment);
  }
  const winter=sessions.find(s=>s.season==='winter');
  for (const group of groups) announcedSession(group,year,winter).forEach(assessment);
  const hasSession=busy.size>0;
  const day=(new Date(stamp).getUTCDay()+6)%7;
  const closed=day===6 || !!holidayOn(date);
  const teaching=!closed && !!weekOf(term,date);
  for (const {group,lessons,lesson:l,ids} of weekdays[day] || []) {
    if (!teaching && !l.rule?.dates?.includes(date)) continue;
    if (!ruleActive(l.rule,date) || !onThisWeek(l,lessons,group,term,date)) continue;
    reserve(ids,l.start,l.endUnknown ? undefined : l.end);
  }
  const mode=hasSession ? 'session' : teaching || busy.size ? 'classes' : closed ? 'closed' : 'unknown';
  return {mode,inventory,busy};
}

// Intervals are half-open. A class starting precisely at the requested end
// is the next booking, not a conflict.
export function availableRooms(schedule,start,end) {
  if (!['classes','session'].includes(schedule.mode) || !clock.test(start)
    || !(clock.test(end) || end==='24:00') || end<=start) return [];
  const {inventory,busy}=schedule;
  const free=[];
  for (const room of inventory) {
    const bookings=busy.get(room.id) || [];
    const slots=room.id.startsWith('МЗ-') && busy.has('МЗ') ? bookings.concat(busy.get('МЗ')) : bookings;
    if (slots.some(b=>b.from<end && b.to>start)) continue;
    let until=null;
    for (const {from} of slots) if (from>=end && (!until || from<until)) until=from;
    free.push({...room,until});
  }
  return free;
}
