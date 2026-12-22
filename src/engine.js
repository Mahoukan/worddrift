export const LEVELS = ['Easy','Medium','Hard','Expert','Master'];
export const RANGES = [[2,3],[4,5],[6,7],[8,10],[11,16]];
export const MIN_OPTIMAL = [2,3,5,6,8];
export const REFERENCE_BANDS = [0,1,2,3,4];
export const ENDPOINT_BANDS = [0,1,1,2,2];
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
export function bfs(edges,start,allowed=()=>true) {
  const dist=new Int32Array(edges.length).fill(-1), parent=new Int32Array(edges.length).fill(-1), q=new Int32Array(edges.length);
  if(!Number.isInteger(start)||start<0||start>=edges.length||!allowed(start))return {dist,parent};
  let head=0,tail=0;q[tail++]=start;dist[start]=0;
  while(head<tail){const a=q[head++];for(const b of edges[a])if(dist[b]===-1&&allowed(b)){dist[b]=dist[a]+1;parent[b]=a;q[tail++]=b;}}
  return {dist,parent};
}
export function route(edges,start,target,allowed=()=>true){
  const {dist,parent}=bfs(edges,start,allowed);if(dist[target]===undefined||dist[target]<0)return null;
  const result=[];for(let id=target;id!==-1;id=parent[id]) result.push(id);
  return result.reverse();
}
// Among shortest paths, prefer the one with lowest total familiarity cost.
// Descending BFS distances form an acyclic graph, so memoisation is linear in
// the part of the graph that can take part in a shortest path.
export function friendlyRoute(graph,start,target,allowed=()=>true){
  const {edges,familiarity}=graph;
  if(!familiarity)return route(edges,start,target,allowed);
  const {dist}=bfs(edges,target,allowed);
  if(!Number.isInteger(start)||dist[start]===undefined||dist[start]<0)return null;
  const costs=new Float64Array(edges.length).fill(-1),next=new Int32Array(edges.length).fill(-1);
  costs[target]=0;
  const weight=[0,1,4,12,30];
  function cost(a){
    if(costs[a]>=0)return costs[a];
    let best=Infinity;
    for(const b of edges[a])if(dist[b]===dist[a]-1&&allowed(b)){
      const value=(weight[familiarity[b]]??30)+cost(b);
      if(value<best){best=value;next[a]=b;}
    }
    return costs[a]=best;
  }
  cost(start);const result=[start];
  while(result.at(-1)!==target){const n=next[result.at(-1)];if(n<0)return null;result.push(n);}
  return result;
}
export function makeLookup(graph){return new Map(graph.words.map((word,i)=>[word,i]));}
export function rating(score){return score<=-3?'Pathbreaker':score===-2?'Flawless':score===-1?'Sharp':score===0?'On Target':score===1?'Detour':score===2?'Long Way':'Scenic Route';}
export function score(moves,hints,puzzle){return moves+hints-(puzzle.reference+2);}
export function validateMove(graph,lookup,current,draft,history=[],duel=false){
  if(distance(current,draft)!==1)return 'Change exactly one letter.';
  if(!lookup.has(draft))return 'That word is not in the dictionary.';
  if(duel&&history.includes(draft))return 'That word has already been used.';
  return '';
}
export function seedFrom(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
export function localDate(d=new Date()){const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return y+'-'+m+'-'+day;}
export function timeText(seconds){const s=Math.max(0,Math.floor(seconds));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
export function pickPuzzle(data,level,length='auto',recent=[],random=Math.random){
  const list=data.pools[level]||[];
  const [lo,hi]=TYPICAL_LENGTHS[level]||[3,8];
  let candidate=list.filter(p=>length==='auto'?(p.length>=lo&&p.length<=hi):String(p.length)===String(length));
  if(length==='auto'&&!candidate.length)candidate=list;
  const preferred=candidate.filter(p=>!recent.includes(p.id));
  const available=preferred.length?preferred:candidate;
  return available.length?available[Math.floor(random()*available.length)]:null;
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
  const lookup=makeLookup(graph);
  if(!lookup.has(puzzle.start)||!lookup.has(puzzle.target)||history.some((w,i)=>!lookup.has(w)||(i>0&&distance(history[i-1],w)!==1)))return null;
  if(puzzle.dictionary===data.version)return puzzle;
  const optimal=bfs(graph.edges,lookup.get(puzzle.start)).dist[lookup.get(puzzle.target)];
  if(optimal<0)return null;
  const archived=data.dailyArchive?.[puzzle.id];
  return {...puzzle,dictionary:data.version,optimal,reference:archived?.reference??Math.max(puzzle.reference,optimal)};
}
