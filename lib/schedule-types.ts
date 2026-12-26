import type {HistoryEntry} from '@/components/changes';
import type {Session} from '@/components/session';

export type Lesson = {id:string; day:number; start:string; end:string; endUnknown?:boolean; title:string; detail:string; room:string; type:string; raw:string; sourceNote?:string; rule:{from?:string; until?:string; dates?:string[]}|null};
export type Schedule = {group:number; label:string; year:number; page:number; lessons:Lesson[]; sourceDate:string; sourceUrl:string; hash:string; savedAt:string};
export type Table = {year:number; groups:Record<string,{page:number; label?:string; lessons:Lesson[]}>; sourceDate:string; sourceUrl:string; hash:string; savedAt:string};
export type Contacts = {room:string; phone:string; head:{name:string; email:string}|null; inspector:{name:string; email:string}|null};
export type Faculty = {term?:{start:string; end:string; odd:boolean}[]; notices?:string[]; contacts?:Contacts; session?:Session; archive?:Session[]};
export type ParseWarning = {group:string; id:string; title:string; day:number; start:string; text:string};
export type Snapshot = {second?:Snapshot; courses?:Record<number,Snapshot>; parseWarnings?:ParseWarning[]; schema:number; status:string; attemptedAt:string; checkedAt:string|null; error:string|null; date:string; url:string; hash:string; schedule:Table; history:HistoryEntry[]; faculty?:Faculty};
export type Saved = {snapshot:Snapshot; syncedAt:string};
