import {pages} from './session-parser.mjs';

function booking(date,roomText,clockText) {
  const room = roomText?.replace(/\s*[-–—]\s*/g,'-');
  if (!date || !/^(?:П-\d{1,2}|\d{2,3})[а-я]?$/i.test(room)) return;
  const entry = {date,room};
  const time = clockText?.match(/^([01]?\d|2[0-3])[.:]([0-5]\d)\.?(?:\s*[-–—]\s*([01]?\d|2[0-3])[.:]([0-5]\d)\.?)?$/);
  if (time) {
    entry.time = time[1].padStart(2,'0')+':'+time[2];
    if (time[3]) {
      const end = time[3].padStart(2,'0')+':'+time[4];
      if (end>entry.time) entry.end = end;
    }
  }
  return entry;
}

// Each credit table is headed by a stream (one page of the timetable).
// Subjects and group restrictions may wrap, or span only half a day.
export function creditRows(items, {horizontal, vertical}, year) {
  const result = [];
  for (const header of items.filter(i => i.str === 'Предмет')) {
    const title = items.filter(i => i.y < header.y && /Расписание зач[её]тов/i.test(i.str)).sort((a,b) => b.y-a.y)[0];
    const stream = title?.str.match(/([34])\s*курс\s*(?:([123])\s*поток|(?:бакалавры\s*)?ФИИТ)/i);
    const group = items.find(i => Math.abs(i.y-header.y)<2 && /№\s*гр/i.test(i.str));
    if (!stream || !group) continue;
    const edges = vertical.filter(v => v.y0<header.y && v.y1>header.y);
    const bottom = Math.min(...edges.map(v => v.y1));
    if (!Number.isFinite(bottom)) continue;
    const linesAt = x => horizontal.filter(h => h.x0<x && h.x1>x && h.y0>header.y && h.y0<=bottom+1)
      .map(h => h.y0).sort((a,b) => a-b).filter((y,i,ys) => !i || y-ys[i-1]>1);
    const boundaries = linesAt(header.x);
    const column = x => {
      const left = Math.max(...edges.filter(e => e.x0<x).map(e => e.x0));
      const right = Math.min(...edges.filter(e => e.x0>x).map(e => e.x0));
      if (!Number.isFinite(right-left)) return null;
      const cells = items.filter(i => i.x>left && i.x<right);
      return (top,bottom) => cells.filter(i=>i.y>top && i.y<bottom).map(i=>i.str).join(' ');
    };
    const subject = column(header.x), restrictions = column(group.x);
    if (!subject || !restrictions) continue;
    const roomHeader = items.find(i=>Math.abs(i.y-header.y)<2 && /^Ауд\.?$/i.test(i.str));
    const timeHeader = items.find(i=>Math.abs(i.y-header.y)<2 && i.str==='Время');
    const rooms = roomHeader && column(roomHeader.x);
    const times = timeHeader && column(timeHeader.x);
    // The date cell can span two subjects, with a divider in all other columns.
    // Read the date only from the enclosing cell, never from an adjacent row.
    const dateHeader = items.find(i => Math.abs(i.y-header.y)<2 && i.str==='Дата');
    const dateCell = dateHeader && column(dateHeader.x);
    const dayLines = dateCell ? linesAt(dateHeader.x) : [];
    function dateOf(top,base) {
      if (!Number.isInteger(year)) return;
      const end = dayLines.findIndex(y=>y>top+1);
      if (end<1 || dayLines[end]<base-1) return;
      const cell = dateCell(dayLines[end-1],dayLines[end]);
      const dates = [...cell.matchAll(/\b(\d{1,2})\s*\.\s*12(?:\.(\d{4}))?\b/g)];
      if (dates.length!==1) return;
      const [,day,printedYear] = dates[0];
      if (+day<1 || +day>31 || (printedYear && +printedYear!==year)) return;
      return year+'-12-'+day.padStart(2,'0');
    }
    for (let i=1;i<boundaries.length;i++) {
      const top = boundaries[i-1], base = boundaries[i];
      const text = subject(top,base);
      if (!text) continue;
      const commission = /комисси/i.test(text);
      const number = text.match(/\s[34]\d{2}(?=\s*(?:КОМИССИЯ)?$)/i)?.[0] || '';
      const name = text.slice(0,text.length-number.length).replace(/\.$/,'')
        .replace(/Методы маш\.\s*/i,'Методы машинного ').replace(/Глубокое маш\.\s*/i,'Глубокое машинное ')
        .replace('Мат.модели','Математические модели').replace('технологии NET','технологии .NET');
      const date = dateOf(top,base);
      const slot = booking(date,rooms?.(top,base),times?.(top,base));
      const row = {course:stream[1],page:Number(stream[2] || 4),scope:restrictions(top,base)+number,slot};
      // Commission dates only block the room. Keep them out of the list of credits.
      if (commission) {
        if (slot) result.push(row);
      } else if (name) result.push({...row,name,date});
    }
  }
  return result;
}

export function assignCredits(rows, groups) {
  const entries = new Map();
  for (const {course,page,name,scope,date,slot} of rows) {
    // A group number in the last column narrows the stream. Explicit cross-stream
    // references are not enough to assign this subject to another stream.
    const numbers = scope.match(/\b[34]\d{2}(?:\/\d)?\b/g) || [];
    const includesStream = page!==4 && scope.includes(course+'/'+page);
    for (const [group, info] of Object.entries(groups)) {
      if (group[0]!==course || info.page!==page) continue;
      if (numbers.length && !includesStream && !numbers.includes(group)) continue;
      const key=group+'|'+name;
      const entry=entries.get(key) || (name ? {group,name,control:['зачёт']} : {group});
      if (date && !entry.dates?.includes(date)) (entry.dates ||= []).push(date);
      if (slot && !entry.roomBookings?.some(s=>s.date===slot.date && s.room===slot.room && s.time===slot.time && s.end===slot.end))
        (entry.roomBookings ||= []).push(slot);
      entries.set(key,entry);
    }
  }
  for (const entry of entries.values()) {
    entry.dates?.sort();
    entry.roomBookings?.sort((a,b)=>a.date.localeCompare(b.date) || (a.time||'').localeCompare(b.time||''));
  }
  return [...entries.values()];
}

export async function seniorCredits(pdfjs,bytes,groups,year) {
  const tables = await pages(pdfjs,bytes);
  const dates = tables.flatMap(page => page.items.flatMap(i=>i.str.match(/\b\d{1,2}\.12\.20\d\d\b/g) || []));
  if (!dates.length || dates.some(date=>!date.endsWith('.'+year))) return [];
  const rows = tables.flatMap(page => creditRows(page.items.map(i=>({
    str:i.str.trim(),x:i.cx,y:i.y-i.height/3
  })),page,year));
  return assignCredits(rows,groups);
}
