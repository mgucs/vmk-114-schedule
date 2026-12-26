import {useEffect, useMemo, useRef, useState} from 'react';
import {allCourses, COURSE_IDS, courseFor, coursePdf, DEFAULT_GROUP, groupLabel, validSnapshot} from '@/lib/schedule-model.mjs';
import {readStorage, storageKeys, writeStorage} from '@/lib/storage.mjs';
import type {HistoryEntry} from '@/components/changes';
import type {Saved, Snapshot} from '@/lib/schedule-types';
import {isOutdated} from '@/components/app-version';
import seed from '@/public/source.json';

export const asset = (path:string) => import.meta.env.BASE_URL + path.replace(/^\//,'');
const pdfKey = (hash:string) => asset(`saved-schedule-${hash}.pdf`);
const dataCache = 'vmk114-data-v1';
const shortDays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
export const loadGroup = () => readStorage(storageKeys.group) || DEFAULT_GROUP;

function initialState():Saved {
  const fallback = ():Saved => ({snapshot:withCourses(seed as Snapshot), syncedAt:''});
  try {
    const old = JSON.parse(readStorage(storageKeys.snapshot)||'null');
    if (!validSnapshot(old?.snapshot)) return fallback();
    // Prefer the newer bundled version after an app update, while retaining newer offline data.
    if (Date.parse(old.snapshot.attemptedAt) < Date.parse(seed.attemptedAt)
      || (old.snapshot.schedule.hash===seed.hash && (old.snapshot.schedule.parserVersion || 0)<seed.schedule.parserVersion)) return fallback();
    return {snapshot:withCourses(old.snapshot,seed as Snapshot), syncedAt:typeof old.syncedAt==='string'?old.syncedAt:''};
  } catch { return fallback(); }
}
function describeUpdate(entry:HistoryEntry, group:string, label:string) {
  const list = entry.changes[group] || [];
  if (!list.length) return entry.pdfChanged ? `ВМК обновил PDF (от ${entry.date}) — у группы ${label} ничего не поменялось.` : `На сайте ВМК новая дата расписания (${entry.date}), сам PDF не изменился.`;
  return `ВМК обновил расписание (от ${entry.date}): `+list.slice(0,3).map(c=>`${shortDays[c.day]} ${c.start} ${c.title||''} — ${(c.details||[]).join('; ')}`).join(' · ')+(list.length>3?` и ещё ${list.length-3}`:'');
}
function persist(value:Saved) {
  // A full device must still be able to refresh the live page and install the app.
  return writeStorage(storageKeys.snapshot,JSON.stringify(value));
}

function withCourses(snapshot:Snapshot, fallback?:Snapshot) {
  const incoming=allCourses(snapshot), previous:Record<number,Snapshot>=fallback?allCourses(fallback):{};
  const merged:Snapshot={...snapshot, second:undefined, courses:{}};
  for(const id of COURSE_IDS.slice(1)){
    const next=incoming[id], old=previous[id];
    const valid=(s?:Snapshot):s is Snapshot=>!!s && s.schedule?.year===snapshot.schedule.year && validSnapshot(s,id);
    const candidate=[next,old].filter(valid).sort((a,b)=>Date.parse(b.attemptedAt)-Date.parse(a.attemptedAt))[0];
    if(!candidate)continue;
    if(id===2)merged.second=candidate;
    else merged.courses![id]=candidate;
  }
  return merged;
}

export function useScheduleSync(onVisibleTick:()=>void,group:string) {
  const [saved,setSaved] = useState(initialState);
  const current = useRef(saved);
  const courses:Record<number,Snapshot> = useMemo(()=>allCourses(saved.snapshot),[saved.snapshot]);
  const course = courseFor(courses,group);
  const active = useMemo(()=>{
    if(course===1)return saved.snapshot;
    const {term,session,archive}=saved.snapshot.faculty || {};
    return {...courses[course],faculty:{term,session,archive}};
  },[courses,course,saved.snapshot]);
  const hash = active.hash;
  const [busy,setBusy] = useState(false), [online,setOnline] = useState(navigator.onLine);
  const [message,setMessage] = useState(''), [syncError,setSyncError] = useState(''), [offlineReady,setOfflineReady] = useState(false);
  const [pdfUrl,setPdfUrl] = useState(''), [pdfError,setPdfError] = useState('');
  const checking = useRef(false), lastAttempt = useRef(0);

  const pendingPdf = useRef<{hash:string;request:Promise<string>} | null>(null);
  async function savePdf(hash:string,course:number) {
    if (!('caches' in window)) throw Error('Сохранение PDF недоступно в этом браузере.');
    const cache = await caches.open(dataCache);
    const key = pdfKey(hash);
    if (!await cache.match(key)) {
      const response = await fetch(asset(coursePdf(course))+'?v='+hash,{cache:'no-store',signal:AbortSignal.timeout(45000)});
      if (!response.ok) throw Error('PDF пока недоступен. Пары уже сохранены.');
      if (Number(response.headers.get('content-length'))>8_000_000) throw Error('PDF слишком большой.');
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength>8_000_000) throw Error('PDF слишком большой.');
      const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
      if (actual!==hash) throw Error('PDF ещё публикуется. Пары уже сохранены; PDF загрузится при следующем обновлении.');
      await cache.put(key,new Response(bytes,{headers:{'Content-Type':'application/pdf'}}));
    }
    return key;
  }

  useEffect(()=>{
    let cancelled=false;
    setPdfError('');
    if(pendingPdf.current?.hash!==hash) pendingPdf.current={hash,request:savePdf(hash,course)};
    void pendingPdf.current.request.then(async key=>{
      if(cancelled)return;
      setPdfUrl(key);
      const cache=await caches.open(dataCache);
      const keep=Object.values(courses).map(s=>pdfKey(s.hash));
      for(const request of await cache.keys()) if(!cancelled && !keep.includes(new URL(request.url).pathname)) await cache.delete(request);
    }).catch(error=>{
      if(!cancelled && online) setPdfError(error instanceof Error?error.message:'Не удалось сохранить PDF. Пары сохранены.');
    }).finally(()=>{if(pendingPdf.current?.hash===hash) pendingPdf.current=null;});
    return ()=>{cancelled=true;};
  },[hash,course,online,saved.syncedAt]);

  async function refresh(manual=false) {
    if (checking.current || (!manual && Date.now()-lastAttempt.current<5*60*1000)) return;
    if (!navigator.onLine) {setOnline(false); return;}
    checking.current=true; lastAttempt.current=Date.now(); setBusy(true); setSyncError(''); setMessage('');
    try {
      const response = await fetch(asset('source.json')+'?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw Error('Сервер обновлений недоступен. Показано сохранённое расписание.');
      const snapshot = await response.json() as Snapshot;
      if (!validSnapshot(snapshot)) throw Error('Не удалось проверить полученное расписание. Предыдущая версия оставлена.');
      const before = current.current;
      if (Date.parse(snapshot.attemptedAt)<Date.parse(before.snapshot.attemptedAt)) throw Error('Сервер вернул старую копию. Повтори обновление позже.');
      const next:Saved = {snapshot:withCourses(snapshot,before.snapshot),syncedAt:new Date().toISOString()};
      if(!persist(next))setSyncError('Расписание обновлено, но не сохранено на устройстве. Освободи место в браузере.');
      current.current=next; setSaved(next);
      const chosen=loadGroup();
      const received=allCourses(next.snapshot), id=courseFor(received,chosen);
      const updated:Snapshot=received[id], old:Snapshot|undefined=allCourses(before.snapshot)[id];
      const fresh=updated.history.find(h=>!old || Date.parse(h.detectedAt)>Date.parse(old.attemptedAt)
        && !old.history.some(prev=>prev.detectedAt===h.detectedAt));
      if (fresh) setMessage(describeUpdate(fresh,chosen,groupLabel(updated.schedule,chosen)));
      else if (manual) setMessage('Изменений нет');
    } catch (error) { setSyncError(error instanceof Error?error.message:'Не удалось получить обновления. Сохранённая версия оставлена.'); }
    finally { checking.current=false; setBusy(false); }
  }

  useEffect(()=>{
    let disposed=false;
    const syncTimer=setInterval(()=>{if(document.visibilityState==='visible')void refresh();},5*60*1000);
    const onOnline=()=>{setOnline(true);lastAttempt.current=0;void refresh();};
    const onOffline=()=>setOnline(false);
    // The saved app opens at once from the phone (sw.js), so a new version of the site arrives in the background.
    // It is never announced: if the user has not touched anything since opening or returning to the app, the page
    // reloads at once; otherwise it reloads the next time the app goes to the background, when nobody sees it.
    let touched=false, stale=false, registration:ServiceWorkerRegistration|null=null;
    const onTouch=()=>{touched=true;};
    window.addEventListener('pointerdown',onTouch,{passive:true});window.addEventListener('keydown',onTouch);
    const hadController=!!navigator.serviceWorker?.controller;
    const onNewVersion=async()=>{
      // The page itself may already be the new version (it opens from the network first, sw.js): then nothing to do.
      if(!hadController || !await isOutdated() || disposed)return;
      const busy=!!document.querySelector('[data-slot=dialog-content]') || document.activeElement?.matches('input,textarea');
      if(!touched && !busy) location.reload(); else stale=true;
    };
    navigator.serviceWorker?.addEventListener('controllerchange',onNewVersion);
    const onVisible=()=>{if(document.visibilityState==='hidden'&&stale&&!document.activeElement?.matches('input,textarea')){location.reload();return;}if(document.visibilityState==='visible'){touched=false;onVisibleTick();void refresh();void registration?.update().catch(()=>{});}};
    window.addEventListener('online',onOnline);window.addEventListener('offline',onOffline);document.addEventListener('visibilitychange',onVisible);
    async function prepareOffline() {
      if (import.meta.env.DEV) return; // sw.js is finalized by after-build.
      try {
        persist(current.current);
        if (!('serviceWorker' in navigator)) throw Error('Офлайн-доступ не поддерживается браузером.');
        registration=await navigator.serviceWorker.register(asset('sw.js'),{scope:import.meta.env.BASE_URL,updateViaCache:'none'});
        await navigator.serviceWorker.ready;
        if (!disposed) setOfflineReady(!!await caches.match(asset('offline-ready')));
        void registration?.update().catch(()=>{});
      } catch { if(!disposed)setSyncError('Не удалось подготовить доступ без сети. Подключись к интернету и открой сайт ещё раз.'); }
    }
    void prepareOffline(); void refresh();
    return()=>{disposed=true;navigator.serviceWorker?.removeEventListener('controllerchange',onNewVersion);window.removeEventListener('pointerdown',onTouch);window.removeEventListener('keydown',onTouch);clearInterval(syncTimer);window.removeEventListener('online',onOnline);window.removeEventListener('offline',onOffline);document.removeEventListener('visibilitychange',onVisible);};
  // Initialization happens before the first update; refs always hold the last saved version.
  },[]);

  return {saved:{...saved,snapshot:active},courses,course,busy,online,message,setMessage,syncError,offlineReady,pdfUrl:pdfUrl===pdfKey(hash)?pdfUrl:'',pdfError,refresh};
}
