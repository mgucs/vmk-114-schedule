import {useMemo,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Clock3} from 'lucide-react';
import {Action,useGlassControls} from './glass-controls';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from './ui/dialog';
import {plusDays,minutes} from '@/lib/day-glance.mjs';
import {availableRooms,roomSchedule} from '@/lib/free-rooms.mjs';
import type {Snapshot} from '@/lib/schedule-types';
import './free-rooms.css';

type Props = {
  courses:Record<number,Snapshot>; today:string; clock:string;
  onClose:()=>void; openRoom:(id:string,date:string,start:string)=>void;
};
type Range = {date:string;start:string;end:string};
const asClock=(m:number)=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':');
const endAfter=(start:string,span:number)=>asClock(Math.min(minutes(start)+span,1440)%1440);
const dayLabel=new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'long',timeZone:'UTC'});
const floors=['Все','1','2','5','6','7'];
const options=floors.map(label=>({label,value:label}));

export function FreeRooms({courses,today,clock,onClose,openRoom}:Props) {
  const kit=useGlassControls();
  const [picked,setPicked]=useState<Range|null>(null);
  const [floor,setFloor]=useState('Все');
  const current=picked || {date:today,start:clock,end:endAfter(clock,60)};
  const {date,start,end}=current;
  // A range ending at midnight covers the rest of the selected day.
  const limit=end==='00:00' && start!=='00:00' ? '24:00' : end;
  const valid=!!start && !!limit && start<limit;
  const schedule=useMemo(()=>roomSchedule(courses,date),[courses,date]);
  const free=useMemo(()=>valid ? availableRooms(schedule,start,limit) : [],[schedule,start,limit,valid]);
  const results=free.filter(room=>floor==='Все' || String(room.floor)===floor);
  const days=(n:number)=>setPicked({...current,date:plusDays(date,n)});
  const changeStart=(value:string)=>{
    const span=valid ? minutes(limit)-minutes(start) : 60;
    setPicked({...current,start:value,end:value ? endAfter(value,span) : end});
  };
  const message=!valid ? 'Укажи время окончания позже начала.'
    : schedule.mode==='unknown' ? 'На этот день нет данных о занятости аудиторий.'
    : schedule.mode==='closed' ? 'Выходной день. Данных о доступе в корпус нет.'
    : !results.length ? 'На это время свободных аудиторий не найдено.' : '';
  return <Dialog open onOpenChange={v=>{if(!v)onClose();}}>
    <DialogContent className="changes-dialog free-rooms" onOpenAutoFocus={e=>e.preventDefault()}>
      <DialogTitle>Свободные аудитории</DialogTitle>
      <DialogDescription>По расписанию всех курсов ВМК. Внеплановые брони не видны.</DialogDescription>
      <div className="rooms-date">
        <Action className="icon-button" aria-label="Предыдущий день" onClick={()=>days(-1)}><ChevronLeft/></Action>
        <label><CalendarDays size={16}/>{dayLabel.format(new Date(date))}
          <input type="date" aria-label="Дата" value={date} onClick={e=>{try {e.currentTarget.showPicker?.();} catch { /* native picker */ }}}
            onChange={e=>{if(e.target.value)setPicked({...current,date:e.target.value});}}/>
        </label>
        <Action className="icon-button" aria-label="Следующий день" onClick={()=>days(1)}><ChevronRight/></Action>
      </div>
      <div className="rooms-time">
        <label>С<input aria-label="Начало" type="time" value={start} onChange={e=>changeStart(e.target.value)}/></label>
        <label>До<input aria-label="Окончание" type="time" value={end} onChange={e=>setPicked({...current,end:e.target.value})}/></label>
        <Action className="text-button" aria-pressed={!picked} onClick={()=>setPicked(null)}><Clock3 size={15}/>Сейчас</Action>
      </div>
      <div className="rooms-caption"><span>Этаж</span><span role="status">{!message && 'Свободно · '+results.length}</span></div>
      {kit ? <kit.GlassTabs aria-label="Этаж" options={options} value={floor} onValueChange={setFloor}/> :
        <div className="search-days" role="group" aria-label="Этаж">{floors.map(n=>
          <button key={n} aria-pressed={floor===n} onClick={()=>setFloor(n)}>{n}</button>)}</div>}
      <div className="rooms-list" key={[floor,date].join()} tabIndex={0} role="region" aria-label="Аудитории по этажам">
        {message ? <p className="personal-hint" role="status">{message}</p> : floors.slice(1).map(n=>{
          const rooms=results.filter(room=>String(room.floor)===n);
          if(!rooms.length)return null;
          return <section key={n}>
            <div className="stream-head"><strong>{n} этаж</strong><span>{rooms.length}</span></div>
            <div className="group-grid">{rooms.map(room=>
              <Action key={room.id} aria-label={'Аудитория '+room.id+(room.until?', до '+room.until:'')+', показать на карте'}
                onClick={()=>{onClose();openRoom(room.id,date,start);}}>
                {room.id}{room.until && <small>до {room.until}</small>}
              </Action>
            )}</div>
          </section>;
        })}
      </div>
      <p className="personal-hint rooms-hint">{schedule.mode==='session' ? 'Если время окончания не указано, аудитория занята до конца дня. ' : ''}Номер открывает карту. Время московское.</p>
    </DialogContent>
  </Dialog>;
}
