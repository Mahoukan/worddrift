<script>
 import {LEVELS,rating,timeText} from './engine.js';
 import {STATS_TABS,individualAttempts,summarizeAttempts,dailyStats,endlessStats,trialLeaderboards,passStats,monthCells,monthName,shiftMonth,durationLabel} from './stats.js';
 export let records=[],today,dictionaryVersion,onReview,onArchive,active='overview';
 let month=today.slice(0,7),trialKey='';
 $: attempts=individualAttempts(records);
 $: overall=summarizeAttempts(attempts);
 $: daily=dailyStats(records,today);
 $: endless=endlessStats(records);
 $: trial=trialLeaderboards(records,dictionaryVersion);
 $: pass=passStats(records);
 $: cells=monthCells(month,today,daily.days);
 $: if(!trial.groups.some(g=>g.key===trialKey))trialKey=trial.groups[0]?.key||'';
 $: board=trial.groups.find(g=>g.key===trialKey);
 const modeLabel=m=>({daily:'Daily',practice:'Practice',endless:'Endless',trial:'Time trial',pass:'Pass & play'}[m]||m);
 const matchLabel=m=>({score:'Score match',speed:'Speed race',duel:'Duel'}[m]||m);
 const average=v=>v===null?'—':v.toFixed(1);
</script>

<div class="stats-tabs" role="group" aria-label="Statistics views">
 {#each STATS_TABS as [id,label]}<button class:active={active===id} aria-pressed={active===id} onclick={()=>active=id}>{label}</button>{/each}
</div>
{#if active==='overview'}
 <div class="stat-grid stats-summary"><div><strong>{overall.solved}</strong><span>Solved</span></div><div><strong>{overall.played}</strong><span>Attempts</span></div><div><strong>{overall.rate===null?'—':Math.round(overall.rate*100)+'%'}</strong><span>Solve rate</span></div></div>
 <div class="stats-detail-grid"><div><strong>{durationLabel(overall.seconds)}</strong><span>Recorded playtime</span></div><div><strong>{average(overall.averageMoves)}</strong><span>Average moves (solved)</span></div><div><strong>{overall.hints}</strong><span>Hints used</span></div></div>
 <section class="panel stats-panel"><h2>Ratings</h2>{#if overall.rated}{#each overall.ratings as r}<div class="rating-row"><span>{r.label}</span><div class="rating-track" aria-hidden="true"><div style:width={(r.count/overall.rated*100)+'%'}></div></div><strong>{r.count}</strong></div>{/each}{:else}<p class="muted">Complete a puzzle to see your ratings.</p>{/if}</section>
 <section class="panel stats-panel"><h2>Recent puzzles</h2>{#each attempts.slice(0,20) as r}
  {#if r.history}<button class="list-row full" onclick={()=>onReview(r)}><span>{r.puzzle.start.toLowerCase()} → {r.puzzle.target.toLowerCase()}<small>{modeLabel(r.mode)} · {LEVELS[r.puzzle.difficulty]} · {r.date}</small></span><strong>{r.solved?rating(r.score):'Unsolved'} ›</strong></button>
  {:else}<div class="list-row"><span>{r.puzzle.start.toLowerCase()} → {r.puzzle.target.toLowerCase()}<small>{modeLabel(r.mode)} · {LEVELS[r.puzzle.difficulty]} · {r.date}</small></span><strong>{r.solved?rating(r.score):'Unsolved'}</strong></div>{/if}
 {:else}<p class="muted">Play a puzzle to begin your history.</p>{/each}</section>
 <p class="muted stats-note">Based on individual attempts saved on this device, including practice. Duel rounds are counted separately under Pass &amp; play.</p>
{:else if active==='daily'}
 <div class="stat-grid stats-summary"><div><strong>{daily.streak}</strong><span>Daily streak</span></div><div><strong>{daily.fullStreak}</strong><span>All-five streak</span></div><div><strong>{daily.longest}</strong><span>Longest streak</span></div></div>
 <section class="panel stats-panel"><h2>Completion calendar</h2>
  <div class="calendar-toolbar"><button class="secondary" aria-label="Previous month" disabled={month<='2026-01'} onclick={()=>month=shiftMonth(month,-1)}>‹</button><strong>{monthName(month)}</strong><button class="secondary" aria-label="Next month" disabled={month>=today.slice(0,7)} onclick={()=>month=shiftMonth(month,1)}>›</button></div>
  <div class="calendar-grid">
   {#each ['M','T','W','T','F','S','S'] as label}<div class="calendar-weekday">{label}</div>{/each}
   {#each cells as cell}{#if cell}<button class="calendar-day" class:today={cell.date===today} aria-current={cell.date===today?'date':undefined} data-count={cell.solved} disabled={!cell.available} aria-label={cell.date+', '+cell.solved+' of 5 solved, '+cell.attempted+' attempted'} onclick={()=>onArchive(cell.date)}><span>{cell.day}</span><small>{cell.attempted?cell.solved+'/5':'·'}</small></button>{:else}<div></div>{/if}{/each}
  </div><p class="muted stats-note">Official completions only. Select a date to open its puzzles.</p>
 </section>
 <section class="panel stats-panel"><h2>By difficulty</h2>{#each daily.levels as row}<div class="list-row"><span>{row.label}<small>{row.solved} solved · {row.attempted} attempted</small></span><strong>{row.streak} day streak</strong></div>{/each}</section>
{:else if active==='endless'}
 <div class="stat-grid stats-summary"><div><strong>{endless.solved}</strong><span>Solved</span></div><div><strong>{endless.points}</strong><span>Total points</span></div><div><strong>{endless.skips}</strong><span>Skipped</span></div></div>
 <section class="panel stats-panel"><h2>Personal records</h2><div class="list-row"><span>Most solved in one run</span><strong>{endless.bestRunSolved??'—'}</strong></div><div class="list-row"><span>Highest points in one run</span><strong>{endless.bestRunPoints??'—'}</strong></div><div class="list-row"><span>Average points per puzzle</span><strong>{average(endless.averagePoints)}</strong></div><div class="list-row"><span>Recorded playtime</span><strong>{durationLabel(endless.seconds)}</strong></div><p class="muted stats-note">Skipped and unsolved puzzles earn zero points. Run records use available complete session totals.</p></section>
{:else if active==='trial'}
 <section class="panel stats-panel"><h2>Local leaderboard</h2>
 {#if trial.groups.length}<label class="field">Puzzle settings <select aria-label="Puzzle settings" bind:value={trialKey}>{#each trial.groups as group}<option value={group.key}>{group.label}</option>{/each}</select></label>
 {#if board}<div class="stat-grid stats-summary"><div><strong>{board.rows[0].solved}</strong><span>Best solved</span></div><div><strong>{board.rows[0].totalPoints}</strong><span>Points</span></div><div><strong>{board.attempts}</strong><span>Trials played</span></div></div>
 {#each board.rows as row,i}<div class="list-row"><span>#{i+1} · {row.date}<small>{row.skips} skipped{row.solved&&Number.isFinite(row.lastSolvedAt)?' · '+timeText(row.lastSolvedAt/1000)+' last solve':''}</small></span><strong>{row.solved} solved · {row.totalPoints} pts</strong></div>{/each}{/if}
 {:else}<p class="muted">Complete a time trial to set your first personal record.</p>{/if}
 {#if trial.unavailable}<p class="muted stats-note">{trial.unavailable} older trial{trial.unavailable===1?'':'s'} could not be ranked with the available scoring data.</p>{/if}
 <p class="muted stats-note">Only identical settings and dictionary versions are ranked together.</p></section>
{:else if active==='pass'}
 <div class="stat-grid stats-summary"><div><strong>{pass.matches}</strong><span>Completed matches</span></div><div><strong>{pass.players.length}</strong><span>Local players</span></div></div>
 <section class="panel stats-panel"><h2>Player records</h2>{#each pass.players as player}<div class="list-row"><span>{player.name}<small>{player.matches} matches · {player.roundWins} round wins</small></span><strong>{player.wins}W · {player.draws}D · {player.losses}L</strong></div>{:else}<p class="muted">Complete a Pass &amp; play match to see local player records.</p>{/each}</section>
 {#if pass.pairs.length}<section class="panel stats-panel"><h2>Head-to-head</h2>{#each pass.pairs as pair}<div class="head-to-head"><small>{matchLabel(pair.style)} · {pair.matches} matches</small><div><span>{pair.names[0]}</span><strong>{pair.wins[0]} : {pair.wins[1]}</strong><span>{pair.names[1]}</span></div>{#if pair.draws}<small>{pair.draws} drawn</small>{/if}</div>{/each}</section>{/if}
 <p class="muted stats-note">Records use local player names. Identical names are grouped; unfinished matches do not count.</p>
{/if}
