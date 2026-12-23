import {retainRecords} from './stats.js';
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const word=/^[A-Z]{3,8}$/;
const modes=new Set(['daily','endless','trial','pass','practice']);
function puzzle(p){return obj(p)&&typeof p.start==='string'&&word.test(p.start)&&typeof p.target==='string'&&word.test(p.target)&&p.start.length===p.target.length&&p.length===p.start.length&&Number.isInteger(p.difficulty)&&p.difficulty>=0&&p.difficulty<=4&&Number.isFinite(p.reference);}
function history(h,p){return Array.isArray(h)&&h.length>0&&h.every(w=>typeof w==='string'&&w.length===p.length&&word.test(w));}
function attempt(r){return obj(r)&&modes.has(r.mode)&&puzzle(r.puzzle)&&typeof r.solved==='boolean'&&(!('history' in r)||history(r.history,r.puzzle))&&typeof r.date==='string';}
function round(r){return obj(r)&&puzzle(r.puzzle)&&Array.isArray(r.results)&&r.results.every(attempt)&&(!('history' in r)||history(r.history,r.puzzle));}
const players=p=>Array.isArray(p)&&p.length===2&&p.every(s=>typeof s==='string');
function record(r){
 if(attempt(r))return true;
 if(!obj(r))return false;
 if(r.mode==='trial-summary')return typeof r.date==='string';
 if(r.mode==='match-summary')return players(r.players)&&(!('rounds' in r)||(Array.isArray(r.rounds)&&r.rounds.every(round)))&&(!('results' in r)||(Array.isArray(r.results)&&r.results.every(attempt)));
 return false;
}
function activeSession(s){return obj(s)&&modes.has(s.mode)&&puzzle(s.puzzle)&&history(s.history,s.puzzle)&&Number.isFinite(s.started)&&Number.isInteger(s.moves)&&s.moves>=0&&Number.isInteger(s.hints)&&s.hints>=0;}
function activeMatch(m){return obj(m)&&puzzle(m.puzzle)&&players(m.players)&&Array.isArray(m.results)&&m.results.every(attempt)&&(!('rounds' in m)||(Array.isArray(m.rounds)&&m.rounds.every(round)));}
function activeTrial(t){return obj(t)&&Number.isFinite(t.deadline)&&Number.isFinite(t.started)&&Number.isFinite(t.duration)&&Number.isInteger(t.level)&&t.level>=0&&t.level<=4;}
export function decodeBackup(value){
 if(!obj(value)||value.version!==1||!obj(value.settings)||!Array.isArray(value.records)||!value.records.every(record)||
  (value.session!=null&&!activeSession(value.session))||(value.match!=null&&!activeMatch(value.match))||(value.trial!=null&&!activeTrial(value.trial))||
  (value.endlessResult!=null&&!attempt(value.endlessResult))||(value.recent!=null&&(!Array.isArray(value.recent)||!value.recent.every(v=>typeof v==='string'))))throw Error('This is not a valid or supported Worddrift backup.');
 if((value.session?.mode==='pass'&&!value.match)||(value.session?.mode==='trial'&&!value.trial)||(value.trial&&value.session?.mode!=='trial')||(value.match&&!(value.session?.mode==='pass'||value.match.handover||value.match.between))||(value.match&&value.trial)||(value.match&&value.session&&value.session.mode!=='pass'))throw Error('This backup contains an incomplete game session.');
 return {settings:value.settings,records:value.records,session:value.session??null,match:value.match??null,trial:value.trial??null,recent:value.recent??[],endlessResult:value.endlessResult??null};
}
export const encodeBackup=snapshot=>JSON.stringify({version:1,...snapshot});
export async function backupFingerprint(body){
 const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(body));
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
const officialKey=r=>r.mode==='daily'&&r.official?r.date+':'+r.puzzle?.difficulty:null;
const idKey=r=>r.id?'id:'+r.id:'legacy:'+JSON.stringify([r.mode,r.date,r.puzzle?.id,r.puzzle?.start,r.puzzle?.target,r.moves,r.hints,r.seconds,r.score,r.solved,r.history]);
const compatibleHistory=(a,b)=>a.mode===b.mode&&a.solved===b.solved&&a.moves===b.moves&&a.hints===b.hints&&a.score===b.score&&a.puzzle?.start===b.puzzle?.start&&a.puzzle?.target===b.puzzle?.target;
// Merge completed records only. The current device owns its settings and
// unfinished session. Local official daily results win conflicts; remote
// distinct attempts are retained as practice instead of counted twice.
export function mergeBackup(local,remote){
 const localRows=local.records||[],remoteRows=remote.records||[],seen=new Map(),official=new Set();
 for(const r of localRows){const key=idKey(r);if(!seen.has(key))seen.set(key,r);const day=officialKey(r);if(day)official.add(day);}
 let added=0,conflicts=0;
 for(const r of remoteRows){
  const key=idKey(r),existing=seen.get(key);
  if(existing){if(!existing.history&&r.history&&compatibleHistory(existing,r))seen.set(key,{...existing,history:r.history});continue;}
  const day=officialKey(r),conflict=day&&official.has(day);
  if(conflict){seen.set(key,{...r,official:false,countsForStreak:false,backupConflict:true});conflicts++;}
  else{seen.set(key,r);if(day)official.add(day);}
  added++;
 }
 const records=retainRecords([...seen.values()].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||(Number.parseInt(b.id)||0)-(Number.parseInt(a.id)||0)));
 let session=local.session;
 if(session?.mode==='daily'&&session.official&&official.has(session.date+':'+session.puzzle.difficulty))session={...session,official:false};
 return {snapshot:{...local,records,session},added,conflicts};
}
