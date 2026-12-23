import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {availableLevels,availableLengths,pickModePuzzle,trialSummary} from '../src/mode-flow.js';
import {wordAllowed,bfs,makeLookup,rng,DEFAULT_RULES} from '../src/engine.js';
import {trialLeaderboards,individualAttempts} from '../src/stats.js';
import {decodeBackup,encodeBackup} from '../src/backup-data.js';
const data=JSON.parse(fs.readFileSync('public/data/graph.json'));
test('all supported fixed lengths and rule presets produce a reachable puzzle',()=>{
 const random=rng(923123);
 for(let rules=0;rules<8;rules++)for(let level=0;level<5;level++)for(const length of ['auto',...availableLengths(data,level)]){
  const puzzle=pickModePuzzle(data,{style:'fixed',level,length,rules,random});
  assert.ok(puzzle,[rules,level,length].join('/'));assert.equal(puzzle.difficulty,level);assert.equal(puzzle.rules,rules);
  if(length!=='auto')assert.equal(puzzle.length,length);
  const graph=data.graphs[puzzle.length],lookup=makeLookup(graph),a=lookup.get(puzzle.start),b=lookup.get(puzzle.target);
  assert.equal(bfs(graph.edges,a,i=>wordAllowed(graph,i,rules),b).dist[b],puzzle.optimal,puzzle.id);
 }
});
test('explicit three-letter progression stops at highest available difficulty',()=>{
 assert.deepEqual(availableLevels(data,3),[0,1,2,3]);
 const puzzle=pickModePuzzle(data,{style:'progressive',level:4,length:3,random:rng(122),rules:DEFAULT_RULES});
 assert.equal(puzzle.length,3);assert.equal(puzzle.difficulty,3);
 assert.equal(pickModePuzzle(data,{style:'fixed',level:4,length:3}),null);
});
test('mixed mode only picks levels supporting the explicit word length',()=>{
 assert.deepEqual(availableLengths(data,4,'mixed'),[3,4,5,6,7,8]);
 const random=rng(891),levels=new Set();
 for(let i=0;i<100;i++){const p=pickModePuzzle(data,{style:'mixed',length:3,random});assert.equal(p.length,3);assert.ok(p.difficulty<4);levels.add(p.difficulty);}
 assert.equal(levels.size,4);
});
test('interrupted trials retain constituent attempts but cannot rank',()=>{
 const t={trialId:'trial-a',level:0,lengthChoice:3,duration:60,solved:2,totalPoints:11,skips:1,lastSolvedAt:15000,dictionary:data.version,rules:DEFAULT_RULES};
 const finished=trialSummary(t,'2026-12-23'),interrupted=trialSummary({...t,trialId:'trial-b'},'2026-12-23',{interrupted:true});
 const p=data.pools[0][0],attempt={mode:'trial',id:'attempt',puzzle:p,solved:true};
 const rows=[finished,interrupted,attempt];const leaderboard=trialLeaderboards(rows,data.version);
 assert.equal(leaderboard.groups[0].rows.length,1);assert.equal(leaderboard.groups[0].rows[0].id,'trial-trial-a');
 assert.equal(individualAttempts(rows).length,1);
});
test('malformed manual and cloud backups cannot create dangling trial or pass state',()=>{
 const blank={settings:{},records:[],session:null,trial:null,match:null,recent:[],endlessResult:null};
 const puzzle=data.pools[0][0];
 const trial={deadline:1000,started:0,duration:60,level:0};
 const match={puzzle,players:['A','B'],results:[],rounds:[]};
 for(const bad of [{...blank,trial},{...blank,match},{...blank,match:{...match,handover:true},trial}]){
  assert.throws(()=>decodeBackup(JSON.parse(encodeBackup(bad))),/incomplete/);
 }
 assert.doesNotThrow(()=>decodeBackup(JSON.parse(encodeBackup({...blank,match:{...match,handover:true}}))));
});
