import {Action,useGlassControls} from './glass-controls';
import {useEffect,useRef,useState} from 'react';
import {NotebookPen,Check} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './ui/dialog';
import {readStorage, storageKeys, writeStorage} from '../lib/storage.mjs';

export type Task={id:string;date:string;subject:string;text:string;done:boolean;group?:string};
const key=storageKeys.homework;
function load():Task[]{try{const data=JSON.parse(readStorage(key)||'[]');return Array.isArray(data)?data.filter(t=>t&&typeof t.id==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t.date)&&typeof t.subject==='string'&&typeof t.text==='string'&&typeof t.done==='boolean'):[];}catch{return [];}}
const shortDate=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'});

// Homework lives inside the lesson row; the list dialog only jumps to it.
// Tasks without a group were written for 114 before group switching existed.
export function useHomework(group:string,onPick:(date:string,lessonId:string)=>void){
  const [all,setTasks]=useState<Task[]>(load);
  const tasks=all.filter(t=>(t.group||'114')===group);
  const [editing,setEditing]=useState(''),[listOpen,setListOpen]=useState(false),[error,setError]=useState('');
  function write(mine:Task[]){const next=[...all.filter(t=>(t.group||'114')!==group),...mine];if(writeStorage(key,JSON.stringify(next))){setTasks(next);setError('');return true;}setError('Не удалось сохранить. Освободи место на устройстве.');return false;}
  function save(task:Task){const other=tasks.filter(t=>t.id!==task.id);return write(task.text.trim()?[...other,{...task,group,text:task.text.trim()}]:other);}
  function toggle(id:string){write(tasks.map(t=>t.id===id?{...t,done:!t.done}:t));}
  const pending=tasks.filter(t=>!t.done).length;
  const dialogs=<Dialog open={listOpen} onOpenChange={setListOpen}><DialogContent className="changes-dialog"><DialogTitle>Задания{pending?` · ${pending}`:''}</DialogTitle><DialogDescription>Хранятся только на этом устройстве и доступны без сети.</DialogDescription>{tasks.length?[...tasks].sort((a,b)=>Number(a.done)-Number(b.done)||a.date.localeCompare(b.date)).map(task=><div className="task-list-row" key={task.id}><button className={'task-check '+(task.done?'done':'')} aria-label={task.done?'Отметить невыполненным':'Отметить выполненным'} onClick={()=>toggle(task.id)}>{task.done&&<Check size={14}/>}</button><button className="task-open" onClick={()=>{setListOpen(false);const lessonId=task.id.slice(11);onPick(task.date,lessonId);setEditing(task.id);}}><small>{shortDate(task.date)} · {task.subject}</small><span className={task.done?'task-done':''}>{task.text}</span></button></div>):<p className="personal-hint">Нажми «+ ДЗ» у пары, чтобы записать задание.</p>}{error&&<p role="alert">{error}</p>}</DialogContent></Dialog>;
  return {tasks,save,toggle,editing,setEditing,error,dialogs,listButton:<button onClick={()=>{setError('');setListOpen(true);}}>Задания{pending?` · ${pending}`:''}</button>};
}

export function HomeworkButton({task,onClick}:{task?:Task;onClick:()=>void}){
  return <Action className={'homework-button '+(task?'has-task':'')} aria-label={task?'Открыть задание':'Добавить задание'} onClick={onClick}>{task?.done?<Check size={13}/>:task?<NotebookPen size={13}/>:null}<span>{task?(task.done?'Сделано':'ДЗ'):'+ ДЗ'}</span></Action>;
}

export function HomeworkEditor({task,onSave,onToggle,onClose,error}:{task:Task;onSave:(t:Task)=>boolean;onToggle:()=>void;onClose:()=>void;error:string}){
  const [text,setText]=useState(task.text);
  const area=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{area.current?.focus();setTimeout(()=>area.current?.scrollIntoView({block:'center',behavior:'smooth'}),250);},[]);
  const kit=useGlassControls();
  function done(){if(onSave({...task,text}))onClose();}
  return <div className="homework-editor">
    <textarea ref={area} aria-label="Домашнее задание" rows={3} maxLength={4000} value={text} onChange={e=>setText(e.target.value)} placeholder="Что задали…" onKeyDown={e=>{if(e.key==='Escape')onClose();}}/>
    {error&&<p role="alert" className="personal-hint">{error}</p>}
    <div className="homework-actions">
      {task.text&&(kit?<kit.Checkbox checked={task.done} onChange={onToggle} label="Сделано"/>:<label className="task-toggle"><input type="checkbox" checked={task.done} onChange={onToggle}/>Сделано</label>)}
      <span/>
      {task.text&&<button className="text-button danger" onClick={()=>{onSave({...task,text:''});onClose();}}>Удалить</button>}
      <Action className="text-button" onClick={onClose}>Отмена</Action>
      <Action className="small-primary" onClick={done}>Сохранить</Action>
    </div>
  </div>;
}
