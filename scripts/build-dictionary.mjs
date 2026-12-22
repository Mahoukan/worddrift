import fs from 'node:fs';
import path from 'node:path';
import {buildGraph,bfs,RANGES,seedFrom,rng,TYPICAL_LENGTHS} from '../src/engine.js';
import {isBlocked,isRomanNumeral,offensiveGloss,abbreviationGloss} from './word-policy.mjs';

const VERSION='dictionary-2';
const dir=path.resolve('node_modules/wordnet-db/dict');
const scowlDir=path.resolve('node_modules/wordlist-english');
const out=path.resolve('public/data');
fs.mkdirSync(out,{recursive:true});
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const isWord=w=>/^[a-z]{3,8}$/.test(w);
const lex=new Map(), scowl=new Map(), flaggedOffensive=new Set(), flaggedAbbreviation=new Set();
const counts=new Map(), senseRank=new Map();
const sensePos={1:"noun",2:"verb",3:"adj",4:"adv",5:"adj"};
for(const size of [10,20,35,40,50,55,60,70]){
 for(const dialect of ['english','american','australian','british','canadian']){
  for(const w of JSON.parse(fs.readFileSync(path.join(scowlDir,dialect+'-words-'+size+'.json'),'utf8'))){
   // Preserve case at input: proper names, initialisms, punctuation and fragments
   // cannot get into the graph merely because they can be lowercased.
   if(!isWord(w))continue;
   scowl.set(w,Math.min(scowl.get(w)??Infinity,size));
  }
 }
}
for(const line of read('index.sense').split(/\r?\n/)){
 const [key,offset,number,count]=line.split(' ');if(!key||!offset)continue;
 const [lemma,type]=key.split('%');if(!isWord(lemma))continue;
 const freq=Number(count)||0;counts.set(lemma,(counts.get(lemma)||0)+freq);
 senseRank.set(lemma+':'+sensePos[type?.[0]]+':'+offset,{freq,number:Number(number)||999});
}
const posNames={noun:'noun',verb:'verb',adj:'adjective',adv:'adverb'};
function addDef(w,def,source='wordnet'){
 if(!lex.has(w))lex.set(w,{tier:scowl.get(w)??80,rank:counts.get(w)||0,defs:[],sources:new Set()});
 const item=lex.get(w);item.sources.add(source);
 if(def&&!item.defs.some(d=>d.text===def.text&&d.pos===def.pos))item.defs.push(def);
}
for(const pos of Object.keys(posNames)){
 for(const line of read('data.'+pos).split(/\r?\n/)){
  if(!/^\d{8} /.test(line))continue;
  const pipe=line.indexOf('|');if(pipe===-1)continue;
  const fields=line.slice(0,pipe).trim().split(/\s+/),count=parseInt(fields[3],16);
  const gloss=line.slice(pipe+1).trim().split(/;\s*"/)[0].trim();if(!gloss)continue;
  const pointers=fields.slice(4+count*2);
  const proper=pos==='noun'&&pointers.includes('@i');
  for(let j=0;j<count;j++){
   const word=fields[4+j*2];if(!isWord(word))continue;
   if(offensiveGloss(gloss)){flaggedOffensive.add(word);continue;}
   if(abbreviationGloss(gloss)){flaggedAbbreviation.add(word);continue;}
   if(proper||isBlocked(word))continue;
   addDef(word,{pos:posNames[pos],text:gloss,...(senseRank.get(word+':'+pos+':'+fields[0])||{freq:0,number:999})});
  }
 }
}
const prohibited=w=>isBlocked(w)||flaggedOffensive.has(w)||
 (w.length<=4&&!scowl.has(w))||
 (flaggedAbbreviation.has(w)&&!lex.has(w))||
 (isRomanNumeral(w)&&(!scowl.has(w)||!lex.get(w)?.defs.some(d=>!/(denoting a quantity|being one more than|being one less than|roman numeral)/i.test(d.text))));

// SCOWL sizes <=60 are a conservative starting spelling list. Size 70 is more
// error-prone, so accept those entries only with an independent WordNet sense
// or a licensed spelling-list-confirmed inflection of a confirmed lemma.
for(const [w,size] of scowl)if(size<=60&&!prohibited(w))addDef(w,null,'scowl');
for(const [w,item] of lex){if(prohibited(w))lex.delete(w);else item.defs.sort((a,b)=>(b.freq||0)-(a.freq||0)||(a.number||999)-(b.number||999));}

function plural(w){return /[^aeiou]y$/.test(w)?w.slice(0,-1)+'ies':/(s|x|z|ch|sh)$/.test(w)?w+'es':w+'s';}
function doubled(w){return /[^aeiou][aeiou][^aeiouwxy]$/.test(w)?w+w.at(-1):null;}
function inflections(w,pos){
 if(pos==='noun')return [[plural(w),'Plural of'],...(/fe?$/.test(w)?[[w.replace(/fe?$/,'ves'),'Plural of']]:[])];
 if(pos==='verb'){
  const d=doubled(w);
  return [[plural(w),'Third-person singular of'],[/[^aeiou]y$/.test(w)?w.slice(0,-1)+'ied':w.endsWith('e')?w+'d':w+'ed','Past tense of'],[w.endsWith('ie')?w.slice(0,-2)+'ying':/[^e]e$/.test(w)?w.slice(0,-1)+'ing':w+'ing','Present participle of'],...(d?[[d+'ed','Past tense of'],[d+'ing','Present participle of']]:[])];
 }
 if(pos==='adjective'){
  const root=/[^aeiou]y$/.test(w)?w.slice(0,-1)+'i':w.endsWith('e')?w.slice(0,-1):w;
  return [[root+'er','Comparative of'],[root+'est','Superlative of'],...(doubled(w)?[[doubled(w)+'er','Comparative of'],[doubled(w)+'est','Superlative of']]:[])];
 }
 return [];
}
const irregular={
 children:['child','noun','Plural of'],men:['man','noun','Plural of'],women:['woman','noun','Plural of'],teeth:['tooth','noun','Plural of'],feet:['foot','noun','Plural of'],mice:['mouse','noun','Plural of'],geese:['goose','noun','Plural of'],oxen:['ox','noun','Plural of'],
 went:['go','verb','Past tense of'],gone:['go','verb','Past participle of'],was:['be','verb','Past tense of'],were:['be','verb','Past tense of'],been:['be','verb','Past participle of'],did:['do','verb','Past tense of'],done:['do','verb','Past participle of'],had:['have','verb','Past tense of'],ran:['run','verb','Past tense of'],saw:['see','verb','Past tense of'],seen:['see','verb','Past participle of'],ate:['eat','verb','Past tense of'],eaten:['eat','verb','Past participle of'],took:['take','verb','Past tense of'],taken:['take','verb','Past participle of'],wrote:['write','verb','Past tense of'],written:['write','verb','Past participle of'],broke:['break','verb','Past tense of'],broken:['break','verb','Past participle of'],bought:['buy','verb','Past tense of'],brought:['bring','verb','Past tense of'],thought:['think','verb','Past tense of'],caught:['catch','verb','Past tense of'],swam:['swim','verb','Past tense of'],swum:['swim','verb','Past participle of'],sang:['sing','verb','Past tense of'],sung:['sing','verb','Past participle of'],drank:['drink','verb','Past tense of'],drunk:['drink','verb','Past participle of']
};
function addInflection(form,base,pos,prefix,meaning){
 if(!isWord(form)||form===base||!scowl.has(form)||prohibited(form))return;
 const existing=lex.get(form);
 // Direct lexical definitions take precedence; don't obscure an independent meaning.
 if(existing?.defs.some(d=>d.pos===pos&&!d.formOf))return;
 addDef(form,{pos,text:prefix+' '+base+(meaning?': '+meaning:'.'),formOf:base},'inflection');
}
const lemmas=[...lex].filter(([,item])=>item.sources.has('wordnet'));
for(const [base,item] of lemmas){
 const parts=new Map();for(const def of item.defs)if(!parts.has(def.pos))parts.set(def.pos,def.text);
 for(const [pos,meaning] of parts)for(const [form,prefix] of inflections(base,pos))addInflection(form,base,pos,prefix,meaning);
}
for(const [form,[base,pos,prefix]] of Object.entries(irregular)){
 const meaning=lex.get(base)?.defs.find(d=>d.pos===pos)?.text;
 addInflection(form,base,pos,prefix,meaning);
}
// Curated common forms must work even when an overloaded WordNet entry has an
// unrelated sense. Spellings are still verified against SCOWL.
if(!lex.has('walls')||!lex.get('walls').defs.length)throw Error('Missing walls definition');
for(const w of lex.keys())if(prohibited(w))throw Error('Excluded word in dictionary: '+w);

const graphs={},definitions={},pools=[[],[],[],[],[]],report=[];
const random=rng(seedFrom('worddrift-'+VERSION));
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const refTiers=[20,35,50,60,80],endpointTiers=[20,35,40,50,55];
for(let length=3;length<=8;length++){
 const entries=[...lex].filter(([w])=>w.length===length).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const words=entries.map(([w])=>w.toUpperCase()),tiers=entries.map(([,v])=>v.tier),edges=buildGraph(words);
 // Prefer more familiar words when BFS has several equally short choices.
 for(const list of edges)list.sort((a,b)=>tiers[a]-tiers[b]||a-b);
 graphs[length]={words,edges};definitions[length]=entries.map(([,v])=>v.defs.slice(0,5).map(({freq,number,...def})=>def));
 const seen=new Set();let components=0,largest=0;for(let i=0;i<words.length;i++)if(!seen.has(i)){components++;let q=[i];seen.add(i);for(let h=0;h<q.length;h++)for(const n of edges[q[h]])if(!seen.has(n)){seen.add(n);q.push(n);}largest=Math.max(largest,q.length);}
 report.push({length,words:words.length,defined:entries.filter(([,v])=>v.defs.length).length,edges:edges.reduce((s,v)=>s+v.length,0)/2,components,largestComponent:largest});
 for(let level=0;level<5;level++){
  const [min,max]=RANGES[level];
  const allowed=i=>tiers[i]<=refTiers[level];
  const end=words.map((_,i)=>i).filter(i=>tiers[i]<=endpointTiers[level]&&allowed(i)&&edges[i].length);
  const used=new Set();let added=0;
  for(const a of shuffle(end.slice()).slice(0,280)){
   const ref=bfs(edges,a,allowed).dist;
   const targets=shuffle(end.filter(b=>b!==a&&ref[b]>=min&&ref[b]<=max)).slice(0,5);
   if(!targets.length)continue;
   const all=bfs(edges,a).dist;
   for(const b of targets){
    const key=words[a]+':'+words[b];if(used.has(key))continue;used.add(key);
    pools[level].push({id:'v2-'+level+'-'+words[a]+'-'+words[b],start:words[a],target:words[b],difficulty:level,length,reference:ref[b],optimal:all[b],dictionary:VERSION});
    if(++added>=160)break;
   }
   if(added>=160)break;
  }
 }
}
const tutorial={id:'v1-tutorial',start:'PEAR',target:'BOAT',difficulty:0,length:4,reference:3,optimal:3,dictionary:VERSION};
const g=graphs[4],a=g.words.indexOf('PEAR'),b=g.words.indexOf('BOAT');
if(a<0||b<0||bfs(g.edges,a).dist[b]!==3)throw Error('Tutorial path failed');
pools[0].unshift(tutorial);
const daily={},dailyArchive={},legacy=JSON.parse(fs.readFileSync(new URL('./legacy-dailies.json',import.meta.url),'utf8'));
const lookups=Object.fromEntries(Object.entries(graphs).map(([n,g])=>[n,new Map(g.words.map((w,i)=>[w,i]))]));
let preserved=0,replaced=0;
const start=new Date('2026-01-01T12:00:00Z'),endDate=new Date('2030-12-31T12:00:00Z');
for(let d=start;d<=endDate;d.setUTCDate(d.getUTCDate()+1)){
 const key=d.toISOString().slice(0,10);
 daily[key]=pools.map((items,level)=>{
  const old=legacy[key]?.[level];
  if(old){
   const [start,target,ref]=old,length=start.length,graph=graphs[length],lookup=lookups[length];
   const from=lookup?.get(start),to=lookup?.get(target);
   if(from!==undefined&&to!==undefined){
    const id=key==='2026-12-22'&&level===0?'v1-tutorial':'v1-'+level+'-'+start+'-'+target;
    if(id===tutorial.id){preserved++;return id;}
    if(dailyArchive[id]){preserved++;return id;}
    const actual=bfs(graph.edges,from).dist[to];
    if(actual>=0){dailyArchive[id]={id,start,target,difficulty:level,length,reference:Math.max(ref,actual),optimal:actual,dictionary:VERSION};preserved++;return id;}
   }
   replaced++;
  }
  const [lo,hi]=TYPICAL_LENGTHS[level];const pool=items.filter(p=>p.length>=lo&&p.length<=hi);
  const list=pool.length?pool:items;if(!list.length)throw Error('No puzzles for level '+level);
  return list[Math.floor(rng(seedFrom('daily-v2:'+key+':'+level))()*list.length)].id;
 });
}
fs.writeFileSync(path.join(out,'graph.json'),JSON.stringify({version:VERSION,graphs,pools,daily,dailyArchive}));
fs.writeFileSync(path.join(out,'definitions.json'),JSON.stringify({...definitions,version:VERSION}));
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({version:VERSION,report,pools:pools.map(p=>p.length),archive:{preserved,replaced},notes:'SCOWL sizes <=60 across US/UK/Canadian/Australian variants, eligible WordNet 3.1 senses (3–4-letter entries corroborated by SCOWL), SCOWL-confirmed inflections including corroborated size 70. Exact-word exclusion list and lexical filters; not exhaustive. Some entries lack definitions.'},null,2));
const header=read('data.noun').split(/\r?\n/).filter(l=>/^  \d+ /.test(l)).slice(0,29).map(l=>l.replace(/^\s*\d+ /,'')).join('\n');
fs.writeFileSync(path.join(out,'WORDNET-LICENSE.txt'),header+'\n');
fs.copyFileSync(path.join(scowlDir,'Copyright'),path.join(out,'SCOWL-LICENSE.txt'));
fs.copyFileSync('node_modules/leo-profanity/LICENSE',path.join(out,'PROFANITY-FILTER-LICENSE.txt'));
fs.writeFileSync(path.join(out,'DICTIONARY-SOURCES.txt'),'WordNet 3.1, Princeton University, see WORDNET-LICENSE.txt.\nSCOWL (Kevin Atkinson and contributors), via wordlist-english 1.2.1, see SCOWL-LICENSE.txt.\nEnglish exclusion list: leo-profanity (MIT), drawing on the List of Dirty, Naughty, Obscene and Otherwise Bad Words by Shutterstock and contributors, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words. Used at build time to exclude words, with original supplemental exclusions and inflection checks. See PROFANITY-FILTER-LICENSE.txt.\n');
console.log('Dictionary:',report,'Candidate counts:',pools.map(p=>p.length),'Legacy dates:',{preserved,replaced});
