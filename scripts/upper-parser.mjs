// Upper courses use the same PDF grid as years 1–2, with department codes,
// more variable row counts and a few evening classes without an end time.
import {borders, DAYS, readQualifiers} from '../public/parser.mjs';
import {isFinishedLesson} from '../lib/schedule-model.mjs';

const clean = text => text.replace(/\s+/g,' ').replace(/\s+([,.])/g,'$1').trim();
const clock = (hour, minute) => hour.padStart(2,'0')+':'+minute;
const timeRange = /^(\d\d?)[.:](\d\d)\s*(?:[–—-]\s*(?:(\d\d?)[.:\s](\d\d))?)?$/;

function cellLines(items) {
  const lines = [];
  for (const item of items.sort((a,b) => a.y-b.y)) {
    if (!lines.length || item.y-lines.at(-1)[0].y>3) lines.push([]);
    lines.at(-1).push(item);
  }
  return lines.map(line => clean(line.sort((a,b) => a.x-b.x).map(i => i.str).join(' ')));
}

function columnsOf(items, headers, course) {
  const columns = new Map();
  for (const item of items) {
    if (!headers.some(h => Math.abs(h.y-item.y)<6)) continue;
    const match = item.str.match(/^(\d)(\d\d)(?:\s*([а-яё_]+))?$/i);
    if (!match) continue;
    // The links say 501–528 and 601–628. Inside the PDFs the same
    // students use department labels such as 101мф and 201мф.
    if (+match[1]!==course && !(course>=5 && +match[1]===course-4 && match[3])) throw Error('PDF другого курса: '+item.str);
    const id = String(course)+match[2];
    if (!columns.has(id)) columns.set(id,{id,label:item.str,x:item.x});
    if (Math.abs(columns.get(id).x-item.x)>10) throw Error('Смещена колонка группы '+item.str);
  }
  if (!columns.size) throw Error('В таблице не найдены номера групп.');
  return [...columns.values()].sort((a,b) => a.x-b.x);
}

// A timetable entry can span several adjacent columns, or only half the
// height of a row. Intersect the actual rules of the PDF on each axis.
function readGrid(groups, page, year, course, items, height, {horizontal,vertical}) {
  const headers = DAYS.map(day => items.filter(i => i.str.toLowerCase()===day).sort((a,b) => a.x-b.x)[0]);
  if (headers.some((h,i) => !h || (i && h.y<=headers[i-1].y))) throw Error('Не прочитаны дни на странице '+page);
  const columns = columnsOf(items, headers, course);
  for (const {id,label} of columns) {
    if (groups[id]) throw Error('Повтор группы '+id);
    groups[id] = {page, label, lessons:[]};
  }
  const linesAt = x => horizontal.filter(h => h.x0<x && h.x1>x).map(h => h.y0).sort((a,b)=>a-b);
  for (const [day, head] of headers.entries()) {
    const edges = vertical.filter(v => v.y0<head.y && v.y1>head.y).map(v => v.x0);
    const left = Math.max(...edges.filter(x => x<columns[0].x));
    const right = Math.min(...edges.filter(x => x>columns.at(-1).x));
    if (!(left>head.x && Number.isFinite(right))) throw Error('Не найдены края таблицы на странице '+page);
    const body = items.filter(i => i.y>head.y+5 && i.y<(headers[day+1]?.y ?? Infinity)-5);
    const times = body.filter(i => i.x<left).sort((a,b)=>a.y-b.y);
    if (times.length<2 || times.length>10) throw Error('Не прочитано время на странице '+page);
    const rules = linesAt(head.x);
    for (const time of times) {
      const match = time.str.match(timeRange);
      if (!match) throw Error('Неизвестный формат времени: '+time.str);
      const start = clock(match[1],match[2]);
      const end = match[3] ? clock(match[3],match[4]) : start;
      const top = rules.findLast(y=>y<time.y);
      // A printed page can end inside the very last Saturday row.
      const bottom = rules.find(y=>y>time.y) ?? (day===5 && time===times.at(-1) ? height : null);
      if (!(bottom>top && bottom-top<200)) throw Error('Нет границ строки '+time.str+' на странице '+page);
      const row = body.filter(i => i.x>left && i.x<right && i.y>top && i.y<bottom);
      for (const col of columns) {
        const bounds = [top];
        for (const y of linesAt(col.x)) if (y>bounds.at(-1)+3 && y<bottom-3) bounds.push(y);
        bounds.push(bottom);
        const lessons = groups[col.id].lessons;
        for (let k=1; k<bounds.length; k++) {
          const a=bounds[k-1], b=bounds[k], mid=(a+b)/2;
          const walls = vertical.filter(v => v.y0<mid && v.y1>mid).map(v => v.x0);
          const x0 = Math.max(left,...walls.filter(x=>x<col.x));
          const x1 = Math.min(right,...walls.filter(x=>x>col.x));
          const cell = row.filter(i => i.x>x0 && i.x<x1 && i.y>a && i.y<b);
          const lines = cellLines(cell);
          if (!lines.length || !/[a-zа-яё]/i.test(lines.join(' ')) || isFinishedLesson(lines[0])) continue;
          const shared = columns.filter(c => c.x>x0 && c.x<x1).length>1;
          appendLesson(lessons, {day,start,end,lines,shared,year,clipped:b===height});
        }
      }
    }
  }
}

export async function parseUpper(pdfjs,bytes,course) {
  if (![3,4,5,6,7].includes(course)) throw Error('Неверный номер курса.');
  const doc = await pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true,verbosity:0}).promise;
  const groups = {};
  let year;
  try {
    if (course===7) return await parseMasters(pdfjs,doc);
    for (let n=1; n<=doc.numPages; n++) {
      const page = await doc.getPage(n);
      const height = page.view[3];
      const content = await page.getTextContent();
      const items = content.items.filter(i=>i.str?.trim()).map(i=>({
        str:clean(i.str), x:i.transform[4]+i.width/2, y:height-i.transform[5]-i.height*.3
      }));
      const pageYear = Number(items.map(i=>i.str).join(' ').match(/(20\d\d)\s*\/\s*20\d\d/)?.[1]);
      if (!pageYear) throw Error('Не найден учебный год на странице '+n);
      year ??= pageYear;
      // The faculty occasionally appends an empty template from an old
      // year (e.g. 2022/23 after the 2026/27 integrated master's tables).
      if (pageYear!==year) {
        const firstDay = items.find(i=>i.str.toLowerCase()===DAYS[0]);
        const filled = items.some(i=>i.y>firstDay?.y && /[а-яa-z]/i.test(i.str) &&
          !DAYS.includes(i.str.toLowerCase()) && !/^четв.рг$/i.test(i.str));
        if (pageYear<year && firstDay && !filled) continue;
        throw Error('Разные учебные годы в одном PDF.');
      }
      readGrid(groups,n,year,course,items,height,borders(await page.getOperatorList(), pdfjs.OPS, height));
    }
    if (!groups[course*100+1] || Object.values(groups).some(g=>!g.lessons.length)) throw Error('Неполная таблица курса '+course);
    return {year,groups};
  } finally { await doc.destroy(); }
}

// A lecturer's name may follow a line break, a title or a room number.
// Separate names before collecting rooms so a subgroup keeps its own room.
const staff = /(?:^|\s)(?:(?:\d\s)?(?:проф\.|про?фессор|ак\.? РАН|доц(?:\.|ент)|академик|[чЧ]л\.-корр\.|[кд]\.ф\.-м\.н\.|с\.н\.с\.)\s|[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?\s+(?:[А-ЯЁ]\.|[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+(?:вич|вна|еев|иев)|(?=\d{3}$)))/;
const roomCode = String.raw`(?:ЦФА|(?:П|МЗ)\s*[-–]\s*\d+[а-я]?|\d{2,3}(?:\s*[-–]\s*[а-я])?)`;
const rooms = new RegExp('\\s+('+roomCode+'(?:,\\s*'+roomCode+')*)(?=\\s|$)','i');
const compact = text => text.replace(/[\s.]/g,'').toLowerCase();

function appendLesson(lessons, {day,start:slot,end:finish,lines,shared,year,clipped}) {
  const raw = lines.join('\n');
  const text = lines.join(' ').replace(/(проф\.|доц\.|м\.н\.)(?=[А-ЯЁ])/g,'$1 ')
    .replace(/([А-ЯЁ][а-яё]+) ([А-ЯЁ]) ([А-ЯЁ]\.)/g,'$1 $2.$3').replace(/([а-яё])- ([а-яё])/g,'$1-$2');
  const prev = lessons.at(-1), id = day+'-'+slot;
  const sameSlot = prev?.id.startsWith(id);
  if (clipped && sameSlot && lines.length===1 && prev.raw.startsWith(raw.split(' ').slice(0,2).join(' '))) {
    prev.raw += '\n'+raw;
    prev.sourceNote='Повторная запись в нижней части страницы PDF обрезана.';
    return;
  }
  const split = text.search(staff);
  if (sameSlot && split===0 && !prev.detail) {
    prev.detail = text;
    prev.raw += '\n'+raw;
    return;
  }
  let detail = split>0 ? text.slice(split).trim() : '';
  let subject = split>0 ? text.slice(0,split).trim() : text;
  if (sameSlot && compact(prev.raw)===compact(raw)) return;
  detail = detail.replace(/\.(?=\d\d)/g,'. ').replace(/\b(\d\d) (\d)$/,'$1$2').replace(/\.{2,}/g,'.');
  subject = subject.replace(/^c /,'с ').replace(/^с (\d\d?) (\d\d)\.? /,'с $1.$2 ').replace(/^(\d\d\.\d\d)\. /,'$1 ')
    .replace(/^с (\d\d\.\d\d) до (\d\d\.\d\d)/,'$1-$2').replace(/--/g,'-');
  // A bare "13.10" within a 12:50–14:25 slot is a clock time. Other dot
  // pairs (such as "с 10.09") remain dates for the shared qualifier reader.
  subject = subject.replace(/^(\d\d)\.(\d\d)(?= )/,(s,h,m)=>{
    const t=clock(h,m);
    return slot<=t && t<finish ? t : s;
  });
  const shifted = subject.match(/^с (?:\d\d?\.\d\d )?(\d\d)[.:](\d\d)(?:\s|$)/);
  let {title,start,end,rule} = readQualifiers(subject,year,slot,finish);
  if (shifted && Number(shifted[2])>12 && clock(shifted[1],shifted[2])>=finish) {
    start=end=clock(shifted[1],shifted[2]);
  }
  let room = title.match(rooms)?.[1]?.replace(/\s/g,'').replace(/–/g,'-').replace(/,/g,', ') || '';
  if (room) title=clean(title.replace(rooms,''));
  else if (/\s(?:П-\d+[а-я]|ДИСТАНЦИОННО)$/i.test(detail)) {
    room=detail.split(' ').at(-1);
    detail=detail.slice(0,-room.length).trim();
  }
  const type = /^Конс(?:ультация|\.)/i.test(title) ? 'consultation'
    : shared || /^П-/.test(room) ? 'lecture' : 'class';
  if (!title) throw Error('Не удалось выделить предмет: '+raw);
  // A class with explicitly printed times may be copied into two rows.
  if (prev?.day===day && prev.title===title && prev.room===room && compact(prev.detail).startsWith(compact(detail))) {
    if (prev.endUnknown && prev.start>end) {
      prev.sourceNote='В PDF предмет занимает две строки. Указано начало в '+prev.start+', проверь время.';
      return;
    }
    if (prev.start===start && JSON.stringify(prev.rule)===JSON.stringify(rule)) {
      if (prev.end!==end) {
        prev.raw += '\n'+raw;
        prev.sourceNote='В соседних строках PDF указано разное окончание: '+prev.end+' и '+end+'.';
      }
      return;
    }
  }
  const n = sameSlot ? lessons.filter(l=>l.id.startsWith(id)).length+1 : 1;
  const lesson = {id:id+(n>1?'-'+n:''),day,start,end,title,detail,room,type,rule,raw};
  if (end===start) {
    lesson.endUnknown=true;
    lesson.sourceNote='В PDF есть начало в '+start+', время окончания уточни.';
  }
  lessons.push(lesson);
}

// The non-integrated programmes have a separate PDF: one group per page,
// columns for time, subject with notes, and room. PDF.js separates initials,
// punctuation and even parts of a time into adjacent text runs.
function masterText(items) {
  return items.sort((a,b)=>a.y-b.y||a.x-b.x).map((i,n,list)=>{
    const prev=list[n-1];
    const space=prev && (i.y-prev.y>2 || i.x-prev.x-prev.width>1.5);
    return (space?' ':'')+i.str.trim();
  }).join('').replace(/\s+([,.])/g,'$1').trim();
}

function masterDate(value) {
  const [day,month,year]=value.split('.');
  const iso=year.padStart(4,'20')+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');
  if(new Date(iso).toISOString().slice(0,10)!==iso)throw Error('Неверная дата '+value);
  return iso;
}

function masterLessons(day,time,text,place) {
  const slots=[...time.matchAll(/(\d{1,2})[:.](\d\d)\s*[–—-]\s*(\d{1,2})[:.](\d\d)/g)];
  const [,title,notes='']=text.match(/^(.+?)\s+\(((?:[^()]|\([^()]*\))*)\)$/)||[null,text];
  if(!slots.length||!title)throw Error('Не удалось прочитать занятие магистратуры '+time+' '+text);
  const date=notes.match(/(?:,\s*)?начало\s+[сc]\s+(\d{1,2}\.\d\d\.(?:20)?\d\d)$/i);
  const from=date && masterDate(date[1]), detail=notes.slice(0,date?.index).trim();
  const raw=[time,text,place].filter(Boolean).join('\n'), room=place.replace(/^\?+$/,'').replace(/^П(\d)/,'П-$1');
  const type=/лекция/i.test(detail)||(/^П-?\d/.test(room)&&!/семинар/i.test(detail))?'lecture':'class';
  const base={day,title,detail,room,type,rule:from?{from}:null,raw};
  if(place && !room)base.sourceNote='Аудитория в расписании ВМК не указана.';
  if(from && /раз в две недели/i.test(detail)){
    const dates=[], end=from.slice(0,4)+(from.slice(5,7)>='08'?'-12-31':'-07-31');
    for(let d=new Date(from); d.toISOString().slice(0,10)<=end; d.setUTCDate(d.getUTCDate()+14))dates.push(d.toISOString().slice(0,10));
    base.rule={dates};
  }
  // Joint medical courses may list multiple dated intervals in one row.
  const dated=[...detail.matchAll(/(Лекция|Зач[её]т|Практические)?\s*((?:\d{1,2}\.\d\d\.(?:20)?\d\d\s*(?:,|и)?\s*)+)[сc]\s+(\d\d[.:]\d\d)\s*[-–—]\s*(\d\d[.:]\d\d)(?:\s*\(([^)]*)\))?/gi)];
  const result=[];
  if(dated.length){
    base.detail='';
    base.sourceNote=detail;
    for(const [,kind,days,a,b,where] of dated){
      const dates=days.match(/\d{1,2}\.\d\d\.(?:20)?\d\d/g).map(masterDate);
      const credit=/зач[её]т/i.test(kind);
      result.push({...base,rule:{dates},start:a.replace('.',':'),end:b.replace('.',':'),
        title:credit?'Зачёт · '+title:title,room:/дистанционно/i.test(where)?'Дистанционно':room,
        type:/лекция/i.test(kind)?'lecture':'class'});
    }
    const practice=detail.match(/Практические занятия с (\d{1,2}\.\d\d)\s*[-–—]\s*(\d{1,2}\.\d\d)\b/i);
    if(!from||!practice)return result;
    const inYear=d=>masterDate(d+'.'+from.slice(0,4));
    const online=detail.match(/((?:\d{1,2}\.\d\d,\s*)*\d{1,2}\.\d\d)\s*[-–—]\s*удал[её]нный доступ/i);
    if(online && slots.length===1 && /очно лекция/i.test(detail)){
      const [,a,b,c,d]=slots[0], lecture={...base,type:'lecture',start:a.padStart(2,'0')+':'+b,end:c.padStart(2,'0')+':'+d};
      result.push({...lecture,rule:{dates:[from]}},
        {...lecture,room:'Дистанционно',rule:{dates:online[1].split(/,\s*/).map(inYear)}});
    }
    base.rule={from:online?inYear(practice[1]):from,until:inYear(practice[2])};
  }
  for(const [,a,b,c,d] of slots)result.push({...base,start:a.padStart(2,'0')+':'+b,end:c.padStart(2,'0')+':'+d});
  return result;
}

async function parseMasters(pdfjs,doc) {
  const groups={}; let year=0;
  for(let page=1;page<=doc.numPages;page++){
    const pdf=await doc.getPage(page),[, ,width,height]=pdf.view;
    const items=(await pdf.getTextContent()).items.filter(i=>i.str?.trim()).map(i=>({str:i.str,x:i.transform[4],y:height-i.transform[5],width:i.width}));
    const first=items.find(i=>DAYS.includes(i.str.trim().toLowerCase()));
    if(!first && page===1)continue; // contents
    const heading=masterText(items.filter(i=>i.y<first?.y));
    const group=heading.match(/группа\s+([12]\d\d)\s+([^,]+),/i);
    const currentYear=Number(heading.match(/(20\d\d)\s*\/\s*20\d\d/)?.[1]);
    if(!group || !currentYear || year&&year!==currentYear)throw Error('Неверный заголовок магистратуры, стр. '+page);
    year=currentYear;
    const key=Number(group[1])+600, label=group[1]+' '+group[2].trim();
    const {horizontal}=borders(await pdf.getOperatorList(),pdfjs.OPS,height);
    const middle=horizontal.find(h=>h.x0>width*.13&&h.x0<width*.35&&h.x1>width*.65&&h.x1<width*.92);
    if(!middle||groups[key])throw Error('Неверная таблица группы '+label);
    const edges=[...new Set(horizontal.filter(h=>h.x0<middle.x0-5&&h.x1>=middle.x0-1).map(h=>h.y0))].sort((a,b)=>a-b);
    const lessons=[], days=new Set();let day=-1;
    for(let n=1;n<edges.length;n++){
      const row=items.filter(i=>i.y>=edges[n-1]&&i.y<edges[n]&&i.y>=first.y);
      if(!row.length)continue;
      const header=row.find(i=>DAYS.includes(i.str.trim().toLowerCase()));
      if(header){day=DAYS.indexOf(header.str.trim().toLowerCase());days.add(day);continue;}
      const column=i=>i.x+i.width/2<middle.x0?0:i.x+i.width/2<middle.x1?1:2;
      const cells=[0,1,2].map(c=>masterText(row.filter(i=>column(i)===c)));
      for(const lesson of masterLessons(day,...cells)){
        const count=lessons.filter(l=>l.day===day&&l.start===lesson.start).length;
        lesson.id=day+'-'+lesson.start+(count?'-'+(count+1):'');
        lessons.push(lesson);
      }
    }
    if(days.size!==6||!lessons.length)throw Error('Неполная таблица группы '+label);
    groups[key]={label,page,lessons:lessons.sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start))};
  }
  if(!year)throw Error('Не найдены группы магистратуры.');
  return {year,groups};
}
