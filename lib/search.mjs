import {groupLabel,isFiit,cleanTitle,isDisplayedLesson,ruleActive,teacherRows} from './schedule-model.mjs';
import {dayKind,weekOf} from './term.mjs';

// A row happens on a date: not a holiday, within the weeks of classes, on its week for ФИИТ, within its own dates.
export function occursOn(row,date,term){
  if(dayKind(term,date).kind!=='classes')return false;
  const odd=weekOf(term,date)?.odd;
  if(row.week&&odd!=null&&(row.week==='odd')!==odd)return false;
  return ruleActive(row.rule,date);
}

// The PDF writes one person several ways: "доцент Чубыкин Игорь Валерьевич", "Чубыкин И.В.", "Перцева З.Н..".
const ranks=/^(?:академик\s+РАН|член-корр(?:еспондент)?\.?\s+РАН|профессор|доцент|ассистент|ст\.\s*преп(?:одаватель)?\.?|старший\s+преподаватель|преподаватель)\s+/i;
export function person(raw){
  let name=raw.replace(/\s+/g,' ').replace(/\s*МЗ\s*-\s*\d+$/,'').replace(/\.{2,}/g,'.').replace(/[,\s]+$/,'').trim();
  while(ranks.test(name))name=name.replace(ranks,'');
  const full=name.match(/^([А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?)\s+([А-ЯЁ])[а-яё]+\s+([А-ЯЁ])[а-яё]+$/);
  if(full)return `${full[1]} ${full[2]}.${full[3]}.`;
  const short=name.match(/^([А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?)\s+([А-ЯЁ])\.\s*([А-ЯЁ])\.?$/);
  return short?`${short[1]} ${short[2]}.${short[3]}.`:name;
}
// Lookup key for the staff directory, which writes "Фомичев" where the timetable writes "Фомичёв".
export const personKey=raw=>person(raw).replace(/ё/g,'е');
const fold=text=>text.toLowerCase().replace(/ё/g,'е').replace(/\s*\/\s*/g,'/').replace(/[\s.,-]+/g,' ').trim();

// One row per class and person; groups that sit in the same room together are merged.
export function searchIndex(table){
  const rows=new Map();
  for(const [group,{lessons}] of Object.entries(table.groups))for(const lesson of lessons){
    if(!isDisplayedLesson(lesson))continue;
    const title=cleanTitle(lesson),people=teacherRows(lesson.detail);
    // ФИИТ: stacked entries of a cell alternate by week parity (upper = odd).
    const base=lesson.id.replace(/-\d$/,''),stacked=isFiit(group)&&lessons.some(l=>l!==lesson&&l.id.replace(/-\d$/,'')===base);
    const week=stacked?(lesson.id===base?'odd':'even'):'';
    const list=people.length?people.map((p,i)=>({teacher:person(p.teacher),room:p.room||(i===0?lesson.room:'')})):[{teacher:'',room:lesson.room}];
    for(const {teacher,room} of list){
      const key=[lesson.day,lesson.start,lesson.end,title,teacher,room,JSON.stringify(lesson.rule),week].join('|');
      const row=rows.get(key);
      if(row){if(!row.groups.includes(group))row.groups.push(group);continue;}
      rows.set(key,{key,day:lesson.day,start:lesson.start,end:lesson.end,title,type:lesson.type,teacher,room,rule:lesson.rule,week,groups:[group],
        text:fold(`${title} ${teacher} ${lesson.detail}`)});
    }
  }
  // Keep the keys for identifying the current group, but search and show only PDF labels.
  return [...rows.values()].map(row=>{
    const labels=row.groups.map(group=>groupLabel(table,group));
    const range=labels.length>4 && labels.every((label,i)=>Number(label)===Number(labels[0])+i);
    const groupText=range ? labels[0]+'–'+labels.at(-1) : labels.join(', ');
    const groupKeys=labels.map(label=>fold(label).replaceAll(' ',''));
    return {...row,groupText,groupKeys};
  });
}

// Numbers match an exact room or the group number in labels such as 101мф and 130 ПОВС.
export function searchLessons(index,query,day){
  const q=fold(query);
  if(!q)return [];
  const words=q.split(' ');
  return index.filter(row=>{
    if(day!=null&&row.day!==day)return false;
    const groupWords=words.filter(word=>/^\d+$/.test(word)
      ? !row.room.split(', ').some(r=>r.match(/\d+/)?.[0]===word)
      : !row.text.includes(word)&&!fold(row.room).includes(word));
    return !groupWords.length || row.groupKeys.some(key=>groupWords.every(word=>
      /^\d+$/.test(word) ? key.match(/^\d+/)?.[0]===word : key.includes(word)));
  })
    .sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start)||a.groups[0].localeCompare(b.groups[0]));
}

