export const PARSER_VERSION = 11;
export const DEFAULT_GROUP = '114';
export const HISTORY_LIMIT = 15;
export const STALE_AFTER = 45 * 60 * 1000;
// A class's own dates from the PDF: "с …", "до/по …", "только …".
export const ruleActive = (rule, date) => !rule || ((!rule.from || date >= rule.from) && (!rule.until || date <= rule.until) && (!rule.dates || rule.dates.includes(date)));
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const isoDay = /^20\d\d-\d{2}-\d{2}$/;
export const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const validSourceUrl = value => typeof value === 'string' && /^https:\/\/cs\.msu\.ru\/sites\/cmc\/files\/[^?#]+\.pdf$/.test(value);
export const validTimestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
export const isFinishedLesson = title => /^\s*(?:закончили|занятия\s+закончены)(?=$|[\s:,.–—-])/i.test(title);
export const isDisplayedLesson = lesson => !isFinishedLesson(lesson.title) && !/межфакультетские\s+курсы/i.test(lesson.title);

const validLesson = l => l && Number.isInteger(l.day) && l.day >= 0 && l.day <= 5
  && time.test(l.start) && time.test(l.end) && (l.end > l.start || (l.endUnknown===true && l.end===l.start)) && typeof l.id === 'string' && /^[0-5]-\d\d:\d\d(-\d)?$/.test(l.id)
  && typeof l.title === 'string' && l.title.trim() && typeof l.raw === 'string'
  && typeof l.detail === 'string' && typeof l.room === 'string'
  && ['lecture','class','consultation','sport'].includes(l.type)
  && (l.rule === null || (l.rule && typeof l.rule === 'object'
    && (l.rule.from === undefined || isoDay.test(l.rule.from)) && (l.rule.until === undefined || isoDay.test(l.rule.until))
    && (l.rule.dates === undefined || (Array.isArray(l.rule.dates) && l.rule.dates.length > 0 && l.rule.dates.every(d => isoDay.test(d))))));
// Specialist programmes can have as few as four scheduled classes a week.
const validLessons = (lessons, senior) => Array.isArray(lessons) && lessons.length >= (senior ? 4 : 8) && lessons.length <= 45
  && new Set(lessons.map(l => l?.id)).size === lessons.length && lessons.every(validLesson);

// One group's timetable as the UI uses it.
export function validSchedule(value) {
  return Number.isInteger(value?.group) && value.group >= 100 && value.group < 900
    && Number.isInteger(value.year) && value.year >= 2020 && value.year < 2100
    && Number.isInteger(value.page) && value.page > 0 && validHash(value.hash)
    && validSourceUrl(value.sourceUrl) && typeof value.sourceDate === 'string' && validTimestamp(value.savedAt)
    && validLessons(value.lessons, value.group >= 500);
}

// The whole single-course table: every group of the PDF.
export function validTable(value, course=1) {
  return value && Number.isInteger(value.year) && value.year >= 2020 && value.year < 2100 && validHash(value.hash)
    && validSourceUrl(value.sourceUrl) && typeof value.sourceDate === 'string' && validTimestamp(value.savedAt)
    && value.groups && typeof value.groups === 'object' && !Array.isArray(value.groups)
    && (course<=2 ? Object.hasOwn(value.groups,course===2?'201':DEFAULT_GROUP) : Object.keys(value.groups).length>0)
    && Object.entries(value.groups).every(([name, g]) => /^[1-8]\d\d$/.test(name) && Math.min(Number(name[0]),7)===course
      && Number.isInteger(g?.page) && g.page>0 && (g.label===undefined || (typeof g.label==='string' && g.label.length>0 && g.label.length<=48))
      && validLessons(g.lessons,course>=5));
}

// Keep the first two snapshot slots readable by older installed versions.
export const COURSE_IDS = [1,2,3,4,5,6,7];
/** @template T @param {T & {second?: T, courses?: Record<number,T>}} root @returns {Record<number,T>} */
export function allCourses(root) {
  return Object.fromEntries(COURSE_IDS.map(n=>[n,n===1 ? root : n===2 ? root?.second : root?.courses?.[n]]).filter(([,s])=>s));
}
export function courseFor(courses, group) {
  return COURSE_IDS.find(n=>courses[n] && Object.hasOwn(courses[n].schedule.groups,group)) || 1;
}
export const groupLabel = (table, group) => table.groups[group]?.label || String(group);

export function groupSchedule(table, group) {
  const name = Object.hasOwn(table.groups,group) ? group : DEFAULT_GROUP in table.groups ? DEFAULT_GROUP : Object.keys(table.groups)[0];
  const {groups, ...rest} = table;
  return {...rest, group:Number(name), label:groupLabel(table,name), page:groups[name].page, lessons:groups[name].lessons};
}

const validChange = c => c && typeof c.id === 'string' && Number.isInteger(c.day) && c.day >= 0 && c.day < 6 && typeof c.start === 'string'
  && (c.before === undefined || typeof c.before === 'string') && (c.after === undefined || typeof c.after === 'string')
  && (c.title === undefined || typeof c.title === 'string') && (c.details === undefined || (Array.isArray(c.details) && c.details.every(d => typeof d === 'string')));
export const validHistory = value => Array.isArray(value) && value.length <= HISTORY_LIMIT && value.every(h => h && typeof h.date === 'string'
  && (h.previousDate === null || typeof h.previousDate === 'string') && validTimestamp(h.detectedAt) && typeof h.pdfChanged === 'boolean'
  && (h.previousRevision === undefined || (typeof h.previousRevision === 'string' && /^[a-f0-9]{40}$/.test(h.previousRevision)))
  && (h.previousPdf === undefined || (typeof h.previousPdf === 'string' && /^archive\/[\w.-]+\.pdf$/.test(h.previousPdf)))
  && h.changes && typeof h.changes === 'object' && Object.values(h.changes).every(list => Array.isArray(list) && list.every(validChange)));

// Older entries keep their existing local links. New ones address immutable GitHub commits.
export function previousPdfPath(entry, repo, base, course=1) {
  if (entry.previousPdf) return base+entry.previousPdf;
  if (entry.previousRevision) return 'https://raw.githubusercontent.com/'+repo+'/'+entry.previousRevision+'/public/'+coursePdf(course);
}

export const coursePdf = course => course===1 ? 'latest.pdf' : 'archive/course'+course+'.pdf';
export const isFiit = group => /^[1-4]4[12]$/.test(String(group));

export function validSnapshot(value, course=1) {
  return value?.schema === 3 && ['ok','error'].includes(value.status)
    && validTimestamp(value.attemptedAt) && (value.checkedAt === null || validTimestamp(value.checkedAt))
    && (value.status !== 'ok' || value.checkedAt === value.attemptedAt)
    && (value.status !== 'error' || typeof value.error === 'string')
    && validTable(value.schedule,course) && value.hash === value.schedule.hash
    && value.date === value.schedule.sourceDate && value.url === value.schedule.sourceUrl
    && validHistory(value.history)
    && (value.parseWarnings === undefined || (Array.isArray(value.parseWarnings) && value.parseWarnings.every(w => w && typeof w.group === 'string' && typeof w.id === 'string' && typeof w.text === 'string')));
}

// Compares two whole tables group by group; used by the server to write the update history.
export function diffTables(before, after) {
  const changes = {};
  for (const name of new Set([...Object.keys(before?.groups || {}), ...Object.keys(after.groups)])) {
    const list = diffSchedules(before?.groups?.[name] || {lessons:[]}, after.groups[name] || {lessons:[]});
    if (list.length) changes[name] = list;
  }
  return changes;
}

const dm = d => `${Number(d.slice(8))}.${d.slice(5,7)}`;
const ruleText = rule => !rule ? 'каждую неделю' : rule.dates ? 'только ' + rule.dates.map(dm).join(', ') : [rule.from && `с ${dm(rule.from)}`, rule.until && `по ${dm(rule.until)}`].filter(Boolean).join(' ');
const roomsOf = lesson => {
  const rows = teacherRows(lesson.detail);
  return rows.length ? rows.map((row, i) => ({teacher:row.teacher, room:row.room || (i === 0 ? lesson.room : '')})) : [{teacher:'', room:lesson.room}];
};

// Human-readable list of what exactly differs between two versions of one class.
export function describeChange(before, after) {
  if (!before) return [`Новая пара: ${cleanTitle(after)}, ${after.start}–${after.end}`];
  if (!after) return [`Пара убрана: ${cleanTitle(before)}`];
  const out = [];
  if (cleanTitle(before) !== cleanTitle(after)) out.push(`Предмет: ${cleanTitle(before)} → ${cleanTitle(after)}`);
  if (before.start !== after.start || before.end !== after.end) out.push(`Время: ${before.start}–${before.end} → ${after.start}–${after.end}`);
  const a = roomsOf(before), b = roomsOf(after);
  const teachersA = a.map(r => r.teacher).join(', '), teachersB = b.map(r => r.teacher).join(', ');
  if (teachersA !== teachersB) out.push(`Преподаватель: ${teachersA || '—'} → ${teachersB || '—'}`);
  for (const row of b) {
    const was = a.find(r => r.teacher === row.teacher);
    if (was && was.room !== row.room) out.push(`Аудитория${b.length > 1 && row.teacher ? ` (${row.teacher})` : ''}: ${was.room || '—'} → ${row.room || '—'}`);
  }
  if (teachersA !== teachersB) {
    const roomsA = a.map(r => r.room).filter(Boolean).join(', '), roomsB = b.map(r => r.room).filter(Boolean).join(', ');
    if (roomsA !== roomsB) out.push(`Аудитория: ${roomsA || '—'} → ${roomsB || '—'}`);
  }
  if (JSON.stringify(before.rule) !== JSON.stringify(after.rule)) out.push(`Даты: ${ruleText(before.rule)} → ${ruleText(after.rule)}`);
  if (!out.length) out.push('Изменена запись в PDF');
  return out;
}

export function diffSchedules(before, after) {
  const changes = [];
  for (const lesson of after.lessons) {
    const old = before.lessons.find(l => l.id === lesson.id);
    if (!old || old.raw !== lesson.raw || old.start !== lesson.start || old.end !== lesson.end)
      changes.push({id:lesson.id, day:lesson.day, start:lesson.start, title:cleanTitle(lesson), before:old?.raw, after:lesson.raw, details:describeChange(old, lesson)});
  }
  for (const lesson of before.lessons) {
    if (!after.lessons.some(l => l.id === lesson.id))
      changes.push({id:lesson.id, day:lesson.day, start:lesson.start, title:cleanTitle(lesson), before:lesson.raw, details:describeChange(lesson, null)});
  }
  return changes;
}

// Join PDF line wraps before splitting teachers; preserve each subgroup's own room.
export function teacherRows(detail) {
  const joined = detail.replace(/\s+/g, ' ').replace(/\.{2,}/g,'.').trim();
  if (!joined) return [];
  const starts = [...joined.matchAll(/(?:[1-8]\d\d\/\d\s+)?[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?\s+[А-ЯЁ]\.(?:\s*[А-ЯЁ]\.)?/g)].map(m => m.index);
  const pieces = starts.length > 1 ? starts.map((start, i) => joined.slice(i === 0 ? 0 : start, starts[i+1])) : [joined];
  return pieces.map(piece => {
    // Several rooms may follow one teacher: "Владимирова Ю.С. 707, 642".
    const match = piece.match(/^(.*?)\s*((?:[0-9]{2,3}(?:\s*[-–]\s*[а-яА-Я])?)(?:\s*,\s*[0-9]{2,3}(?:\s*[-–]\s*[а-яА-Я])?)*|(?:П|МЗ)\s*[-–]\s*\d+)(?:\s*,?\s*(МЗ\s*[-–]\s*\d+))?[, .]*$/);
    const teacher = text => text.trim().replace(/\.{2,}$/,'.').replace(/,$/,'');
    return match ? {teacher:teacher(match[1]), room:match[2].replace(/\s/g,'').replace('–','-').replace(/,/g,', '), note:match[3]?.replace(/\s/g,'').replace('–','-') || ''}
      : {teacher:teacher(piece), room:'', note:''};
  });
}

export function cleanTitle(lesson) {
  return lesson.title.replace(/^Конс(?:ультация)?\.\s*/i,'')
    .replace(/^с\s+\d{1,2}\s*\.\d{2}\s*/i,'')
    .replace(/^\d{1,2}\.\d{2}\s+/,'')
    .replace(/^(?:\d{1,2}[.,]?\s*,\s*)+\d{1,2}\s*\.\s*\d{2}\s*/,'')
    .replace(/^с октября\s*/i,'');
}

export function verification(snapshot, now = Date.now()) {
  if (!snapshot || !validTimestamp(snapshot.checkedAt)) return {tone:'warn', title:'Проверка ВМК не подтверждена'};
  if (snapshot.status === 'error') return {tone:'warn', title:'Не удалось проверить ВМК'};
  const age = now - Date.parse(snapshot.checkedAt);
  if (age < -300000 || age > STALE_AFTER) return {tone:'warn', title:'Проверка ВМК задерживается'};
  return {tone:'ok', title:'Проверено по сайту ВМК'};
}
