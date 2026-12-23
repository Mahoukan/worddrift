import test from 'node:test';import assert from 'node:assert/strict';
import {createProgressStore,recoverLocal,recoverDatabase,PROGRESS_KEY,JOURNAL_KEY} from '../src/progress-store.js';
const state=(records=[],moves=0)=>({settings:{theme:'dark'},records,session:{moves},match:null,trial:null,recent:[]});
function fixture(){
 const map=new Map(),writes=[],dbWrites=[];
 let db={},failDB=false,failLocal=false,failCheckpoint=false,block=null,serial=0;
 const local={getItem:k=>map.get(k)??null,setItem(k,v){if(failLocal||(failCheckpoint&&k===PROGRESS_KEY))throw Error('Quota');map.set(k,v);writes.push([k,v.length]);},removeItem:k=>map.delete(k)};
 const store=()=>createProgressStore({local,clock:()=>1000,unique:()=>String(++serial),readDB:async()=>structuredClone(db),writeDB:async(meta,history,forceHistory)=>{
  dbWrites.push({meta:structuredClone(meta),history:forceHistory});
  if(block){const wait=block;block=null;await wait;}
  if(failDB)throw Error('database failed');
  if(forceHistory||db.meta?.historyId!==meta.historyId)db.history=structuredClone(history);
  db.meta=structuredClone(meta);delete db.legacy;
 }});
 return {map,writes,dbWrites,store,get db(){return db;},set db(v){db=v;},set failDB(v){failDB=v;},set failLocal(v){failLocal=v;},set failCheckpoint(v){failCheckpoint=v;},set block(v){block=v;}};
}
test('legacy IndexedDB and local fallback migrate without losing any metadata',async()=>{
 const f=fixture(),records=[{id:'old',mode:'daily',official:true,solved:true,history:['PEAR','BEAR','BOAR','BOAT']}],old=state(records,4);
 f.db={legacy:old};f.map.set(PROGRESS_KEY,JSON.stringify(state([],0)));
 const store=f.store(),loaded=await store.load();
 assert.deepEqual(loaded,old);
 await store.save(loaded);
 assert.equal(f.db.legacy,undefined);assert.deepEqual(recoverDatabase(f.db).state,old);
 assert.deepEqual(recoverLocal(JSON.parse(f.map.get(PROGRESS_KEY)),null).state,old);
});
test('normal moves only write a small journal and IndexedDB header, not archived records',async()=>{
 const f=fixture(),store=f.store(),records=Array.from({length:2000},(_,i)=>({id:String(i),history:['PEAR','BEAR','BOAR','BOAT']}));
 await store.save(state(records,0));const checkpoint=f.map.get(PROGRESS_KEY);
 for(let i=1;i<=4;i++)await store.save(state(records,i));
 assert.equal(f.map.get(PROGRESS_KEY),checkpoint);
 assert.equal(f.dbWrites.filter(x=>x.history).length,1);
 assert.equal(f.writes.filter(([k])=>k===PROGRESS_KEY).length,1);
 assert.ok(f.map.get(JOURNAL_KEY).length<checkpoint.length/100);
 assert.deepEqual(await f.store().load(),state(records,4));
 await store.save(state([...records,{id:'new'}],5));
 assert.equal(f.dbWrites.filter(x=>x.history).length,2);
 assert.equal(f.writes.filter(([k])=>k===PROGRESS_KEY).length,2);
});
test('latest surviving local journal wins over an older database; DB survives local quota failure',async()=>{
 const f=fixture(),store=f.store(),records=[{id:'a'}];
 await store.save(state(records,1));
 f.failDB=true;await store.save(state(records,2));
 assert.equal((await f.store().load()).session.moves,2);
 f.failDB=false;f.failLocal=true;
 const next=state([...records,{id:'b'}],3);await store.save(next);
 assert.deepEqual(await f.store().load(),next);
});
test('failed checkpoint or torn/corrupt journal cannot pair new state with the wrong history',async()=>{
 const f=fixture(),store=f.store(),old=state([{id:'a'}],1);await store.save(old);
 f.failCheckpoint=true;f.failDB=true;
 await assert.rejects(store.save(state([{id:'b'}],2)),/could not be saved/);
 assert.deepEqual(await f.store().load(),old);
 const base=JSON.parse(f.map.get(PROGRESS_KEY));
 const bad={schema:2,historyId:'different',revision:9999,header:{settings:{theme:'light'},session:{moves:99}}};
 assert.deepEqual(recoverLocal(base,bad).state,old);
 assert.deepEqual(recoverDatabase({legacy:old,meta:bad,history:{id:'not-the-same',records:[]}}).state,old);
});
test('rapid saves coalesce into one in-flight and one latest transaction; recovery works before IDB commits',async()=>{
 const f=fixture(),store=f.store(),records=[{id:'a'}];let release;
 f.block=new Promise(r=>release=r);
 const a=store.save(state(records,1)),b=store.save(state(records,2)),c=store.save(state(records,3));
 assert.equal(f.dbWrites.length,1);
 assert.equal((await f.store().load()).session.moves,3);
 release();await Promise.all([a,b,c]);
 assert.equal(f.dbWrites.length,2);
 assert.equal((await f.store().load()).session.moves,3);
});
test('a conflicting database history is repaired atomically by the next write',async()=>{
 const f=fixture(),a=f.store(),b=f.store(),aRecords=[{id:'a'}],bRecords=[{id:'b'}];
 await a.save(state(aRecords,1));await b.load();await b.save(state(bRecords,2));
 await a.save(state(aRecords,3));
 assert.deepEqual(recoverDatabase(f.db).state,state(aRecords,3));
});
