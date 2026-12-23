import {LEVELS,pickPuzzle,DEFAULT_RULES} from './engine.js';
// Honour the explicit word length even when advancing/mixing difficulty.
// Progressive stops at the highest supported level instead of silently
// changing word length; custom rules can make some levels unavailable.
export function availableLevels(data,length='auto'){
 return LEVELS.map((_,level)=>level).filter(level=>(data.pools[level]||[]).some(p=>length==='auto'||String(p.length)===String(length)));
}
export function availableLengths(data,level,style='fixed'){
 const pool=style==='mixed'?data.pools.flat():data.pools[level]||[];
 return [...new Set(pool.map(p=>p.length))].sort((a,b)=>a-b);
}
export function pickModePuzzle(data,{style='fixed',level=0,length='auto',recent=[],random=Math.random,rules=DEFAULT_RULES}={}){
 const levels=availableLevels(data,length);
 let candidates;
 if(style==='mixed'){
  candidates=levels.slice();
  // Randomize the available levels, not the entire 0-4 range. If one
  // category preset has no suitable route, try the others.
  for(let i=candidates.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
 }else if(style==='progressive'){
  candidates=levels.filter(l=>l<=level).sort((a,b)=>b-a);
 }else candidates=levels.includes(level)?[level]:[];
 for(const l of candidates){const p=pickPuzzle(data,l,length,recent,random,rules);if(p)return p;}
 return null;
}
// Mark abandoned trials separately from completed competitive attempts.
// The individual completed puzzles remain in the player's history.
export function trialSummary(trial,date,{interrupted=false}={}){
 return {...trial,mode:'trial-summary',date,id:'trial-'+trial.trialId,...(interrupted?{interrupted:true}:{})};
}
