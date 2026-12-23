const KEY='worddrift-preview-v1';
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(KEY,1);req.onupgradeneeded=()=>req.result.createObjectStore('state');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
export async function loadState(){try{const db=await openDB();return await new Promise((resolve,reject)=>{const tx=db.transaction('state','readonly');const req=tx.objectStore('state').get('profile');req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();});}catch{try{return JSON.parse(localStorage.getItem(KEY));}catch{return null;}}}
let queue=Promise.resolve();
export function saveState(state){const copy=JSON.parse(JSON.stringify(state));queue=queue.catch(()=>{}).then(async()=>{try{localStorage.setItem(KEY,JSON.stringify(copy));}catch{}try{const db=await openDB();await new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(copy,'profile');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);});}catch{if(!localStorage.getItem(KEY))throw Error('Storage unavailable');}});return queue;}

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
