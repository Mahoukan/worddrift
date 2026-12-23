import {test} from 'node:test';
import assert from 'node:assert/strict';
import {individualAttempts,summarizeAttempts,dailyStats,monthCells,shiftMonth,endlessStats,trialLeaderboards,passStats,retainRecords} from '../src/stats.js';
const p={start:'PEAR',target:'BOAT',difficulty:0,length:4,reference:3,optimal:3,dictionary:'dictionary-8'};
const attempt=(id,extra={})=>({id,puzzle:p,mode:'daily',date:'2026-12-22',official:true,countsForStreak:true,solved:true,score:-2,moves:3,hints:0,seconds:12,history:['PEAR','BEAR','BOAR','BOAT'],...extra});
test('overview does not double-count summaries, copies or nested attempts',()=>{
 const rows=individualAttempts([attempt('1'),attempt('1'),attempt('2',{solved:false,hints:1,score:3,reason:'skipped',seconds:8}),{mode:'trial-summary',solved:10},{mode:'match-summary',rounds:[{results:[attempt('3')]}]}]);
 const s=summarizeAttempts(rows);assert.equal(s.played,2);assert.equal(s.solved,1);assert.equal(s.seconds,20);assert.equal(s.rate,.5);assert.equal(s.averageMoves,3);assert.equal(s.hints,1);assert.equal(s.ratings.find(r=>r.label==='Flawless').count,1);
});
test('daily calendar and streaks count distinct official results; practice and late results do not boost streak',()=>{
 const rows=[attempt('a'),attempt('b',{date:'2026-12-23'}),attempt('c',{date:'2026-12-20'}),attempt('d',{date:'2026-12-21',official:false}),attempt('e',{date:'2026-12-21',countsForStreak:false}),attempt('f',{date:'2026-12-23',puzzle:{...p,difficulty:1},solved:false}),attempt('g',{date:'2026-12-23'})];
 const s=dailyStats(rows,'2026-12-23');assert.equal(s.streak,2);assert.equal(s.longest,2);assert.equal(s.fullStreak,0);assert.deepEqual(s.days['2026-12-23'],{solved:1,attempted:2});assert.equal(s.levels[0].solved,4);
 const cells=monthCells('2026-12','2026-12-23',s.days);assert.equal(cells.length%7,0);assert.equal(cells.find(c=>c?.day===23).solved,1);assert.equal(cells.find(c=>c?.day===24).available,false);assert.equal(shiftMonth('2026-12',1),'2027-01');
});
test('Endless personal records use complete saved series and zero-point skips',()=>{
 const s=endlessStats([attempt('1',{mode:'endless',series:{solved:2,points:12}}),attempt('2',{mode:'endless',solved:false,reason:'skipped',series:{solved:2,points:12}}),attempt('3',{mode:'endless',series:{solved:99,points:999,partial:true}})]);
 assert.equal(s.solved,2);assert.equal(s.skips,1);assert.equal(s.points,12);assert.equal(s.averagePoints,4);assert.equal(s.bestRunSolved,2);assert.equal(s.bestRunPoints,12);
});
test('time trial leaderboards separate exact versions and rank by agreed tie-breaks',()=>{
 const trial=(id,extra={})=>({id,mode:'trial-summary',date:'2026-12-23',level:0,duration:60,lengthChoice:'auto',dictionary:'dictionary-8',solved:3,totalPoints:10,skips:1,lastSolvedAt:40000,...extra});
 const s=trialLeaderboards([trial('a'),trial('b',{totalPoints:12}),trial('c',{dictionary:'dictionary-7'}),trial('d',{dictionary:'dictionary-6'}),trial('e',{totalPoints:null}),trial('f',{interrupted:true})],'dictionary-8');
 assert.equal(s.groups.length,3);assert.equal(s.groups[0].dictionary,'dictionary-8');assert.deepEqual(s.groups[0].rows.map(r=>r.id),['b','a']);assert.equal(s.unavailable,1);
});
test('match summaries aggregate local names and reversed seat order without counting individual attempts',()=>{
 const m=(id,players,winner,style='score')=>({id,players,winner,style,mode:'match-summary',rounds:[{winner}]});
 const s=passStats([m('a',['Alex','Sam'],0),m('b',['sam','ALEX'],0),m('c',['Alex','Sam'],null),m('d',['Alex','Sam'],0,'duel'),attempt('f',{mode:'pass'})]);
 assert.equal(s.matches,4);assert.equal(s.players.length,2);assert.equal(s.pairs.length,2);
 const p=s.pairs.find(x=>x.style==='score');assert.deepEqual(p.wins,[1,1]);assert.equal(p.draws,1);assert.equal(s.players.find(x=>x.name==='Alex').wins,2);
 const same=passStats([m('x',['Player','Player'],1)]);assert.equal(same.players.length,2);
});
test('old route compaction retains daily metadata and match results without mutating input',()=>{
 const old=attempt('old');const summary={id:'match',mode:'match-summary',players:['A','B'],rounds:[{history:['PEAR','BEAR'],winner:0,results:[attempt('nested')]}]};
 const rows=retainRecords([attempt('new'),old,summary],1);
 assert.equal(rows.length,3);assert.ok(rows[0].history);assert.equal(rows[1].history,undefined);assert.equal(rows[1].official,true);assert.ok(old.history);assert.equal(rows[2].rounds[0].results[0].score,-2);assert.equal(rows[2].rounds[0].history,undefined);
 assert.equal(dailyStats(rows,'2026-12-22').streak,1);
});
