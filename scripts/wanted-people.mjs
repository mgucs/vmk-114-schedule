import {personKey} from '../lib/search.mjs';
import {teacherRows} from '../lib/schedule-model.mjs';

// Each match costs another faculty profile request. Keep the existing directory scope
// (courses 1–2), even when a shared exam list contains other years. Local timetable
// search and teacher cards still index every name in the selected course.
const directoryGroups = groups => Object.entries(groups || {})
  .filter(([group])=>/^[12]\d\d$/.test(group) || group==='pmi' || group==='fiit')
  .map(([,value])=>value);

export function wantedPeople(source) {
  const wanted = new Set();
  const add = raw => {
    const key = personKey(raw || '');
    if (/^[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)? [А-ЯЁ]\.[А-ЯЁ]\.$/.test(key)) wanted.add(key);
  };
  for (const {lessons} of directoryGroups({...source.schedule.groups,...source.second?.schedule?.groups}))
    for (const lesson of lessons) for (const row of teacherRows(lesson.detail)) add(row.teacher);
  for (const list of directoryGroups(source.faculty?.session?.lists))
    for (const exam of list) add(exam.lecturer);
  for (const list of directoryGroups(source.faculty?.session?.credits))
    for (const credit of list) for (const teacher of credit.teachers || []) add(teacher);
  return wanted;
}
