import {LEVELS,rating,pointsForRecord,compareTrials,getDailyStreak,localDate,normalizeRules,DEFAULT_RULES} from './engine.js';

export const RATINGS=['Pathbreaker','Flawless','Sharp','On Target','Detour','Long Way','Scenic Route'];
export const STATS_TABS=[['overview','Overview'],['daily','Daily'],['endless','Endless'],['trial','Time trial'],['pass','Pass & play']];
const n=x=>Number.isFinite(x)&&x>=0?x:0;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);

// A backup may contain repeated records; summaries and nested multiplayer
// results are not independent attempts. Never sum them a second time.
export function uniqueRecords(records){
 const ids=new Set(),out=[];
 for(const r of records||[]){if(!r||typeof r!=='object')continue;if(r.id){if(ids.has(r.id))continue;ids.add(r.id);}out.push(r);}
 return out;
}
export function individualAttempts(records){
 return uniqueRecords(records).filter(r=>r.puzzle&&typeof r.solved==='boolean'&&['daily','endless','trial','pass','practice'].includes(r.mode));
}
export function summarizeAttempts(rows){
 const solved=rows.filter(r=>r.solved),rated=solved.filter(r=>Number.isFinite(r.score));
 const moves=solved.filter(r=>Number.isFinite(r.moves));
 return {played:rows.length,solved:solved.length,skips:rows.filter(r=>r.reason==='skipped').length,
  seconds:rows.reduce((s,r)=>s+n(r.seconds),0),hints:rows.reduce((s,r)=>s+n(r.hints),0),
  averageMoves:moves.length?moves.reduce((s,r)=>s+n(r.moves),0)/moves.length:null,
  rate:rows.length?solved.length/rows.length:null,points:rows.reduce((s,r)=>s+(Number.isFinite(r.score)?pointsForRecord(r):0),0),
  rated:rated.length,ratings:RATINGS.map(label=>({label,count:rated.filter(r=>rating(r.score)===label).length}))};
}
export function dailyStats(records,today){
 const official=new Map();
 for(const r of individualAttempts(records)){
  const level=r.puzzle.difficulty;
  if(r.mode!=='daily'||!r.official||!validDate(r.date)||r.date>today||!Number.isInteger(level)||level<0||level>=5)continue;
  const key=r.date+':'+level;if(!official.has(key))official.set(key,r);
 }
 const rows=[...official.values()],days={};
 for(const r of rows){const day=days[r.date]??={solved:0,attempted:0};day.attempted++;day.solved+=Number(r.solved);}
 const eligible=new Set(rows.filter(r=>r.solved&&r.countsForStreak).map(r=>r.date));
 let best=0,run=0,previous='';
 for(const date of [...eligible].sort()){
  const d=new Date(date+'T12:00:00');d.setDate(d.getDate()-1);
  run=localDate(d)===previous?run+1:1;best=Math.max(best,run);previous=date;
 }
 return {days,solved:rows.filter(r=>r.solved).length,attempted:rows.length,streak:getDailyStreak(rows,today),fullStreak:getDailyStreak(rows,today,null,true),longest:best,
  levels:LEVELS.map((label,i)=>({label,solved:rows.filter(r=>r.puzzle.difficulty===i&&r.solved).length,
   attempted:rows.filter(r=>r.puzzle.difficulty===i).length,streak:getDailyStreak(rows,today,i)}))};
}
export function shiftMonth(month,offset){
 const [year,m]=month.split('-').map(Number),d=new Date(year,m-1+offset,1,12);
 return localDate(d).slice(0,7);
}
export function monthCells(month,today,days){
 const [year,m]=month.split('-').map(Number),first=new Date(year,m-1,1,12),count=new Date(year,m,0,12).getDate(),out=Array((first.getDay()+6)%7).fill(null);
 for(let day=1;day<=count;day++){const date=localDate(new Date(year,m-1,day,12));out.push({date,day,available:date>= '2026-01-01'&&date<=today,solved:days[date]?.solved||0,attempted:days[date]?.attempted||0});}
 while(out.length%7)out.push(null);return out;
}
export function monthName(month){const [year,m]=month.split('-').map(Number);return new Date(year,m-1,1,12).toLocaleDateString('en-NZ',{month:'long',year:'numeric'});}
export function endlessStats(records){
 const rows=individualAttempts(records).filter(r=>r.mode==='endless'),s=summarizeAttempts(rows);
 const runs=rows.map(r=>r.series).filter(x=>x&&!x.partial&&Number.isFinite(x.solved)&&Number.isFinite(x.points));
 return {...s,averagePoints:s.played?s.points/s.played:null,bestRunSolved:runs.length?Math.max(...runs.map(x=>x.solved)):null,bestRunPoints:runs.length?Math.max(...runs.map(x=>x.points)):null};
}
export function trialLeaderboards(records,currentVersion){
 const groups=new Map();let unavailable=0;
 for(const r of uniqueRecords(records)){
  if(r.mode!=='trial-summary'||r.interrupted)continue;
  if(!Number.isFinite(r.totalPoints)||!Number.isFinite(r.solved)||!LEVELS[r.level]||!Number.isFinite(r.duration)||r.duration<=0){unavailable++;continue;}
  const length=String(r.lengthChoice??'auto'),dictionary=r.dictionary||'unknown',rules=normalizeRules(r.rules??DEFAULT_RULES);
  const key=JSON.stringify([r.level,r.duration,length,dictionary,rules]);
  if(!groups.has(key))groups.set(key,{key,label:LEVELS[r.level]+' · '+r.duration/60+'m · '+(length==='auto'?'Any length':length+' letters')+' · '+dictionary+(rules!==DEFAULT_RULES?' · Custom rules '+rules:''),dictionary,rows:[]});
  groups.get(key).rows.push({...r,skips:n(r.skips),lastSolvedAt:Number.isFinite(r.lastSolvedAt)?r.lastSolvedAt:Infinity});
 }
 return {groups:[...groups.values()].sort((a,b)=>Number(b.dictionary===currentVersion)-Number(a.dictionary===currentVersion)).map(g=>({...g,attempts:g.rows.length,rows:g.rows.sort(compareTrials).slice(0,10)})),unavailable};
}
function playerKey(name){return String(name||'Player').trim().normalize('NFKC').toLowerCase()||'player';}
export function passStats(records){
 const players=new Map(),pairs=new Map();let matches=0;
 for(const r of uniqueRecords(records)){
  if(r.mode!=='match-summary'||!Array.isArray(r.players)||r.players.length!==2||![0,1,null].includes(r.winner)||!['score','speed','duel'].includes(r.style))continue;
  const names=r.players.map((name,i)=>String(name||'Player '+(i+1)).trim()||'Player '+(i+1));
  const keys=names.map(playerKey);
  if(keys[0]===keys[1])for(let i=0;i<2;i++){keys[i]+='\u0000seat'+i;names[i]+=' ('+(i+1)+')';}
  matches++;
  for(let i=0;i<2;i++){
   if(!players.has(keys[i]))players.set(keys[i],{key:keys[i],name:names[i],matches:0,wins:0,draws:0,losses:0,roundWins:0});
   const player=players.get(keys[i]);player.matches++;player.wins+=Number(r.winner===i);player.draws+=Number(r.winner===null);player.losses+=Number(r.winner===1-i);
   player.roundWins+=(r.rounds||[]).filter(round=>round.winner===i).length;
  }
  const order=keys[0]<keys[1]?[0,1]:[1,0],key=JSON.stringify([r.style,keys[order[0]],keys[order[1]]]);
  if(!pairs.has(key))pairs.set(key,{key,style:r.style,names:order.map(i=>names[i]),matches:0,wins:[0,0],draws:0});
  const pair=pairs.get(key);pair.matches++;if(r.winner===null)pair.draws++;else pair.wins[order.indexOf(r.winner)]++;
 }
 return {matches,players:[...players.values()].sort((a,b)=>b.wins-a.wins||b.matches-a.matches||a.name.localeCompare(b.name)),pairs:[...pairs.values()].sort((a,b)=>b.matches-a.matches)};
}
// Preserve all record metadata, including official day identity, but retain
// detailed word histories only for the most recent 2,000 records. Older
// versions deleted records outright; no invented data fills those gaps.
export function retainRecords(records,routeLimit=2000){
 const compact=r=>{const {history,...rest}=r;return rest;};
 return uniqueRecords(records).map((r,i)=>{
  if(i<routeLimit)return r;
  const result=compact(r);
  if(Array.isArray(result.results))result.results=result.results.map(compact);
  if(Array.isArray(result.rounds))result.rounds=result.rounds.map(round=>{const row=compact(round);if(Array.isArray(row.results))row.results=row.results.map(compact);return row;});
  return result;
 });
}
export function durationLabel(seconds){
 const s=Math.max(0,Math.floor(n(seconds))),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
 return h?h+'h '+m+'m':m?m+'m '+s%60+'s':s+'s';
}
