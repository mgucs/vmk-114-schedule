import {sessionAgenda} from '../lib/announced-credits.mjs';
import {mkdir,readdir,readFile,unlink,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {calendarFile} from '../lib/calendar.mjs';
import {eventsOf} from '../lib/events.mjs';
import {applyAnnouncedLessons} from '../lib/announced-lessons.mjs';
import {allCourses,groupSchedule,validTable} from '../lib/schedule-model.mjs';
import {validTerm} from '../lib/term.mjs';
const root=path.resolve(process.argv.includes('--browser')?'test-results/dist':'dist');
const base=process.env.VITE_BASE||'/';
// manifest.webmanifest (the default icon) and manifest-<icon>.webmanifest for each icon the user can choose (index.html).
for(const name of (await readdir(root)).filter(n=>/^manifest(-[a-z]+)?\.webmanifest$/.test(n))){
  const manifestPath=path.join(root,name),manifest=JSON.parse(await readFile(manifestPath,'utf8'));
  manifest.id=base; manifest.start_url=base; manifest.scope=base;
  manifest.theme_color='#090d24'; manifest.background_color='#090d24';
  for(const icon of manifest.icons)icon.src=base+icon.src.replace(/^\//,'');
  await writeFile(manifestPath,JSON.stringify(manifest));
}
// calendar/<group>.ics: the phone's calendar subscribes to it (webcal://) and re-reads it, so VMK's changes reach the
// calendar and its lock-screen widget by themselves. Built from the same source.json the site shows.
const source=JSON.parse(await readFile(path.join(root,'source.json'),'utf8'));
await mkdir(path.join(root,'calendar'),{recursive:true});
const term=validTerm(source.faculty?.term)?source.faculty.term:null;
for(const [course,snapshot] of Object.entries(allCourses(source))){
  if(!validTable(snapshot?.schedule,Number(course)))continue;
  const table=applyAnnouncedLessons(snapshot.schedule);
  const faculty=snapshot.faculty ?? source.faculty;
  const winter=[faculty?.session,...(faculty?.archive||[])].find(s=>s?.year===table.year && s.season==='winter');
  for(const group of Object.keys(table.groups))
    await writeFile(path.join(root,'calendar',group+'.ics'),calendarFile({...groupSchedule(table,group),term},{},new Date(),{events:eventsOf(group),credits:sessionAgenda(group,table.year,winter),feed:true}));
}
async function walk(dir){const found=[];for(const item of await readdir(dir,{withFileTypes:true})){const name=path.join(dir,item.name);if(item.isDirectory())found.push(...await walk(name));else found.push(path.relative(root,name).replaceAll('\\','/'));}return found;}
// Vite's static dependency graph is the offline shell. Dynamic sections and their assets load on first use.
const manifestPath=path.join(root,'.vite','manifest.json');
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
const initial=new Set(), visited=new Set();
function include(key) {
  if(visited.has(key))return;
  visited.add(key);
  const chunk=manifest[key];
  // Onest is the default typeface. Other styles request their fonts when selected.
  for(const file of [chunk.file,...(chunk.css||[]),...(chunk.assets||[])]) {
    if(!file.endsWith('.woff2') || file.startsWith('assets/onest-'))initial.add(file);
  }
  for(const dependency of chunk.imports||[])include(dependency);
}
include('index.html');
await unlink(manifestPath);
const files=await walk(root);
const paths=files.filter(p=>initial.has(p)||p==='index.html'||p==='favicon.svg'||p==='offline.html'||p.startsWith('brand/')).sort();
const heavy=files.filter(p=>/^map\/(?:models\/[\w.-]+\.glb|[\w.-]+\.(?:jpe?g|png|webp))$|^vendor\/pdf(?:\.worker)?\.mjs$/.test(p)).sort();
const sw=await readFile(path.join(root,'sw.js'),'utf8');
const hash=createHash('sha256').update(sw);
// Each file with a hash of its content: the service worker keeps files that did not change from the previous version.
const list={};
for(const name of paths){const bytes=await readFile(path.join(root,name));hash.update(name);hash.update(bytes);list[name]=createHash('sha256').update(bytes).digest('hex').slice(0,16);}
const optional={};
for(const name of heavy){const bytes=await readFile(path.join(root,name));optional[name]=createHash('sha256').update(bytes).digest('hex').slice(0,16);}
hash.update(JSON.stringify(optional));
await writeFile(path.join(root,'precache.json'),JSON.stringify(list));
await writeFile(path.join(root,'sw.js'),sw.replace('__RUNTIME_ASSETS__',JSON.stringify(optional)).replace('__BUILD_ID__',hash.digest('hex').slice(0,16)));
