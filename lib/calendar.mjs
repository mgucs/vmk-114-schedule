import {announcedSession,announcedType} from './announced-credits.mjs';
import {isFiit, cleanTitle,isDisplayedLesson,teacherRows} from './schedule-model.mjs';
import {roomFor} from './day-glance.mjs';
import {holidayOn, termEnd, termStart, validTerm, weekOf} from './term.mjs';

const typeNames={lecture:'лекция',consultation:'консультация',sport:'физкультура'};
const plus=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const weekday=iso=>(new Date(iso+'T12:00:00Z').getUTCDay()+6)%7;
const stamp=(iso,time)=>iso.replace(/-/g,'')+'T'+time.replace(':','')+'00';
const escape=text=>text.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/([,;])/g,'\\$1');
// RFC 5545: lines longer than 75 octets continue on the next line after a space.
const encoder=new TextEncoder();
function fold(line){
  if(encoder.encode(line).length<=75)return line;
  const out=[];let chunk='',size=0;
  for(const char of line){
    const n=encoder.encode(char).length;
    if(size+n>(out.length?74:75)){out.push(chunk);chunk='';size=0;}
    chunk+=char;size+=n;
  }
  return [...out,chunk].join('\r\n ');
}

// Classes run through the weeks of VMK's parity table (by default 1 September – 31 December); holidays are skipped.
// `events` — untimed events announced to the group (lib/events.mjs): all-day, since their time is unknown.
// `feed` — the file the phone subscribes to (public/calendar/<group>.ics): it asks the calendar to re-read it hourly.
export function calendarFile(schedule,subgroups={},now=new Date(),{events:announced=/** @type {{date:string,title:string,kind:string}[]} */([]),credits=announcedSession(String(schedule.group),schedule.year),feed=false}={}){
  const term=validTerm(schedule.term)?schedule.term:null;
  const first=term?termStart(term):`${schedule.year}-09-01`,last=term?termEnd(term):`${schedule.year}-12-31`;
  const created=now.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  const events=[];
  for(const lesson of schedule.lessons){
    if(!isDisplayedLesson(lesson))continue;
    const title=cleanTitle(lesson),rows=teacherRows(lesson.detail),chosen=subgroups[title];
    // Without a chosen subgroup, the rooms of every subgroup: the lock-screen widget shows the location.
    const room=roomFor(lesson,subgroups)||(chosen?'':[...new Set(rows.map(r=>r.room).filter(Boolean))].join(', '));
    const teachers=(chosen&&rows.some(r=>r.teacher===chosen)?[chosen]:rows.map(r=>r.teacher)).filter(Boolean);
    const summary=title+(typeNames[lesson.type]?` (${typeNames[lesson.type]})`:'');
    const event=(uid,date,extra=[])=>['BEGIN:VEVENT',`UID:${uid}`,`DTSTAMP:${created}`,
      `DTSTART;TZID=Europe/Moscow:${stamp(date,lesson.start)}`,...(lesson.endUnknown?[]:[`DTEND;TZID=Europe/Moscow:${stamp(date,lesson.end)}`]),...extra,
      `SUMMARY:${escape(summary)}`,...(room?[`LOCATION:${escape('ВМК МГУ, ауд. '+room)}`]:[]),
      ...(teachers.length||lesson.sourceNote?['DESCRIPTION:'+escape([...teachers,lesson.sourceNote].filter(Boolean).join('\n'))]:[]),'END:VEVENT'];
    const uid=`vmk-${schedule.group}-${lesson.id}`;
    if(lesson.rule?.dates){for(const date of lesson.rule.dates)if(!holidayOn(date))events.push(...event(`${uid}-${date}@vmk-schedule`,date));continue;}
    // ФИИТ: stacked entries alternate — the upper on odd weeks, the lower on even ones — so they repeat every other week.
    const base=lesson.id.replace(/-\d$/,''),alternate=term&&isFiit(schedule.group)&&schedule.lessons.some(l=>l!==lesson&&l.id.replace(/-\d$/,'')===base);
    const onWeek=date=>!alternate||weekOf(term,date)?.odd===(lesson.id===base);
    let start=lesson.rule?.from&&lesson.rule.from>first?lesson.rule.from:first;
    const until=lesson.rule?.until&&lesson.rule.until<last?lesson.rule.until:last;
    while(start<=until&&(weekday(start)!==lesson.day||!onWeek(start)))start=plus(start,1);
    if(start>until)continue;
    const step=alternate?14:7,skipped=[];
    for(let d=start;d<=until;d=plus(d,step))if(holidayOn(d))skipped.push(`EXDATE;TZID=Europe/Moscow:${stamp(d,lesson.start)}`);
    events.push(...event(`${uid}@vmk-schedule`,start,[`RRULE:FREQ=WEEKLY;INTERVAL=${alternate?2:1};UNTIL=${until.replace(/-/g,'')}T205959Z`,...skipped]));
  }
  for(const e of announced)events.push('BEGIN:VEVENT',`UID:vmk-${schedule.group}-${e.kind}-${e.date}@vmk-schedule`,`DTSTAMP:${created}`,
    `DTSTART;VALUE=DATE:${e.date.replace(/-/g,'')}`,`DTEND;VALUE=DATE:${plus(e.date,1).replace(/-/g,'')}`,`SUMMARY:${escape(e.title)}`,'TRANSP:TRANSPARENT','END:VEVENT');
  // Subgroups can have different assessments at the same time. Keep the existing UID
  // for the first entry and give parallel entries their own calendar events.
  const slots=new Map();
  for (const e of credits) {
    const slot=`${e.date}-${e.time}`, occurrence=(slots.get(slot)||0)+1;
    slots.set(slot,occurrence);
    const details=[e.teacher,e.note,e.official?'ВМК':'По объявлению группы'].filter(Boolean).join(' · ');
    events.push('BEGIN:VEVENT', `UID:vmk-${schedule.group}-session-${slot}${occurrence>1?'-'+occurrence:''}@vmk-schedule`, `DTSTAMP:${created}`,
      `DTSTART;TZID=Europe/Moscow:${stamp(e.date,e.time)}`,
      ...(e.end ? [`DTEND;TZID=Europe/Moscow:${stamp(e.date,e.end)}`] : []),
      'SUMMARY:'+escape(announcedType(e)+' · '+e.subject),
      ...(e.room ? ['LOCATION:'+escape('ВМК МГУ, ауд. '+e.room)] : []),
      'DESCRIPTION:'+escape(details),'END:VEVENT');
  }
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//VMK schedule//RU','CALSCALE:GREGORIAN','METHOD:PUBLISH',
    `X-WR-CALNAME:${escape(`ВМК · группа ${schedule.label || schedule.group}`)}`,'X-WR-TIMEZONE:Europe/Moscow',
    ...(feed?['REFRESH-INTERVAL;VALUE=DURATION:PT1H','X-PUBLISHED-TTL:PT1H']:[]),
    'BEGIN:VTIMEZONE','TZID:Europe/Moscow','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:+0300','TZOFFSETTO:+0300','TZNAME:MSK','END:STANDARD','END:VTIMEZONE',
    ...events,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}
