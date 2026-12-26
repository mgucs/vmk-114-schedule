import {Action} from './glass-controls';
import {sessionSubjects} from '@/lib/session-subjects';
import {Fragment, useState} from 'react';
import {ArrowDown, ArrowUpRight, BookOpen, Snowflake, Sun} from 'lucide-react';
import {SessionPager} from './session-pager';
import './session.css';
import {ExamQuestions, questionsFor} from './exam-questions';

export type Exam = {date:string; time:string; room:string; subject:string; lecturer:string};
export type Credit = {date:string; time:string; room:string; subject:string; teachers:string[]};
export type ExamInfo = {short:string; name:string; lecturer:string; position:string; program:string; control?:string[]; datesByControl?:Partial<Record<string,string[]>>};
export type Session = {title:string; season:string; year:number; sources:{url:string; label:string; groups?:string[]}[];
  roomBookings?:{date:string; room:string; time?:string; end?:string}[]; lists:Record<string,ExamInfo[]>; exams:Record<string,Exam[]>; credits:Record<string,Credit[]>};

type Props = {session:Session|null; archive:Session[]; group:string; groupLabel?:string; today:string; academicYear:number};

const seasons:Record<string,string> = {winter:'Зима', spring:'Весна', summer:'Лето'};
const years = (year:number) => `${year}/${String(year+1).slice(-2)}`;
const facultyLink = {url:'https://cs.msu.ru/studies/exams', label:'Сессия на сайте ВМК'};

const dayCount=new Intl.NumberFormat('ru-RU',{style:'unit',unit:'day',unitDisplay:'long'});
const dateLabel = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
function SubjectDates({dates,nearest,today}:{dates:string[];nearest?:string;today:string}) {
  if (!dates.length) return <span className="session-date-missing">Дата требует уточнения</span>;
  const left=nearest && dates.includes(nearest) ? (Date.parse(nearest)-Date.parse(today))/86400000 : null;
  const hint=left===null ? '' : left===0 ? 'Сегодня' : left===1 ? 'Завтра' : 'Через '+dayCount.format(left);
  return <><span>{dates.map((iso,i)=>{
    const label=dateLabel.format(new Date(iso));
    const sameMonth=dates[i+1]?.slice(0,7)===iso.slice(0,7);
    return <Fragment key={iso}>{i>0 && ', '}<time dateTime={iso} aria-label={label}>{sameMonth ? Number(iso.slice(8)) : label}</time></Fragment>;
  })}</span>{hint && <span className="winter-when">{hint}</span>}</>;
}

function SessionHeader({year,season,questions=false}:{year:number; season:string; questions?:boolean}) {
  const SeasonIcon = season==='winter' ? Snowflake : Sun;
  function showQuestions(){
    const heading=document.getElementById('exam-questions-title');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  return <header className="session-heading">
    <div><h1 className="session-title">Сессия</h1>
      <p><SeasonIcon size={15} aria-hidden="true"/>{seasons[season] || season} {years(year)}</p>
    </div>
    {questions && <button className="session-books" onClick={showQuestions}><BookOpen size={16}/>Билеты<ArrowDown size={14}/></button>}
  </header>;
}

export function SessionView({session, archive, group, groupLabel=group, today, academicYear}:Props) {
  const month=Number(today.slice(5,7));
  const coming=month>=8 || month===1 ? 'winter' : 'spring';
  const sessions=[...(session ? [session] : []),...archive].filter((s,i,all)=>all.findIndex(o=>o.title===s.title)===i);
  const current=sessions.find(s=>s.year===academicYear && (s.season===coming || (coming==='spring' && s.season==='summer')));
  const past=sessions.filter(s=>s.year<academicYear || (s.year===academicYear && coming==='spring' && s.season==='winter'))
    .filter(s=>s.lists[group]?.length || s.exams[group]?.length || s.credits[group]?.length)
    .sort((a,b)=>b.year-a.year || Number(b.season===coming)-Number(a.season===coming));
  const [shown,setShown]=useState('');
  function showSession(title:string) {
    setShown(title);
    window.scrollTo({top:0,behavior:'instant'});
  }
  const archived=past.find(s=>s.title===shown);
  const view=archived || current;
  const year=view?.year ?? academicYear;
  const season=view?.season || coming;
  const questions=questionsFor(group,year,season);
  const categories=sessionSubjects(view || null,group,year,season);
  const pages=categories.map(({label,subjects})=>{
    const nearest=subjects.flatMap(s=>s.dates.concat(s.retakes||[])).filter(d=>d>=today).sort()[0];
    return {
      label,
      content:<section className="session-subjects">
        {categories.length===1 && <h2>{label}</h2>}
        <ul aria-label={label}>{subjects.map(({name,graded,dates,retakes})=><li key={name}>
          <strong>{name}</strong>
          <div className="session-dates"><SubjectDates dates={dates} nearest={nearest} today={today}/>{graded && <small>Зачёт с оценкой</small>}</div>
          {retakes?.length && <div className="session-dates"><SubjectDates dates={retakes} nearest={nearest} today={today}/> — пересдача коллоквиума</div>}
        </li>)}</ul>
      </section>,
    };
  });
  const sources=view?.sources.filter(s=>s.groups ? s.groups.includes(group) : pages.length>0) || [];

  return <section className="session">
    <SessionHeader season={season} year={year} questions={questions.length>0}/>
    {archived && <Action className="text-button" onClick={()=>showSession('')}>← К текущей сессии</Action>}
    {pages.length ? <SessionPager key={group+season+year+pages.map(p=>p.label).join()} pages={pages}/>
      : <div className="session-empty">Для группы {groupLabel} пока нет перечня зачётов и экзаменов.</div>}
    <ExamQuestions lists={questions}/>
    {past.length>0 && <div className="session-compare">
      <span>Архив</span>{past.map(s=><button key={s.title} aria-pressed={s===archived}
        onClick={()=>showSession(s===archived ? '' : s.title)}>{seasons[s.season] || s.season} {years(s.year)}</button>)}
    </div>}
    <div className="source-links session-sources">{(sources.length ? sources : [facultyLink]).map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer">
      {s.label}<ArrowUpRight size={14}/>
    </a>)}</div>
  </section>;
}
