import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFile, readFile, writeFile} from 'node:fs/promises';
import * as pdfjs from '../public/vendor/pdf.mjs';
import {parseUpper} from './upper-parser.mjs';
import {allCourses, COURSE_IDS, coursePdf} from '../lib/schedule-model.mjs';
import {parseAll} from '../public/parser.mjs';
import {checkSource, download, PAGE} from './source-check.mjs';
import {collectFaculty} from './faculty.mjs';

const root = new URL('../public/',import.meta.url);
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../public/vendor/pdf.worker.mjs',import.meta.url).href;
const previous = JSON.parse(await readFile(new URL('source.json',root),'utf8'));
previous.schedule ||= JSON.parse(await readFile(new URL('initial.json',root),'utf8'));
const page = download(fetch, PAGE, 'text/html', 2_000_000);
async function syncCourse(course, previous) {
  const {pdf, snapshot} = await checkSource({course,previous,page,reuse:true,parse:bytes => (course<=2 ? parseAll : parseUpper)(pdfjs,bytes,course)});
  if (!pdf) return snapshot;
  const path = coursePdf(course);
  const entry = snapshot.history[0];
  if (previous?.hash && previous.hash !== snapshot.hash && entry?.pdfChanged && entry.detectedAt === snapshot.attemptedAt) {
    try {
      const revision = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
      const tracked = execFileSync('git',['show',revision+':public/'+path],{maxBuffer:8_000_000});
      if (createHash('sha256').update(tracked).digest('hex')!==previous.hash) throw Error('В Git другая версия PDF.');
      entry.previousRevision = revision;
    } catch (error) { console.warn('Не найдена версия прошлого PDF в Git:',error.message); }
  }
  await writeFile(new URL(path,root),pdf);
  if (course===1) await writeFile(new URL('initial.json',root),JSON.stringify(snapshot.schedule,null,2)+'\n');
  return snapshot;
}
// One index request, then one PDF at a time to cap memory and load on the faculty server.
const old = allCourses(previous);
const snapshot = await syncCourse(1,previous);
snapshot.courses = {};
for (const course of COURSE_IDS.slice(1)) {
  try {
    const next = await syncCourse(course,old[course]);
    if (course===2) snapshot.second = next;
    else snapshot.courses[course] = next;
    console.log('PDF',course,next.status,Object.keys(next.schedule.groups).length,'групп',next.error || '');
  } catch (error) {
    console.warn('::warning::Не удалось обновить PDF '+course+': '+error.message);
    if (course===2) snapshot.second = old[course];
    else if (old[course]) snapshot.courses[course] = old[course];
  }
}
const courses = allCourses(snapshot);
const groups = Object.assign({}, ...Object.values(courses).filter(s=>s.schedule.year===snapshot.schedule.year).map(s=>s.schedule.groups));
// Week parity, notices, the course office and the session come from other pages; a failure there never blocks the timetable.
try {
  snapshot.faculty = await collectFaculty({previous:previous.faculty, groups, pdfjs, download:url => url===PAGE ? page : download(fetch, url, '*/*', 8_000_000)});
} catch (error) {
  snapshot.faculty = {...(previous.faculty || {}), errors:{page:error instanceof Error ? error.message : String(error)}};
}
// Failed attempts are published while the last verified timetable is retained.
await writeFile(new URL('source.json',root),JSON.stringify(snapshot)+'\n');
// Commit only real changes (plus one heartbeat a day); every run still deploys the fresh source.json.
const facts = faculty => JSON.stringify({...(faculty || {}), checkedAt:undefined, errors:undefined});
const revisionOf = s => JSON.stringify([s?.hash,s?.date,s?.url,s?.status,s?.error,s?.schedule.parserVersion]);
const commit = COURSE_IDS.some(id=>revisionOf(old[id])!==revisionOf(courses[id])) || previous.schema !== snapshot.schema
  || previous.attemptedAt?.slice(0,10) !== snapshot.attemptedAt.slice(0,10) || facts(previous.faculty) !== facts(snapshot.faculty);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT,`commit=${commit}\n`);
console.log(snapshot.status === 'ok'
  ? `ВМК проверен ${snapshot.checkedAt}: ${Object.keys(groups).length} групп, PDF ${snapshot.hash}`
  : `Проверка не удалась; сохранена предыдущая версия: ${snapshot.error}`);
// GitHub shows these as warnings on the run: the timetable was published, but these places should be checked against the PDF.
const days = ['Пн','Вт','Ср','Чт','Пт','Сб'];
for (const w of Object.values(courses).flatMap(s=>s.parseWarnings || [])) console.log(`::warning title=Проверь разбор PDF::${w.group}${w.day >= 0 && w.day < days.length ? `, ${days[w.day]}${w.start ? ` ${w.start}` : ''}` : ''} «${w.title}»: ${w.text}`);
if (snapshot.faculty?.errors) console.log('Дополнительные данные ВМК:', JSON.stringify(snapshot.faculty.errors));
