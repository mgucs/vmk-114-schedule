import {Action,useGlassControls} from '@/components/glass-controls';
import React, {createContext, lazy, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {Button} from '@/components/ui/button';
import {ArrowUpRight, CornerUpLeft, Ellipsis, CalendarDays, CalendarRange, ChevronDown, GraduationCap, History, ChevronLeft, ChevronRight, RefreshCw, Share2, WifiOff, X} from 'lucide-react';
import {Dialog, DialogContent, DialogTitle, DialogDescription} from '@/components/ui/dialog';
import {coursePdf,groupLabel,isFiit,cleanTitle, groupSchedule, teacherRows, verification} from '@/lib/schedule-model.mjs';
import {ThemeButton,useCalendarExport,useIconPicker} from '@/components/personal-controls';
import {HomeworkButton,HomeworkEditor,useHomework,type Task} from '@/components/homework';
import {Deferred} from '@/components/deferred';
import {useSearch} from '@/components/search';
import {useSubgroups} from '@/components/subgroups';
import {dayGlance, duration, focusDate, lessonsOn, minutes, roomFor} from '@/lib/day-glance.mjs';
import {dayKind, isStacked, validTerm, weekOf} from '@/lib/term.mjs';
import type {Session} from '@/components/session';
import {isCurrent} from '@/lib/session-state';
import {OpenTeacher, TeacherName, useTeacherCard} from '@/components/teacher';
import {markOnboarded, needsOnboarding} from '@/components/onboarding';
import {createNavigation, Sections, SectionTabs, type Section} from '@/components/section-tabs';

import {UpdateEntry, pdfsAfter, changeLabels, type Change} from '@/components/changes';
import {weekDates} from '@/lib/term-stats.mjs';
import {eventsOn} from '@/lib/events.mjs';
import {applyAnnouncedLessons} from '@/lib/announced-lessons.mjs';
import {sessionAgenda, announcedRoom, announcedTime, announcedType} from '@/lib/announced-credits.mjs';
import {AbsenceButton, AbsenceHistory, absenceDays, absenceId, useAbsences} from '@/components/attendance';
import {SnapPager, type PagerHandle} from '@/components/snap-pager';
import {LiveDay, setLiveDay} from '@/components/live-day';
import {Wallpaper} from '@/components/wallpaper';
import {findRoom} from '@/lib/map-route.mjs';

import {AppVersion} from '@/components/app-version';
import {asset, loadGroup, useScheduleSync} from '@/lib/use-schedule-sync';
import {readNotices as loadNotices, readStorage, storageKeys, writeStorage} from '@/lib/storage.mjs';

import type {Lesson, Schedule, Table, Faculty, Snapshot} from '@/lib/schedule-types';

const SessionView = lazy(() => import('@/components/session').then(m=>({default:m.SessionView})));
const TermCalendar = lazy(() => import('@/components/term-calendar').then(m=>({default:m.TermCalendar})));
const FreeRooms = lazy(() => import('@/components/free-rooms').then(m=>({default:m.FreeRooms})));
const StatsDialog = lazy(() => import('@/components/term-stats').then(m=>({default:m.StatsDialog})));
const PdfViewer = lazy(() => import('@/components/pdf-viewer').then(m=>({default:m.PdfViewer})));
// three.js is loaded only when the map is opened.
const CampusMap = lazy(() => import('@/components/campus-map').then(m => ({default:m.CampusMap})));

const dayNames = ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
const shortDays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const typeNames:Record<string,string> = {lecture:'Лекция', class:'Семинар', consultation:'Консультация'};
const RECENT = 7*86400000;
// Date formatters are made once: creating one (or calling toLocaleDateString, which makes one each time) is slow,
// and a turn of the day formats dozens of dates — it was a visible part of the redraw on a phone.
const formats = new Map<string,Intl.DateTimeFormat>();
const fmt = (options:Intl.DateTimeFormatOptions, locale='ru-RU') => {
  const key = locale+JSON.stringify(options);
  let f = formats.get(key); if (!f) { f = new Intl.DateTimeFormat(locale,options); formats.set(key,f); } return f;
};
const isoMoscow = () => fmt({timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'},'sv-SE').format(new Date());
const clockMoscow = () => fmt({timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit'}).format(new Date());
const addDays = (iso:string,n:number) => new Date(new Date(iso+'T12:00:00Z').getTime()+n*86400000).toISOString().slice(0,10);
const weekday = (iso:string) => (new Date(iso+'T12:00:00Z').getUTCDay()+6)%7;
const formatDate = (iso:string,options:Intl.DateTimeFormatOptions={day:'numeric',month:'long'}) => fmt({...options,timeZone:'Europe/Moscow'}).format(new Date(iso+'T12:00:00Z'));
const stamp = (iso:string|null) => iso && Number.isFinite(Date.parse(iso)) ? fmt({timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(iso)) : 'нет данных';
const plural = (n:number,forms:[string,string,string]) => forms[n%10===1&&n%100!==11?0:n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?1:2];
const eventCount = (n:number) => n+' '+plural(n,['событие','события','событий']);
const lessonCount = (n:number) => n ? `${n} ${plural(n,['пара','пары','пар'])}` : 'Без пар';
// The six pairs of a VMK day; the strip shows a day as these six places. A class is one class: it takes the pair its
// time overlaps most (PE at 16:50–18:20 touches the 5th and the 6th pair but is one class, in the 5th).
const PAIRS = [['08:45','10:20'],['10:30','12:05'],['12:50','14:25'],['14:35','16:10'],['16:20','17:55'],['18:00','19:35']];
const toMin = (t:string) => Number(t.slice(0,2))*60+Number(t.slice(3,5));
function pairsOf(l:{start:string;end:string}) {
  let best = -1, most = 0;
  PAIRS.forEach(([s,e],i) => { const o = Math.min(toMin(e),toMin(l.end)) - Math.max(toMin(s),toMin(l.start)); if (o>most) { most = o; best = i; } });
  return best<0 ? [] : [best];
}

function ago(iso:string|null) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return '';
  const m = Math.max(0,Math.round((Date.now()-Date.parse(iso))/60000));
  if (m<1) return 'только что';
  if (m<60) return `${m} мин назад`;
  const h = Math.floor(m/60);
  if (h<24) return `${h} ${plural(h,['час','часа','часов'])} назад`;
  return stamp(iso);
}
// Data from other VMK pages; each part is checked so a malformed one is simply left out.
function readFaculty(snapshot:Snapshot) {
  const f = snapshot.faculty || {};
  const valid = (s:any):s is Session => !!s && typeof s.title==='string' && typeof s.year==='number' && !!s.exams && !!s.credits && !!s.lists && Array.isArray(s.sources);
  const session = valid(f.session) ? f.session : null;
  return {term:validTerm(f.term) ? f.term! : null, notices:Array.isArray(f.notices) ? f.notices.filter(n => typeof n==='string').slice(0,8) : [],
    contacts:f.contacts && typeof f.contacts.room==='string' ? f.contacts : null, session, archive:Array.isArray(f.archive) ? f.archive.filter(valid) : []};
}
// detectedAt of the newest VMK update whose marks the user has hidden.
const changesKey = (course:number) => course===1?storageKeys.seenChanges:storageKeys.seenChanges+'-'+course;
const loadSeen = (course:number) => readStorage(changesKey(course)) || '';
const fold = (s:string) => s.toLowerCase().replace(/ё/g,'е');
const surnames = (detail:string) => (teacherRows(detail) as {teacher:string}[]).map(r => r.teacher.replace(/^(?:\S+\s+)*?([А-ЯЁ][а-яё]{3,})(?:\s+[А-ЯЁ].*)?$/, '$1')).filter(s => /^[А-ЯЁ][а-яё]{3,}$/.test(s));
const months = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
// A notice concerns a class when it names the class's teacher and, if it names a date, that date.
function noticeFor(notices:string[], lesson:Lesson, date:string) {
  return notices.find(n => {
    const text = fold(n);
    if (!surnames(lesson.detail).some(s => text.includes(fold(s)))) return false;
    const m = n.match(/(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/i);
    return !m || date.slice(5) === `${String(months.indexOf(m[2].toLowerCase())+1).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  });
}
// Groups that share lectures form a stream; in the PDF each stream has its own page.
function streams(table:Table) {
  const pages = new Map<number,string[]>();
  for (const [name,g] of Object.entries(table.groups)) {
    // In the non-integrated master’s PDF each group has its own page.
    const page=Number(name)>=700 ? Number(name[0])-6 : g.page;
    pages.set(page,[...(pages.get(page)||[]),name]);
  }
  return [...pages].sort((a,b)=>a[0]-b[0]).map(([page,groups],i,all)=>{
    groups.sort();
    const masters=Number(groups[0])>=700;
    const title=masters ? page+' курс' : groups.every(isFiit) ? 'ФИИТ' : (i+1)+' поток';
    const range=Number(groups[0])>=300 ? groups.length+' '+plural(groups.length,['группа','группы','групп']) : groups[0]+'–'+groups.at(-1);
    return {page,groups,title,range,total:all.length};
  });
}
function CourseSwitch({title,options,value,select}:{title:string; options:{value:string;label:string}[]; value:string; select:(id:string)=>void}) {
  const kit=useGlassControls();
  if(options.length<2)return null;
  if(kit)return <kit.GlassTabs aria-label={title} value={value} onValueChange={select} options={options}/>;
  return <div className="agenda-tabs" role="group" aria-label={title}>{options.map(o=>
    <button key={o.value} aria-pressed={value===o.value} onClick={()=>select(o.value)}>{o.label}</button>)}</div>;
}

function GroupPicker({table,list,current,onPick}:{table:Table;list:ReturnType<typeof streams>; current:string; onPick:(group:string)=>void}) {
  return <>{list.map(stream => <section className="stream" key={stream.page} aria-label={stream.title+', '+stream.range}>
    <div className="stream-head"><strong>{stream.title}</strong><span>{stream.range}</span></div>
    <div className="group-grid group-tiles">{stream.groups.map(name => <button key={name} aria-pressed={name===current} onClick={() => onPick(name)}>{groupLabel(table,name)}</button>)}</div>
  </section>)}</>;
}
// "МГУ" theme: photo of the Main Building behind the header and the emblem as a watermark.
function MsuDecor() {
  return <>
    <div className="msu-hero" aria-hidden="true" style={{'--photo':`url(${asset('brand/msu-main-building.jpg')})`, '--photo-day':`url(${asset('brand/msu-day.webp')})`} as CSSProperties}/>
    <i className="msu-emblem" aria-hidden="true" style={{maskImage:`url(${asset('brand/msu-emblem.png')})`, WebkitMaskImage:`url(${asset('brand/msu-emblem.png')})`}}/>
  </>;
}

// One week of the strip. It is drawn again only when what it shows changes: during a swipe of the days, only the week
// the marked day leaves and the one it enters (all the weeks drawn ahead redrew on every day passing under the finger).
const StripWeek = memo(function StripWeek({start, data, today, pressed, onPick, assessments}:{assessments:Map<string,string[]>; start:string; data:Schedule; today:string; pressed:string; onPick:(date:string)=>void}) {
  return <div className="days">{Array.from({length:7},(_,k)=>{
    const date=addDays(start,k), list=lessonsOn(data,date) as Lesson[], taken:string[]=Array(6).fill('');
    for (const l of list) for (const p of pairsOf(l)) taken[p] ||= l.type;
    const marks=assessments.get(date);
    const summary=[list.length || !marks ? lessonCount(list.length).toLowerCase() : '',marks && eventCount(marks.length)].filter(Boolean).join(', ');
    return <button key={k} data-date={date} className={`day-button ${date===today?'today':''} ${date<today?'past':''} ${list.length?'':'off'}`} aria-pressed={date===pressed} onClick={()=>onPick(date)} aria-label={`${dayNames[k]}, ${formatDate(date)}, ${summary}`}>
      <span>{shortDays[k]}</span><strong>{Number(date.slice(-2))}</strong><em>{dayNames[k]}</em>
      <i className="pairs" aria-hidden="true">{taken.map((t,j)=><b key={j} className={t}/>)}</i>
      {marks && <i className="winter-marks" aria-hidden="true">{marks.slice(0,6).map((mark,i)=><b key={i} className={mark}/>)}</i>}
    </button>;})}</div>;
});

// Tapping a room opens it on the campus map.
const OpenRoom = createContext<(room:string,date?:string,start?:string)=>void>(()=>{});
const LessonAt = createContext<{date?:string; start?:string}>({});
function Room({room,note=''}:{room:string; note?:string}) {
  const open = useContext(OpenRoom), at = useContext(LessonAt), onMap = !!findRoom(room.split(',')[0]);
  const content = <>{room}{note && <span className="room-note">{note}</span>}</>;
  return onMap ? <Action className="room" aria-label={`Аудитория ${room}${note?', '+note:''}, показать на карте`} onClick={()=>open(room.split(',')[0],at.date,at.start)}>{content}</Action>
    : <span className="room" aria-label={`Аудитория ${room}${note?', '+note:''}`}>{content}</span>;
}
type Editor = {task?:Task; editing:boolean; open:()=>void; editor:React.ReactNode};
function LessonCard({lesson,date,today,clock,change,next,hw,absence,preferredTeacher,stacked,notice,check}:{check?:string[]; lesson:Lesson;date:string;today:string;clock:string;change?:Change;next:boolean;hw:Editor;absence:React.ReactNode;preferredTeacher?:string;stacked:''|'odd'|'even'|'both';notice?:string}) {
  const now = date===today && !!clock && clock>=lesson.start && clock<lesson.end;
  const past = date<today || (date===today && !!clock && clock>=lesson.end);
  const left = clock ? minutes(now?lesson.end:lesson.start)-minutes(clock) : 0;
  const progress = now ? (minutes(clock)-minutes(lesson.start))/(minutes(lesson.end)-minutes(lesson.start)) : 0;
  const allRows = teacherRows(lesson.detail) as {teacher:string;room:string;note:string}[];
  const matched = allRows.filter(row=>row.teacher===preferredTeacher);
  const rows = allRows.length>1 && matched.length ? matched : allRows;
  const missingTeacher = !!preferredTeacher && allRows.length>0 && lesson.type!=='lecture' && !matched.length;
  const note = lesson.rule?.dates ? 'Только '+lesson.rule.dates.map(d=>formatDate(d,{day:'numeric',month:'short'})).join(', ') : lesson.rule?.from || lesson.rule?.until ? [lesson.rule.from && 'С '+formatDate(lesson.rule.from), lesson.rule.until && (lesson.rule.from ? 'по ' : 'По ')+formatDate(lesson.rule.until)].filter(Boolean).join(' ') : '';
  // Time left is in the bar under the header; the card only says the class is on.
  const label = now ? 'идёт' : next ? `через ${duration(left)}` : '';
  const className=`lesson ${lesson.type} ${now?'current':''} ${past?'past':''}`;
  const onClick:React.MouseEventHandler<HTMLElement>=event=>{
    if(!hw.editing && !(event.target as HTMLElement).closest('button,a,textarea,input,label'))hw.open();
  };
  const actions=<div className="lesson-actions"><HomeworkButton task={hw.task} onClick={hw.open}/>{absence}</div>;
  const status=label && <span className={`live ${now?'on':'next'}`}>{label}</span>;
  return <LessonAt.Provider value={{date,start:lesson.start}}>
    <article className={className} onClick={onClick}>
      <div className="lesson-time">
        <span className="range">{lesson.start}{!lesson.endUnknown && <span><i> – </i>{lesson.end}</span>}</span>
        {typeNames[lesson.type] && <span className={`tag ${lesson.type}`}>{typeNames[lesson.type]}</span>}
        {status}{actions}
      </div>
      <h3>{cleanTitle(lesson)}</h3>
      {rows.map((row,i)=><div className="teacher-row" key={i}><span>{row.teacher ? <TeacherName name={row.teacher}/> : null}</span>{(row.room || (i===0 && lesson.room)) && <Room room={row.room || lesson.room} note={row.note}/>}</div>)}
      {!rows.length && lesson.room && <div className="teacher-row"><span/><Room room={lesson.room}/></div>}
      {now && <div className="progress" aria-hidden="true"><i style={{'--p':progress.toFixed(3)} as CSSProperties}/></div>}
      {change && <button className="changed-note" onClick={()=>window.dispatchEvent(new Event('vmk-open-changes'))}>{changeLabels(change)}<span>подробнее</span></button>}
      {lesson.sourceNote && <p className="rule-note">{lesson.sourceNote}</p>}
      {missingTeacher && <p className="rule-note subgroup-warning">Преподаватель подгруппы изменился — показаны все варианты.</p>}
      {note && <p className="rule-note">{note}</p>}
      {stacked==='odd' && <p className="rule-note">По нечётным неделям</p>}
      {stacked==='even' && <p className="rule-note">По чётным неделям</p>}
      {stacked==='both' && <p className="rule-note">В PDF в одной ячейке две записи. Уточни, какая пара у тебя.</p>}
      {notice && <p className="notice-note">Объявление ВМК: {notice}</p>}
      {check && check.length>0 && <p className="check-note">Возможно, прочитано неточно ({check.join('; ')}). Сверь с PDF.</p>}
      {hw.task && !hw.editing && <button className={`hw-preview ${hw.task.done?'task-done':''}`} onClick={hw.open}>{hw.task.text}</button>}
      {hw.editing && hw.editor}
    </article>
  </LessonAt.Provider>;
}

export default function Home() {
  const [today,setToday] = useState(isoMoscow), [clock,setClock] = useState(clockMoscow);
  const tick = useCallback(()=>{setClock(clockMoscow());setToday(isoMoscow());},[]);
  useEffect(()=>{tick();const timer=setInterval(tick,15000);return()=>clearInterval(timer);},[tick]);
  const [group,setGroupState] = useState(()=>new URLSearchParams(location.search).get('g') || loadGroup());
  const {saved,courses,course,busy,online,message,setMessage,syncError,offlineReady,pdfUrl,pdfError,refresh} = useScheduleSync(tick,group);
  // null = follow the current time (today, or the next teaching day once today's classes are over).
  const [pinned,setPinned] = useState<string|null>(null);
  const [navigation]=useState(createNavigation);
  const setTab=navigation.show;
  const [mapFrom,setMapFrom] = useState<Section>('schedule'), [mapTarget,setMapTarget] = useState<{to:string; from:string|null; n:number}|null>(null);
  const [view,setView] = useState('day');
  const [roomsOpen,setRoomsOpen] = useState(false);
  const [changesOpen,setChangesOpen] = useState(false);
  useEffect(()=>{const open=()=>setChangesOpen(true);window.addEventListener('vmk-open-changes',open);return()=>window.removeEventListener('vmk-open-changes',open);},[]);
  const [statusOpen,setStatusOpen] = useState(false), [pdfOpen,setPdfOpen] = useState(false);
  const scheduleArea = useRef<HTMLElement>(null);
  // The first visit opens the group window by itself (onboarding.tsx); until a group is picked it cannot be closed.
  const [onboarding,setOnboarding] = useState(needsOnboarding);
  const kit=useGlassControls();
  const tab=React.useSyncExternalStore<Section|'panels'|'map'>(navigation.subscribe,kit ? navigation.screen : navigation.current);
  const [pickerCourse,setPickerCourse] = useState(Number(group[0])===8 && course===7 ? 8 : course), [groupsOpen,setGroupsOpen] = useState(onboarding);
  const table = useMemo(()=>applyAnnouncedLessons(saved.snapshot.schedule),[saved.snapshot.schedule]);
  const faculty = useMemo(() => readFaculty(saved.snapshot), [saved.snapshot]);
  // Integrated master’s years have separate PDFs. Both other master’s years share one.
  const available=[1,2,3,4,5,6,7,8].filter(n=>n<7 ? !!courses[n] : Object.keys(courses[7]?.schedule.groups || {}).some(g=>Number(g[0])===n));
  const selectedCourse=available.includes(pickerCourse) ? pickerCourse : course;
  const masters=selectedCourse>=5;
  const pickerTable=courses[Math.min(selectedCourse,7)].schedule;
  const pickerStreams=useMemo(()=>streams(pickerTable).filter(s=>selectedCourse<7 || s.page===selectedCourse-6),[pickerTable,selectedCourse]);
  const streamList = useMemo(() => streams(table), [table]);
  // One object while nothing in it changes: the days it gives (lessonsOn) are kept per object.
  const data = useMemo(() => ({...groupSchedule(table,group), term:faculty.term}) as Schedule & {term:Faculty['term']|null}, [table, group, faculty.term]);
  const groupName = String(data.group), label=data.label;
  const absences = useAbsences();
  const [absencesOpen,setAbsencesOpen] = useState(false);
  const missedDays = useMemo(()=>absenceDays(absences.marked,groupName),[absences.marked,groupName]);
  const officialWinter = [faculty.session,...faculty.archive].find(s=>isCurrent(s,data.year) && s?.season==='winter');
  const groupAgenda = useMemo(()=>sessionAgenda(groupName,data.year,officialWinter),[groupName,data.year,officialWinter]);
  const assessments=useMemo(()=>{
    const days=new Map<string,string[]>();
    for(const entry of groupAgenda){
      const kind=entry.exam?'exam':entry.commission || entry.retake?'retake':'credit';
      days.set(entry.date,[...(days.get(entry.date)||[]),kind]);
    }
    return days;
  },[groupAgenda]);
  const history = saved.snapshot.history;
  const updatedPdfs = useMemo(()=>pdfsAfter(history,asset(coursePdf(course)),course), [history,course]);

  // Latest version of every class changed by a VMK update within the last week.
  const seenKey = changesKey(course);
  const [seen,setSeen] = useState(()=>loadSeen(course));
  useEffect(()=>setSeen(loadSeen(course)),[course]);
  // Updates of the last week that were not hidden: their classes are marked, and a banner names them.
  const unseen = history.filter(h=>Date.now()-Date.parse(h.detectedAt)<RECENT && (!seen || Date.parse(h.detectedAt)>Date.parse(seen)));
  const recent = unseen.flatMap(h=>h.changes[groupName]||[]);
  function hideChanges(){const at=history[0]?.detectedAt||'';setSeen(at);writeStorage(seenKey,at);}
  function showChanges(){setSeen('');writeStorage(seenKey,null);}
  const changeFor = (id:string) => recent.find(c=>c.id===id);
  const subgroups=useSubgroups(data.lessons,groupName);
  const homework=useHomework(groupName,(date)=>{setView('day');go(date);});
  const calendar=useCalendarExport(data,subgroups.selected,groupAgenda);
  const appIcon=useIconPicker();
  // Search looks at the current teaching week; on Sunday that is the coming one.
  const searchWeek=Array.from({length:6},(_,i)=>addDays(today,i-weekday(today)+(weekday(today)===6?7:0)));
  const search=useSearch({table,course,term:faculty.term,dates:searchWeek,today,clock,group:groupName,room:(name,date,start)=><LessonAt.Provider value={{date,start}}><Room room={name}/></LessonAt.Provider>});
  function setGroup(name:string){setGroupState(name);setGroupsOpen(false);setMessage('');writeStorage(storageKeys.group,name);if(onboarding){markOnboarded();setOnboarding(false);}}
  const focus = focusDate(data,today,clock) as string;
  const selected = pinned ?? focus;
  const monday = addDays(selected,-weekday(selected));
  const week = Array.from({length:7},(_,i)=>addDays(monday,i));
  const todayLessons = lessonsOn(data,today) as Lesson[];
  const nextId = todayLessons.find(l=>l.start>clock)?.id;
  const selectedLessons = lessonsOn(data,selected) as Lesson[];
  const weekCount = weekDates(today).reduce((n,date)=>n+lessonsOn(data,date).length,0);
  // "How long until the end of this class": shown on every tab and in the window title.
  const ongoing = todayLessons.find(l=>clock>=l.start && clock<l.end);
  const ongoingLeft = ongoing ? minutes(ongoing.end)-minutes(clock) : 0;
  const fiit = isFiit(groupName), parity = fiit ? weekOf(faculty.term,selected)?.odd : undefined;
  const [readNotices,setReadNotices] = useState<string[]>(loadNotices);
  const freshNotices = faculty.notices.filter(n=>!readNotices.includes(n));
  const [statsOpen,setStatsOpen] = useState(false), [moreOpen,setMoreOpen] = useState(false);
  const [contactsOpen,setContactsOpen] = useState(false), [shared,setShared] = useState('');
  const teacherCard = useTeacherCard({table, session:isCurrent(faculty.session,data.year) ? faculty.session : null, dates:searchWeek, term:faculty.term, room:(name,day,start)=><LessonAt.Provider value={{date:searchWeek[day],start}}><Room room={name}/></LessonAt.Provider>});
  const status = verification(saved.snapshot);
  // Places of this group's timetable the server could not read with confidence.
  const checks = (saved.snapshot.parseWarnings || []).filter(w => w.group===groupName);
  // «Мой день сейчас» lives on the page of today (and of the nearest teaching day): it moves with that page instead of
  // appearing and disappearing above the pager, which pushed everything below it up and down on every turn.
  const glance = dayGlance(data,today,clock,subgroups.selected);
  const glanceLine = glance && (glance.kind==='before' || glance.kind==='break') ? <section className={`glance-line ${glance.kind}`} aria-label="Мой день сейчас">
    <b>{glance.left!=null && (glance.left<60 ? `${glance.left} мин` : `${Math.floor(glance.left/60)}:${String(glance.left%60).padStart(2,'0')}`)}</b>
    <strong>{glance.kind==='before' ? 'до первой пары' : 'до следующей пары'}</strong>
    <span>{`· ${glance.detail.split(' · ')[0]}`}</span>
  </section> : null;
  function dismissNotices(){const next=[...readNotices,...freshNotices].slice(-30);setReadNotices(next);writeStorage(storageKeys.notices,JSON.stringify(next));}
  async function shareGroup(){
    const url=location.origin+import.meta.env.BASE_URL+'?g='+groupName;
    try{
      if(navigator.share){await navigator.share({title:`Расписание ВМК · группа ${label}`,url});return;}
      await navigator.clipboard.writeText(url);setShared('Ссылка скопирована');
    }catch(error){if(!(error instanceof DOMException && error.name==='AbortError'))setShared(url);}
  }
  // The strip already names the weekday and the number; the heading says only what the strip does not.
  const near = selected===today ? 'Сегодня' : selected===addDays(today,1) ? 'Завтра' : selected===addDays(today,-1) ? 'Вчера' : '';
  const monthOf = (iso:string) => { const m=fmt({month:'long',timeZone:'Europe/Moscow'}).format(new Date(iso+'T12:00:00Z')); return m[0].toUpperCase()+m.slice(1); };
  const months = view==='day' ? monthOf(selected) : [...new Set([monthOf(monday),monthOf(week[6])])].join(' — ');
  const weekRange = week[0].slice(5,7)===week[6].slice(5,7) ? `${Number(week[0].slice(-2))}–${formatDate(week[6])}` : `${formatDate(week[0])} – ${formatDate(week[6])}`;
  const shownWeekCount = week.reduce((n,date)=>n+lessonsOn(data,date).length,0);
  // During the assessment period the default day can be an empty tomorrow.
  // Return to a real class or assessment, and hide the link on its own week.
  const returnDate=lessonsOn(data,focus).length ? focus :
    groupAgenda.find(e=>e.date>today || (e.date===today && (e.end||e.time)>clock))?.date ?? today;
  function activityCount(count:number,dates:string[]){
    if(count)return lessonCount(count);
    const n=groupAgenda.filter(e=>dates.includes(e.date)).length + dates.reduce((sum,d)=>sum+eventsOn(groupName,d).length,0);
    return n ? eventCount(n) : 'Без пар';
  }
  // The academic year's days and weeks have fixed places in the pagers (snap-pager.tsx); page i is the i-th day
  // (or week) from rangeStart. The range always holds today and the chosen day.
  const rangeStart = (()=>{ const a=[`${data.year}-08-01`,addDays(today,-60),selected].sort()[0]; return addDays(a,-weekday(a)); })();
  const rangeEnd = [`${data.year+1}-07-31`,addDays(today,120),selected].sort().at(-1)!;
  const span = (a:string,b:string) => Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
  const dayTotal = span(rangeStart,rangeEnd)+1, weekTotal = Math.ceil(dayTotal/7);
  const dayIndex = span(rangeStart,selected), weekIndex = Math.floor(dayIndex/7);
  const dayStart = selectedLessons.reduce((s,l)=>!s||l.start<s?l.start:s,''), dayEnd = lastTime(selectedLessons);
  const checkedAgo = ago(saved.snapshot.checkedAt || null);
  const statusText = !online ? 'Без интернета' : busy ? 'Обновляем…' : syncError ? 'Не удалось получить обновления'
    : saved.snapshot.status==='error' ? 'Не удалось проверить ВМК' : checks.length ? 'Сверь с PDF' : checkedAgo ? `Сверено ${checkedAgo}` : status.title;
  const tone = !online ? 'offline' : syncError || checks.length ? 'warn' : status.tone;

  const target = useRef(selected);
  useLayoutEffect(() => { target.current = selected; }, [selected]);
  function go(date:string) { target.current=date; setPinned(date===focus?null:date); }
  // From the latest target day, so two quick key presses move two days even before a re-render.
  function shift(direction:number) { go(addDays(target.current,direction*(view==='week'?7:1))); }
  const settleOn = go;
  const pickRef = useRef<(date:string)=>void>(()=>{}); pickRef.current = date => { setView('day'); go(date); };
  const pickDay = useCallback((date:string) => pickRef.current(date), []);
  // While a swipe of the days goes on, the strip follows at once, without waiting for React: the day more than half in
  // view is marked, and the strip slides to its week. React's drawing after the swipe then finds it all in place.
  const strip = useRef<PagerHandle|null>(null);
  function peekDay(date:string) { setLiveDay(date); strip.current?.show(Math.floor(span(rangeStart,date)/7)); }
  // Once React has drawn a day, the live one is that day again.
  useLayoutEffect(() => { setLiveDay(null); }, [selected, view]);
  // What the month, the line and «К ближайшим» say about a day (the live one while a swipe goes on).
  const nearOf = (d:string) => d===today ? 'Сегодня' : d===addDays(today,1) ? 'Завтра' : d===addDays(today,-1) ? 'Вчера' : '';
  function lastTime(list:Lesson[]) {
    return list.some(l=>l.endUnknown) ? '?' : list.reduce((e,l)=>l.end>e?l.end:e,'');
  }
  function aboutDay(d:string) {
    const list = lessonsOn(data,d) as Lesson[], first = list.reduce((s,l)=>!s||l.start<s?l.start:s,''), last=lastTime(list);
    const odd = fiit ? weekOf(faculty.term,d)?.odd : undefined;
    return <>{formatDate(d)} · {activityCount(list.length,[d]).toLowerCase()}{first && <span className="dayhead-time">{` · ${first}–${last}`}</span>}{odd!=null && ` · ${odd?'нечётная':'чётная'}`}</>;
  }

  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (navigation.current()!=='schedule' || document.querySelector('[role="dialog"]')) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName))) return;
      // preventDefault: with a day button focused, the arrow would also scroll the week strip by itself.
      if (event.key==='ArrowLeft') { event.preventDefault(); shift(-1); } else if (event.key==='ArrowRight') { event.preventDefault(); shift(1); }
    };
    window.addEventListener('keydown',onKey); return()=>window.removeEventListener('keydown',onKey);
  },[navigation, view, focus]);

  useEffect(()=>{document.title = ongoing ? `ещё ${duration(ongoingLeft)} · ${cleanTitle(ongoing)}` : 'Расписание ВМК';},[ongoing?.id,ongoingLeft]);
  useEffect(()=>{
    const params=new URLSearchParams(location.search), wanted=params.get('g');
    if(!wanted)return;
    if(Object.values(courses).some(s=>Object.hasOwn(s.schedule.groups,wanted)))setGroup(wanted);
    params.delete("g");window.history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+location.hash);
  },[]);
  const closePdf = React.useCallback(() => setPdfOpen(false), []);
  // The class before this one tells where the walk starts.
  function openRoom(room:string, date=today, start='') {
    const to=findRoom(room);
    if(!to)return;
    const day=(lessonsOn(data,date) as Lesson[]).filter(l=>!start || l.start<start);
    const prev=[...day].reverse().map(l=>findRoom(roomFor(l,subgroups.selected)||'')).find(Boolean);
    setMapTarget({to:to.key, from:start && prev && prev.key!==to.key ? prev.key : null, n:Date.now()});
    const from=navigation.current();
    if (from!=='map')setMapFrom(from);
    setTab('map');
    scrollTo({top:0});
  }
  const nextLesson=todayLessons.find(l=>l.end>clock && findRoom(roomFor(l,subgroups.selected)||''));
  function editorFor(date:string,lesson:Lesson):Editor {
    const id=date+':'+lesson.id, task=homework.tasks.find(t=>t.id===id), editing=homework.editing===id;
    const draft:Task=task||{id,date,subject:cleanTitle(lesson),text:'',done:false};
    return {task,editing,open:()=>homework.setEditing(editing?'':id),
      editor:editing?<HomeworkEditor task={draft} error={homework.error} onSave={homework.save} onToggle={()=>homework.toggle(id)} onClose={()=>homework.setEditing('')}/>:null};
  }
  // Pages are "day:<date>" or "week:<monday>".
  const pageDate = (id:string) => id.slice(id.indexOf(':')+1);
  // Drawn pages are reused while nothing they show has changed: turning a day used to redraw the current day and
  // both neighbours (twice, with the deferred neighbours), which froze the day lens for a moment on every turn.
  const baseDeps = [!!kit, data.hash, groupName, JSON.stringify(faculty.term), today, focus, JSON.stringify(subgroups.selected), JSON.stringify(homework.tasks), JSON.stringify([...absences.marked]), JSON.stringify(groupAgenda),
    homework.editing, homework.error, JSON.stringify(recent), faculty.notices.join('|'), checks.map(w=>w.id+w.text).join()].join('§');
  const liveDeps = `${baseDeps}§${clock}§${nextId}§${JSON.stringify(glance)}`;
  const pageCache = useRef(new Map<string,{deps:string; node:React.ReactNode}>());
  const renderPage = (id:string) => {
    const d = pageDate(id);
    const isLive = id.startsWith('day:') ? d===today || d===focus : today>=d && today<=addDays(d,6);
    const deps = isLive ? liveDeps : baseDeps;
    const hit = pageCache.current.get(id);
    if (hit && hit.deps===deps) return hit.node;
    const node = id.startsWith('day:') ? renderDay(d) : <div className="week-list">{Array.from({length:7},(_,i)=>renderWeekDay(addDays(d,i)))}</div>;
    pageCache.current.set(id, {deps, node});
    if (pageCache.current.size > 16) pageCache.current.delete(pageCache.current.keys().next().value!);
    return node;
  };
  function absenceButton(date:string, lesson:Lesson) {
    const id = absenceId(groupName,date,lesson);
    return <AbsenceButton subject={cleanTitle(lesson)} pressed={absences.marked.has(id)} onToggle={()=>absences.toggle(id)}/>;
  }
  function eventLines(date:string,agenda=false) {
    return [
      ...eventsOn(groupName,date).map(e=><p key={e.title} className={`event-line ${e.kind}`}>{e.title}</p>),
      ...groupAgenda.filter(e=>e.date===date).map(e=><p key={[e.time,e.subject,e.room].join()} data-exam={e.exam || undefined} className={`event-line ${e.retake || e.commission ? 'colloquium' : 'credit'}`}>
        {agenda && <time>{e.time}{e.end && <small>{e.end}</small>}</time>}
        <span>{!agenda && <><time>{announcedTime(e)}</time> · </>}{announcedType(e)} · {e.subject}{e.note && ` (${e.note})`}<small>{[announcedRoom(e), e.teacher, e.official?'ВМК':'По объявлению'].filter(Boolean).join(' · ')}</small></span>
      </p>),
    ];
  }
  function renderDay(date:string) {
    const list=lessonsOn(data,date) as Lesson[];
    const kind=dayKind(faculty.term,date);
    const events=eventLines(date);
    const newYear=/-(12-31|01-0[1-8])$/.test(date);
    const items:React.ReactNode[]=[];
    let until='';
    for (const l of list) {
      const gap=until ? minutes(l.start)-minutes(until) : 0;
      if (gap>=30) {
        const now=date===today && !!clock && clock>=until && clock<l.start;
        items.push(<div key={'gap'+l.id} className={`gap ${now?'now':''}`}><span className="gap-label"><span>Окно</span><b>{now?`ещё ${duration(minutes(l.start)-minutes(clock))}`:duration(gap)}</b><small>{until}–{l.start}</small></span></div>);
      }
      items.push(<LessonCard key={l.id} lesson={l} date={date} today={today} clock={clock} change={changeFor(l.id)} next={date===today && l.id===nextId} hw={editorFor(date,l)} absence={absenceButton(date,l)} preferredTeacher={subgroups.selected[cleanTitle(l)]} stacked={!isStacked(l,data.lessons) ? '' : fiit && weekOf(faculty.term,date) ? (/-\d$/.test(l.id)?'even':'odd') : list.filter(o=>o.id.replace(/-\d$/,'')===l.id.replace(/-\d$/,'')).length>1 ? 'both' : ''} notice={noticeFor(faculty.notices,l,date)} check={checks.filter(w=>w.id===l.id && w.text!==l.sourceNote).map(w=>w.text)}/>);
      if (l.end>until) until=l.end;
    }
    const density = list.length<=2 ? 'roomy' : list.length===3 ? 'comfy' : 'compact';
    return <section className="day" key={date} aria-label={formatDate(date)} data-scene={newYear?'festive':kind.kind}>
      {(date===today || date===focus) && glanceLine}
      {events}
      {list.length ? <div className={`list ${density} fill`}>{items}</div>
        : events.length ? null : kind.kind==='holiday' ? <div className="empty"><CalendarDays size={22}/><p>{kind.name}</p><small>Праздник, пар нет</small></div>
        : kind.kind==='after' ? <div className="empty"><GraduationCap size={22}/><p>Занятия закончились {formatDate(kind.end).replace(' ','\u00a0')}</p><small>Дальше — зачёты и экзамены.</small><Action className="text-button" onClick={()=>setTab('session')}>Открыть сессию</Action></div>
        : kind.kind==='before' ? <div className="empty"><CalendarDays size={22}/><p>Занятия начнутся {formatDate(kind.start)}</p></div>
        : <div className="empty"><CalendarDays size={22}/><p>Пар нет — отдыхай</p></div>}
    </section>;
  }  // The week at a glance: a day is one card, a class one line — its start, subject and room. The whole of a class
  // (teachers, homework, notes) is on its day; a tap on the card opens it.
  function renderWeekDay(date:string) {
    const list=lessonsOn(data,date) as Lesson[], kind=dayKind(faculty.term,date), events=eventLines(date,!!kit);
    const first=list[0]?.start, last=lastTime(list);
    const open=()=>{setView('day');go(date);scrollTo({top:0});};
    const rooms=(l:Lesson)=>roomFor(l,subgroups.selected) || [...new Set((teacherRows(l.detail) as {room:string}[]).map(r=>r.room).filter(Boolean))].join(', ');
    const off=!list.length && !(kit && events.length) && (kind.kind==='holiday' ? kind.name : 'Без пар');
    return <section key={date} className={`week-day ${date===today?'today':''} ${date<today?'past':''} ${off?'off':''}`} aria-label={formatDate(date)} onClick={open}>
      <button className="week-head" onClick={e=>{e.stopPropagation();open();}} aria-label={`${dayNames[weekday(date)]}, ${formatDate(date)}: открыть день`}>
        <b>{date===today ? 'Сегодня' : dayNames[weekday(date)]}</b><span>{formatDate(date,{day:'numeric',month:'short'})}</span>
        <small>{off || (kit ? activityCount(list.length,[date]) : `${lessonCount(list.length)} · ${first}–${last}`)}</small>
      </button>
      {events}
      {list.length>0 && <ol className="week-rows">{list.map(l=>{
        const now=date===today && !!clock && clock>=l.start && clock<l.end, past=date<today || (date===today && !!clock && clock>=l.end);
        const task=homework.tasks.find(t=>t.id===date+':'+l.id);
        return <li key={l.id} className={`${l.type} ${now?'now':''} ${past?'done':''}`}>
          <time>{l.start}{kit && <small>{l.endUnknown?'…':l.end}</small>}</time><i aria-hidden="true"/><span>{cleanTitle(l)}{changeFor(l.id) && <em className="week-tag changed">изм.</em>}{task && !task.done && <em className="week-tag">ДЗ</em>}</span><small>{rooms(l)}</small>{absenceButton(date,l)}
        </li>;})}</ol>}
    </section>;
  }

  // A change of day should not also redraw the two other dock pages.
  const calendarPage=useMemo(()=><>
      <Deferred fallback={<p role="status">Загружаем календарь…</p>}><TermCalendar term={faculty.term} sessions={[faculty.session, ...faculty.archive].filter((s):s is Session=>!!s)} group={groupName} today={today} academicYear={data.year}
        classesOn={date=>lessonsOn(data,date).length} dataKey={saved.snapshot.attemptedAt+groupName} openDay={date=>{pickDay(date);setTab('schedule');scrollTo({top:0});}}/></Deferred>
      <Action className="changes-button stats-open" onClick={()=>setStatsOpen(true)}><CalendarRange size={17}/><span><b>Сколько пар</b><small>по предметам и в сравнении с другими группами</small></span><ChevronRight size={18}/></Action>
    </>,[faculty,groupName,today,data,saved.snapshot.attemptedAt,pickDay,setTab]);
  const sessionPage=useMemo(()=><>
      <Deferred fallback={<p role="status">Загружаем сессию…</p>}><SessionView key={groupName} session={faculty.session} archive={faculty.archive} group={groupName} groupLabel={label} today={today} academicYear={data.year}/></Deferred>
    </>,[groupName,label,faculty,today,data.year]);
  const schedulePage=(tab==='panels'||tab==='schedule') && <>
    <div className={`heading ${view}`}>
      <div className="heading-text">
        <p className="glass-only glass-date">{view==='day' ? `${dayNames[weekday(selected)]}, ${formatDate(selected,{day:'numeric',month:'long'})}` : 'Расписание на неделю'}</p>
        <h1><span className="h-lead">{view==='day' && near || months}</span><span className="h-month">{months}</span></h1>
        <p className="eyebrow">
          {view==='day' && near && <span className="e-rel">{near}</span>}
          {parity!=null && <span className="e-week">{parity?'нечётная':'чётная'} неделя</span>}
          {view==='day' && <span className="count">{lessonCount(selectedLessons.length)}{dayStart && <span className="day-end"> · {dayStart}–{dayEnd}</span>}</span>}
          {pinned!==null && <Action className="text-button" onClick={()=>go(focus)}>{focus===today?'Сегодня':'К ближайшим'}</Action>}
          <button className={`status ${tone}`} onClick={()=>setStatusOpen(true)} aria-label={`Статус проверки: ${statusText}`}>
            <span className="status-icon">{!online?<WifiOff size={12}/>:busy?<RefreshCw size={12} className="spin"/>:<span className="status-dot"/>}</span>
            <span aria-live="polite">{statusText}</span>
          </button>
        </p>
      </div>
    </div>

    {/* The strip is a row of weeks in its own snap scroller: a new week slides in whole, the numbers never change in place.
        A swipe of the strip opens the same weekday of that week. Dots under a number: how many classes that day. */}
    <nav className="date-navigation" aria-label="Выбрать день">
      <Action className="icon-button" aria-label={view==='day'?'Предыдущий день':'Предыдущая неделя'} onClick={()=>shift(-1)}><ChevronLeft/></Action>
      <SnapPager key={'strip'+rangeStart} className="week-strip" count={weekTotal} index={weekIndex} keep={Math.floor(span(rangeStart,focus)/7)} label="Недели" handle={strip}
        onSettle={i=>settleOn(addDays(rangeStart,7*i+weekday(selected)))}
        render={i=>{const start=addDays(rangeStart,7*i), end=addDays(start,6); return <LiveDay selected={selected}>{d=>
          <StripWeek start={start} data={data} assessments={assessments} today={today} pressed={view==='day' && d>=start && d<=end ? d : ''} onPick={pickDay}/>}</LiveDay>;}}/>
      <Action className="icon-button" aria-label={view==='day'?'Следующий день':'Следующая неделя'} onClick={()=>shift(1)}><ChevronRight/></Action>
    </nav>
    {/* Стекло: under the strip, the chosen day in large type — it is what the page is about — and one quiet line under
        it. «Неделя»/«День» and «К ближайшим» sit on its right. Each line has a fixed minimum height, and
        during a swipe it follows the day passing under the finger (live-day.tsx). */}
    <LiveDay selected={selected}>{d=>{const away = view==='week' ? !week.includes(returnDate) : d!==returnDate; return <div className="dayhead glass-only">
      <div className="dayhead-text">
        <h1>{view==='day' ? nearOf(d) || dayNames[weekday(d)] : 'Неделя'}</h1>
        <p>{view==='day' ? aboutDay(d) : <>{weekRange} · {activityCount(shownWeekCount,week).toLowerCase()}{parity!=null && ` · ${parity?'нечётная':'чётная'}`}</>}</p>
      </div>
      <Button variant="ghost" size="xs" className="dayhead-back" data-on={away || undefined} tabIndex={away ? 0 : -1}
        aria-hidden={!away || undefined} onClick={()=>go(returnDate)} title={formatDate(returnDate)}>
        <CornerUpLeft aria-hidden="true"/>{returnDate===today?'Сегодня':'К ближайшим'}
      </Button>
      {kit?<kit.GlassTabs size="sm" aria-label="Вид расписания" value={view} onValueChange={v=>{setView(v);scrollTo({top:0});}} options={[{value:"day",label:"День"},{value:"week",label:"Неделя"}]}/>: <button className="view-toggle" aria-pressed={view==='week'} onClick={()=>{setView(view==='week'?'day':'week');scrollTo({top:0});}}>{view==='week'?'День':'Неделя'}</button>}
    </div>;}}</LiveDay>

    <main ref={scheduleArea}>
      {recent.length>0 && <section className="changes-banner" aria-label="Изменения расписания">
        <div><b>ВМК изменил расписание{unseen[0] ? ` · от ${unseen[0].date}` : ''}</b>
        <span>У группы {label}: {recent.length} {plural(recent.length,['изменение','изменения','изменений'])}. {[...new Set(recent.map(c=>shortDays[c.day]))].join(', ')} — отмечены в расписании.</span></div>
        <div className="changes-banner-actions"><Action onClick={()=>setChangesOpen(true)}>Что поменялось</Action><button className="quiet" onClick={hideChanges}>Убрать отметки</button></div>
      </section>}
      {freshNotices.length>0 && <section className="notices" aria-label="Объявления ВМК">
        <div className="notices-head"><strong>Объявление ВМК</strong><Action className="dismiss-message" aria-label="Прочитано" onClick={dismissNotices}><X size={15}/></Action></div>
        {freshNotices.map(n=><p key={n}>{n}</p>)}
      </section>}
      {message && <div className="message" role="status"><span>{message}{history.length>0 && message!=='Изменений нет' && <Action className="message-more" onClick={()=>setChangesOpen(true)}>Что поменялось у всех групп</Action>}</span><Action className="dismiss-message" aria-label="Закрыть уведомление" onClick={()=>setMessage('')}><X size={15}/></Action></div>}
      {view==='day'
        ? <SnapPager key={'days'+rangeStart} className="pager" count={dayTotal} index={dayIndex} near={2} keep={span(rangeStart,focus)} label="Дни" alignOnIdle={!!kit}
            render={i=>renderPage('day:'+addDays(rangeStart,i))} onSettle={i=>settleOn(addDays(rangeStart,i))} onPeek={i=>peekDay(addDays(rangeStart,i))}/>
        : <SnapPager key={'weeks'+rangeStart} className="pager" count={weekTotal} index={weekIndex} label="Недели"
            render={i=>renderPage('week:'+addDays(rangeStart,7*i))} onSettle={i=>settleOn(addDays(rangeStart,7*i+weekday(selected)))} onPeek={i=>strip.current?.show(i)}/>}
    </main>

    <footer className="footer">
      <div className="footer-links"><button className={view==='week'?'fresh-view':''} aria-pressed={view==='week'} onClick={()=>{setView(view==='week'?'day':'week');scrollTo({top:0});}}>{view==='week'?'По дням':'Вся неделя'}</button><Action className="footer-count" onClick={()=>setStatsOpen(true)}>{weekCount} {plural(weekCount,['пара','пары','пар'])} в неделю</Action>{history.length>0 && <Action className={Date.now()-Date.parse(history[0].detectedAt)<RECENT?'fresh-changes':''} onClick={()=>setChangesOpen(true)}>Изменения</Action>}{subgroups.button}{faculty.contacts && <Action onClick={()=>setContactsOpen(true)}>Учебная часть</Action>}{calendar.button}{pdfUrl && <Action onClick={()=>setPdfOpen(true)}>PDF</Action>}</div>
      <div className="footer-meta">
        <button className={`status glass-only ${tone}`} onClick={()=>setStatusOpen(true)} aria-label={`Статус проверки: ${statusText}`}>
          <span className="status-icon">{!online?<WifiOff size={12}/>:busy?<RefreshCw size={12} className="spin"/>:<span className="status-dot"/>}</span>
          <span>{statusText}</span>
        </button>
        <AppVersion/>
      </div>
    </footer>
    </>;

  return <OpenRoom.Provider value={openRoom}><OpenTeacher.Provider value={teacherCard.open}><Wallpaper/><div className="shell" data-pane={tab==='panels'?undefined:navigation.direction()}>
    <MsuDecor/>
    <header className="topbar">
      <Action className="brand" onClick={()=>{setPickerCourse(Number(groupName[0]));setGroupsOpen(true);}} aria-label={`Группа ${label}, сменить`}><span className="brandmark" aria-hidden="true"><i style={{maskImage:`url(${asset('brand/vmk-mark.png')})`, WebkitMaskImage:`url(${asset('brand/vmk-mark.png')})`}}/></span><span><small className="glass-only">МГУ · ВМК<i className={`brand-status ${tone}`} aria-hidden="true"/></small><strong>{label}{course<=4?' группа':''} <ChevronDown size={14}/></strong></span></Action>
      <div className="header-actions">
        <a className="vmk-link" href="https://cs.msu.ru/studies/schedule" target="_blank" rel="noreferrer" aria-label="Расписание на сайте ВМК">ВМК<ArrowUpRight size={13}/></a>
        {search.button}
        <ThemeButton/>
        <Action className="icon-button more-button" aria-label="Ещё" aria-haspopup="dialog" onClick={()=>setMoreOpen(true)}><Ellipsis size={20}/></Action>
      </div>
    </header>

    {ongoing && <div className="now-bar" role="status" aria-label={`Идёт пара, до конца ${duration(ongoingLeft)}`}>
      <b>ещё {duration(ongoingLeft)}</b><span>{cleanTitle(ongoing)}{roomFor(ongoing,subgroups.selected) ? ` · ${roomFor(ongoing,subgroups.selected)}` : ''}</span><small>до {ongoing.end}</small>
      <i style={{'--p':((minutes(clock)-minutes(ongoing.start))/(minutes(ongoing.end)-minutes(ongoing.start))).toFixed(3)} as CSSProperties}/>
    </div>}

    {tab==='map' ? <>
      <SectionTabs value={mapFrom} onChange={setTab}/>
      <Action className="map-back" onClick={()=>{setTab(mapFrom);scrollTo({top:0});}}><ChevronLeft size={18}/>{mapFrom==='calendar'?'Календарь':mapFrom==='session'?'Сессия':'Расписание'}</Action><Deferred fallback={<p className="personal-hint">Загружаем карту…</p>}><CampusMap target={mapTarget?.to ?? null} fromHint={mapTarget?.from ?? null} key={mapTarget?.n ?? 0}>
      {nextLesson && <button onClick={()=>openRoom(roomFor(nextLesson,subgroups.selected),today,nextLesson.start)}>К паре {nextLesson.start}: {roomFor(nextLesson,subgroups.selected)}</button>}
    </CampusMap></Deferred></> : <Sections navigation={navigation} keepMounted={tab==='panels'} pages={{
      schedule:schedulePage,calendar:calendarPage,session:sessionPage
    }}/>}

    <AbsenceHistory open={absencesOpen} onOpenChange={setAbsencesOpen} days={missedDays}
      label={date=>formatDate(date,{weekday:'short',day:'numeric',month:'long',year:'numeric'})}
      onPick={date=>{setAbsencesOpen(false);setView('day');go(date);scrollTo({top:0});}}/>
    <Dialog open={statusOpen} onOpenChange={setStatusOpen}><DialogContent className="changes-dialog">
      <DialogTitle>Актуальность расписания</DialogTitle>
      <DialogDescription>Сервер сам скачивает PDF с сайта ВМК, разбирает группы обоих курсов и публикует пары. Телефон подхватывает их при открытии и заменяет старые пары — смотреть PDF вручную не нужно.</DialogDescription>
      {syncError && <p className="status-error" role="alert">{syncError}</p>}
      {saved.snapshot.status==='error' && <p className="status-error">{saved.snapshot.error} Показана последняя проверенная версия.</p>}
      {status.tone==='warn' && saved.snapshot.status!=='error' && <p className="status-error">Последняя сверка с ВМК была давно: сервер проверки запускается с опозданием. Пары показаны по последней проверенной версии.</p>}
      <dl className="status-list">
        <div><dt>Последняя сверка с ВМК</dt><dd>{stamp(saved.snapshot.checkedAt || null)}</dd></div>
        <div><dt>Последняя попытка</dt><dd>{stamp(saved.snapshot.attemptedAt || null)}</dd></div>
        <div><dt>Получено телефоном</dt><dd>{saved.syncedAt?stamp(saved.syncedAt):'ещё нет'}</dd></div>
        <div><dt>Расписание на сайте ВМК от</dt><dd>{data.sourceDate}</dd></div>
        <div><dt>Без интернета</dt><dd>{offlineReady?'работает':'ещё не готово'}</dd></div>
      </dl>
      {pdfError && <p className="personal-hint">{pdfError}</p>}
      {checks.length>0 && <div className="status-error check-list"><b>Стоит сверить с PDF</b>{checks.map(w=><p key={w.id+w.text}>{w.day>=0 ? `${dayNames[w.day]}, ${w.start} · ${w.title}: ` : ''}{w.text}</p>)}</div>}
      <Action className="save-task" onClick={()=>refresh(true)} disabled={busy || !online}><RefreshCw size={15} className={busy?'spin':''}/> {busy?'Обновляем…':'Обновить'}</Action>
      {history.length>0 && <Action className="changes-button" onClick={()=>{setStatusOpen(false);setChangesOpen(true);}}><History size={17}/><span><b>Изменения расписания</b><small>последнее — от {history[0].date}, по всем группам</small></span><ChevronRight size={18}/></Action>}
      <div className="source-links"><a href="https://cs.msu.ru/studies/schedule" target="_blank" rel="noreferrer">Сайт ВМК<ArrowUpRight size={14}/></a><a href={`https://github.com/${import.meta.env.VITE_REPO || 'mgucs/vmk-114-schedule'}/actions/workflows/pages.yml`} target="_blank" rel="noreferrer">История проверок<ArrowUpRight size={14}/></a></div>
    </DialogContent></Dialog>
    {statsOpen && <Deferred onClose={()=>setStatsOpen(false)}><StatsDialog open={statsOpen} onOpenChange={setStatsOpen} table={table} term={faculty.term} group={groupName} today={today} clock={clock}
      streams={streamList.map(s=>({title:s.title, groups:s.groups}))}/></Deferred>}
    {pdfOpen && pdfUrl && <Deferred onClose={closePdf} fallback={<p role="status">Загружаем PDF…</p>}><PdfViewer url={pdfUrl} onClose={closePdf}/></Deferred>}
    {homework.dialogs}
    {subgroups.dialog}
    {calendar.dialog}
    {appIcon.dialog}
    {roomsOpen && <Deferred onClose={()=>setRoomsOpen(false)}><FreeRooms courses={courses} today={today} clock={clock} onClose={()=>setRoomsOpen(false)} openRoom={openRoom}/></Deferred>}
    {search.dialog}
    {teacherCard.dialog}
    {faculty.contacts && <Dialog open={contactsOpen} onOpenChange={setContactsOpen}><DialogContent className="changes-dialog contacts-card">
      <DialogTitle>Учебная часть 1 курса</DialogTitle>
      <DialogDescription>Справки, пропуски, вопросы по учёбе и сессии. Контакты с сайта ВМК.</DialogDescription>
      <dl className="status-list">
        {faculty.contacts.room && <div><dt>Где</dt><dd><LessonAt.Provider value={{}}><Room room={faculty.contacts.room}/></LessonAt.Provider></dd></div>}
        {faculty.contacts.phone && <div><dt>Телефон</dt><dd><a href={`tel:${faculty.contacts.phone.replace(/[^+\d]/g,'')}`}>{faculty.contacts.phone}</a></dd></div>}
        {faculty.contacts.head && <div><dt>Начальник курса</dt><dd>{faculty.contacts.head.name}<br/><a href={`mailto:${faculty.contacts.head.email}`}>{faculty.contacts.head.email}</a></dd></div>}
        {faculty.contacts.inspector && <div><dt>Инспектор курса</dt><dd>{faculty.contacts.inspector.name}<br/><a href={`mailto:${faculty.contacts.inspector.email}`}>{faculty.contacts.inspector.email}</a></dd></div>}
      </dl>
      <div className="source-links"><a href="https://cs.msu.ru/studies/contacts" target="_blank" rel="noreferrer">Страница на сайте ВМК<ArrowUpRight size={14}/></a></div>
    </DialogContent></Dialog>}
    {/* «Ещё»: everything that is not the day's classes, out of the way. A row closes the sheet and opens its own window. */}
    <Dialog open={moreOpen} onOpenChange={setMoreOpen}><DialogContent className="changes-dialog more-sheet">
      <DialogTitle>Ещё</DialogTitle>
      <DialogDescription className="sr-only">Пропуски, изменения, подгруппы, учебная часть, диски, PDF и статус расписания</DialogDescription>
      <div className="more-list" onClick={e=>{if((e.target as Element).closest('button,a'))setMoreOpen(false);}}>
        <button type="button" aria-haspopup="dialog" onClick={()=>setRoomsOpen(true)}>Свободные аудитории</button>
        <button type="button" aria-label="Пропуски" onClick={()=>setAbsencesOpen(true)}>Пропуски</button>
        {history.length>0 && <button className={Date.now()-Date.parse(history[0].detectedAt)<RECENT?'fresh-changes':''} onClick={()=>setChangesOpen(true)}>Изменения расписания</button>}
        <button onClick={()=>setStatsOpen(true)}>Сколько пар · {weekCount} в неделю</button>
        {subgroups.button}
        {homework.listButton}
        {calendar.button}
        {pdfUrl && <button onClick={()=>setPdfOpen(true)}>PDF расписания</button>}
        {faculty.contacts && <button onClick={()=>setContactsOpen(true)}>Учебная часть</button>}
        {appIcon.button}
        <a href="https://disk.yandex.ru/d/uBxTJDaahuSjZA" target="_blank" rel="noreferrer">Открытый диск CSDrive<ArrowUpRight size={15}/></a>
        <a href="https://disk.yandex.ru/d/wZ0NoHzZeySMqw" target="_blank" rel="noreferrer">Закрытый диск SCSD<ArrowUpRight size={15}/></a>
        <a href="https://cs.msu.ru/studies/schedule" target="_blank" rel="noreferrer">Расписание на сайте ВМК<ArrowUpRight size={15}/></a>
      </div>
      <button className={`more-status ${tone}`} onClick={()=>{setMoreOpen(false);setStatusOpen(true);}}>
        <span className="status-icon">{!online?<WifiOff size={12}/>:busy?<RefreshCw size={12} className="spin"/>:<span className="status-dot"/>}</span><span>{statusText}</span>
      </button>
      <AppVersion/>
    </DialogContent></Dialog>
    <Dialog open={changesOpen} onOpenChange={setChangesOpen}><DialogContent className="changes-dialog wide"><DialogTitle>Изменения расписания</DialogTitle><DialogDescription>Что ВМК поменял в каждой новой версии PDF: было → стало. Сначала твоя группа, остальные — кнопками.</DialogDescription>
      {history.length ? history.map((entry,i)=><UpdateEntry table={table} course={course} key={entry.detectedAt} open={i===0} entry={entry} group={groupName}
        pdf={updatedPdfs[i]}/>)
        : <p className="personal-hint">С момента запуска проверки ВМК расписание не менял. Сейчас на сайте версия от {data.sourceDate}.</p>}
      {history.length>0 && (recent.length>0
        ? <Action className="changes-button" onClick={()=>{hideChanges();setChangesOpen(false);}}><X size={17}/><span><b>Убрать отметки из расписания</b><small>карточки пар и баннер станут обычными; история останется здесь</small></span></Action>
        : seen && Date.now()-Date.parse(history[0].detectedAt)<RECENT && <Action className="changes-button" onClick={showChanges}><History size={17}/><span><b>Снова отметить изменённые пары</b><small>в расписании за последнюю неделю</small></span></Action>)}
    </DialogContent></Dialog>
    {/* Groups as circles, a stream per row — the same language as the week strip; the chosen group is filled. */}
    <Dialog open={groupsOpen} onOpenChange={open=>{if(open || !onboarding)setGroupsOpen(open);}}><DialogContent className="changes-dialog groups-sheet" showCloseButton={!onboarding} onOpenAutoFocus={e=>{if(onboarding)e.preventDefault();}}>
      {onboarding ? <><DialogTitle>Какая у тебя группа?</DialogTitle><DialogDescription>Расписание ВМК. Сменить группу можно в любой момент — нажми на её номер вверху.</DialogDescription></>
        : <><DialogTitle>Группа</DialogTitle><DialogDescription>Расписание всех групп доступно и без интернета.</DialogDescription></>}
      {available.some(n=>n>=5) && <CourseSwitch title="Программа" options={[{value:'b',label:'Бакалавриат'},{value:'m',label:'Магистратура'}]} value={masters?'m':'b'}
        select={id=>setPickerCourse(available.find(n=>(n>=5)===(id==='m')) || 1)}/>}
      <CourseSwitch key={masters?'m':'b'} title="Курс" value={String(selectedCourse)} select={id=>setPickerCourse(Number(id))}
        options={available.filter(n=>(n>=5)===masters).map(n=>({value:String(n),label:n<=4?n+' курс':n<=6?'ИМ '+(n-4):'М '+(n-6)}))}/>
      {masters && <p className="personal-hint">{selectedCourse<=6?'Интегрированная магистратура':'Неинтегрированная магистратура'} · {(selectedCourse-5)%2+1} курс</p>}
      <div className={masters?'master-groups':'course-groups'}>
        <GroupPicker table={pickerTable} list={pickerStreams} current={onboarding ? '' : groupName} onPick={setGroup}/>
      </div>
      {!onboarding && Number(groupName[0])===selectedCourse && <Action className="share-group" onClick={shareGroup}><Share2 size={16}/> Поделиться группой {label}</Action>}
      {shared && <p className="personal-hint share-result">{shared}</p>}
    </DialogContent></Dialog>
  </div></OpenTeacher.Provider></OpenRoom.Provider>;
}
