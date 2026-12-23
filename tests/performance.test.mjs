import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {GRAPH_PATH} from '../src/generated-dictionary.js';
import {bfs,route,friendlyRoute,hintRoute,makeLookup,permittedWordCount,wordAllowed,DEFAULT_RULES,MAX_SHORTCUTS,CATEGORY,normalizeRules} from '../src/engine.js';
import {mergeDefinitions,mergeDefinitionPack,createDefinitionLoader} from '../src/definitions.js';
const read=p=>JSON.parse(fs.readFileSync('public/data/'+p,'utf8'));
const graph=JSON.parse(fs.readFileSync('public/'+GRAPH_PATH,'utf8'));
test('pack filenames are content addressed and every definition matches the original source-specific fixtures',()=>{
 const original=read('graph.json'),base=read('definitions.json'),supplement=read('wiktionary-definitions.json'),merged=mergeDefinitions(structuredClone(base),structuredClone(supplement));
 assert.deepEqual(graph.graphs,original.graphs);assert.deepEqual(graph.daily,original.daily);assert.deepEqual(graph.pools,original.pools);assert.deepEqual(graph.dailyArchive,original.dailyArchive);
 const hashed=file=>assert.ok(file.includes(createHash('sha256').update(fs.readFileSync('public/data/'+file)).digest('hex').slice(0,16)),file);
 hashed(GRAPH_PATH.split('/').at(-1));
 for(let length=3;length<=8;length++){
  const files=graph.definitionPacks[length];hashed(files.base);hashed(files.supplement);
  const a=read(files.base),b=read(files.supplement);
  assert.deepEqual(a.definitions,base[length]);assert.deepEqual(b.definitions,supplement[length]);
  assert.deepEqual(mergeDefinitionPack(a,b,{version:graph.version,length,count:graph.graphs[length].words.length}),merged[length]);
 }
 for(let rules=0;rules<8;rules++)assert.equal(permittedWordCount(graph,rules),Object.values(graph.graphs).reduce((n,g)=>n+g.words.filter((_,i)=>wordAllowed(g,i,rules)).length,0));
});
test('length loader is lazy, deduplicates concurrent requests, evicts parsed packs, and retries failures',async()=>{
 const calls=[];let fail=false;
 const fetcher=async url=>{calls.push(url.pathname);if(fail)throw Error('offline');return {ok:true,json:async()=>read(url.pathname.split('/').at(-1))};};
 const loader=createDefinitionLoader(graph,'https://example.invalid/',{fetcher,limit:2});
 assert.equal(calls.length,0);
 const [a,b]=await Promise.all([loader.load(3),loader.load(3)]);
 assert.equal(a,b);assert.equal(calls.length,2);
 await loader.load(4);await loader.load(5);
 assert.equal(calls.length,6);
 await loader.load(4);assert.equal(calls.length,6);
 await loader.load(3);assert.equal(calls.length,8);
 fail=true;await assert.rejects(loader.load(8),/offline/);
 fail=false;assert.equal((await loader.load(8)).length,graph.graphs[8].words.length);
 assert.throws(()=>mergeDefinitionPack({version:'wrong'},null,{version:graph.version,length:3,count:0}),/updating/);
});
test('target-limited BFS preserves shortest routes and all predecessor distances',()=>{
 for(let level=0;level<5;level++)for(const p of graph.pools[level].slice(0,20)){
  const g=graph.graphs[p.length],l=makeLookup(g),a=l.get(p.start),b=l.get(p.target);
  assert.equal(makeLookup(g),l);
  const allowed=i=>wordAllowed(g,i,DEFAULT_RULES),full=bfs(g.edges,b,allowed),short=bfs(g.edges,b,allowed,a);
  assert.equal(short.dist[a],full.dist[a]);
  for(let id=0;id<full.dist.length;id++)if(full.dist[id]>=0&&full.dist[id]<full.dist[a])assert.equal(short.dist[id],full.dist[id]);
  const fullPath=[];for(let id=a;id!==-1;id=full.parent[id])fullPath.push(id);
  assert.deepEqual(route(g.edges,b,a,allowed),fullPath.reverse());
  const friendly=friendlyRoute(g,a,b,allowed);
  assert.equal(friendly.length-1,p.optimal);
  const hint=hintRoute(g,a,b,{level,remainingMoves:p.reference+1});assert.ok(hint.length-1>=p.optimal);
  assert.ok(hint.every(allowed));
 }
});
