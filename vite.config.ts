import {allCourses} from './lib/schedule-model.mjs';
import {inlineStorageKeys} from './lib/storage.mjs';
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

// The timetable is bundled as the first-open fallback (use-schedule-sync.ts, seed). The server rebuilds the site every 15 minutes
// and each check stamps new times into source.json: bundled as is, every rebuild was a "new version" of the app,
// and phones re-downloaded the whole app in the background and showed «Сайт обновился». The bundled copy keeps only
// what changes with the timetable itself (stamped with the time the timetable last changed); the fresh check
// times come from source.json, which the page fetches anyway.
function stableSeed():Plugin {
  return {
    name:'vmk-stable-seed',
    enforce:'pre', // before Vite's JSON plugin: the file is still JSON here
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('/public/source.json')) return null;
      const snapshot = JSON.parse(code);
      for (const course of Object.values(allCourses(snapshot))) if(course) {
        const at = course.schedule?.savedAt || course.attemptedAt;
        course.attemptedAt = at; course.checkedAt = at;
      }
      if (snapshot.faculty) delete snapshot.faculty.checkedAt;
      return {code:JSON.stringify(snapshot), map:null};
    },
  };
}

// The version shown in the app: when its code last changed (data commits from the server are left out).
// Needs the history: the server's checkout has only the last commit, so it is fetched first. Empty without git.
function appDate() {
  const git = (...args:string[]) => execFileSync('git', args, {encoding:'utf8'}).trim();
  const data = ['source.json','latest.pdf','archive','people.json','initial.json'].map(p => `:(exclude)public/${p}`);
  try {
    if (git('rev-parse','--is-shallow-repository')==='true') git('fetch','--quiet','--unshallow');
    return git('log','-1','--format=%cI','--','.',...data);
  } catch { return ''; }
}

// Adapter for glassy-liquid 0.1.0. On release the finger can be ahead of
// the spring. Commit its target. The built-in MutationObserver also measures
// after every value/icon change. Only the initial layout should jump to the
// selected tab, subsequent layouts must preserve the spring's velocity.
function liquidSelector():Plugin {
  return {
    name:'vmk-liquid-selector',
    enforce:'pre',
    transform(code,id){
      if(!id.split('?')[0].endsWith('/glassy-liquid/dist/components/selector.js'))return null;
      // Fail at build time if a kit upgrade changes an integration point.
      let fixed=code.replaceAll('\r\n','\n');
      function patch(before:string,after:string){
        if(!fixed.includes(before))throw Error('glassy-liquid selector changed at '+before);
        fixed=fixed.replaceAll(before,after);
      }
      // A second drag can begin while the lens is still settling (e.g. after
      // cancellation). Measure grip relative to the selected tab's center.
      patch('onSel ? this.x.value - x : 0','onSel ? g.x + g.width / 2 - x : 0');
      patch('moved ? this.indexAt(this.x.value)','moved ? this.indexAt(this.x.target)');
      patch('this.measure(true);','this.measure(this.geometry.length === 0);');
      // Host value changes are already handled by attributeChanged. Rebuilding
      // on every Phosphor path swap flashes the destination before the lens.
      patch('new MutationObserver(() => this.collect())', `new MutationObserver(records => {
        if (!this.dock || records.some(r => r.type === "childList"
          ? r.target === this : r.target.parentElement === this)) this.collect();
      })`);
      // The dock uses the same spring and coordinates for the rim and the
      // refracted strip. Bound the step after an expensive section mount.
      patch('this.removeTask = addTask(this.task);', `
        if (this.dock) {
          this.liftOut = {x:8,y:8};
          this.drawDock ??= this.dock.init(this.shadow);
          this.lensGlass = {backdrop:false};
        }
        this.removeTask = addTask(this.task);`);
      // Measure fractional tab edges once. The middle of each label, rim
      // and shader should be the same point, including on odd-width phones.
      patch('this.geometry = this.items.map((it) => ({ x: it.offsetLeft, width: it.offsetWidth }));', `
        if(this.dock){
          const rect=this.getBoundingClientRect();
          this.geometry=this.items.map(it=>{
            const r=it.getBoundingClientRect();
            // Bilal's PILL_OVER extends the tab by four px on both ends.
            return {x:r.left-rect.left-4,width:r.width+8};
          });
        }else this.geometry=this.items.map(it=>({x:it.offsetLeft,width:it.offsetWidth}));`);
      patch('this.x.step(dt);', `
        if (this.dock && !this.drag?.moved) {
          const remaining = Math.abs(this.x.target - this.x.value);
          dt = Math.min(dt, remaining > 70 ? .020 : remaining > 35 ? .028 : .05);
        }
        this.x.step(dt);`);
      patch('Math.min(0.3, Math.abs(this.x.velocity)', 'Math.min(this.dock ? .11 : .3, Math.abs(this.x.velocity)');
      patch('this.lift.to(1, springs.press);','this.lift.to(1, this.dock?.rise ?? springs.press);');
      patch('this.lift.to(0, springs.release);','this.lift.to(0, this.dock?.fade ?? springs.release);');
      // The kit scales a tall glass surface down non-uniformly to make
      // its resting pill. That turns both circular ends into ellipses.
      // Give the pill its own native size, leaving the raised lens free.
      patch('this.lensSurface ?? (this.lensSurface =', `
        if(this.dock)this.drawDock.fit(maxW,itemH);
        this.lensSurface ?? (this.lensSurface =`);
      patch('this.restEl.style.transform = transform;', `
        if(this.dock)this.drawDock.place(this.x.value,cy,lw*sx,lh*sy,lift);
        else this.restEl.style.transform = transform;`);
      // Without a lens backdrop we can fade the single composited rim
      // instead of invalidating CSS custom properties on all five layers.
      patch('this.lensSurface?.setOpacity(clamp(lift * 1.5, 0, 1));', `
        if(this.dock) this.lensEl.style.opacity = Math.min(1,lift * 1.5).toFixed(3);
        else this.lensSurface?.setOpacity(clamp(lift * 1.5, 0, 1));`);
      patch('this.magnify(lift);',`
        if (!this.drawDock?.draw(this.x.value, cy, lw, lh, sx, sy, lift)) this.magnify(lift);
        else if (this.magnified.size) this.magnify(0);`);
      patch('lift > 0.05 ?', 'this.dock || lift > 0.05 ?');
      patch(', springs.snap);', ', this.dock?.snap ?? springs.snap);');
      patch('this.x.to(x, springs.track);','this.x.to(x, this.dock?.track ?? springs.track);');
      // Reuse the fixed bar's pointerdown geometry throughout the gesture.
      patch('const r = this.getBoundingClientRect();', `
        if (this.dock && this.drag) return (clientX-this.left)*this.ratio;
        const r = this.getBoundingClientRect();
        if (this.dock) { this.left = r.left; this.ratio = this.offsetWidth/(r.width || 1); }`);
      patch('return !!this.drag ||', 'return (!this.dock && !!this.drag) ||');
      // An earlier tap must never lower a lens that is being pressed again.
      patch('const x = this.localX(e.clientX);','if (this.dock) clearTimeout(this.releaseTimer); const x = this.localX(e.clientX);');
      patch('this.select(i, true);\n      setTimeout(', 'this.select(i, true);\n      this.releaseTimer = setTimeout(');
      patch('this.removeTask?.();', 'clearTimeout(this.releaseTimer); this.drawDock?.destroy(); this.drawDock = null; this.removeTask?.();');
      return {code:fixed,map:null};
    },
  };
}

export default defineConfig({
  optimizeDeps:{exclude:['glassy-liquid']},
  base: process.env.VITE_BASE || '/',
  define: {__APP_DATE__: JSON.stringify(appDate())},
  plugins: [stableSeed(), liquidSelector(), {name:'vmk-storage', transformIndexHtml:inlineStorageKeys}, react()],
  resolve: {alias: {'@': path.resolve(__dirname)}},
  build: {outDir: 'dist', manifest:true},
});
