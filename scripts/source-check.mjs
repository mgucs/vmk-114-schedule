import {createHash} from 'node:crypto';
import {checkTable} from '../lib/parse-check.mjs';
import {guardGroups} from '../lib/guard.mjs';
import {DEFAULT_GROUP, HISTORY_LIMIT, PARSER_VERSION, diffTables, validHistory, validTable} from '../lib/schedule-model.mjs';

export const PAGE = 'https://cs.msu.ru/studies/schedule';
export function readMetadata(html, course = 1) {
  if (!Number.isInteger(course) || course < 1 || course > 7) throw Error('Неверный номер курса.');
  const section = course===7
    ? html.split(/Магистратура и второе высшее образование/i)[1]?.split(/<h2\b/i)[0]
    : html.split(/Бакалавриат и интегрированные магистры/i)[1]?.split(/Магистратура и второе высшее образование/i)[0];
  if (!section) throw Error('На сайте ВМК изменился раздел расписаний.');
  const date = section.replace(/<[^>]*>/g,' ').match(/Расписание\s+обновлено\s+(\d{2}\.\d{2}\.\d{4})/i)?.[1];
  if (!date) throw Error('Не найдена дата обновления на сайте ВМК.');
  const anchors = [...section.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  // Match a range within the requested course, even when its last group changes.
  const ranges = anchors.filter(([, , label]) => {
    const text = label.replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/g,' ');
    if(course===7) return /магистратура\s*\(неинтегрированная\).*расписание занятий/i.test(text.replace(/\s+/g,' '));
    const range = text.match(/\b(\d{3})\s*(?:[–—-]|&ndash;|&#8211;)\s*(\d{3})\b/);
    return range && Number(range[1])===course*100+1 && Number(range[2])>Number(range[1]) && Number(range[2])<(course+1)*100;
  });
  const links = [...new Set(ranges.map(a=>a[1]))];
  if (links.length!==1) throw Error('Не удалось однозначно определить расписание курса '+course+'.');
  const [href] = links;
  const url = new URL(href.replace(/&amp;/g,'&'), PAGE);
  if (url.origin !== 'https://cs.msu.ru' || !url.pathname.startsWith('/sites/cmc/files/') || !url.pathname.endsWith('.pdf') || url.search || url.hash)
    throw Error('Неизвестная ссылка на PDF.');
  return {date, url:url.href};
}

export async function download(fetcher, url, accept, limit) {
  const signal = AbortSignal.timeout(45000);
  for (let redirects = 0; redirects < 5; redirects++) {
    const response = await fetcher(url, {redirect:'manual', headers:{Accept:accept, 'User-Agent':'VMK114-Schedule/2.0'}, signal});
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw Error('ВМК вернул пустое перенаправление.');
      url = new URL(location,url).href;
      await response.body?.cancel();
      if (new URL(url).origin !== 'https://cs.msu.ru') throw Error('ВМК перенаправил на другой сайт.');
      continue;
    }
    if (!response.ok) throw Error(`Сайт ВМК недоступен (HTTP ${response.status}).`);
    if (Number(response.headers.get('content-length')) > limit) throw Error('Ответ ВМК слишком большой.');
    const chunks = []; let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > limit) throw Error('Ответ ВМК слишком большой.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw Error('Слишком много перенаправлений ВМК.');
}

// Older snapshots stored only group 114.
export function previousTable(previous, course=1) {
  const schedule = previous?.schedule;
  if (validTable(schedule,course)) return schedule;
  if (course===1 && schedule?.lessons) { const {lessons, page, group, ...rest} = schedule; return {...rest, groups:{[DEFAULT_GROUP]:{page, lessons}}}; }
  return null;
}

// Always verify the bytes. A silent PDF replacement can keep the same date and URL.
// When VMK publishes a new date or a different PDF, the exact differences of every group are recorded.
export async function checkSource({course=1, previous, parse, reuse = false, page, fetcher = fetch, now = () => new Date().toISOString()}) {
  const before = previousTable(previous,course);
  const history = validHistory(previous?.history) ? previous.history : [];
  try {
    const html = await (page ?? download(fetcher, PAGE, 'text/html', 2_000_000));
    const metadata = readMetadata(html.toString('utf8'),course);
    const pdf = await download(fetcher, metadata.url, 'application/pdf', 8_000_000);
    if (pdf.subarray(0,5).toString() !== '%PDF-') throw Error('Вместо PDF получен другой файл.');
    const hash = createHash('sha256').update(pdf).digest('hex');
    const unchanged = reuse && before?.hash===hash && before.parserVersion===PARSER_VERSION
      && previous.schema===3 && !previous.parseWarnings?.some(w=>!w.id);
    const parsed = unchanged ? before : await parse(pdf);
    const attemptedAt = now();
    const savedAt = before?.hash === hash ? before.savedAt : attemptedAt;
    // A group that looks misread keeps its previous timetable (lib/guard.mjs) instead of breaking the site.
    const guarded = unchanged ? {groups:before.groups} : guardGroups(parsed.groups, before?.year===parsed.year ? before : null);
    const schedule = {year:parsed.year, groups:guarded.groups, sourceDate:metadata.date, sourceUrl:metadata.url, hash, savedAt, parserVersion:PARSER_VERSION};
    if (!validTable(schedule,course)) throw Error('Не удалось проверить полноту расписания.');
    let nextHistory = history;
    const pdfChanged = !!before && before.hash !== hash;
    if (before && (pdfChanged || before.sourceDate !== metadata.date)) {
      // A parser upgrade on an unchanged PDF must not look like a timetable change.
      const changes = pdfChanged ? diffTables(before, schedule) : {};
      // Groups first seen after the single-group era are not "new classes".
      if (pdfChanged) for (const name of Object.keys(changes)) if (!before.groups[name] && Object.keys(before.groups).length === 1) delete changes[name];
      nextHistory = [{date:metadata.date, previousDate:before.sourceDate || null, detectedAt:attemptedAt, pdfChanged, changes}, ...history].slice(0, HISTORY_LIMIT);
    }
    // Places that look misread: shown in the app next to the class and in the GitHub log.
    const parseWarnings = unchanged ? previous.parseWarnings || [] : [...guarded.notes, ...checkTable(schedule.groups)].slice(0, 60);
    return {pdf, snapshot:{schema:3, status:'ok', attemptedAt, checkedAt:attemptedAt, error:null, date:metadata.date, url:metadata.url, hash, schedule, history:nextHistory, parseWarnings}};
  } catch (error) {
    if (!before) throw error;
    return {pdf:null, snapshot:{schema:3, status:'error', attemptedAt:now(), checkedAt:previous.checkedAt || null,
      error:error instanceof Error ? error.message : 'Не удалось проверить сайт ВМК.',
      date:before.sourceDate, url:before.sourceUrl, hash:before.hash, schedule:before, history, parseWarnings:Array.isArray(previous.parseWarnings) ? previous.parseWarnings : []}};
  }
}
