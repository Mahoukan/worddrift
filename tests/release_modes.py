"""Release acceptance tests using real production dictionary and browser UI.

The independent BFS below finds a legal route from the selected puzzle; all
transformations are submitted through actual keyboard/button controls.
Each test uses a disposable isolated browser profile and virtual clock.
"""
from playwright.sync_api import sync_playwright, expect
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from datetime import datetime, timezone, timedelta
from collections import deque
import os, shutil, re, json

class QuietHandler(SimpleHTTPRequestHandler):
 def log_message(self, format, *args): pass
root=Path(__file__).resolve().parents[1]
data=json.loads(next((root/'dist'/'data').glob('graph.*.json')).read_text())
graphs=data['graphs']
lookups={n:{w:i for i,w in enumerate(g['words'])} for n,g in graphs.items()}
server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=root/'dist'))
Thread(target=server.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{server.server_port}/'
chrome=os.environ.get('CHROME_BIN') or shutil.which('google-chrome') or shutil.which('chromium')
START=datetime(2026,12,23,0,0,tzinfo=timezone.utc)

def saved(page):
 return page.evaluate("""()=>{
  const base=JSON.parse(localStorage.getItem('worddrift-preview-v1')||'null');
  const j=JSON.parse(localStorage.getItem('worddrift-preview-v1-journal-v2')||'null');
  if(!base)return {};
  return j&&base._wdStorage?.historyId===j.historyId&&j.revision>=base._wdStorage.revision?{...j.header,records:base.records}:base;
 }""")
def no_overflow(page,label):
 size=page.evaluate("({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth})")
 assert size['s']<=size['w']+1,(label,size)
def heading(page,name):
 expect(page.get_by_role('heading',name=name,exact=True)).to_be_visible(timeout=12000)
def click(page,name,exact=True):
 page.get_by_role('button',name=name,exact=exact).click()
def home(page):
 click(page,'Worddrift home');heading(page,'Daily puzzles')
def confirm(page):
 page.get_by_role('dialog',name='Are you sure?').get_by_role('button',name='Confirm').click()
def resume(page):
 page.reload(wait_until='domcontentloaded');heading(page,'Daily puzzles');click(page,'Continue playing',False)
def start_mode(page,name,length='3',level='0',style=None,rounds='1'):
 home(page);click(page,name,False)
 if name=='Endless' and style is not None:page.get_by_label('Play style').select_option(style)
 if name!='Endless' or style!='mixed':page.get_by_label('Difficulty',exact=True).select_option(level)
 page.get_by_label('Word length',exact=True).select_option(length)
 if name=='Time trial':page.get_by_label('Duration').select_option('60')
 if name=='Pass & play':
  page.get_by_label('Match type').select_option(style)
  page.get_by_label('Rounds').select_option(rounds)
  page.get_by_label('First player').fill('Alex')
  page.get_by_label('Second player').fill('Bob')
 click(page,'Start playing',False)
def route(session):
 p=session['puzzle'];g=graphs[str(p['length'])];lookup=lookups[str(p['length'])]
 start=lookup[session['history'][-1]];target=lookup[p['target']];rules=p.get('rules',1)
 used={lookup[w] for w in session['history'][:-1]} if session.get('duel') else set()
 prev={start:None};q=deque([start])
 while q and target not in prev:
  a=q.popleft()
  for b in g['edges'][a]:
   if b in prev or b in used or g['categories'][b]&~rules:continue
   prev[b]=a;q.append(b)
 assert target in prev,(p,session)
 out=[];a=target
 while a is not None:out.append(g['words'][a]);a=prev[a]
 return out[::-1]
def enter(page,a,b):
 assert len(a)==len(b)
 pos=[i for i in range(len(a)) if a[i]!=b[i]]
 assert len(pos)==1,(a,b)
 page.locator('.letter').first.focus();page.keyboard.press('Escape')
 page.locator('.letter').nth(pos[0]).click();page.keyboard.type(b[pos[0]].lower())
 expect(page.locator('.word-editor')).to_have_text(b.lower())
 click(page,'Submit word')
def solve(page):
 session=saved(page)['session'];path=route(session)
 for i,(a,b) in enumerate(zip(path,path[1:])):
  enter(page,a,b)
  if i+1<len(path)-1:expect(page.locator('.word-editor')).to_have_text(b.lower())
 return len(path)-1
def points(record):
 return max(1,min(7,4-record['score'])) if record['solved'] else 0
def new_page(browser,*,offline_ready=False,viewport={'width':390,'height':844}):
 ctx=browser.new_context(viewport=viewport,is_mobile=True,has_touch=True,timezone_id='Pacific/Auckland',service_workers='allow' if offline_ready else 'block',accept_downloads=True)
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.clock.install(time=START)
 page.goto(URL,wait_until='domcontentloaded');heading(page,'Daily puzzles')
 return ctx,page,errors

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
 # Daily attempt, hint/undo cost, true route score, review origin, replay,
 # archive practice and midnight rollover, plus real export/import.
 ctx,page,errors=new_page(browser)
 click(page,'Choose difficulty');page.locator('.daily-list .daily-row').first.click()
 initial=saved(page)['session'];assert initial['official']
 path=route(initial);click(page,'Hint');enter(page,path[0],path[1]);click(page,'Undo')
 expect(page.locator('.word-editor')).to_have_text(path[0].lower())
 assert saved(page)['session']['moves']==1 and saved(page)['session']['hints']==1
 resume(page);expect(page.locator('.word-editor')).to_have_text(path[0].lower())
 steps=solve(page);expect(page.locator('.result-page h1')).to_be_visible()
 r=saved(page)['records'][0]
 assert r['solved'] and r['official'] and r['countsForStreak'] and r['moves']==steps+1 and r['hints']==1
 assert r['score']==steps+2-(r['puzzle']['reference']+2)
 assert page.locator('.stat-grid').get_by_text('Points',exact=True).count()==0
 click(page,'Review route');heading(page,'Puzzle review')
 assert page.locator('.review-grid .panel').last.locator('li').count()==steps+1
 page.locator('button.back').click();expect(page.locator('.result-page h1')).to_be_visible()
 click(page,'Statistics');heading(page,'Your stats')
 page.locator('.stats-panel button.list-row').first.click();heading(page,'Puzzle review')
 page.locator('button.back').click();heading(page,'Your stats')
 home(page);expect(page.locator('.daily-progress')).to_contain_text('1 of 5 solved')
 click(page,'Choose difficulty');expect(page.locator('.daily-list .daily-row').first).to_contain_text('Solved')
 page.locator('.daily-list .daily-row').first.click()
 expect(page.locator('.mode-badge')).to_contain_text('Practice')
 click(page,'Give up');confirm(page);heading(page,'Unsolved')
 rows=saved(page)['records'];assert len(rows)==2 and sum(bool(x['official']) for x in rows)==1
 home(page);click(page,'Puzzle archive')
 page.get_by_label('Puzzle date').fill('2026-12-22')
 page.locator('.daily-list .daily-row').nth(1).click()
 assert not saved(page)['session']['official'];click(page,'Give up');confirm(page)
 home(page);page.clock.fast_forward(24*60*60*1000)
 expect(page.locator('.daily-progress')).to_contain_text('0 of 5 solved')
 click(page,'Choose difficulty');expect(page.locator('.daily-list .daily-row').first).to_contain_text('Play')
 click(page,'Settings');before=saved(page)['records']
 file_input=page.locator('input[type=file][accept=".json,application/json"]')
 file_input.set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{"version":1,"settings":{},"records":[null]}'})
 expect(page.get_by_text('This is not a valid Worddrift backup.',exact=True)).to_be_visible()
 assert saved(page)['records']==before
 with page.expect_download() as dl:click(page,'Export backup')
 exported=Path(dl.value.path()).read_bytes()
 assert json.loads(exported)['records']==before
 click(page,'Reset progress');confirm(page);assert saved(page)['records']==[]
 file_input.set_input_files({'name':'valid.json','mimeType':'application/json','buffer':exported});confirm(page)
 expect(page.get_by_text('Backup restored.',exact=True)).to_be_visible(timeout=12000)
 assert saved(page)['records']==before
 assert not errors,errors;ctx.close()
 print('PASS: daily solve, scoring/undo/hints, replay, archive, rollover, review navigation and validated manual backup round trip.',flush=True)

 # Endless progression with an explicit 3-letter length, series totals,
 # offline solving, reload of a completed session, skips and mixed difficulty.
 ctx,page,errors=new_page(browser,offline_ready=True)
 page.wait_for_function("navigator.serviceWorker.controller !== null",timeout=45000)
 click(page,'Settings')
 expect(page.get_by_text('Full dictionary available offline.',exact=True)).to_be_visible(timeout=20000)
 home(page)
 ctx.set_offline(True);page.reload(wait_until='domcontentloaded');heading(page,'Daily puzzles')
 start_mode(page,'Endless',length='3',level='3',style='progressive')
 expect(page.locator('.word-editor .letter')).to_have_count(3)
 expect(page.locator('.definition .part')).to_be_visible(timeout=10000)
 solve(page);expect(page.locator('.result-page h1')).to_be_visible()
 r=saved(page)['endlessResult'];assert r['series']['played']==1 and r['series']['points']==points(r)
 first_points=points(r);run=r['runId']
 resume(page);expect(page.locator('.series-summary')).to_contain_text(str(first_points)+' points')
 click(page,'Next puzzle',False)
 p=saved(page)['session'];assert p['puzzle']['difficulty']==3 and p['puzzle']['length']==3 and p['runId']==run and p['round']==2
 click(page,'Skip puzzle');confirm(page)
 p=saved(page)['session'];assert p['series']['skips']==1 and p['series']['played']==2 and p['series']['points']==first_points and p['puzzle']['length']==3
 solve(page);expect(page.locator('.result-page h1')).to_be_visible()
 r=saved(page)['endlessResult'];assert r['series']['played']==3 and r['series']['solved']==2 and r['series']['points']==first_points+points(r)
 click(page,'End session');heading(page,'Daily puzzles')
 start_mode(page,'Endless',length='3',style='mixed')
 for _ in range(3):
  p=saved(page)['session'];assert p['puzzle']['length']==3 and p['puzzle']['difficulty']<4
  click(page,'Skip puzzle');confirm(page)
 click(page,'Give up');confirm(page);click(page,'End session')
 assert not errors,errors;ctx.close()
 print('PASS: real offline Endless puzzles, progressive length cap, cumulative points and skips, resume, mixed word length.',flush=True)

 # Time trial: actual solve, disabled hints, skip cost, continuous timer,
 # reload past deadline and abandoned attempt excluded from leaderboard.
 ctx,page,errors=new_page(browser)
 start_mode(page,'Time trial');expect(page.get_by_role('button',name='Hint',exact=True)).to_be_disabled()
 solve(page);expect(page.locator('.game-meta')).to_contain_text('1 solved')
 s=saved(page);p0=points(s['records'][0]);assert s['trial']['totalPoints']==p0
 deadline=s['trial']['deadline'];click(page,'Skip (5s)')
 expect(page.locator('.feedback')).to_contain_text('Skipped')
 s=saved(page);assert s['trial']['deadline']==deadline-5000 and s['trial']['skips']==1 and s['trial']['totalPoints']==p0
 resume(page);expect(page.locator('.game-meta')).to_contain_text('1 solved')
 assert saved(page)['trial']['deadline']==deadline-5000
 # Set system time beyond deadline without running timers, then reload.
 page.clock.set_system_time(datetime.fromtimestamp((deadline+1000)/1000,tz=timezone.utc))
 page.reload(wait_until='domcontentloaded');heading(page,"Time's up.")
 s=saved(page);summary=s['records'][0]
 assert s['trial'] is None and s['session'] is None and summary['mode']=='trial-summary' and summary['solved']==1 and summary['totalPoints']==p0 and summary['skips']==1
 click(page,'Local leaderboard');heading(page,'Your stats')
 expect(page.get_by_text('Trials played',exact=True)).to_be_visible()
 start_mode(page,'Time trial');solve(page);expect(page.locator('.game-meta')).to_contain_text('1 solved')
 start_mode(page,'Endless',style='fixed');confirm(page)
 assert any(r['mode']=='trial-summary' and r.get('interrupted') for r in saved(page)['records'])
 click(page,'Statistics');click(page,'Time trial')
 assert page.locator('.stats-summary>div').last.locator('strong').inner_text()=='1'
 assert not errors,errors;ctx.close()
 print('PASS: Time Trial solve, skip penalty, continuous deadline across reload, expiry, and interrupted leaderboard exclusion.',flush=True)

 # Pass & play: three rounds of score match, rotating starting order and
 # private handover, speed race, duel, and abandoned match data retention.
 ctx,page,errors=new_page(browser)
 start_mode(page,'Pass & play',style='score',rounds='3')
 for round_no in range(1,4):
  expected_player=(round_no-1)%2
  s=saved(page)['session'];assert s['player']==expected_player and s['round']==round_no
  puzzle=s['puzzle'];solve(page);heading(page,'Pass the device.')
  s=saved(page);assert len(s['match']['results'])==1 and s['match']['handover']
  # The first player's route is not in public stats until both turns end.
  assert not any(r.get('sessionId')==s['match']['results'][0]['sessionId'] for r in s['records'])
  if round_no==1:
   resume(page);heading(page,'Pass the device.')
  click(page,"I'm ready",False)
  s=saved(page)['session'];assert s['player']==1-expected_player and s['puzzle']['id']==puzzle['id']
  assert s['history']==[puzzle['start']] and s['moves']==0
  click(page,'Give up');confirm(page)
  if round_no<3:
   heading(page,('Alex' if expected_player==0 else 'Bob')+' wins')
   if round_no==1:
    resume(page);heading(page,'Alex wins')
   click(page,'Next round',False);heading(page,'Pass the device.');click(page,"I'm ready",False)
 heading(page,'Alex wins')
 s=saved(page);summary=s['records'][0]
 assert summary['mode']=='match-summary' and summary['winner']==0 and len(summary['rounds'])==3
 assert summary['totals'][0]['solved']==2 and summary['totals'][1]['solved']==1
 assert s['match'] is None and len([r for r in s['records'] if r['mode']=='pass'])==6
 # Verify the narrow result, portrait and landscape with actual player data.
 page.set_viewport_size({'width':320,'height':720});no_overflow(page,'score match results 320')
 page.set_viewport_size({'width':844,'height':390});no_overflow(page,'score match results landscape')
 page.set_viewport_size({'width':1280,'height':800});no_overflow(page,'score match desktop')
 start_mode(page,'Pass & play',style='speed')
 expect(page.get_by_role('button',name='Hint',exact=True)).to_be_disabled()
 solve(page);heading(page,'Pass the device.');click(page,"I'm ready",False)
 page.clock.fast_forward(10000);solve(page);heading(page,'Alex wins')
 summary=saved(page)['records'][0]
 assert summary['style']=='speed' and summary['totals'][0]['seconds']<summary['totals'][1]['seconds']
 start_mode(page,'Pass & play',style='duel')
 expect(page.get_by_role('button',name='Undo',exact=True)).to_be_disabled();expect(page.get_by_role('button',name='Hint',exact=True)).to_be_disabled()
 s=saved(page)['session'];path=route(s);enter(page,path[0],path[1])
 assert saved(page)['session']['turn']==1
 enter(page,path[1],path[0]);expect(page.locator('.feedback')).to_contain_text('already been used')
 assert saved(page)['session']['moves']==1
 resume(page);expect(page.locator('.turn-label')).to_contain_text('Bob')
 rest=solve(page);winner=0 if (rest+1)%2 else 1
 heading(page,('Alex' if winner==0 else 'Bob')+' wins')
 summary=saved(page)['records'][0];assert summary['style']=='duel' and summary['winner']==winner and summary['rounds'][0]['history'][-1]==s['puzzle']['target']
 # Abandon after one player has completed: preserve that attempt but never
 # add a match-summary for an unfinished match.
 start_mode(page,'Pass & play',style='score')
 solve(page);heading(page,'Pass the device.')
 first=saved(page)['match']['results'][0]
 start_mode(page,'Endless',style='fixed');confirm(page)
 rows=saved(page)['records'];assert any(r['id']==first['id'] for r in rows)
 assert len([r for r in rows if r['mode']=='match-summary'])==3
 click(page,'Statistics');click(page,'Pass & play')
 expect(page.get_by_text('Completed matches',exact=True)).to_be_visible()
 assert page.locator('.stats-summary>div').first.locator('strong').inner_text()=='3'
 assert not errors,errors;ctx.close()
 print('PASS: multi-round score match, handover and round reload, speed race, duel repeat rejection and turn recovery, abandoned match result retention.',flush=True)
 browser.close()
server.shutdown()
