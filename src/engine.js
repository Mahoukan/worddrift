export const LEVELS = ['Easy','Medium','Hard','Expert','Master'];
export const RANGES = [[2,3],[4,5],[6,7],[8,10],[11,16]];
export const MIN_OPTIMAL = [2,3,5,6,8];
export const MAX_SHORTCUTS = [1,2,2,3,4];
// Extra moves compared with the count of differing letters; not the true BFS optimum.
export const MAX_EXTRA_CHANGES = [1,2,Infinity,Infinity,Infinity];
export const REFERENCE_BANDS = [0,1,2,3,4];
export const ENDPOINT_BANDS = [0,1,1,2,2];
export const CATEGORY=Object.freeze({SLANG:1,VULGAR:2,GEO:4});
export const DEFAULT_RULES=CATEGORY.SLANG;
export const ALL_RULES=CATEGORY.SLANG|CATEGORY.VULGAR|CATEGORY.GEO;
export function normalizeRules(rules){return Number.isInteger(rules)?rules&ALL_RULES:DEFAULT_RULES;}
export function wordAllowed(graph,id,rules=DEFAULT_RULES){return Number.isInteger(id)&&id>=0&&id<graph.words.length&&((graph.categories?.[id]||0)&~normalizeRules(rules))===0;}
export function rulesLabel(rules){rules=normalizeRules(rules);return [rules&CATEGORY.SLANG?'Slang':'No slang',rules&CATEGORY.VULGAR?'Profanity':'No profanity',rules&CATEGORY.GEO?'Places':'No places'].join(' · ');}
export const TYPICAL_LENGTHS = [[3,4],[4,5],[4,6],[5,7],[5,8]];
export function distance(a,b) {
  if (a.length!==b.length) return Infinity;
  let n=0;for(let i=0;i<a.length;i++) if(a[i]!==b[i]) n++;
  return n;
}
export function buildGraph(words) {
  const buckets = new Map(), edges = words.map(()=>[]);
  words.forEach((word,id)=>{for(let i=0;i<word.length;i++){const key=word.slice(0,i)+'*'+word.slice(i+1);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(id);}});
  for(const bucket of buckets.values()) for(const a of bucket) for(const b of bucket) if(a!==b) edges[a].push(b);
  return edges;
}
export function bfs(edges,start,allowed=()=>true,stopAt) {
  const dist=new Int32Array(edges.length).fill(-1), parent=new Int32Array(edges.length).fill(-1), q=new Int32Array(edges.length);
  if(!Number.isInteger(start)||start<0||start>=edges.length||!allowed(start))return {dist,parent};
  let head=0,tail=0;q[tail++]=start;dist[start]=0;
  if(start===stopAt)return {dist,parent};
  // All vertices at strictly smaller distance have already been discovered
  // when the goal is first found, preserving shortest-path tie breaking.
  while(head<tail){const a=q[head++];for(const b of edges[a])if(dist[b]===-1&&allowed(b)){dist[b]=dist[a]+1;parent[b]=a;q[tail++]=b;if(b===stopAt)return {dist,parent};}}
  return {dist,parent};
}
export function route(edges,start,target,allowed=()=>true){
  const {dist,parent}=bfs(edges,start,allowed,target);if(dist[target]===undefined||dist[target]<0)return null;
  const result=[];for(let id=target;id!==-1;id=parent[id]) result.push(id);
  return result.reverse();
}
// Count distinct shortest paths (saturated at two), using a previously
// computed BFS distance map. The graph stays unchanged; only difficulty uses this.
export function shortestPathMultiplicity(edges,dist,start){
  const count=new Uint8Array(edges.length),queue=new Int32Array(edges.length);
  if(dist[start]!==0)return count;
  let head=0,tail=0;queue[tail++]=start;count[start]=1;
  while(head<tail){
    const a=queue[head++];
    for(const b of edges[a])if(dist[b]===dist[a]+1){
      if(!count[b])queue[tail++]=b;
      count[b]=Math.min(2,count[b]+count[a]);
    }
  }
  return count;
}
// Among shortest paths, prefer familiar words with definitions. This is
// still strictly a shortest-route calculation, including in puzzle review.
function routeByDistance(graph,start,target,dist){
  const {edges,familiarity,categories,defined}=graph;
  if(!Number.isInteger(start)||dist[start]===undefined||dist[start]<0)return null;
  const costs=new Float64Array(edges.length).fill(-1),next=new Int32Array(edges.length).fill(-1);
  costs[target]=0;
  const weight=[0,1,4,12,30];
  function cost(a){
    if(costs[a]>=0)return costs[a];
    let best=Infinity;
    for(const b of edges[a])if(dist[b]===dist[a]-1){
      const value=(weight[familiarity?.[b]]??0)+(defined&&!defined[b]?80:0)+((categories?.[b]||0)&(CATEGORY.GEO|CATEGORY.VULGAR)?40:0)+((categories?.[b]||0)&CATEGORY.SLANG?2:0)+cost(b);
      if(value<best){best=value;next[a]=b;}
    }
    return costs[a]=best;
  }
  cost(start);const result=[start];
  while(result.at(-1)!==target){const n=next[result.at(-1)];if(n<0)return null;result.push(n);}
  return result;
}
export function friendlyRoute(graph,start,target,allowed=i=>!graph.categories||wordAllowed(graph,i)){
  if(!Number.isInteger(start)||!allowed(start)||!Number.isInteger(target)||!allowed(target))return null;
  return routeByDistance(graph,start,target,bfs(graph.edges,target,allowed,start).dist);
}
// A hint is not necessarily an optimal route. First determine the true shortest
// distance with the player's settings. Then prefer the lowest vocabulary band
// with definitions, provided a small detour fits the scoring goal. Existing
// unusual player words/targets are allowed as endpoints, not as intermediate hints.
export function hintRoute(graph,start,target,{rules=DEFAULT_RULES,level=0,remainingMoves=Infinity}={}){
  const allowed=i=>wordAllowed(graph,i,rules);
  if(!allowed(start)||!allowed(target))return null;
  const all=bfs(graph.edges,target,allowed,start).dist;
  const shortest=all[start];
  if(shortest<0)return null;
  if(shortest===0)return [start];
  const budget=Math.max(shortest,Math.min(shortest+(MAX_SHORTCUTS[level]??1),remainingMoves));
  // Voluntarily avoid vulgar/place words even in opt-in games if a defined
  // ordinary route exists within budget. Never bypass the selected rules.
  for(const avoidOptional of [true,false]){
    if(!avoidOptional&&!(normalizeRules(rules)&(CATEGORY.VULGAR|CATEGORY.GEO)))break;
    for(let band=0;band<=4;band++){
      const prefer=i=>allowed(i)&&(i===start||i===target||
        (!graph.defined||graph.defined[i])&&(graph.familiarity?.[i]??0)<=band&&
        (!avoidOptional||!((graph.categories?.[i]||0)&(CATEGORY.VULGAR|CATEGORY.GEO))));
      const dist=bfs(graph.edges,target,prefer,start).dist;
      if(dist[start]>=0&&dist[start]<=budget)return routeByDistance(graph,start,target,dist);
    }
  }
  // If no defined, familiar route fits, give an actual shortest route rather
  // than abandon a solvable game or charge the player for a needless detour.
  return routeByDistance(graph,start,target,all);
}
const lookupCache=new WeakMap();
export function makeLookup(graph){
 let lookup=lookupCache.get(graph);
 if(!lookup){lookup=new Map();for(let i=0;i<graph.words.length;i++)lookup.set(graph.words[i],i);lookupCache.set(graph,lookup);}
 return lookup;
}
export function permittedWordCount(data,rules=DEFAULT_RULES){
 const mask=~normalizeRules(rules);
 if(Array.isArray(data.categoryCounts))return data.categoryCounts.reduce((n,count,category)=>n+((category&mask)===0?count:0),0);
 return Object.values(data.graphs).reduce((n,g)=>n+g.words.reduce((sum,_,i)=>sum+Number(wordAllowed(g,i,rules)),0),0);
}
export function rating(score){return score<=-3?'Pathbreaker':score===-2?'Flawless':score===-1?'Sharp':score===0?'On Target':score===1?'Detour':score===2?'Long Way':'Scenic Route';}
export function score(moves,hints,puzzle){return moves+hints-(puzzle.reference+2);}
export function validateMove(graph,lookup,current,draft,history=[],duel=false,rules=DEFAULT_RULES){
  if(distance(current,draft)!==1)return 'Change exactly one letter.';
  if(!lookup.has(draft))return 'That word is not in the dictionary.';
  if(!wordAllowed(graph,lookup.get(draft),rules))return 'That word is excluded by this puzzle’s dictionary settings.';
  if(duel&&history.includes(draft))return 'That word has already been used.';
  return '';
}
export function seedFrom(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
export function localDate(d=new Date()){const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return y+'-'+m+'-'+day;}
export function timeText(seconds){const s=Math.max(0,Math.floor(seconds));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
export function pickPuzzle(data,level,length='auto',recent=[],random=Math.random,rules=DEFAULT_RULES){
  const list=data.pools[level]||[];
  const [lo,hi]=TYPICAL_LENGTHS[level]||[3,8];
  let candidate=list.filter(p=>length==='auto'?(p.length>=lo&&p.length<=hi):String(p.length)===String(length));
  if(length==='auto'&&!candidate.length)candidate=list;
  const preferred=candidate.filter(p=>!recent.includes(p.id));
  const available=preferred.length?preferred:candidate;
    rules=normalizeRules(rules);
  if(rules===DEFAULT_RULES)return available.length?available[Math.floor(random()*available.length)]:null;
  // Recalculate both the true shortest route and the defined familiarity route
  // for the actual rules used. A default pool is a source of endpoints, never
  // proof of reachability after a category is switched off.
  const remaining=available.slice();
  for(let tries=0;remaining.length&&tries<100;tries++){
    const [p]=remaining.splice(Math.floor(random()*remaining.length),1), g=data.graphs[p.length];
    const l=makeLookup(g),a=l.get(p.start),b=l.get(p.target);
    const allow=i=>wordAllowed(g,i,rules);
    const refAllow=i=>allow(i)&&(!g.defined||g.defined[i])&&g.familiarity[i]<=REFERENCE_BANDS[level];
    if(!refAllow(a)||!refAllow(b))continue;
    const optimal=bfs(g.edges,a,allow,b).dist[b],refDist=bfs(g.edges,a,refAllow,b).dist,reference=refDist[b],extra=reference-distance(p.start,p.target);
    if(optimal<MIN_OPTIMAL[level]||reference<RANGES[level][0]||reference>RANGES[level][1]||reference-optimal>MAX_SHORTCUTS[level]||extra>MAX_EXTRA_CHANGES[level])continue;
    if(level===0&&extra>0&&shortestPathMultiplicity(g.edges,refDist,a)[b]<2)continue;
    return {...p,optimal,reference,rules};
  }
  return null;
}
export function dailyPuzzle(data,date,level){
  const id=data.daily?.[date]?.[level];
  return data.dailyArchive?.[id]||data.pools[level]?.find(p=>p.id===id)||null;
}
export function getDailyStreak(records,today=localDate(),level=null,all=false){
  const days=new Map();
  for(const r of records)if(r.mode==='daily'&&r.official&&r.solved&&r.countsForStreak&&(level===null||r.puzzle.difficulty===level)){
    if(!days.has(r.date))days.set(r.date,new Set());days.get(r.date).add(r.puzzle.difficulty);
  }
  const qualifies=d=>days.has(d)&&(!all||days.get(d).size===5);
  const d=new Date(today+'T12:00:00');let n=0;if(!qualifies(today))d.setDate(d.getDate()-1);
  while(qualifies(localDate(d))){n++;d.setDate(d.getDate()-1);}return n;
}

// Relative scores remain internal for rating and puzzle analysis. Public points are
// awarded only upon completion, with a single point floor and seven point ceiling.
export function pointsForScore(relative,solved=true){
  if(!solved)return 0;
  return Math.max(1,Math.min(7,4-relative));
}
export function pointsForRecord(record){
  return record?.solved?pointsForScore(record.score):0;
}
export function emptySeries(){return {points:0,solved:0,played:0,skips:0,seconds:0,partial:false};}
export function addToSeries(series,r){
  return {...series,points:series.points+pointsForRecord(r),solved:series.solved+(r.solved?1:0),played:series.played+1,skips:series.skips+(r.reason==='skipped'?1:0),seconds:series.seconds+(r.seconds||0)};
}
// Reconstruct a pre-points Endless session only from the contiguous prior rounds.
export function restoreSeries(session,records){
  if(session?.series)return session.series;
  let series=emptySeries(), expected=(session?.round||1)-1;
  if(expected===0)return series;
  for(const r of records){
    if(expected===0)break;
    if(r.mode!=='endless'||r.round!==expected||r.style!==session.style||String(r.lengthChoice)!==String(session.lengthChoice))break;
    series=addToSeries(series,r);expected--;
  }
  series.partial=expected!==0;
  return series;
}
// Legacy trial aggregates cannot uniquely recover bounded per-puzzle points.
// Recover from exact constituent records when still present; otherwise mark unavailable.
export function trialPoints(trial,records){
  if(trial.totalPoints===null||Number.isFinite(trial.totalPoints))return trial.totalPoints;
  if(!trial.solved)return 0;
  if(!Number.isFinite(trial.started)||!Number.isFinite(trial.lastSolvedAt))return null;
  const end=trial.started+trial.lastSolvedAt;
  const solved=records.filter(r=>{
    const at=Number(String(r.id||'').split('-')[0]);
    return r.mode==='trial'&&r.solved&&at>=trial.started&&at<=end&&Number.isFinite(r.score);
  });
  return solved.length===trial.solved?solved.reduce((n,r)=>n+pointsForRecord(r),0):null;
}
export function compareTrials(a,b){
  return b.solved-a.solved||b.totalPoints-a.totalPoints||a.skips-b.skips||a.lastSolvedAt-b.lastSolvedAt;
}
export function matchTotals(rounds){
  const totals=[0,1].map(()=>({points:0,solved:0,seconds:0,moves:0,wins:0}));
  for(const round of rounds){
    if(round.winner===0||round.winner===1)totals[round.winner].wins++;
    for(const [i,r] of (round.results||[]).entries()){
      const player=r.player??i;
      if(player!==0&&player!==1)continue;
      const t=totals[player];
      t.points+=pointsForRecord(r);
      if(r.solved){t.solved++;t.seconds+=r.seconds;t.moves+=r.moves;}
    }
  }
  return totals;
}
export function matchWinner(style,totals){
  const [a,b]=totals;
  const cmp=style==='duel'?b.wins-a.wins:
    style==='speed'?b.solved-a.solved||a.seconds-b.seconds||a.moves-b.moves:
    b.points-a.points||b.solved-a.solved||a.seconds-b.seconds;
  return cmp===0?null:cmp<0?0:1;
}

// Existing progress stores spelling, not vertex IDs. Recheck the full accepted
// ladder when changing dictionaries, never continue through a removed word.
export function migratePuzzle(data,puzzle,history=[]){
  if(!puzzle)return null;
  const graph=data.graphs[puzzle.length];if(!graph)return null;
  const lookup=makeLookup(graph),rules=normalizeRules(puzzle.rules);
  const allowed=w=>wordAllowed(graph,lookup.get(w),rules);
  if(!allowed(puzzle.start)||!allowed(puzzle.target)||history.some((w,i)=>!allowed(w)||(i>0&&distance(history[i-1],w)!==1)))return null;
  if(puzzle.dictionary===data.version)return puzzle;
  const optimal=bfs(graph.edges,lookup.get(puzzle.start),i=>wordAllowed(graph,i,rules),lookup.get(puzzle.target)).dist[lookup.get(puzzle.target)];
  if(optimal<0)return null;
  const archived=rules===DEFAULT_RULES?data.dailyArchive?.[puzzle.id]:null;
  return {...puzzle,dictionary:data.version,rules,optimal,reference:archived?.reference??Math.max(puzzle.reference,optimal)};
}
