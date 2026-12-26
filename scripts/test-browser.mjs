import {build} from 'vite';
import {copyFile,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {prefix,root} from '../tests/browser-config.mjs';

const suites = ['browser','appearance','glass','regressions','session','glass-controls','rooms','winter'];
const selected = process.argv.slice(2);
for (const name of selected) if (!suites.includes(name)) throw Error('Unknown browser suite: '+name);
process.env.VITE_BASE = prefix;
// Keep the time-travel tests reproducible without replacing public/ or the deployable dist/.
await build({base:prefix,build:{outDir:root},plugins:[{
  name:'browser-snapshot', enforce:'pre',
  load(id) {
    if (id.replaceAll('\\','/').endsWith('/public/source.json')) return readFile('tests/fixtures/source.json','utf8');
  },
}]});
await copyFile('tests/fixtures/source.json',root+'/source.json');
await copyFile('tests/fixtures/schedule.pdf',root+'/latest.pdf');
const run = (...args) => execFileSync(process.execPath,args,{stdio:'inherit'});
run('scripts/after-build.mjs','--browser');
for (const suite of selected.length ? selected : suites) {
  console.log('Running',suite);
  run('tests/'+suite+(suite==='browser'?'':'-browser')+'.mjs');
}
