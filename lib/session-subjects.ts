import type {Session} from '../components/session';
import {announcedSession} from './announced-credits.mjs';

type Subject = {name:string; graded:boolean; dates:string[]; retakes?:string[]};
const aliases = new Map([
  ['матанализ','Математический анализ'],
  ['англязык','Английский язык'],
  ['бжд','Безопасность жизнедеятельности'],
  ['эвм','Практикум на ЭВМ'],
  ['практикумнаэвм','Практикум на ЭВМ'],
]);
const key = (s:string) => s.toLowerCase().replace(/ё/g,'е').replace(/[.\s]+/g,'');
const fullName = (s:string) => aliases.get(key(s)) || s.trim().replace(/\s+/g,' ');

// Older snapshots can contain a newer semester's grid under the previous session heading.
function belongs(date:string,year:number,season:string) {
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return false;
  const stamp=Date.parse(date);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10)!==date) return false;
  const month=Number(date.slice(5,7));
  return Number(date.slice(0,4))===(month>=8 ? year : year+1)
    && (month>=8 || month===1)===(season==='winter');
}

export function sessionSubjects(view:Session|null, group:string, year:number, season:string) {
  const credits=new Map<string,Subject>(), exams=new Map<string,Subject>(), commissions=new Map<string,Subject>();
  const add=(to:Map<string,Subject>,subject:string,dates:string[]=[],graded=false)=>{
    const name=fullName(subject), id=key(name);
    if (!id) return;
    const row=to.get(id) || {name,graded,dates:[]};
    row.graded ||= graded;
    const valid=Array.isArray(dates) ? dates.filter(d=>belongs(d,year,season)) : [];
    row.dates=[...new Set([...row.dates,...valid])].sort();
    to.set(id,row);
  };
  const list=view?.lists[group] || [];
  for (const item of list) {
    for (const form of item.control || ['экзамен']) {
      const dates=item.datesByControl?.[form];
      if (form==='экзамен') add(exams,item.name,dates);
      if (form.startsWith('зачёт')) add(credits,item.name,dates,form==='зачёт с оценкой');
    }
  }

  // A grid can use an abbreviation or omit the part number, e.g. «Мат.анализ» for «Математический анализ I».
  // Only accept an unambiguous match in this group's list for this assessment type.
  function mergeGrid(to:Map<string,Subject>,entries:{subject:string;date:string}[]) {
    const hasList=to.size>0;
    for (const e of entries) {
      if (!belongs(e.date,year,season)) continue;
      const name=fullName(e.subject), id=key(name);
      if (!hasList || to.has(id)) {add(to,name,[e.date]); continue;}
      const matches=list.filter(item=>to.has(key(fullName(item.name))) &&
        ((item.short && key(item.short)===id) || key(item.name.replace(/\s+[IVX]+$/,''))===id));
      if (matches.length===1) add(to,matches[0].name,[e.date]);
    }
  }
  mergeGrid(credits,view?.credits[group] || []);
  mergeGrid(exams,view?.exams[group] || []);
  if (season==='winter') {
    const needCredits=!credits.size, needExams=!exams.size;
    for (const e of announcedSession(group,year,null)) {
      if (e.commission) add(commissions,e.subject,[e.date]);
      else if (e.exam) {
        if (needExams) add(exams,e.subject,[e.date]);
      } else if (!e.retake) {
        if (needCredits || credits.has(key(fullName(e.subject)))) add(credits,e.subject,[e.date]);
      } else {
        const row=credits.get(key(fullName(e.subject)));
        if (!row) continue;
        row.dates=row.dates.filter(date=>date!==e.date);
        row.retakes=[...new Set([...(row.retakes || []),e.date])].sort();
      }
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
