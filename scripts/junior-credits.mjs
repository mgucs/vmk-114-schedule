import {pages} from './session-parser.mjs';

// The winter grids mix exam notices and teachers with the credits. Recognise only
// the subject labels, including abbreviations and typos used by the faculty.
const subjects = [
  [/^алгебра/i, 'Алгебра и геометрия'],
  [/^мат(?:\.\s*анализ|ематический)/i, 'Математический анализ'],
  [/^пр?актикум/i, 'Практикум на ЭВМ'],
  [/^англ(?:\.\s*|ийский\s+)язык/i, 'Английский язык'],
  [/^БЖД$/i, 'Безопасность жизнедеятельности'],
  [/^(?:русский язык|иностранный язык)/i, 'Русский язык'],
  [/^(?:обыкн?ов\.\s*диф\.|ОДУ$)/i, 'Обыкновенные дифференциальные уравнения'],
  [/^ТВиМС/i, 'Теория вероятностей и математическая статистика'],
  [/^кратные(?:\s+интегралы|$)/i, 'Кратные интегралы и ряды'],
  [/^офисные технологии/i, 'Офисные технологии'],
];

function boxAt(item,horizontal) {
  const lines=horizontal.filter(h=>h.x0<item.cx && h.x1>item.cx);
  const top=Math.max(...lines.filter(h=>h.y0<item.y).map(h=>h.y0));
  const bottom=Math.min(...lines.filter(h=>h.y0>item.y).map(h=>h.y0));
  return {top,bottom};
}

// Each subject has its own row inside a larger day cell. In international
// sheets the room and time have their own columns, otherwise the room can
// follow the teacher's initials. Several subgroups may use different rooms.
function bookingsFor(hit,date,items,horizontal) {
  if (!date) return [];
  const {top,bottom}=boxAt(hit,horizontal);
  if (!Number.isFinite(bottom-top)) return [];
  const row=items.filter(i=>i.y>top && i.y<bottom).map(i=>i.str.trim())
    .filter(text=>!/^\d\d?\.(?:11|12)\.?(?:\s+[а-яё]+\.?)?$/i.test(text));
  if (row.some(text=>/экзамен|комисси/i.test(text))) return [];
  if (subjects.filter(([pattern])=>row.some(text=>pattern.test(text))).length>1) return [];
  const rooms=new Set(), times=new Set();
  for (let k=0;k<row.length;k++) {
    // A time like "14.35" may be split into "14" and ".35 ауд. 582".
    const token=/^\d\d?$/.test(row[k]) && /^\.\d\d(?:\s|$)/.test(row[k+1] || '') ? row[k]+row[++k] : row[k];
    const text=token.replace(/(?:^|\s)(0?[89]|1\d|2[0-2])(?:\.{1,2}|:)([0-5]\d)\.?(?=\s|$)/g,(_,h,m)=>{
      times.add(h.padStart(2,'0')+':'+m);
      return ' ';
    }).trim();
    const explicit=text.match(/ауд\.?\s*(.+)$/i);
    const tail=explicit?.[1] ?? text.replace(/^.*(?:[А-ЯЁ]\s*\.+|[А-ЯЁ][а-яё]+)\s*,?\s*(?=\d)/,'');
    for (const part of tail.replace(/^МЗ-(\d) и (\d)$/,'МЗ-$1,МЗ-$2').split(',')) {
      const room=part.trim().replace(/\s*[-–—]\s*/g,'-');
      // Isolated dates, bare lab abbreviations and group numbers are not rooms.
      if (!explicit && /^(?:[12]\d\d|[012]\d)$/.test(room)) continue;
      if (/^(?:[ПЛ]-\d\d?|МЗ-\d|\d{2,3})(?:-?[а-я])?$/i.test(room)) rooms.add(room);
    }
  }
  const time=times.size===1 ? [...times][0] : undefined;
  return [...rooms].map(room=>({date,room,...(time?{time}:{})}));
}

// A single date cell spans all of that day's attempts. Its borders cross the
// date column, unlike the shorter lines between neighbouring time slots.
function datesOf(rows, horizontal, firstColumn, year) {
  const days = [];
  for (const cell of rows) {
    if (cell.cx >= firstColumn) continue;
    const stamp = cell.str.trim().match(/^(\d{1,2})\.(11|12)\.?(?:\s+[а-яё]+\.?)?$/i);
    if (!stamp || +stamp[1]<1 || +stamp[1]>(stamp[2]==='11'?30:31)) continue;
    const {top,bottom} = boxAt(cell,horizontal);
    if (Number.isFinite(bottom-top))
      days.push({top,bottom,date:year+'-'+stamp[2]+'-'+stamp[1].padStart(2,'0')});
  }
  return item => {
    const matches = days.filter(d=>item.y>d.top && item.y<d.bottom);
    return matches.length===1 ? matches[0].date : undefined;
  };
}

export function juniorCreditRows(items, groups, year, horizontal=[]) {
  const rows = [...items].sort((a,b) => a.y-b.y || a.cx-b.cx);
  const out = [];
  function collect(group, column, dateOf, bookingCells=column) {
    if (!Object.hasOwn(groups,group)) return;
    const words = column.map(i=>i.str.trim().replace(/^\d{1,2}[.:]\d\d\.?\s+/, ""));
    for (const [pattern, name] of subjects) {
      const hits = column.filter((_,index)=>pattern.test(words[index]));
      if (!hits.length) continue;
      if (name==='Русский язык' && !words.some(s=>/русский/i.test(s))) continue;
      const title = name==='Алгебра и геометрия' && words.some(s=>/аналитическая геометрия/i.test(s))
        ? 'Алгебра и аналитическая геометрия' : name;
      const dates = [...new Set(hits.map(dateOf).filter(Boolean))].sort();
      const roomBookings = hits.flatMap(hit=>bookingsFor(hit,dateOf(hit),bookingCells,horizontal));
      out.push({group,name:title,control:['зачёт'],...(dates.length ? {dates} : {}),...(roomBookings.length ? {roomBookings} : {})});
    }
  }

  // International students have a separate, single-group sheet on each page.
  const single = rows[0]?.str.match(/группа\s+([12]\d\d)/i);
  if (single && /зач[её]ты/i.test(rows[0].str) && rows[0].str.includes(String(year))) {
    const header = rows.find(i=>/^дисциплина$/i.test(i.str.trim()));
    if (header) {
      const body = rows.filter(i=>i.y>header.y);
      const time = rows.find(i=>/^время$/i.test(i.str.trim()));
      const room = rows.find(i=>/^ауд\.?$/i.test(i.str.trim()));
      const bookingCells=body.flatMap(i=>{
        if (time && Math.abs(i.cx-time.cx)<time.width/2) return [i];
        if (room && Math.abs(i.cx-room.cx)<room.width/2) return [{...i,str:'ауд. '+i.str}];
        return [];
      });
      collect(single[1],body.filter(i=>Math.abs(i.cx-header.cx)<header.width),datesOf(body,horizontal,time?.cx ?? header.cx,year),bookingCells);
    }
    return out;
  }

  // Several grids share a very small page. Use the actual centres of the
  // group headers instead of relying on the scale of the PDF border strokes.
  const headings = rows.filter(i=>/^расписание зач[её]тов/i.test(i.str.trim()));
  headings.forEach((head,index)=>{
    const stamp = head.str.match(/с\s+\d\d\.(?:11|12)\.(?:20)?(\d\d)\b/i);
    if (!stamp || 2000+Number(stamp[1])!==year) return;
    const table = rows.filter(i=>i.y>head.y && i.y<(headings[index+1]?.y ?? Infinity));
    const cols = table.filter(i=>Math.abs(i.y-table[0].y)<1 && /^[12]\d\d$/.test(i.str.trim())).sort((a,b)=>a.cx-b.cx);
    if (!cols.length) return;
    const dateOf = datesOf(table,horizontal,cols[0].cx,year);
    cols.forEach(({cx,str},k)=>{
      const left = cols[k-1] ? (cx+cols[k-1].cx)/2 : -Infinity;
      const right = cols[k+1] ? (cx+cols[k+1].cx)/2 : Infinity;
      collect(str.trim(),table.filter(i=>i.cx>left && i.cx<right),dateOf);
    });
  });
  return out;
}

export async function juniorCredits(pdfjs,bytes,groups,year) {
  return (await pages(pdfjs,bytes)).flatMap(p=>juniorCreditRows(p.items,groups,year,p.horizontal));
}
