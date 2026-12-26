import {pages} from './session-parser.mjs';

// Each credit table is headed by a stream (one page of the timetable).
// Subjects and group restrictions may wrap, or span only half a day.
export function creditRows(items, {horizontal, vertical}) {
  const result = [];
  for (const header of items.filter(i => i.str === 'Предмет')) {
    const title = items.filter(i => i.y < header.y && /Расписание зач[её]тов/i.test(i.str)).sort((a,b) => b.y-a.y)[0];
    const stream = title?.str.match(/([34])\s*курс\s*(?:([123])\s*поток|(?:бакалавры\s*)?ФИИТ)/i);
    const group = items.find(i => Math.abs(i.y-header.y)<2 && /№\s*гр/i.test(i.str));
    if (!stream || !group) continue;
    const edges = vertical.filter(v => v.y0<header.y && v.y1>header.y);
    const bottom = Math.min(...edges.map(v => v.y1));
    if (!Number.isFinite(bottom)) continue;
    const boundaries = horizontal.filter(h => h.x0<header.x && h.x1>header.x && h.y0>header.y && h.y0<=bottom+1)
      .map(h => h.y0).sort((a,b) => a-b).filter((y,i,ys) => !i || y-ys[i-1]>1);
    const column = x => {
      const left = Math.max(...edges.filter(e => e.x0<x).map(e => e.x0));
      const right = Math.min(...edges.filter(e => e.x0>x).map(e => e.x0));
      if (!Number.isFinite(right-left)) return null;
      const cells = items.filter(i => i.x>left && i.x<right);
      return (top,bottom) => cells.filter(i=>i.y>top && i.y<bottom).map(i=>i.str).join(' ');
    };
    const subject = column(header.x), restrictions = column(group.x);
    if (!subject || !restrictions) continue;
    for (let i=1;i<boundaries.length;i++) {
      const top = boundaries[i-1], base = boundaries[i];
      const text = subject(top,base);
      if (!text || /комисси/i.test(text)) continue;
      const number = text.match(/\s[34]\d{2}$/)?.[0] || '';
      const name = text.slice(0,text.length-number.length).replace(/\.$/,'')
        .replace(/Методы маш\.\s*/i,'Методы машинного ').replace(/Глубокое маш\.\s*/i,'Глубокое машинное ')
        .replace('Мат.модели','Математические модели').replace('технологии NET','технологии .NET');
      if (name) result.push({course:stream[1],page:Number(stream[2] || 4),name,scope:restrictions(top,base)+number});
    }
  }
  return result;
}

export function assignCredits(rows, groups) {
  const entries = new Map();
  for (const {course,page,name,scope} of rows) {
    // A group number in the last column narrows the stream. Explicit cross-stream
    // references are not enough to assign this subject to another stream.
    const numbers = scope.match(/\b[34]\d{2}(?:\/\d)?\b/g) || [];
    const includesStream = page!==4 && scope.includes(course+'/'+page);
    for (const [group, info] of Object.entries(groups)) {
      if (group[0]!==course || info.page!==page) continue;
      if (numbers.length && !includesStream && !numbers.includes(group)) continue;
      entries.set(group+'|'+name,{group,name,control:['зачёт']});
    }
  }
  return [...entries.values()];
}

export async function seniorCredits(pdfjs,bytes,groups,year) {
  const tables = await pages(pdfjs,bytes);
  const dates = tables.flatMap(page => page.items.flatMap(i=>i.str.match(/\b\d{1,2}\.12\.20\d\d\b/g) || []));
  if (!dates.length || dates.some(date=>!date.endsWith('.'+year))) return [];
  const rows = tables.flatMap(page => creditRows(page.items.map(i=>({
    str:i.str.trim(),x:i.cx,y:i.y-i.height/3
  })),page));
  return assignCredits(rows,groups);
}
