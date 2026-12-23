import {encodeBackup,decodeBackup,backupFingerprint,mergeBackup} from './backup-data.js';
export const CLOUD_PREF_KEY='worddrift-drive-v1';
const emptyPrefs=()=>({enabled:false,auto:true,accountId:null,backup:null,pending:false,paused:false});
const fileTime=f=>Date.parse(f?.modifiedTime||'')||0;
const sameFile=(a,b)=>a&&b&&a.id===b.id&&String(a.version)===String(b.version);
const defaultDelay=30000;
// No OAuth token is stored on disk. The remembered account/file revision and
// content fingerprint are only a safety checkpoint for reconnecting.
export function createCloudBackup({api,authorize,storage,getSnapshot,applySnapshot,notify=()=>{},online=()=>true,clock=Date.now,delay=defaultDelay,unique=()=>globalThis.crypto.randomUUID(),fingerprint=backupFingerprint,setTimer=setTimeout,clearTimer=clearTimeout}){
 let prefs=emptyPrefs();try{const p=JSON.parse(storage.getItem(CLOUD_PREF_KEY));if(p&&typeof p==='object')prefs={...prefs,enabled:p.enabled===true,auto:p.auto!==false,accountId:typeof p.accountId==='string'?p.accountId:null,backup:p.backup&&typeof p.backup.id==='string'&&typeof p.backup.accountId==='string'?p.backup:null,pending:p.pending!==false,paused:p.paused===true};}catch{}
 let token=null,account=null,files=[],target=null,slot=null,ready=false,review=false,busy=false,error='',message='',dirty=!!prefs.enabled&&prefs.pending,version=0,previous=null,jobTimer=null,epoch=0,paused=prefs.paused,lastAttempt=0,closed=false,approvedFork=false;
 function savePrefs(){prefs={...prefs,pending:dirty,paused};try{storage.setItem(CLOUD_PREF_KEY,JSON.stringify(prefs));}catch{}}
 function validToken(){return !!token&&token.expiresAt>clock()+15000;}
 function state(){return {enabled:prefs.enabled,auto:prefs.auto,connected:validToken()&&!!account,busy,review,ready,dirty,paused,files:[...files],account:account?{email:account.email,name:account.name}:null,lastBackup:!account||prefs.backup?.accountId===account.id?prefs.backup?.modifiedTime??null:null,lastFileId:!account||prefs.backup?.accountId===account.id?prefs.backup?.id??null:null,error,message};}
 function publish(){if(!closed)notify(state());}
 function stopTimer(){if(jobTimer!==null){clearTimer(jobTimer);jobTimer=null;}}
 function schedule(ms=delay){
  if(closed||jobTimer!==null||busy||!prefs.enabled||!prefs.auto||!ready||review||paused||!dirty||!validToken()||!online())return;
  jobTimer=setTimer(()=>{jobTimer=null;void backupNow(false);},Math.max(ms,lastAttempt+delay-clock(),0));
 }
 function forgetToken(){
  token=null;account=null;target=null;slot=null;ready=false;review=false;files=[];stopTimer();
 }
 function checkExpiry(){
  if(token&&!validToken()&&!busy){forgetToken();message='Reconnect to Google Drive to continue backing up.';publish();}
 }
 function fail(e){
  if(e?.status===401)forgetToken();
  error=e?.message||'Google Drive could not complete the request. Your progress is safe on this device.';
  message='';
 }
 function noteChange(s){
  // snapshot() creates a fresh wrapper but actual state values are immutable.
  // No JSON serialization or hashing occurs on each move.
  if(previous&&Object.keys(s).every(k=>s[k]===previous[k]))return;
  previous=s;version++;
  if(!prefs.enabled)return;
  if(!dirty){dirty=true;savePrefs();publish();}schedule();
 }
 function initial(s){previous=s;}
 function clearReview(){review=false;ready=true;paused=false;error='';message='';}
 function newSlot(approved=false){target=null;slot=unique();approvedFork=approved;}
 async function inspect(){
  account=await api.account(token.accessToken);
  files=await api.list(token.accessToken);
  const known=prefs.backup?.accountId===account.id?prefs.backup:null;
  const own=known?files.find(f=>sameFile(f,known)):null;
  const newer=own&&files.some(f=>f.id!==own.id&&fileTime(f)>fileTime(own));
  const switched=!!prefs.accountId&&prefs.accountId!==account.id;
  // A matching checkpoint is safe to reuse. If another device's latest
  // backup is newer, the file changed, or the account changed, pause.
  if(!switched&&!paused&&own&&!newer){
   target=own;slot=own.appProperties.slot;clearReview();
   const v=version,hash=await fingerprint(encodeBackup(getSnapshot()));
   dirty=version!==v||hash!==known.fingerprint;
  }else if(!switched&&!paused&&!files.length&&!known){
   newSlot();clearReview();dirty=true;
  }else{
   target=null;slot=null;ready=false;review=true;dirty=true;
   message=switched?'You selected a different Google account. Review its backups before continuing.':files.length?'Existing Google Drive backups found. Choose how to continue.':'Your previous cloud backup is missing. Choose to back up this device.';
  }
 }
 // Called synchronously by the user's click handler; authorize starts the
 // popup before the first await. Do not request authorization automatically.
 async function connect({switchAccount=false}={}){
  if(busy||!online())return;
  stopTimer();busy=true;error='';message='';const attempt=++epoch;
  const hint=!switchAccount?account?.email:undefined;
  forgetToken();publish();
  try{
   const credentials=await authorize({reconnect:!switchAccount&&!!hint,loginHint:hint});
   if(attempt!==epoch||closed)return;
   token=credentials;await inspect();
   if(attempt!==epoch||closed)return;
   prefs={...prefs,enabled:true};savePrefs();
  }catch(e){if(attempt===epoch){forgetToken();fail(e);}}
  finally{if(attempt===epoch){busy=false;publish();if(ready&&prefs.auto&&dirty)schedule(0);}}
 }
 async function refresh(){
  checkExpiry();if(busy||!validToken()||!online())return;
  stopTimer();busy=true;error='';message='';publish();
  try{await inspect();}
  catch(e){ready=false;review=false;fail(e);}
  finally{busy=false;savePrefs();publish();schedule();}
 }
 function toggleAuto(value){
  prefs={...prefs,auto:!!value};savePrefs();if(!value)stopTimer();publish();schedule();
 }
 function keepLocal(){
  if(busy||!validToken()||!account||!review&&!paused)return;
  // Fork a new backup instead of replacing any existing snapshot, including
  // the former backup of this device after a reset or imported file.
  newSlot(true);clearReview();dirty=true;version++;
  prefs={...prefs,accountId:account.id};savePrefs();publish();
  void backupNow(true);
 }
 async function backupNow(manual=true){
  checkExpiry();if(busy||!validToken()||!account||!online()||!ready||review||paused||(!manual&&!prefs.auto)||!dirty&&!manual)return false;
  stopTimer();busy=true;error='';message='';lastAttempt=clock();publish();
  const started=version,startedEpoch=epoch;
  try{
   const snapshot=getSnapshot(),body=encodeBackup(snapshot),count=snapshot.records.length;
   const hash=await fingerprint(body);
   if(startedEpoch!==epoch||closed||!validToken())return false;
   // Check the selected account's file list before every write. If another
   // device uploaded a newer backup or our existing file changed, stop.
   files=await api.list(token.accessToken);
   const own=target?files.find(f=>sameFile(f,target)):null;
   const newer=target&&files.some(f=>f.id!==target.id&&fileTime(f)>fileTime(target));
   // For a new slot, the review was explicit and separate files are safe.
   if(paused||!ready)return false;
   if(target&&(!own||newer)||!target&&files.length&&!approvedFork){
    ready=false;review=true;dirty=true;
    message='A cloud backup changed on another device. Review it before backing up again.';
    return false;
   }
   if(target&&sameFile(target,prefs.backup)&&prefs.backup.fingerprint===hash){
    dirty=version!==started;savePrefs();message='Already backed up.';return true;
   }
   if(!validToken())throw Object.assign(Error('Google Drive access expired. Reconnect to continue.'),{status:401});
   const saved=await api.write(token.accessToken,{file:target,slot,body,records:count});
   if(startedEpoch!==epoch||closed)return false;
   if(paused)return false;
   target=saved;files=[saved,...files.filter(f=>f.id!==saved.id)].sort((a,b)=>fileTime(b)-fileTime(a));
   prefs={...prefs,accountId:account.id,backup:{id:saved.id,version:saved.version,modifiedTime:saved.modifiedTime,accountId:account.id,fingerprint:hash}};
   dirty=version!==started;savePrefs();message='Backup saved to Google Drive.';return true;
  }catch(e){
   if(e?.status===404){ready=false;review=true;}
   fail(e);dirty=true;return false;
  }finally{
   if(startedEpoch===epoch){busy=false;savePrefs();publish();schedule();}
  }
 }
 async function useBackup(id,mode){
  checkExpiry();if(busy||!validToken()||!account||!online())return false;
  const selected=files.find(f=>f.id===id);if(!selected)return false;
  stopTimer();busy=true;error='';message='';publish();
  const started=version,startedEpoch=epoch;
  try{
   // Refresh list to verify the selected file revision and account before
   // reading. Never restore a different revision from the one confirmed.
   const fresh=await api.list(token.accessToken);
   if(!fresh.some(f=>sameFile(f,selected))){files=fresh;ready=false;review=true;throw Error('This backup changed. Select it again to review the latest version.');}
   const remote=decodeBackup(await api.read(token.accessToken,selected));
   const after=await api.list(token.accessToken);
   if(!after.some(f=>sameFile(f,selected))){files=after;ready=false;review=true;throw Error('This backup changed while it was downloading. Try again.');}
   if(startedEpoch!==epoch||closed)return false;
   if(mode==='restore'&&version!==started)throw Error('Local progress changed while the backup was downloading. Try restoring again.');
   const merged=mode==='merge'?mergeBackup(getSnapshot(),remote):null;
   // Application-level restore revalidates dictionary/session and commits
   // local progress before allowing the new cloud branch to be written.
   await applySnapshot(merged?merged.snapshot:remote);
   if(startedEpoch!==epoch||closed)return false;
   files=after;newSlot(true);clearReview();dirty=true;version++;
   prefs={...prefs,enabled:true,accountId:account.id};savePrefs();
   message=merged?'Merged '+merged.added+' saved result'+(merged.added===1?'':'s')+(merged.conflicts?' ('+merged.conflicts+' daily conflict'+(merged.conflicts===1?'':'s')+' kept as practice)':'')+'.':'Google Drive backup restored.';
   return true;
  }catch(e){fail(e);return false;}
  finally{if(startedEpoch===epoch){busy=false;savePrefs();publish();schedule();}}
 }
 function pause(){
  // Reset/import must never silently replace the existing cloud backup.
  if(!prefs.enabled)return;
  paused=true;ready=false;review=!!account;target=null;slot=null;stopTimer();dirty=true;version++;
  savePrefs();message='Automatic backup paused. Existing cloud backups are unchanged.';publish();
 }
 function flush(){
  checkExpiry();
  if(!busy&&dirty&&prefs.auto&&ready&&!review&&!paused&&online())void backupNow(false);
 }
 function disconnect(){
  if(busy)return;
  ++epoch;forgetToken();prefs={...prefs,enabled:false};dirty=false;paused=false;savePrefs();error='';message='Disconnected from Google Drive. Cloud backups are unchanged.';publish();
 }
 function shutdown(){closed=true;++epoch;stopTimer();forgetToken();}
 return {state,initial,noteChange,connect,refresh,toggleAuto,keepLocal,backupNow,useBackup,pause,flush,checkExpiry,disconnect,shutdown};
}
