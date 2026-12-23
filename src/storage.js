import {createProgressStore,PROGRESS_KEY as KEY,META_SLOT,HISTORY_SLOT} from './progress-store.js';
function openDB(){return new Promise((resolve,reject)=>{
 const req=indexedDB.open(KEY,1);
 req.onupgradeneeded=()=>req.result.createObjectStore('state');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 req.onblocked=()=>reject(Error('Local storage database is blocked.'));
});}
async function readProgressDB(){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readonly'),store=tx.objectStore('state');
  const legacy=store.get('profile'),meta=store.get(META_SLOT),history=store.get(HISTORY_SLOT);
  tx.oncomplete=()=>{db.close();resolve({legacy:legacy.result,meta:meta.result,history:history.result});};
  tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('Could not read progress.'));};
 });
}
async function writeProgressDB(meta,history,forceHistory){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
  function write(copyHistory){
   try{
    if(copyHistory)store.put(history,HISTORY_SLOT);
    store.put(meta,META_SLOT);
    // Migration is atomic: the previous legacy snapshot is removed only
    // if both new slots commit successfully in this same transaction.
    store.delete('profile');
   }catch(e){try{tx.abort();}catch{}reject(e);}
  }
  if(forceHistory)write(true);
  else{
   // Another tab might have written a different history. Read the small
   // header in the same transaction, not the large history, before reuse.
   const previous=store.get(META_SLOT);
   previous.onsuccess=()=>write(previous.result?.historyId!==meta.historyId);
  }
  tx.oncomplete=()=>{db.close();resolve();};
  tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('Could not save progress.'));};
 });
}
const progress=createProgressStore({
 local:{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)},
 readDB:readProgressDB,writeDB:writeProgressDB
});
export const loadState=()=>progress.load();
export const saveState=state=>progress.save(state);

// Dictionary feedback is deliberately separate from progress/backups. A
// progress reset or import cannot silently discard unsent word reports.
const REPORT_KEY=KEY+'-word-reports';
const REPORT_SLOT='word-reports';
let reportQueue=Promise.resolve(),lastReportWrite=0;
export async function loadWordReports(){
 let local=null,stored=null;
 try{local=JSON.parse(localStorage.getItem(REPORT_KEY));}catch{}
 try{
  const db=await openDB();
  stored=await new Promise((resolve,reject)=>{
   const tx=db.transaction('state','readonly'),req=tx.objectStore('state').get(REPORT_SLOT);
   req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();
  });
 }catch{}
 const valid=v=>v&&Number.isFinite(v.updatedAt)&&Array.isArray(v.reports);
 const latest=[local,stored].filter(valid).sort((a,b)=>b.updatedAt-a.updatedAt)[0];
 lastReportWrite=latest?.updatedAt||0;
 return latest?.reports||[];
}
export function saveWordReports(reports){
 lastReportWrite=Math.max(Date.now(),lastReportWrite+1);
 const value={updatedAt:lastReportWrite,reports:JSON.parse(JSON.stringify(reports))};
 let localOK=false;
 try{localStorage.setItem(REPORT_KEY,JSON.stringify(value));localOK=true;}catch{}
 reportQueue=reportQueue.catch(()=>{}).then(async()=>{
  try{
   const db=await openDB();
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,REPORT_SLOT);
    tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};tx.onabort=()=>{db.close();reject(tx.error);};
   });
  }catch(e){if(!localOK)throw Error('Word reports could not be saved on this device.');}
 });
 return reportQueue;
}
