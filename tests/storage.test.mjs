import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readNotices,readSubgroups,writeSubgroups,readTheme,storageKeys,writeStorage} from '../lib/storage.mjs';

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
