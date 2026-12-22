import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {buildGraph,bfs,route,distance,validateMove,makeLookup,rating,score,dailyPuzzle,getDailyStreak} from '../src/engine.js';
test('one-letter neighbors are symmetric, BFS returns the shortest route',()=>{const words=['PEAR','BEAR','BOAR','BOAT','BOLT','CATS'];const edges=buildGraph(words);assert.deepEqual(edges[0],[1]);assert.deepEqual(route(edges,0,3),[0,1,2,3]);assert.equal(bfs(edges,0).dist[5],-1);for(let a=0;a<edges.length;a++)for(const b of edges[a]){assert.equal(distance(words[a],words[b]),1);assert.ok(edges[b].includes(a));}});
test('ordinary repeats allowed, duel repeats rejected and invalid words rejected',()=>{const g={words:['PEAR','BEAR']},l=makeLookup(g);assert.equal(validateMove(g,l,'BEAR','PEAR',['PEAR']), '');assert.ok(validateMove(g,l,'BEAR','PEAR',['PEAR'],true));assert.ok(validateMove(g,l,'PEAR','BOAT'));assert.ok(validateMove(g,l,'PEAR','XE AR'));});
test('rating boundaries and score',()=>{assert.equal(score(3,0,{reference:3}),-2);assert.equal(score(3,1,{reference:3}),-1);assert.equal(rating(-3),'Pathbreaker');assert.equal(rating(-2),'Flawless');assert.equal(rating(0),'On Target');assert.equal(rating(3),'Scenic Route');});
test('daily streak only counts eligible official play',()=>{let rows=[{mode:'daily',official:true,solved:true,countsForStreak:true,date:'2026-12-22',puzzle:{difficulty:0}},{mode:'daily',official:true,solved:true,countsForStreak:false,date:'2026-12-21',puzzle:{difficulty:0}}];assert.equal(getDailyStreak(rows,'2026-12-22'),1);assert.equal(getDailyStreak(rows,'2026-12-22',null,true),0);});
test('generated every candidate is solvable and recorded optimum is correct',()=>{const data=JSON.parse(fs.readFileSync('public/data/graph.json'));for(const pool of data.pools)for(const p of pool){let g=data.graphs[p.length];let l=makeLookup(g);assert.ok(l.has(p.start)&&l.has(p.target));assert.equal(bfs(g.edges,l.get(p.start)).dist[l.get(p.target)],p.optimal);assert.ok(p.reference>=p.optimal);}assert.equal(dailyPuzzle(data,'2026-12-22',0).id,'v1-tutorial');for(const day of Object.keys(data.daily))for(let i=0;i<5;i++)assert.ok(dailyPuzzle(data,day,i));});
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
