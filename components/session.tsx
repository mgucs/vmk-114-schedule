import {Action,useLiquid} from './liquid';
import {isCurrent} from '@/lib/session-state';
import {useState, type ReactNode} from 'react';
import {ArrowDown, ArrowUpRight, BookOpen, Clock3, MapPin, Snowflake, Sun} from 'lucide-react';
import {SessionPager, type SessionPage} from './session-pager';
import './session.css';
import {ExamQuestions, questionsFor} from './exam-questions';
import {announcedSession, announcedTime, announcedType} from '../lib/announced-credits.mjs';

export type Exam = {date:string; time:string; room:string; subject:string; lecturer:string};
export type Credit = {date:string; time:string; room:string; subject:string; teachers:string[]};
export type ExamInfo = {short:string; name:string; lecturer:string; position:string; program:string; control?:string[]};
export type Session = {title:string; season:string; year:number; sources:{url:string; label:string}[];
  lists:Record<string,ExamInfo[]>; exams:Record<string,Exam[]>; credits:Record<string,Credit[]>};

const seasons:Record<string,string> = {winter:'Зимняя сессия', spring:'Весенняя сессия', summer:'Летняя сессия'};
const short:Record<string,string> = {winter:'зима', spring:'весна', summer:'лето'};
const years = (s:Session) => `${s.year}/${String(s.year+1).slice(2)}`;
const daysBetween = (a:string, b:string) => Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
const plural = (n:number, forms:[string,string,string]) => forms[n%10===1&&n%100!==11?0:n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?1:2];
const inDays = (n:number) => n===0 ? 'сегодня' : n===1 ? 'завтра' : `через ${n} ${plural(n,['день','дня','дней'])}`;
const longDate = (iso:string) => new Date(iso+'T12:00:00Z').toLocaleDateString('ru-RU',{weekday:'long', day:'numeric', month:'long', timeZone:'UTC'});
const cap = (s:string) => s[0].toUpperCase()+s.slice(1);

type Item = {kind:'exam'|'credit'; date:string; time:string; room:string; subject:string; people:string[]};

type Props = {session:Session|null; archive:Session[]; lecturers?:Record<string,string>; subjects?:string[]; group:string; today:string; academicYear:number; classesEnd:string;
  room:(name:string, date:string, start:string)=>ReactNode; teacher:(name:string)=>ReactNode};

// Subject names differ slightly between files ("Математический анализ I"); compare by the first letters.
const key = (s:string) => s.toLowerCase().replace(/ё/g,'е').replace(/[^а-я]/g,'').slice(0, 12);

type AgendaItem = Item & {note?:string; announced?:boolean};
const monthName = (date:string) => cap(new Date(date+'T12:00:00Z').toLocaleDateString('ru-RU',{month:'long', timeZone:'UTC'}));
const weekday = (date:string) => new Date(date+'T12:00:00Z').toLocaleDateString('ru-RU',{weekday:'short',timeZone:'UTC'});
const byTime = (a:Item,b:Item) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time);

function AgendaDays({entries,today,room,teacher,label,archived=false}:Pick<Props,'room'|'teacher'|'today'> & {
  entries:AgendaItem[]; label?:string; archived?:boolean;
}) {
  const kit=useLiquid();
  const dates = [...new Set(entries.map(e=>e.date))];
  const nearest = !archived && dates.find(d=>d>=today);
  const months = [...new Set(dates.map(d=>d.slice(0,7)))];
  const exams = dates.filter(d=>entries.some(e=>e.date===d && e.kind==='exam'));
  return <div className="agenda-days">
    {months.map(month=>{
      const days=dates.filter(d=>d.startsWith(month));
      return <section key={month}>
        <div className="agenda-head">
          <h2>{label && label+' · '}{monthName(days[0])} <span>{month.slice(0,4)}</span></h2>
          {nearest && days.includes(nearest) && <small><Clock3 size={14} aria-hidden="true"/>{inDays(daysBetween(today,nearest))}</small>}
        </div>
        <div className="agenda-list">{days.map(date=>{
          const i=exams.indexOf(date);
          const gap=i>0 ? daysBetween(exams[i-1],date)-1 : 0;
          return <section className="agenda-day" key={date} data-next={date===nearest || undefined}
            data-past={!archived && date<today || undefined} aria-current={date===today?'date':undefined}>
            {gap>0 && !archived && <div className="agenda-gap">{gap} {plural(gap,['день','дня','дней'])} на подготовку</div>}
            <h3><time dateTime={date} aria-label={longDate(date)}>
              <span>{weekday(date)}</span>{Number(date.slice(-2))}
            </time></h3>
            <ul data-glass-host={kit?"":undefined}>{kit && <kit.GlassLayer pull={false} swell={false} blur={1.4} tint={.66} optics={{...kit.CARD_OPTICS,dark:kit.DARK}}/>}{entries.filter(e=>e.date===date).map((e,n)=><li key={e.time+e.subject+n}>
              <div className="agenda-when">
                <span className="agenda-time">{e.time || 'Время уточняется'}</span>
                {e.room && <div className="agenda-room"><MapPin size={13} aria-hidden="true"/>{room(e.room,date,e.time)}</div>}
              </div>
              <strong>{e.subject}</strong>
              {(e.people.length>0 || e.note) && <div className="agenda-detail">
                {e.people.map((person,j)=><span key={person+j}>{j>0 && ', '}{e.announced ? person : teacher(person)}</span>)}
                {e.note && <span>{e.people.length>0 && ' · '}{e.note}</span>}
              </div>}
            </li>)}</ul>
          </section>;
        })}</div>
      </section>;
    })}
    {entries.some(e=>e.announced) && <p className="agenda-source">{entries.every(e=>e.announced) ? 'По объявлению группы' : 'По данным ВМК и объявлениям группы'}</p>}
  </div>;
}

function SessionHeader({year,season,questions=false}:{year:number; season:string; questions?:boolean}) {
  const kit=useLiquid();
  const SeasonIcon = season==='winter' ? Snowflake : Sun;
  function showQuestions(){
    const heading=document.getElementById('exam-questions-title');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  return <header className="session-heading">
    <div><h1 className="session-title">Сессия</h1>
      <p><SeasonIcon size={15} aria-hidden="true"/>{cap(short[season] || season)} {year}/{String(year+1).slice(-2)}</p>
    </div>
    {questions && (kit?<kit.GlassButton size="sm" icon={<BookOpen size={16}/>} onClick={showQuestions}>Билеты</kit.GlassButton>:<button className="session-books" onClick={showQuestions}><BookOpen size={16}/>Билеты<ArrowDown size={14}/></button>)}
  </header>;
}

export function SessionView({session, archive, lecturers = {}, subjects = [], group, today, academicYear, classesEnd, room, teacher}:Props) {
  const current = isCurrent(session, academicYear) ? session : null;
  // Past sessions, the one of the coming season first: in autumn last winter is the closest comparison.
  const coming = Number(today.slice(5,7)) >= 8 || Number(today.slice(5,7)) === 1 ? 'winter' : 'spring';
  const groupAgenda = (current?.season || coming)==='winter' ? announcedSession(group, academicYear, current) : [];
  const past = [...(current || !session ? [] : [session]), ...archive].filter((s, i, all) => all.findIndex(o => o.title===s.title)===i)
    .sort((a, b) => Number(b.season===coming)-Number(a.season===coming) || b.year-a.year);
  const [shown, setShown] = useState('');
  const archived = past.find(s => s.title===shown);
  const compare = (active?:Session) => past.length > 0 && <div className="session-compare">
    <span>Архив</span>{past.map(s => <button key={s.title} aria-pressed={s===active} onClick={()=>setShown(s.title===shown ? '' : s.title)}>{short[s.season] || s.season} {years(s)}</button>)}
  </div>;

  // Until the list for this session is out: last time's list for the same session, checked against this term's timetable.
  const model = past.find(s => s.season===coming && (s.lists[group] || []).length);
  const plan = model ? [...model.lists[group]].sort((a,b) => Number(!!b.control?.includes('экзамен'))-Number(!!a.control?.includes('экзамен'))) : [];
  const taught = new Set(subjects.map(key));
  const count = (word:string) => plan.filter(e => (e.control || ['экзамен']).some(c => c.startsWith(word))).length;
  const planned = !current && plan.length > 0 && <section className="session-what session-plan">
    <h2>Что будем сдавать</h2>
    <p className="session-muted">По перечню ВМК на {short[model!.season]==='зима' ? 'прошлую зимнюю' : 'прошлую'} сессию первого курса: {count('экзамен')} {plural(count('экзамен'),['экзамен','экзамена','экзаменов'])}, {count('зачёт')} {plural(count('зачёт'),['зачёт','зачёта','зачётов'])}. Официальный перечень на эту сессию ВМК опубликует вместе с расписанием.</p>
    <ul>{plan.map(e => <li key={e.name}>
      <span className={`session-kind ${e.control?.includes('экзамен') ? '' : 'credit'}`}>{cap((e.control || ['экзамен']).join(', '))}</span>
      <strong>{e.name}</strong>
      {subjects.length > 0 && !taught.has(key(e.name)) && <small>В расписании группы этого предмета сейчас нет</small>}
    </li>)}</ul>
  </section>;

  if (group.startsWith("2")) return <section className="session"><SessionHeader season={coming} year={academicYear}/><div className="session-empty"><p>Для второго курса расписание сессии пока не подключено.</p><a href="https://cs.msu.ru/studies/exams" target="_blank" rel="noreferrer">Расписание экзаменов на сайте ВМК ↗</a></div></section>;

  const season = current?.season || coming;
  const questions = questionsFor(group,academicYear,season);
  const official=current ? itemsOf(current,group,lecturers) : [];
  const history = (data:Session) => <div className="session-history">
    <h2>{seasons[data.season]} {years(data)}</h2>
    <p className="session-note">Прошлая сессия · даты для сравнения</p>
    {compare(data)}
    {data.exams[group]?.length || data.credits[group]?.length ? <AgendaDays entries={itemsOf(data,group)} archived today={today} teacher={teacher} room={room}/> : <p className="session-muted">В архиве нет расписания этой группы.</p>}
    <SessionInfo view={data} group={group} teacher={teacher}/>
  </div>;

  // Keep the same gestures when faculty data supersedes the group announcements.
  const categories = [
    {label:'Зачёты', items:groupAgenda.filter(e=>!e.commission && !e.exam), official:official.filter(e=>e.kind==='credit')},
    {label:'Экзамены', items:groupAgenda.filter(e=>e.exam), official:official.filter(e=>e.kind==='exam')},
    {label:'Комиссии', items:groupAgenda.filter(e=>e.commission), official:[]},
  ].filter(t=>t.items.length || t.official.length);
  const pages:SessionPage[] = categories.map(t=>{
    const announced=t.items.map((e):AgendaItem=>({
      date:e.date,time:announcedTime(e),room:e.room || '',subject:e.subject,kind:e.exam?'exam':'credit',
      people:e.teacher?[e.teacher]:[],note:e.retake ? announcedType(e) : e.note,announced:true,
    }));
    return {label:t.label,content:<AgendaDays entries={[...t.official,...announced].sort(byTime)}
      today={today} teacher={teacher} room={room} label={categories.length===1 && !past.length ? t.label : undefined}/>};
  });
  const archiveTab=pages.length===1 && !!past.length;
  if(archiveTab)pages.push({label:'Архив',content:history(archived || past[0])});
  const dates=categories.flatMap((t,i)=>[...t.items,...t.official].map(e=>({date:e.date,i}))).sort((a,b)=>a.date.localeCompare(b.date));
  const initial=(dates.find(e=>e.date>=today) || dates.at(-1))?.i ?? 0;

  if (!archiveTab && archived) return <section className="session">
    <h1 className="session-title">Сессия</h1>
    <Action className="text-button" onClick={()=>setShown('')}>← К текущей сессии</Action>
    {history(archived)}
  </section>;
  return <section className="session">
    <SessionHeader season={season} year={academicYear} questions={questions.length>0}/>
    <SessionPager key={group+pages.map(p=>p.label).join()} pages={pages} initial={initial}/>
    <ExamQuestions lists={questions}/>
    {!archiveTab && compare()}
    {current ? <>
      {!pages.length && <p className="session-muted">В расписании сессии нет группы {group}. Проверь оригинальные файлы ниже.</p>}
      <SessionInfo view={current} group={group} teacher={teacher}/>
    </> : <>
      {!groupAgenda.length && <div className="session-empty">
        <p>ВМК ещё не опубликовал официальное расписание зимней сессии.</p>
        <p>Приложение проверяет сайт каждые 15 минут и покажет здесь все зачёты и экзамены твоей группы, как только они появятся.</p>
        {classesEnd && <p className="session-muted">Занятия идут до {new Date(classesEnd+'T12:00:00Z').toLocaleDateString('ru-RU',{day:'numeric', month:'long', timeZone:'UTC'})}.</p>}
      </div>}
      {!groupAgenda.length && planned}
    </>}
  </section>;
}

function itemsOf(view:Session,group:string,lecturers:Record<string,string>={}):Item[] {
  return [
    // The winter exam list names no lecturer; for the current session the lecturer of this term's lectures stands in.
    ...(view.exams[group] || []).map(e => { const who = e.lecturer || lecturers[key(e.subject)] || '';
      return {kind:'exam' as const, date:e.date, time:e.time, room:e.room, subject:e.subject, people:who ? [who] : []}; }),
    ...(view.credits[group] || []).map(c => ({kind:'credit' as const, date:c.date, time:c.time, room:c.room, subject:c.subject, people:c.teachers})),
  ].sort(byTime);
}

function SessionInfo({view,group,teacher}:Pick<Props,'group'|'teacher'> & {view:Session}) {
  const list = view.lists[group] || [];
  const listed = list.some(e => e.control?.some(c => c.startsWith('зачёт')));
  const creditSubjects = listed ? [] : [...new Set((view.credits[group] || []).map(c => c.subject))];

  return <div>
    {(list.length > 0 || creditSubjects.length > 0) && <section className="session-what">
      <h2>Что сдаём</h2>
      <ul>
        {list.map(e => <li key={e.name}>
          <span className={`session-kind ${e.control?.includes('экзамен') ? '' : 'credit'}`}>{cap((e.control || ['экзамен']).join(', '))}</span>
          <strong>{e.name}</strong>
          {e.lecturer && <small>{teacher(e.lecturer)}{e.position ? `, ${e.position.toLowerCase()}` : ''}</small>}
        </li>)}
        {creditSubjects.map(s => <li key={s}><span className="session-kind credit">Зачёт</span><strong>{s}</strong></li>)}
      </ul>
    </section>}
    {view.sources.length > 0 && <div className="source-links session-sources">{view.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label}<ArrowUpRight size={14}/></a>)}</div>}
  </div>;
}
