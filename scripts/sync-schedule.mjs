import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFile, readFile, writeFile} from 'node:fs/promises';
import * as pdfjs from '../public/vendor/pdf.mjs';
import {coursePdf} from '../lib/schedule-model.mjs';
import {parseAll} from '../public/parser.mjs';
import {checkSource, download} from './source-check.mjs';
import {collectFaculty} from './faculty.mjs';

const root = new URL('../public/',import.meta.url);
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../public/vendor/pdf.worker.mjs',import.meta.url).href;
const previous = JSON.parse(await readFile(new URL('source.json',root),'utf8'));
previous.schedule ||= JSON.parse(await readFile(new URL('initial.json',root),'utf8'));
async function syncCourse(course, previous) {
  const {pdf, snapshot} = await checkSource({course,previous,parse:bytes => parseAll(pdfjs,bytes,course)});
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
const snapshot = await syncCourse(1,previous);
try {
  snapshot.second = await syncCourse(2,previous.second);
} catch (error) {
  snapshot.second = previous.second;
  console.warn('Не удалось обновить второй курс:',error.message);
}
// Week parity, notices, the course office and the session come from other pages; a failure there never blocks the timetable.
try {
  snapshot.faculty = await collectFaculty({previous:previous.faculty, pdfjs, download:url => download(fetch, url, '*/*', 8_000_000)});
} catch (error) {
  snapshot.faculty = {...(previous.faculty || {}), errors:{page:error instanceof Error ? error.message : String(error)}};
}
// Failed attempts are published while the last verified timetable is retained.
await writeFile(new URL('source.json',root),JSON.stringify(snapshot)+'\n');
// Commit only real changes (plus one heartbeat a day); every run still deploys the fresh source.json.
const facts = faculty => JSON.stringify({...(faculty || {}), checkedAt:undefined, errors:undefined});
const revisionOf = s => JSON.stringify([s?.hash,s?.date,s?.url,s?.status,s?.error,s?.schedule.parserVersion]);
const commit = revisionOf(previous.second)!==revisionOf(snapshot.second) || previous.schema !== snapshot.schema || previous.date !== snapshot.date || previous.hash !== snapshot.hash || previous.status !== snapshot.status || previous.error !== snapshot.error
  || previous.schedule.parserVersion !== snapshot.schedule.parserVersion
  || previous.attemptedAt?.slice(0,10) !== snapshot.attemptedAt.slice(0,10) || facts(previous.faculty) !== facts(snapshot.faculty);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT,`commit=${commit}\n`);
console.log(snapshot.status === 'ok'
  ? `ВМК проверен ${snapshot.checkedAt}: ${Object.keys(snapshot.schedule.groups).length} групп, PDF ${snapshot.hash}`
  : `Проверка не удалась; сохранена предыдущая версия: ${snapshot.error}`);
// GitHub shows these as warnings on the run: the timetable was published, but these places should be checked against the PDF.
const days = ['Пн','Вт','Ср','Чт','Пт','Сб'];
for (const w of [...(snapshot.parseWarnings || []), ...(snapshot.second?.parseWarnings || [])]) console.log(`::warning title=Проверь разбор PDF::${w.group}${w.day >= 0 && w.day < days.length ? `, ${days[w.day]}${w.start ? ` ${w.start}` : ''}` : ''} «${w.title}»: ${w.text}`);
if (snapshot.faculty?.errors) console.log('Дополнительные данные ВМК:', JSON.stringify(snapshot.faculty.errors));
