import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {mergeDefinitions} from '../src/definitions.js';
const readDefinitions=()=>mergeDefinitions(JSON.parse(fs.readFileSync('public/data/definitions.json')),JSON.parse(fs.readFileSync('public/data/wiktionary-definitions.json')));
import {buildGraph,bfs,route,distance,validateMove,makeLookup,rating,score,dailyPuzzle,getDailyStreak,CATEGORY,DEFAULT_RULES,ALL_RULES,wordAllowed} from '../src/engine.js';
test('one-letter neighbors are symmetric, BFS returns the shortest route',()=>{const words=['PEAR','BEAR','BOAR','BOAT','BOLT','CATS'];const edges=buildGraph(words);assert.deepEqual(edges[0],[1]);assert.deepEqual(route(edges,0,3),[0,1,2,3]);assert.equal(bfs(edges,0).dist[5],-1);for(let a=0;a<edges.length;a++)for(const b of edges[a]){assert.equal(distance(words[a],words[b]),1);assert.ok(edges[b].includes(a));}});
test('ordinary repeats allowed, duel repeats rejected and invalid words rejected',()=>{const g={words:['PEAR','BEAR']},l=makeLookup(g);assert.equal(validateMove(g,l,'BEAR','PEAR',['PEAR']), '');assert.ok(validateMove(g,l,'BEAR','PEAR',['PEAR'],true));assert.ok(validateMove(g,l,'PEAR','BOAT'));assert.ok(validateMove(g,l,'PEAR','XE AR'));});
test('rating boundaries and score',()=>{assert.equal(score(3,0,{reference:3}),-2);assert.equal(score(3,1,{reference:3}),-1);assert.equal(rating(-3),'Pathbreaker');assert.equal(rating(-2),'Flawless');assert.equal(rating(0),'On Target');assert.equal(rating(3),'Scenic Route');});
test('daily streak only counts eligible official play',()=>{let rows=[{mode:'daily',official:true,solved:true,countsForStreak:true,date:'2026-12-22',puzzle:{difficulty:0}},{mode:'daily',official:true,solved:true,countsForStreak:false,date:'2026-12-21',puzzle:{difficulty:0}}];assert.equal(getDailyStreak(rows,'2026-12-22'),1);assert.equal(getDailyStreak(rows,'2026-12-22',null,true),0);});
test('generated every candidate is solvable and recorded optimum is correct',()=>{const data=JSON.parse(fs.readFileSync('public/data/graph.json'));for(const pool of [...data.pools,Object.values(data.dailyArchive||{})])for(const p of pool){let g=data.graphs[p.length];let l=makeLookup(g);assert.ok(l.has(p.start)&&l.has(p.target));assert.equal(bfs(g.edges,l.get(p.start),i=>wordAllowed(g,i,p.rules)).dist[l.get(p.target)],p.optimal);assert.ok((data.dailyArchive?.[p.id]?p.reference+2:p.reference)>=p.optimal);}assert.equal(dailyPuzzle(data,'2026-12-22',0).id,'v1-tutorial');for(const day of Object.keys(data.daily))for(let i=0;i<5;i++)assert.ok(dailyPuzzle(data,day,i));});
import {pointsForScore,pointsForRecord,emptySeries,addToSeries,restoreSeries,trialPoints,compareTrials,matchTotals,matchWinner} from '../src/engine.js';
test('all ratings award the agreed 1–7 positive points, unsolved gets zero',()=>{
 assert.deepEqual([-9,-3,-2,-1,0,1,2,3,20].map(x=>pointsForScore(x)),[7,7,6,5,4,3,2,1,1]);
 assert.equal(pointsForRecord({solved:false,score:-8}),0);
 assert.equal(pointsForScore(score(3,1,{reference:3})),5);
});
test('Endless cumulative scores include completed and skipped attempts',()=>{
 const a={mode:'endless',round:1,style:'fixed',lengthChoice:'auto',solved:true,score:-2,seconds:15};
 const b={mode:'endless',round:2,style:'fixed',lengthChoice:'auto',solved:false,score:-3,reason:'skipped',seconds:3};
 let s=addToSeries(addToSeries(emptySeries(),a),b);
 assert.deepEqual(s,{points:6,solved:1,played:2,skips:1,seconds:18,partial:false});
 assert.deepEqual(restoreSeries({round:3,style:'fixed',lengthChoice:'auto'},[b,a]),s);
 assert.equal(restoreSeries({round:3,style:'fixed',lengthChoice:'auto'},[b]).partial,true);
});
test('legacy trial points reconstructed from matched solves, incomplete history not guessed',()=>{
 const t={solved:2,started:1000,lastSolvedAt:300,totalScore:-3};
 const rec=[{mode:'trial',id:'1050-abc',score:-7,solved:true},{mode:'trial',id:'1290-abc',score:4,solved:true},{mode:'trial',id:'1350-abc',score:-2,solved:true},{mode:'trial',id:'1100-abc',score:-3,solved:false}];
 assert.equal(trialPoints(t,rec),8);
 assert.equal(trialPoints(t,rec.slice(1)),null);
 assert.equal(trialPoints({...t,totalPoints:9},rec),9);
 assert.equal(trialPoints({...t,totalPoints:null},rec),null);
 assert.equal(trialPoints({...t,solved:0},[]),0);
});
test('trials rank by most solved, highest points, fewest skips, fastest last solve',()=>{
 const entries=[{solved:1,totalPoints:7,skips:0,lastSolvedAt:1000},{solved:2,totalPoints:8,skips:2,lastSolvedAt:500},{solved:2,totalPoints:10,skips:2,lastSolvedAt:800},{solved:2,totalPoints:10,skips:1,lastSolvedAt:900},{solved:2,totalPoints:10,skips:1,lastSolvedAt:400}];
 assert.deepEqual(entries.slice().sort(compareTrials),[entries[4],entries[3],entries[2],entries[1],entries[0]]);
});
test('multi-round match points, speed and alternating duel results aggregate by player identity',()=>{
 const rounds=[{winner:0,results:[{player:0,solved:true,score:-2,seconds:12,moves:3},{player:1,solved:true,score:1,seconds:8,moves:5}]},{winner:1,results:[{player:1,solved:true,score:-3,seconds:10,moves:2},{player:0,solved:false,score:-3,seconds:0,moves:0}]}];
 const t=matchTotals(rounds);assert.equal(t[0].points,6);assert.equal(t[1].points,10);assert.equal(matchWinner('score',t),1);assert.equal(matchWinner('speed',t),1);assert.equal(matchWinner('duel',t),null);
 assert.equal(matchWinner('speed',[{solved:1,seconds:3,moves:2},{solved:2,seconds:60,moves:8}]),1);
 assert.equal(matchWinner('duel',matchTotals([{winner:0},{winner:1},{winner:0}])),0);
});

import {isBlocked,isRomanNumeral} from '../scripts/word-policy.mjs';
import {migratePuzzle,pickPuzzle,TYPICAL_LENGTHS} from '../src/engine.js';
test('expanded dictionary contains ordinary inflections and regional forms with safe hints',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json')),defs=readDefinitions();
 assert.equal(d.version,defs.version);
 const all=Object.values(d.graphs).flatMap(g=>g.words.filter((_,i)=>wordAllowed(g,i,DEFAULT_RULES)));
 assert.ok(all.length>62000);
 for(const w of ['BOT','BOTS','APP','APPS','BOY','WALLS','WALKS','WALKED','WALKING','WOMEN','CHILDREN','MICE','COLOUR','COLOR','MIX','SPELLS','BOATS','PEARS','FROGS'])assert.ok(all.includes(w),w);
 for(const w of ['WANKER','WANKERS','WANK','WANKED','WANKING','FUCK','FUCKED','III','XII','XXXVIII','ATM','DEC','NASA','LONDON','JAMES','WHELLS','ASDF','TEH','ALOT','EMF','AWOL','AMU','WIFI','SPAZ','MONG','OFAY','CHAV'])assert.ok(!all.includes(w),w);
 assert.ok(all.every(w=>!isBlocked(w)));
 let g3=d.graphs[3],l3=makeLookup(g3);
 assert.equal(validateMove(g3,l3,'BAT','BOT'),'');assert.ok(defs[3][l3.get('BOT')][0].text.includes('software program'));
 assert.equal(validateMove(d.graphs[4],makeLookup(d.graphs[4]),'BATS','BOTS'),'');
 let g=d.graphs[5],l=makeLookup(g);
 assert.equal(validateMove(g,l,'WALKS','WALLS'), '');assert.ok(defs[5][l.get('WALLS')].some(s=>s.text.includes('Plural of wall')));
 assert.deepEqual(route(g.edges,l.get('WALKS'),l.get('WALLS')).map(i=>g.words[i]),['WALKS','WALLS']);
 for(let level=0;level<5;level++){const [lo,hi]=TYPICAL_LENGTHS[level];const p=pickPuzzle(d,level,'auto');assert.ok(p.length>=lo&&p.length<=hi);}
});
test('dictionary migration keeps valid puzzles and rejects paths through removed words',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json'));
 const p={start:'WALKS',target:'WALLS',length:5,reference:1,optimal:1};
 assert.equal(migratePuzzle(d,p,['WALKS']).dictionary,d.version);
 assert.equal(migratePuzzle(d,p,['WALKS','WALLS']).optimal,1);
 assert.equal(migratePuzzle(d,{start:'WANKER',target:'BANKER',length:6,reference:1},['WANKER']),null);
});

import {friendlyRoute,hintRoute,shortestPathMultiplicity,RANGES,MIN_OPTIMAL,MAX_SHORTCUTS,MAX_EXTRA_CHANGES,REFERENCE_BANDS,ENDPOINT_BANDS} from '../src/engine.js';
test('shortest-route tie breaking considers the familiarity of the full path',()=>{
 const graph={edges:[[1,3],[0,2],[1,5],[0,4],[3,5],[2,4]],familiarity:[0,0,4,1,1,0]};
 assert.deepEqual(route(graph.edges,0,5),[0,1,2,5]);
 assert.deepEqual(friendlyRoute(graph,0,5),[0,3,4,5]);
 assert.deepEqual(friendlyRoute(graph,0,5,i=>i!==3),[0,1,2,5]);
 assert.equal(friendlyRoute(graph,0,5,i=>i!==1&&i!==3),null);
});
test('word quality: frequent missing words, contemporary words, neutral filter corrections and inflections',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json')),defs=readDefinitions();
 for(const w of ['BUTTER','BUTTERS','BUTTERED','MONGER','MONGERS','SPICE','SPICES','SPICED','BULL','QUEEN','FAIRY','EPOCHS','STOMACHS','FLED','LED','WENT','HAS','YOU','SELFIE','SELFIES','EMOJI','HASHTAG','TEXTED','TEXTING','VLOG','VLOGS','EBOOK','EBOOKS','LASER','GENOMIC','PHONON','ASPIRIN','LACTASE','CORTISOL','DOPAMINE','OXYTOCIN','DIGOXIN','WARFARIN','SEX','PENIS','VAGINA','RECTUM','ANUS','NIPPLE','VULVA','CLITORIS']){
  const g=d.graphs[w.length],i=g.words.indexOf(w);assert.ok(i>=0,w);assert.ok(defs[w.length][i].length,w);
 }
 for(const w of ['WANKER','WANKERS','ARSES','FAGOTS','PUSSIES']){const g=d.graphs[w.length];assert.ok(!wordAllowed(g,g.words.indexOf(w)),w);}
 const report=JSON.parse(fs.readFileSync('public/data/report.json'));
 assert.ok(report.report.reduce((s,r)=>s+r.defined,0)>=52000);
 assert.ok(report.report.reduce((s,r)=>s+r.commonMissingDefinitions,0)<=25);
});
test('all new puzzle benchmarks are independently verified in their defined familiarity graph',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json')),defs=readDefinitions();
 const lookups=Object.fromEntries(Object.entries(d.graphs).map(([n,g])=>[n,makeLookup(g)]));
 for(let level=0;level<5;level++){
  const [min,max]=RANGES[level], [lo,hi]=TYPICAL_LENGTHS[level], pool=d.pools[level];
  assert.ok(pool.filter(p=>p.length>=lo&&p.length<=hi).length>=300);
  assert.ok(pool.some(p=>p.reference>p.optimal),'At least one shortcut at difficulty '+level);
  const cache=new Map(),pairs=new Set();
  for(const p of pool){
   if(p.id==='v1-tutorial')continue;
   const g=d.graphs[p.length],l=lookups[p.length],a=l.get(p.start),b=l.get(p.target),f=g.familiarity;
   const allow=i=>wordAllowed(g,i,DEFAULT_RULES)&&defs[p.length][i].length>0&&f[i]<=REFERENCE_BANDS[level];
   assert.ok(f[a]<=ENDPOINT_BANDS[level]&&f[b]<=ENDPOINT_BANDS[level]);
   assert.ok(allow(a)&&allow(b));
   assert.ok(p.reference>=min&&p.reference<=max);
   assert.ok(p.optimal>=MIN_OPTIMAL[level]);
   assert.ok(p.reference-p.optimal<=MAX_SHORTCUTS[level]);
   assert.equal(g.categories[a],0);assert.equal(g.categories[b],0);
   const extra=p.reference-distance(p.start,p.target);assert.ok(extra<=MAX_EXTRA_CHANGES[level]);
   const key=p.length+':'+a;if(!cache.has(key))cache.set(key,bfs(g.edges,a,allow).dist);
   assert.equal(cache.get(key)[b],p.reference,p.id);
   if(level===0&&extra>0)assert.equal(shortestPathMultiplicity(g.edges,cache.get(key),a)[b],2,p.id);
   const pair=[p.start,p.target].sort().join(':');assert.ok(!pairs.has(pair));pairs.add(pair);
  }
 }
});
test('every released v2 daily retains its exact puzzle ID and scoring benchmark',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json')),released=JSON.parse(fs.readFileSync('scripts/released-dailies-v2.json'));
 for(const [date,rows] of Object.entries(released))for(let level=0;level<5;level++){
  const p=dailyPuzzle(d,date,level);assert.equal(p.id,rows[level][0]);assert.equal(p.reference,rows[level][1]);
 }
});

test('released v3 dates keep original goals even if safety filters remove a shortcut',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json')),released=JSON.parse(fs.readFileSync('scripts/released-dailies-v3.json'));
 for(const [date,rows] of Object.entries(released))for(let level=0;level<5;level++){
  const p=dailyPuzzle(d,date,level);assert.equal(p.id,rows[level][0]);assert.equal(p.reference,rows[level][1]);
  assert.ok(p.optimal<=p.reference+2);
 }
 const p=dailyPuzzle(d,'2026-10-28',3);
 assert.equal(migratePuzzle(d,{...p,dictionary:'dictionary-3'},[p.start]).reference,p.reference);
});

test('released v4 dates preserve original IDs and scoring goals',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json')),released=JSON.parse(fs.readFileSync('scripts/released-dailies-v4.json'));
 for(const [date,rows] of Object.entries(released))for(let level=0;level<5;level++){
  const p=dailyPuzzle(d,date,level);assert.equal(p.id,rows[level][0]);assert.equal(p.reference,rows[level][1]);assert.ok(p.optimal<=p.reference+2);
 }
});
test('category flags apply to validation, hints, reachable routes, and resumed games',()=>{
 const d=JSON.parse(fs.readFileSync('public/data/graph.json'));
 const has=(w,r)=>{const g=d.graphs[w.length];return wordAllowed(g,g.words.indexOf(w),r)};
 for(const w of ['ROSE','MIX','APP','BOT','WALLS','COLOUR','TUI','KAURI','HELL','BLAME','KNOW','LEWIS','VICTORIA','MORRIS','ENGLISH'])assert.ok(has(w,0),w);
 for(const w of ['JAMES','NASA','TEH','ALOT','SKYPE','MUZAK','GOOGLE','JEW','JEWS','CAFFRE','POLACK','FAGGOT','III','ASAP']){if(d.graphs[w.length])assert.ok(!has(w,ALL_RULES),w);}
 for(const w of ['BRO','PWN','DOX','GONNA']){assert.ok(has(w,DEFAULT_RULES),w);assert.ok(!has(w,0),w);}
 for(const w of ['LONDON','INDIA','EUROPE','ALASKA']){assert.ok(!has(w,DEFAULT_RULES),w);assert.ok(has(w,DEFAULT_RULES|CATEGORY.GEO),w);}
 for(const w of ['WANKER','WANKERS','FUCK','CRAP','ARSE']){assert.ok(!has(w,DEFAULT_RULES),w);assert.ok(has(w,DEFAULT_RULES|CATEGORY.VULGAR),w);}
 for(const [a,b,r] of [['BANKER','WANKER',CATEGORY.VULGAR],['PRO','BRO',CATEGORY.SLANG]]){
  const g=d.graphs[a.length],l=makeLookup(g);assert.ok(l.has(a)&&l.has(b),a+' '+b);
  assert.ok(validateMove(g,l,a,b,[],false,0));assert.equal(validateMove(g,l,a,b,[],false,r),'');
 }
 const words=['AAA','BAA','BBA','BBB','AAB','ABB'];
 const g={words,edges:buildGraph(words),categories:[0,CATEGORY.VULGAR,0,0,CATEGORY.GEO,0],familiarity:[0,0,0,0,0,0]};
 assert.equal(friendlyRoute(g,0,3,i=>wordAllowed(g,i,0)),null);
 assert.ok(friendlyRoute(g,0,3,i=>wordAllowed(g,i,ALL_RULES)).length);
 const p={start:'BANKER',target:'WANKER',length:6,reference:1,optimal:1,rules:CATEGORY.VULGAR,dictionary:d.version};
 assert.ok(migratePuzzle(d,p,['BANKER','WANKER']));assert.equal(migratePuzzle(d,{...p,rules:DEFAULT_RULES},['BANKER','WANKER']),null);
 for(const rules of [0,2,4,7])for(let level=0;level<5;level++){
  const p=pickPuzzle(d,level,'auto',[],Math.random,rules);assert.ok(p,'custom puzzle '+rules+' '+level);assert.equal(p.rules,rules);
  const g=d.graphs[p.length],l=makeLookup(g);assert.equal(bfs(g.edges,l.get(p.start),i=>wordAllowed(g,i,rules)).dist[l.get(p.target)],p.optimal);
 }
});

test('supplement fills gaps without overwriting definitions or promoting unreviewed words',()=>{
 const data=JSON.parse(fs.readFileSync('public/data/graph.json')),base=JSON.parse(fs.readFileSync('public/data/definitions.json')),supplement=JSON.parse(fs.readFileSync('public/data/wiktionary-definitions.json'));
 const merged=readDefinitions();
 let count=0;
 for(let length=3;length<=8;length++)for(const [id,list] of Object.entries(supplement[length])){
  assert.equal(base[length][id].length,0);assert.equal(data.graphs[length].defined[id],1);
  assert.equal(data.graphs[length].familiarity[id],4);assert.deepEqual(merged[length][id],list);
  assert.ok(list.every(d=>d.source==='wiktionary'&&d.text&&(!d.slang||data.graphs[length].categories[id]&CATEGORY.SLANG)));
  count++;
 }
 assert.ok(count>7000,count);
 for(const w of ['TOOLBAR','PURSUANT','SANS','NUCLEIC','THINE','WHEREOF','PRETERM','GENOA','GENDERED']){
  const id=data.graphs[w.length].words.indexOf(w);assert.ok(id>=0,w);assert.ok(merged[w.length][id].length,w);
 }
 assert.throws(()=>mergeDefinitions(base,{...supplement,version:'other'}),/updating/);
 const report=JSON.parse(fs.readFileSync('public/data/report.json'));
 assert.ok(report.report.reduce((n,r)=>n+r.defined,0)>61000);
});

test('hint chooses a defined familiar detour only when it fits the scoring budget',()=>{
 // AAA -> BAA -> BBA -> BBB (rare shortcut), or a four-step ordinary route.
 const graph={words:['AAA','BAA','BBA','BBB','AAC','ABC','BBC'],edges:[[1,4],[0,2],[1,3],[2,6],[0,5],[4,6],[5,3]],familiarity:[0,4,4,0,0,0,0],defined:[1,1,1,1,1,1,1],categories:[0,0,0,0,0,0,0]};
 assert.deepEqual(friendlyRoute(graph,0,3),[0,1,2,3]);
 assert.deepEqual(hintRoute(graph,0,3,{level:0,remainingMoves:4}),[0,4,5,6,3]);
 assert.deepEqual(hintRoute(graph,0,3,{level:0,remainingMoves:3}),[0,1,2,3]);
 assert.deepEqual(hintRoute(graph,0,3,{level:0,remainingMoves:0}),[0,1,2,3]);
 graph.familiarity[0]=4; // rare word entered by player must not block a familiar hint
 assert.deepEqual(hintRoute(graph,0,3,{level:0,remainingMoves:4}),[0,4,5,6,3]);
 graph.categories[4]=CATEGORY.SLANG;
 assert.deepEqual(hintRoute(graph,0,3,{rules:0,level:0,remainingMoves:4}),[0,1,2,3]);
 assert.deepEqual(hintRoute(graph,0,3,{rules:DEFAULT_RULES,level:0,remainingMoves:4}),[0,4,5,6,3]);
 graph.categories[4]=CATEGORY.VULGAR;
 assert.deepEqual(hintRoute(graph,0,3,{rules:0,level:0,remainingMoves:4}),[0,1,2,3]);
 assert.deepEqual(hintRoute(graph,0,3,{rules:ALL_RULES,level:0,remainingMoves:4}),[0,1,2,3]);
 graph.categories[4]=0;graph.defined[4]=0;
 assert.deepEqual(hintRoute(graph,0,3,{level:0,remainingMoves:4}),[0,1,2,3]);
 assert.equal(hintRoute(graph,-1,3),null);
 assert.deepEqual(hintRoute(graph,3,3),[3]);
});
test('shortest-route multiplicity detects alternate paths without counting longer routes',()=>{
 const edges=[[1,2],[0,3],[0,3],[1,2,4],[3]];
 const {dist}=bfs(edges,0);assert.deepEqual([...shortestPathMultiplicity(edges,dist,0)],[1,1,1,2,2]);
});
test('all new typical puzzles begin with a defined hint route within difficulty and goal',()=>{
 const data=JSON.parse(fs.readFileSync('public/data/graph.json'));
 const lookups=Object.fromEntries(Object.entries(data.graphs).map(([n,g])=>[n,makeLookup(g)]));
 for(let level=0;level<5;level++){
  const [lo,hi]=TYPICAL_LENGTHS[level];
  for(const p of data.pools[level].filter(p=>p.length>=lo&&p.length<=hi)){
   const g=data.graphs[p.length],l=lookups[p.length],a=l.get(p.start),b=l.get(p.target);
   const route=hintRoute(g,a,b,{level,rules:p.rules,remainingMoves:p.reference+1});
   assert.ok(route,p.id);assert.equal(route[0],a);assert.equal(route.at(-1),b);
   assert.ok(route.length-1<=p.reference+1,p.id);
   assert.ok(route.length-1<=p.optimal+MAX_SHORTCUTS[level],p.id);
   for(let i=0;i<route.length;i++){
    assert.ok(wordAllowed(g,route[i],p.rules),p.id);
    assert.ok(g.defined[route[i]],p.id);
    assert.ok(g.familiarity[route[i]]<=REFERENCE_BANDS[level],p.id);
    if(i)assert.equal(distance(g.words[route[i-1]],g.words[route[i]]),1,p.id);
   }
  }
 }
});
