import {borders} from '../public/parser.mjs';

// The same numeric prefix occurs in undergraduate, integrated and separate
// master's programmes. Require both the programme and its department label.
const normalized = label => String(label).toLowerCase().replace(/\s/g,'').replace(/иит_/, '');
const edges = values => values.sort((a,b)=>a-b).filter((v,i,a)=>!i || v-a[i-1]>2);
function textOf(items) {
  let text='';
  for (const [k,i] of items.entries()) {
    const prev=items[k-1];
    if (prev && (i.y-prev.y>2 || i.x-prev.x-prev.width>1.5)) text+=' ';
    text+=i.str;
  }
  return text.replace(/\s+/g,' ').trim();
}

// Some current winter lists contain January dates from an earlier year.
// Keep the subject in that case, but never silently move a date to a new year.
function winterDates(text, year) {
  const found=[];
  for (const [,day,month,stamp] of text.matchAll(/\b(\d{1,2})\.(12|01)\.((?:20)?\d\d)\b/g)) {
    const expected=month==='12' ? year : year+1;
    if (+day>=1 && +day<=31 && 2000+Number(stamp.slice(-2))===expected)
      found.push(expected+'-'+month+'-'+day.padStart(2,'0'));
  }
  for (const [,day,month] of text.matchAll(/\b(\d{1,2})\s+(декабря|января)(?!\s+20\d\d)/gi)) {
    if (+day>=1 && +day<=31) found.push((/^д/i.test(month) ? year+'-12-' : (year+1)+'-01-')+day.padStart(2,'0'));
  }
  return found;
}

const validRoom=/^(?:П\s*[-–]\s*\d{1,2}|\d{2,3}(?:[-–]?[а-я])?)$/i;
function bookings(dates, room, time) {
  if (!room || !validRoom.test(room)) return [];
  room=room.replace(/\s+/g,'').replace(/–/g,'-').replace(/(\d)-([а-я])$/i,'$1$2');
  const clock=time?.match(/^([01]?\d|2[0-3])[.:]([0-5]\d)$/);
  return dates.map(date=>clock ? {date,room,time:clock[1].padStart(2,'0')+':'+clock[2]} : {date,room});
}

function mergeAttempts(rows) {
  const subjects=new Map();
  for (const {dates,roomBookings,...row} of rows) {
    const key=JSON.stringify([row.group,row.name,row.control]);
    const item=subjects.get(key) || row;
    if (dates?.length) item.dates=[...new Set([...(item.dates || []),...dates])].sort();
    for (const entry of roomBookings || []) {
      const current=item.roomBookings ||= [];
      if (!current.some(b=>b.date===entry.date && b.room===entry.room && b.time===entry.time)) current.push(entry);
    }
    subjects.set(key,item);
  }
  return [...subjects.values()];
}

// Use only unambiguous initialisms of subjects taught to this same group.
function expand(short, group) {
  const initials = title => title.split(/\s+/).map(w=>/^суперкомпьютер/i.test(w)?'СК':w===w.toUpperCase()?w:w[0]).join('').toLowerCase();
  const matches = new Set((group.lessons||[]).map(l=>l.title).filter(t=>t && initials(t)===short.toLowerCase()));
  return matches.size===1 ? [...matches][0] : short;
}

// VMK repeats the column headings below the exam dates. Check both, and
// preserve the abbreviations from the actual grid when a long name is absent.
function integrated(items, {horizontal,vertical}, labels, groups, year) {
  const y=Math.min(...vertical.map(v=>v.y0))+6;
  const defaultTime=textOf(items.filter(i=>i.y<y)).match(/НАЧАЛО\s+ЭКЗАМЕНОВ\s+(\d{1,2}[.:]\d\d)/i)?.[1];
  const xs=edges(vertical.filter(v=>v.y0<y && v.y1>y).map(v=>v.x0));
  const dateColumn=items.filter(i=>i.x+i.width/2>xs[0] && i.x+i.width/2<xs[1]);
  const result=[];
  for(let n=2; n<xs.length; n++) {
    const left=xs[n-1], right=xs[n], center=(left+right)/2;
    const column=items.filter(i=>i.x+i.width/2>left && i.x+i.width/2<right);
    const ys=edges(horizontal.filter(h=>h.x0<center && h.x1>center).map(h=>h.y0));
    const cells=ys.slice(1).map((bottom,index)=>textOf(column.filter(i=>i.y>ys[index] && i.y<bottom)));
    const header=normalized(cells[0]);
    const group=labels.get(header);
    if(!group || !/^[56]/.test(group) || normalized(cells.at(-2))!==header) continue;
    for(let i=1;i<cells.length-2;i++) {
      const text=cells[i];
      const name=text.replace(/^\d{1,2}\.\d\d\.(?:20)?\d\d\s*/,'').replace(/^\d{1,2}[.:]\d\d\s*/, '').replace(/(?:^|\s)(?:П\s*[-–]\s*)?\d{1,3}[а-я]?\s*$/i,'')
        .replace(/^(?:э\/к|д\/в)\s*/i,'').replace(/([А-ЯЁ][а-яё]+[А-ЯЁ][а-яё]+)\s+([а-яё]{1,3})$/u,'$1$2').trim();
      if(!/[А-ЯЁA-Z]{2}/iu.test(name) || /комисси/i.test(name)) continue;
      // Some columns have extra borders. Read the actual vertical span, not
      // the row index. An explicit date inside a cell overrides a shared range.
      const inline=text.match(/^\d{1,2}\.\d\d\.(?:20)?\d\d\b/)?.[0];
      const stamp=inline || dateColumn.filter(d=>d.y>ys[i] && d.y<ys[i+1]).map(d=>d.str).join('');
      const parsed=/[-–—]/.test(stamp) ? [] : winterDates(stamp,year);
      const dates=parsed.length===1 ? parsed : [];
      const suffix=text.slice(inline?.length || 0).trim();
      const room=suffix.match(/\s(П\s*[-–]\s*\d{1,2}|\d{2,3}(?:[-–]?[а-я])?)$/i)?.[1];
      const time=suffix.match(/^(\d{1,2}[.:]\d\d)\s/)?.[1] || defaultTime;
      result.push({group,name:expand(name,groups[group]),control:['экзамен'],dates,roomBookings:bookings(dates,room,time)});
    }
  }
  return result;
}

// Non-integrated programmes have a list instead of a calendar. A common
// course row applies only to students of that programme and year.
function separate(items,labels,year) {
  const heading=items[0]?.str.match(/^([12]) курс\s+ОБНОВЛЕНО\s+\d\d\.\d\d\.(20\d\d)/i);
  if(!heading || +heading[2]!==year && +heading[2]!==year+1) return [];
  const dates=items.flatMap(i=>[...i.str.matchAll(/\b\d{1,2}\.(\d\d)\.(20\d\d)\b/g)]);
  if(dates.filter(([,m,y])=>(m==='12' && +y===year || m==='01' && +y===year+1)).length<=dates.length/2) return [];
  const teacher=items.find(i=>i.str==='преподаватель'), form=items.find(i=>i.str==='отчетность'), groupCol=items.find(i=>i.str==='группа');
  if(!teacher || !form || !groupCol) return [];
  const entries=items.filter(i=>Math.abs(i.x-groupCol.x)<3 && i.y>groupCol.y+2);
  const names=items.filter(i=>i.x<teacher.x-3 && i.y>teacher.y+2);
  const course=heading[1];
  const common=[...labels].filter(([key,id])=>/^[78]/.test(id) && key.startsWith(course)).map(([,id])=>id);
  const result=[];
  for(const [k,row] of entries.entries()) {
    const top=(row.y+(entries[k-1]?.y ?? groupCol.y))/2, bottom=(row.y+(entries[k+1]?.y ?? row.y+50))/2;
    const name=textOf(names.filter(i=>i.y>top && i.y<bottom));
    const control=items.find(i=>Math.abs(i.x-form.x)<3 && Math.abs(i.y-row.y)<3)?.str;
    if(!name || !/^(?:экз(?:\/ск)?|зач[её]т)$/i.test(control)) continue;
    if (/комисси/i.test(name)) continue;
    const ids=row.str===course+' курс' ? common : [labels.get(normalized(row.str))];
    const stamp=textOf(items.filter(i=>i.x>groupCol.x+3 && i.y>top && i.y<bottom));
    const dates=winterDates(stamp,year);
    // The date/time/place column sometimes has two dates for a single room,
    // sometimes a date and a time only. Never take the minute field as a room.
    const times=[...stamp.matchAll(/\b\d{1,2}:\d\d\b/g)];
    const room=stamp.match(/(?:ауд\.?\s*|,\s*)(П\s*[-–]\s*\d{1,2}|\d{2,3}(?:[-–]?[а-я])?)$/i)?.[1];
    const roomBookings=times.length>1 ? [] : bookings(dates,room,times[0]?.[0]);
    for(const group of ids) if(common.includes(group))
      result.push({group,name,control:[/^экз/i.test(control)?'экзамен':'зачёт'],dates,roomBookings});
  }
  return result;
}

export async function masterAssessments(pdfjs,bytes,groups,year) {
  const labels=new Map(Object.entries(groups).filter(([id,g])=>/^[5-8]\d\d$/.test(id)&&g.label).map(([id,g])=>[normalized(g.label),id]));
  const doc=await pdfjs.getDocument({data:new Uint8Array(bytes), isEvalSupported:false, useSystemFonts:true, verbosity:0}).promise;
  try {
    if(doc.numPages!==1) return [];
    const page=await doc.getPage(1), view=page.getViewport({scale:1});
    const items=(await page.getTextContent()).items.filter(i=>i.str?.trim()).map(i=>{
      const [x,y]=view.convertToViewportPoint(i.transform[4],i.transform[5]);
      return {x,y,width:i.width,str:i.str.trim()};
    }).sort((a,b)=>a.y-b.y || a.x-b.x);
    const title=items.slice(0,20).map(i=>normalized(i.str)).join('');
    if(title.includes('зимняяэкзаменационнаясессия') && title.includes(year+'/'+(year+1)))
      return mergeAttempts(integrated(items,borders(await page.getOperatorList(), pdfjs.OPS, page.view[3]),labels,groups,year));
    return mergeAttempts(separate(items,labels,year));
  } finally { await doc.destroy(); }
}

// The integrated master's credit sheet is grouped by course and stream, with
// no student group numbers. Only a matching subject AND lecturer in the group's
// actual timetable can establish membership. Commission rows are not credits.
export function matchMasterCredits(items,groups,year) {
  const rows=items.slice().sort((a,b)=>a.y-b.y || a.x-b.x);
  const out=[];
  const normalized=s=>s.toLowerCase().replace(/ннн/g,'нн').replace(/[^а-яё]/g,'');
  const times=rows.filter(i=>/^\d\d[.:]\d\d$/.test(i.str) && +i.str.slice(3)!==12);
  for (const [k,t] of times.entries()) {
    const heading=rows.findLast(i=>i.y<t.y && /^[12] курс$/i.test(i.str));
    if (!heading || !rows.some(i=>i.y<heading.y && /^Магистратура$/i.test(i.str))) continue;
    const course=Number(heading.str[0])+4;
    const start=Math.max(heading.y,(t.y+(times[k-1]?.y??heading.y))/2);
    const end=(t.y+(times[k+1]?.y??t.y+45))/2;
    const line=rows.filter(i=>i.y>start && i.y<end);
    const stamps=line.filter(i=>i.x<t.x && /^\d\d\.12\.?$/.test(i.str));
    if (stamps.length!==1 || line.some(i=>/комисси/i.test(i.str))) continue;
    const dates=year ? winterDates(stamps[0].str.slice(0,5)+'.'+year,year) : [];
    const teacher=line.find(i=>/^[А-ЯЁ][а-яё]+ [А-ЯЁ]\.[А-ЯЁ]\.$/.test(i.str));
    if (!teacher) continue;
    const roomHeading=rows.findLast(i=>i.y>heading.y && i.y<t.y && /^Ауд\.?$/i.test(i.str));
    const room=roomHeading && line.find(i=>i.x>teacher.x && Math.abs(i.x-roomHeading.x)<10 && validRoom.test(i.str))?.str;
    const parts=line.filter(i=>i.x>t.x+t.width && i.x<teacher.x && !/Предмет/i.test(i.str)).map(i=>i.str).join(' ');
    const stream=Number(parts.match(/([123])\s*поток/i)?.[1]);
    if ((course===6 || /поток/i.test(parts)) && !stream) continue;
    const title=normalized(parts.replace(/[123]\s*поток/i,''));
    if (title.length<10) continue;
    for (const [group,info] of Object.entries(groups)) {
      if (+group[0]!==course || (stream && info.page!==stream)) continue;
      const lesson=info.lessons?.find(l=>normalized(l.title).startsWith(title) && l.detail.includes(teacher.str.split(' ')[0]+' '));
      if (lesson) out.push({group,name:lesson.title,control:['зачёт'],dates,roomBookings:bookings(dates,room,t.str)});
    }
  }
  return mergeAttempts(out);
}

export async function masterCredits(pdfjs,bytes,groups,year) {
  const doc=await pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true,verbosity:0}).promise;
  try {
    // This sheet only prints dd.mm. The creation year and winter index must agree.
    const created=(await doc.getMetadata()).info?.CreationDate;
    if (!created?.startsWith('D:'+year+'12')) return [];
    const result=[];
    for (let n=1;n<=doc.numPages;n++) {
      const page=await doc.getPage(n);
      const items=(await page.getTextContent()).items.filter(i=>i.str?.trim()).map(i=>({
        str:i.str.trim(),x:i.transform[4],y:page.view[3]-i.transform[5],width:i.width
      }));
      result.push(...matchMasterCredits(items,groups,year));
    }
    return mergeAttempts(result);
  } finally { await doc.destroy(); }
}
