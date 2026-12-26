import type {Session} from '../components/session';
import {announcedSession} from './announced-credits.mjs';

type Subject = {name:string; graded:boolean};
const aliases = new Map([
  ['матанализ','Математический анализ'],
  ['англязык','Английский язык'],
  ['бжд','Безопасность жизнедеятельности'],
  ['практикумнаэвм','Практикум на ЭВМ'],
]);
const key = (s:string) => s.toLowerCase().replace(/ё/g,'е').replace(/[.\s]+/g,'');

// Older snapshots can contain a newer semester's grid under the previous session heading.
function belongs(date:string,year:number,season:string) {
  const month=Number(date.slice(5,7));
  return Number(date.slice(0,4))===(month>=8 ? year : year+1)
    && (month>=8 || month===1)===(season==='winter');
}

export function sessionSubjects(view:Session|null, group:string, year:number, season:string) {
  const credits=new Map<string,Subject>(), exams=new Map<string,Subject>(), commissions=new Map<string,Subject>();
  const add=(to:Map<string,Subject>,subject:string,graded=false)=>{
    const name=aliases.get(key(subject)) || subject.trim().replace(/\s+/g,' ');
    const id=key(name);
    if (!id) return;
    const existing=to.get(id);
    if (existing) existing.graded ||= graded;
    else to.set(id,{name,graded});
  };
  // Use the faculty's full subject names. The spring list sometimes covers exams only.
  for (const item of view?.lists[group] || []) {
    for (const form of item.control || ['экзамен']) {
      if (form==='экзамен') add(exams,item.name);
      if (form.startsWith('зачёт')) add(credits,item.name,form==='зачёт с оценкой');
    }
  }
  if (!credits.size) for (const e of view?.credits[group] || []) {
    if (belongs(e.date,year,season)) add(credits,e.subject);
  }
  if (!exams.size) for (const e of view?.exams[group] || []) {
    if (belongs(e.date,year,season)) add(exams,e.subject);
  }
  if (season==='winter') {
    const needCredits=!credits.size, needExams=!exams.size;
    for (const e of announcedSession(group,year,null)) {
      if (e.commission) add(commissions,e.subject);
      else if (e.exam) {
        if (needExams) add(exams,e.subject);
      } else if (needCredits && !e.retake) add(credits,e.subject==='ЭВМ' ? 'Практикум на ЭВМ' : e.subject);
    }
  }
  return [
    {label:'Зачёты',subjects:credits},
    {label:'Экзамены',subjects:exams},
    {label:'Комиссии',subjects:commissions},
  ].filter(category=>category.subjects.size).map(({label,subjects})=>({
    label, subjects:[...subjects.values()].sort((a,b)=>a.name.localeCompare(b.name,'ru')),
  }));
}
