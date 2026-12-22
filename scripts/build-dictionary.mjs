import fs from 'node:fs';
import path from 'node:path';
import { buildGraph,bfs,RANGES,seedFrom,rng,pickPuzzle } from '../src/engine.js';
const dir=path.resolve('node_modules/wordnet-db/dict');
const out=path.resolve('public/data');
fs.mkdirSync(out,{recursive:true});
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const tagCounts=new Map(), lex=new Map();
for(const line of read('index.sense').split(/\r?\n/)){
 const [key,offset,,count]=line.split(' ');if(!key||!offset)continue;
 const lemma=key.split('%')[0];if(!/^[a-z]{3,8}$/.test(lemma))continue;
 const n=Number(count)||0;tagCounts.set(lemma,(tagCounts.get(lemma)||0)+n);
}
const posNames={noun:'noun',verb:'verb',adj:'adjective',adv:'adverb'};
for(const pos of Object.keys(posNames)){
 const input=read('data.'+pos);
 for(const line of input.split(/\r?\n/)){
  if(!/^\d{8} /.test(line))continue;
  const pipe=line.indexOf('|');if(pipe===-1)continue;
  const fields=line.slice(0,pipe).trim().split(/\s+/), count=parseInt(fields[3],16);
  const gloss=line.slice(pipe+1).trim().split(/;\s*"/)[0].trim();
  if(!gloss||/\b(offensive|racial slur|ethnic slur|disparaging|derogatory|vulgar|obscene|profanity|pejorative)\b/i.test(gloss))continue;
  const pointers=fields.slice(4+count*2);
  if(pos==='noun'&&pointers.includes('@i'))continue;
  if(/^(abbreviation|acronym|initialism|Roman numeral|a shortened form)\b/i.test(gloss))continue;
  for(let j=0;j<count;j++){
   const word=fields[4+j*2];if(!/^[a-z]{3,8}$/.test(word))continue;
   if(!lex.has(word))lex.set(word,{rank:tagCounts.get(word)||0,defs:[]});
   const item=lex.get(word);if(!item.defs.some(d=>d.text===gloss)&&item.defs.length<5)item.defs.push({pos:posNames[pos],text:gloss});
  }
 }
}
// WordNet is a lemma dictionary, not a comprehensive inflection list. A small, independently
// authored supplement keeps the initial tutorial and frequent forms useful.
const supplement={boats:['noun','More than one boat.'],cats:['noun','More than one cat.'],dogs:['noun','More than one dog.'],runs:['verb','Moves quickly on foot.'],walks:['verb','Moves on foot.'],pears:['noun','More than one pear.']};
for(const [w,[pos,text]] of Object.entries(supplement))if(!lex.has(w))lex.set(w,{rank:8,defs:[{pos,text}]});
const graphs={},definitions={},pools=[[],[],[],[],[]],report=[];
const random=rng(seedFrom('worddrift-preview-1'));
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
for(let length=3;length<=8;length++){
 const entries=[...lex].filter(([w])=>w.length===length).sort((a,b)=>a[0].localeCompare(b[0]));
 const words=entries.map(([w])=>w.toUpperCase()), ranks=entries.map(([,v])=>v.rank), edges=buildGraph(words);
 graphs[length]={words,edges};definitions[length]=entries.map(([,v])=>v.defs);
 const seen=new Set();let components=0,largest=0;for(let i=0;i<words.length;i++)if(!seen.has(i)){components++;let q=[i];seen.add(i);for(let h=0;h<q.length;h++)for(const n of edges[q[h]])if(!seen.has(n)){seen.add(n);q.push(n);}largest=Math.max(largest,q.length);}
 report.push({length,words:words.length,edges:edges.reduce((s,v)=>s+v.length,0)/2,components,largestComponent:largest});
 for(let level=0;level<5;level++){
  const [min,max]=RANGES[level];
  // The tag count is an imperfect familiarity proxy, not a calibrated frequency score.
  const rankCut=[3,1,1,0,0][level], endpointCut=level<2?3:1;
  const end=words.map((_,i)=>i).filter(i=>ranks[i]>=endpointCut&&edges[i].length);
  const allowed=i=>ranks[i]>=rankCut;
  const used=new Set();
  for(const a of shuffle(end.slice()).slice(0,220)){
   if(!allowed(a))continue;
   const ref=bfs(edges,a,allowed).dist;
   const targets=shuffle(end.filter(b=>b!==a&&ref[b]>=min&&ref[b]<=max)).slice(0,5);
   if(!targets.length)continue;
   const all=bfs(edges,a).dist;
   for(const b of targets){
    const key=words[a]+':'+words[b];if(used.has(key))continue;used.add(key);
    pools[level].push({id:'v1-'+level+'-'+words[a]+'-'+words[b],start:words[a],target:words[b],difficulty:level,length,reference:ref[b],optimal:all[b]});
    if(pools[level].filter(p=>p.length===length).length>=100)break;
   }
   if(pools[level].filter(p=>p.length===length).length>=100)break;
  }
 }
}
const tutorial={id:'v1-tutorial',start:'PEAR',target:'BOAT',difficulty:0,length:4,reference:3,optimal:3};
const g=graphs[4],a=g.words.indexOf('PEAR'),b=g.words.indexOf('BOAT');
if(a<0||b<0||bfs(g.edges,a).dist[b]!==3)throw Error('Tutorial path failed');
pools[0].unshift(tutorial);
// A versioned, deterministic schedule. Prefer difficulty's normal lengths when candidates exist.
const daily={},ranges=[[3,4],[4,5],[4,6],[5,7],[5,8]];
const start=new Date('2026-01-01T12:00:00Z'),end=new Date('2030-12-31T12:00:00Z');
for(let d=start;d<=end;d.setUTCDate(d.getUTCDate()+1)){
 const key=d.toISOString().slice(0,10);
 daily[key]=pools.map((items,level)=>{
  const pool=items.filter(p=>p.length>=ranges[level][0]&&p.length<=ranges[level][1]);
  const list=pool.length?pool:items;if(!list.length)throw Error('No puzzles for level '+level);
  return list[Math.floor(rng(seedFrom('daily-v1:'+key+':'+level))()*list.length)].id;
 });
}
daily['2026-12-22'][0]=tutorial.id;
fs.writeFileSync(path.join(out,'graph.json'),JSON.stringify({version:'preview-1',graphs,pools,daily}));
fs.writeFileSync(path.join(out,'definitions.json'),JSON.stringify(definitions));
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({version:'preview-1',report,pools:pools.map(p=>p.length),notes:'WordNet 3.1 lower-case lemmas plus small original supplement; incomplete inflections and category classifications. Preliminary familiarity proxy.'},null,2));
// The actual WordNet data headers carry the 3.1 attribution and license.
const header=read('data.noun').split(/\r?\n/).filter(l=>/^  \d+ /.test(l)).slice(0,29).map(l=>l.replace(/^\s*\d+ /,'')).join('\n');
fs.writeFileSync(path.join(out,'WORDNET-LICENSE.txt'),header+'\n');
console.log('Dictionary:',report,'Candidate counts:',pools.map(p=>p.length));
