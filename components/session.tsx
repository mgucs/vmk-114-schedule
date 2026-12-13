import {isCurrent} from '@/lib/session-state';
import {useState, type ReactNode} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {SessionPager, type SessionPage} from './session-pager';
import {ExamQuestions} from './exam-questions';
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

// Only a session of the current academic year is the real one; older ones are kept for comparison.


type Props = {session:Session|null; archive:Session[]; lecturers?:Record<string,string>; subjects?:string[]; group:string; today:string; academicYear:number; classesEnd:string;
  room:(name:string, date:string, start:string)=>ReactNode; teacher:(name:string)=>ReactNode};

// Subject names differ slightly between files ("Математический анализ I"); compare by the first letters.
const key = (s:string) => s.toLowerCase().replace(/ё/g,'е').replace(/[^а-я]/g,'').slice(0, 12);

type AgendaProps = Pick<Props,'room'|'today'> & {entries:ReturnType<typeof announcedSession>};

function AnnouncedDays({entries,today,room,label}:AgendaProps & {label?:string}) {
  const dates = [...new Set(entries.map(e=>e.date))];
  const month = new Date(dates[0]+'T12:00:00Z').toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
  return <>
    <div className="agenda-head"><h2>{label ? label+' · ' : ''}{cap(month)}</h2><small>По объявлению</small></div>
    <div className="agenda-list">{dates.map(date=><section className="agenda-day" key={date} aria-current={date===today?'date':undefined}>
      <h3><time dateTime={date} aria-label={longDate(date)}>
        <span>{new Date(date+'T12:00:00Z').toLocaleDateString('ru-RU',{weekday:'short',timeZone:'UTC'})}</span>
        {Number(date.slice(-2))}
      </time></h3>
      <ul>{entries.filter(e=>e.date===date).map(e=><li key={e.time+e.subject}>
        <div className="agenda-body">
          <span className="agenda-time">{announcedTime(e)}</span>
          <strong>{e.subject}</strong>
          {e.teacher && <small>{e.teacher}</small>}
          {(e.retake || e.note) && <small>{e.retake ? announcedType(e) : e.note}</small>}
        </div>
        {e.room && <div className="agenda-room">{room(e.room,date,e.time)}</div>}
      </li>)}</ul>
    </section>)}</div>
  </>;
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
    <span>Для сравнения:</span>{past.map(s => <button key={s.title} aria-pressed={s===active} onClick={()=>setShown(s.title===shown ? '' : s.title)}>{short[s.season] || s.season} {years(s)}</button>)}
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

  if (group.startsWith("2")) return <section className="session"><h1 className="session-title">Сессия</h1><div className="session-empty"><p>Для второго курса расписание сессии пока не подключено.</p><a href="https://cs.msu.ru/studies/exams" target="_blank" rel="noreferrer">Расписание экзаменов на сайте ВМК ↗</a></div></section>;

  const official=current ? itemsOf(current,group,lecturers) : [];
  const history = (data:Session) => <div className="session-history">
    <h2>{seasons[data.season]} {years(data)}</h2>
    <p className="session-note">Архив сессии. Даты приведены для сравнения.</p>
    {compare(data)}
    <SessionDays items={itemsOf(data,group)} live={false} today={today} teacher={teacher} room={room}/>
    <SessionInfo view={data} group={group} teacher={teacher}/>
  </div>;

  // Keep the same gestures when faculty data supersedes the group announcements.
  const categories = [
    {label:'Зачёты', items:groupAgenda.filter(e=>!e.commission && !e.exam), official:official.filter(e=>e.kind==='credit')},
    {label:'Экзамены', items:groupAgenda.filter(e=>e.exam), official:official.filter(e=>e.kind==='exam')},
    {label:'Комиссии', items:groupAgenda.filter(e=>e.commission), official:[]},
  ].filter(t=>t.items.length || t.official.length);
  const pages:SessionPage[] = categories.map(t=>({label:t.label,content:<>
    {t.official.length>0 && <SessionDays items={t.official} live today={today} teacher={teacher} room={room}/>}
    {t.items.length>0 && <AnnouncedDays entries={t.items} today={today} room={room}
      label={categories.length===1 && !past.length ? t.label : undefined}/>}
  </>}));
  const archiveTab=pages.length===1 && !!past.length;
  if(archiveTab)pages.push({label:'Архив',content:history(archived || past[0])});
  const dates=categories.flatMap((t,i)=>[...t.items,...t.official].map(e=>({date:e.date,i}))).sort((a,b)=>a.date.localeCompare(b.date));
  const initial=(dates.find(e=>e.date>=today) || dates.at(-1))?.i ?? 0;

  if (!archiveTab && archived) return <section className="session">
    <h1 className="session-title">Сессия</h1>
    <button className="text-button" onClick={()=>setShown('')}>← К текущей сессии</button>
    {history(archived)}
  </section>;
  return <section className="session">
    <h1 className="session-title">{current ? seasons[current.season]+' '+years(current) : 'Сессия'}</h1>
    <SessionPager key={group+pages.map(p=>p.label).join()} pages={pages} initial={initial}/>
    <ExamQuestions group={group} year={academicYear} season={current?.season || coming}/>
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
  ].sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

function SessionDays({items,live,today,room,teacher}:Pick<Props,'today'|'room'|'teacher'> & {items:Item[];live:boolean}) {
  const next = live ? items.find(i => i.date >= today) : undefined;
  const days = [...new Set(items.map(i => i.date))];
  return <div className={live ? undefined : "archived"}>
    {next && <div className="session-next">
      <b>{inDays(daysBetween(today, next.date))}</b>
      <span>{next.kind==='exam' ? 'Экзамен' : 'Зачёт'} · {next.subject}{next.time ? `, ${next.time}` : ''}</span>
    </div>}
    {!items.length && <p className="session-muted">В архиве нет расписания этой группы.</p>}
    {days.map(date => <section className="session-day" key={date}>
      <h2>{cap(longDate(date))}
        {live && date >= today && <span> · {inDays(daysBetween(today, date))}</span>}
        {(() => {
          // Days to prepare: counted from the previous exam, not from credits.
          const prev = [...items].reverse().find(i => i.kind==='exam' && i.date < date);
          if (!prev || !items.some(i => i.date===date && i.kind==='exam')) return null;
          const n = daysBetween(prev.date, date);
          return <span className="session-gap"> · {n} {plural(n,['день','дня','дней'])} после прошлого экзамена</span>;
        })()}
      </h2>
      {items.filter(i => i.date===date).map((i, n) => <article key={n} className={`session-item ${i.kind} ${live && date < today ? 'past' : ''}`}>
        <span className="session-time">{i.time || '—'}</span>
        <div className="session-body">
          <span className="session-kind">{i.kind==='exam' ? 'Экзамен' : 'Зачёт'}</span>
          <h3>{i.subject}</h3>
          {i.people.length > 0 && <p>{i.people.map((p, m) => <span key={p}>{m > 0 && ', '}{teacher(p)}</span>)}</p>}
        </div>
        {i.room && <span className="session-room">{room(i.room, date, i.time)}</span>}
      </article>)}
    </section>)}
  </div>;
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
