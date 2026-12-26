import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {inlineStorageKeys,readNotices,readSubgroups,writeSubgroups,readTheme,storageKeys,writeStorage} from '../lib/storage.mjs';

const html=inlineStorageKeys(readFileSync(new URL('../index.html',import.meta.url),'utf8'));
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(([,code])=>code.includes(storageKeys.winterDefaults))[1];
const boot=new Function('localStorage','document','navigator','matchMedia',script);
function appearance(localStorage,dark=false){
  const dataset={};
  boot(localStorage,{documentElement:{dataset,style:{setProperty(){}}}},{},q=>({matches:dark&&q.includes('color-scheme')}));
  const {style,theme,scheme,winterView,themeChoice}=dataset;
  return {style,theme,scheme,winterView,themeChoice};
}
const preset={style:'glass',theme:'winter-evening',scheme:'dark',winterView:'haze',themeChoice:'winter-evening'};
const {theme,style,winterView,winterDefaults,shade}=storageKeys;

test('the first paint applies winter once, then respects saved style, theme and explicit MSU background',()=>{
  for(const initial of [{},{[theme]:'paper',[style]:'cards',[winterView]:'clock'}]){
    const values={...initial,[shade]:'62'};
    const store={getItem:k=>values[k]??null,setItem:(k,v)=>{values[k]=v;}};
    assert.deepEqual(appearance(store),preset);
    assert.deepEqual(values,{[theme]:'winter-evening',[style]:'glass',[winterView]:'haze',[winterDefaults]:'1',[shade]:'62'});
    Object.assign(values,{[theme]:'auto',[style]:'minimal',[winterView]:'msu'});
    let writes=0;
    store.setItem=()=>{writes++;};
    assert.deepEqual(appearance(store),{theme:'snow',scheme:'light',themeChoice:'auto',style:'minimal',winterView:'msu'});
    assert.deepEqual(appearance(store,true),{theme:'midnight',scheme:'dark',themeChoice:'auto',style:'minimal',winterView:'msu'});
    assert.equal(values[theme],'auto');
    assert.equal(writes,0,'the winter preset should run only once');
  }
});

test('blocked storage and interrupted migrations still paint the preset without a false success marker',()=>{
  const fail=()=>{throw Error('storage unavailable');};
  assert.deepEqual(appearance({getItem:fail,setItem:fail}),preset);
  const values={[theme]:'snow',[style]:'cards',[winterView]:'lights'};
  assert.deepEqual(appearance({getItem:k=>values[k]??null,setItem:fail}),preset);
  assert.deepEqual(appearance({getItem:k=>values[k]??null,setItem:(k,v)=>{
    if(k===winterView)fail();
    values[k]=v;
  }}),preset);
  assert.equal(values[winterDefaults],undefined);
});

function storage(t, data) {
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:data});
  t.after(()=>{if(original) Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;});
}

test('migrate 114 only, retain old clients and keep choices for other groups separate',t=>{
  const legacy='vmk114-subgroups-v1';
  const values=new Map([[legacy,'{"a":"b"}']]);
  storage(t,{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)});
  assert.equal(readSubgroups('115'),null);
  assert.equal(readSubgroups('114'),values.get(legacy));
  assert.equal(values.get('vmk-subgroups-114'),values.get(legacy));
  writeSubgroups('114','{}');
  writeSubgroups('115','{"c":"d"}');
  assert.equal(values.get(legacy),'{}');
  assert.equal(readSubgroups('114'),'{}');
  assert.equal(readSubgroups('115'),'{"c":"d"}');
  for(const [old,current] of [['light','paper'],['dark','night'],['msu-classic','msu'],['auto','auto']]){
    writeStorage(storageKeys.theme,old);
    assert.equal(readTheme(),current);
  }
});

test('read-only storage keeps the legacy selection when a migration cannot be written',t=>{
  storage(t,{getItem:k=>k==='vmk114-subgroups-v1'?'{"a":"b"}':null,setItem:()=>{throw Error('quota');}});
  assert.equal(readSubgroups('114'),'{"a":"b"}');
  assert.equal(writeSubgroups('114','{}'),false);
});

test('valid JSON with the wrong shape must not break notice filtering',t=>{
  let raw;
  storage(t,{getItem:()=>raw});
  for (raw of ['null','{}','42','not json']){
    assert.deepEqual(readNotices(),[]);
  }
});
