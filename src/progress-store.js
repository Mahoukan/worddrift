// Local-first checkpoint + journal. Histories are immutable at the application
// boundary; changing settings or a move only rewrites the small header.
export const PROGRESS_KEY='worddrift-preview-v1';
export const JOURNAL_KEY=PROGRESS_KEY+'-journal-v2';
const CHECKPOINT_KEY=PROGRESS_KEY+'-checkpoint-v2';
export const META_SLOT='profile-meta-v2',HISTORY_SLOT='profile-history-v2';
const SCHEMA=2;
const validState=s=>s&&typeof s==='object'&&Array.isArray(s.records)&&s.settings&&typeof s.settings==='object';
const validMeta=m=>m?.schema===SCHEMA&&Number.isFinite(m.revision)&&typeof m.historyId==='string'&&m.header&&typeof m.header==='object';
const validHistory=h=>h&&typeof h.id==='string'&&Array.isArray(h.records);
const clone=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));
function checkpoint(value){
 if(!validState(value))return null;
 const {_wdStorage,...state}=value;
 const info=_wdStorage?.schema===SCHEMA&&Number.isFinite(_wdStorage.revision)&&typeof _wdStorage.historyId==='string'?_wdStorage:null;
 return {state,revision:info?.revision??0,historyId:info?.historyId??null};
}
export function recoverLocal(base,journal){
 const saved=checkpoint(base);
 if(!saved)return null;
 if(saved.historyId&&validMeta(journal)&&journal.historyId===saved.historyId&&journal.revision>=saved.revision){
  const state={...journal.header,records:saved.state.records};
  if(validState(state))return {state,revision:journal.revision,historyId:saved.historyId};
 }
 return saved;
}
export function recoverDatabase({legacy,meta,history}={}){
 if(validMeta(meta)&&validHistory(history)&&meta.historyId===history.id){
  const state={...meta.header,records:history.records};
  if(validState(state))return {state,revision:meta.revision,historyId:history.id};
 }
 return checkpoint(legacy);
}
function newest(db,local){
 // Legacy saves had no revision. Retain the prior preference for IndexedDB
 // if both legacy copies exist; revisioned copies can be compared exactly.
 return !db?local:!local||db.revision>=local.revision?db:local;
}
export function createProgressStore({local,readDB,writeDB,clock=Date.now,unique=()=>globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2)}){
 let lastRevision=0,recordsRef=null,history=null,dbHistoryId=null,localHistoryId=null,failedCheckpoint=null;
 let pending=null,draining=false;
 const localRead=key=>{try{return JSON.parse(local.getItem(key));}catch{return null;}};
 async function load(){
  const localSaved=recoverLocal(localRead(PROGRESS_KEY),localRead(JOURNAL_KEY));
  let dbSaved=null;
  try{dbSaved=recoverDatabase(await readDB());}catch{}
  const saved=newest(dbSaved,localSaved);
  lastRevision=Math.max(lastRevision,dbSaved?.revision||0,localSaved?.revision||0);
  dbHistoryId=dbSaved?.historyId??null;localHistoryId=localSaved?.historyId??null;
  return saved?.state??null;
 }
 function writeLocal(meta,history){
  try{
   if(localHistoryId!==history.id||local.getItem(CHECKPOINT_KEY)!==history.id){
    // One atomic checkpoint carries both history and current header.
    // On quota failure, avoid reserializing a large history every move.
    if(failedCheckpoint?.id===history.id&&clock()-failedCheckpoint.at<10000)return false;
    const checkpoint={...meta.header,records:history.records,_wdStorage:{schema:SCHEMA,revision:meta.revision,historyId:history.id}};
    local.setItem(PROGRESS_KEY,JSON.stringify(checkpoint));
    localHistoryId=history.id;failedCheckpoint=null;
    try{local.setItem(CHECKPOINT_KEY,history.id);local.removeItem(JOURNAL_KEY);}catch{}
   }else{
    local.setItem(JOURNAL_KEY,JSON.stringify(meta));
   }
   return true;
  }catch{
   if(localHistoryId!==history.id)failedCheckpoint={id:history.id,at:clock()};
   return false;
  }
 }
 async function drain(){
  if(draining)return;draining=true;
  while(pending){
   const job=pending;pending=null;let dbOK=false;
   try{
    await writeDB(job.meta,job.history,dbHistoryId!==job.history.id);
    dbHistoryId=job.history.id;dbOK=true;
   }catch{}
   for(const waiter of job.waiters){
    if(dbOK||job.localOK)waiter.resolve();
    else waiter.reject(Error('Progress could not be saved on this device.'));
   }
  }
  draining=false;
 }
 function save(state){
  try{
   if(!validState(state))return Promise.reject(Error('Invalid progress snapshot.'));
   const {records,...header}=state;
   const revision=lastRevision=Math.max(clock(),lastRevision+1);
   if(records!==recordsRef||!history){
    history={id:revision+'-'+unique(),records:clone(records)};recordsRef=records;
   }
   const meta={schema:SCHEMA,revision,historyId:history.id,header:clone(header)};
   const localOK=writeLocal(meta,history); // synchronous recovery before tab close
   return new Promise((resolve,reject)=>{
    const waiters=pending?.waiters||[];
    waiters.push({resolve,reject});
    pending={meta,history,localOK,waiters};
    void drain(); // at most one write in flight and one newest queued snapshot
   });
  }catch(e){return Promise.reject(e);}
 }
 return {load,save};
}
