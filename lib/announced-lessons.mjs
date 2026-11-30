import {ruleActive} from './schedule-model.mjs';

// Reported by group 114 ahead of the faculty PDF. Keep the original grid for earlier dates.
/** @template {{year:number,groups:Record<string,{page:number,lessons:any[]}>}} T @param {T} table */
export function applyAnnouncedLessons(table) {
  const group = table.groups['114'];
  if (table.year!==2026 || !group) return table;
  const from = '2026-12-02', until = '2026-12-01';
  const original = group.lessons.find(lesson=>lesson.id==='2-08:45' && lesson.title==='Алгоритмы и алгоритмические языки' && ruleActive(lesson.rule,from));
  if (!original) return table;
  const lessons = group.lessons.flatMap(lesson=>{
    if (lesson!==original) return [lesson];
    const rule = {...original.rule, until};
    if (rule.dates) rule.dates = rule.dates.filter(date=>date<=until);
    return (rule.from && rule.from>until) || (rule.dates && !rule.dates.length) ? [] : [{...original, rule}];
  });
  if (!lessons.some(lesson=>lesson.day===2 && lesson.start==='09:00' && ruleActive(lesson.rule,from))) {
    lessons.push({id:'2-09:00', day:2, start:'09:00', end:original.end, title:'Линейная алгебра', type:'lecture',
      room:'', detail:'', rule:{from}, raw:'Линейная алгебра с 2 декабря в 09:00', sourceNote:'По объявлению группы'});
  }
  return {...table,groups:{...table.groups,'114':{...group,lessons}}};
}
