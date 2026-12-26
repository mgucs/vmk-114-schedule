import {winterExams} from './winter-exams.mjs';
// Group 114, winter 2026. A missing end time means only the start was announced.
const algebra = {subject:'Алгебра и геометрия', teacher:'Морозова В.А.', room:'612'};
const analysis = {subject:'Математический анализ', teacher:'Буничева А.Я.'};
/** @type {{date:string,time:string,end?:string,subject:string,teacher?:string,room?:string,note?:string,retake?:boolean,commission?:boolean,exam?:boolean,official?:boolean}[]} */
const december = [
  {date:'2026-12-21', time:'10:00', end:'12:00', ...algebra, note:'1-я попытка'},
  {date:'2026-12-21', time:'14:00', end:'16:00', subject:'ЭВМ'},
  {date:'2026-12-22', time:'10:00', end:'15:00', ...analysis, room:'609'},
  {date:'2026-12-22', time:'15:00', end:'18:00', subject:'Английский язык', note:'Полупродолжающая подгруппа', teacher:'Шабловский А.А.', room:'786'},
  {date:'2026-12-23', time:'14:00', end:'16:00', subject:'БЖД', room:'614'},
  {date:'2026-12-24', time:'11:00', subject:'ЭВМ'},
  {date:'2026-12-25', time:'09:00', end:'14:00', ...analysis, room:'607'},
  {date:'2026-12-25', time:'15:00', end:'17:00', ...algebra, note:'2-я попытка'},
  {date:'2026-12-26', time:'10:00', end:'12:00', ...algebra, retake:true},
  {date:'2026-12-26', time:'14:00', subject:'ЭВМ'},
  {date:'2026-12-28', time:'09:00', subject:'Практикум на ЭВМ', room:'П-13, МЗ', note:'2-й и 3-й потоки', commission:true},
  {date:'2026-12-28', time:'14:00', subject:'Английский язык', room:'783', commission:true},
  {date:'2026-12-29', time:'09:00', subject:'Алгебра и геометрия', room:'П-13', commission:true},
  {date:'2026-12-30', time:'10:00', subject:'Математический анализ', room:'П-14', commission:true},
];

export function announcedCredits(group, year, officialCredits = []) {
  if (group !== '114' || year !== 2026) return [];
  return officialCredits.length ? december.filter(entry => entry.retake || entry.commission) : december;
}

/** @returns {typeof december} */
export function announcedSession(group, year, official) {
  const credits = announcedCredits(group,year,official?.credits?.[group]);
  if (official?.exams?.[group]?.length) return credits;
  return [...credits,...winterExams(group,year)];
}

// Calendar marks already include the official grid. The timetable and calendar exports
// need the grid and the additional announcements together.
export function sessionAgenda(group,year,official) {
  const events=[...announcedSession(group,year,official)];
  for(const entry of official?.exams?.[group] || []) {
    if(entry.date && entry.time) events.push({...entry,official:true,exam:true,teacher:entry.lecturer});
  }
  for(const entry of official?.credits?.[group] || []) {
    if(entry.date && entry.time) events.push({...entry,official:true,teacher:entry.teachers?.join(', ')});
  }
  return events.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}

export const announcedType = entry => entry.exam ? 'Экзамен' : entry.commission ? 'Комиссия' : entry.retake ? 'Пересдача коллоквиума' : 'Зачёт';
export const announcedTime = entry => entry.end ? `${entry.time}–${entry.end}` : entry.time;
export const announcedRoom = entry => entry.room ? 'ауд. '+entry.room : '';
