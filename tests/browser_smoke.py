from playwright.sync_api import sync_playwright, expect
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os, shutil, re, json

class QuietHandler(SimpleHTTPRequestHandler):
 def log_message(self, format, *args): pass

# Serve the actual production build on a loopback origin with no external dependencies.
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=root/'dist'))
Thread(target=server.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{server.server_port}/'
chrome=os.environ.get('CHROME_BIN') or shutil.which('google-chrome') or shutil.which('chromium')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
 # Stub only optional feedback hardware. The game and state use their real implementations.
 ctx.add_init_script("window.__vibrations=[]; Object.defineProperty(navigator,'vibrate',{value:p=>{window.__vibrations.push(p);return true;}, configurable:true});")
 page=ctx.new_page()
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(URL,wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 # Install link: mock browser install events, not the game's handler.
 install_button=page.get_by_role('button',name='Install app',exact=True)
 expect(install_button).to_be_visible()
 assert not page.get_by_text('Available offline',exact=True).count()
 assert not page.get_by_text('Preview',exact=True).count()
 page.evaluate("""()=>{window.__installCalls=0;const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.__installCalls++;return {outcome:'dismissed'}};window.dispatchEvent(e)}""")
 install_button.click()
 expect(install_button).to_be_enabled()
 assert page.evaluate('window.__installCalls')==1
 expect(page.get_by_role('dialog',name='Install Worddrift')).not_to_be_visible()
 page.evaluate("""()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{throw Error('Unavailable')};window.dispatchEvent(e)}""")
 install_button.click()
 install_dialog=page.get_by_role('dialog',name='Install Worddrift')
 expect(install_dialog).to_be_visible()
 expect(install_dialog.get_by_text('iPhone & iPad',exact=True)).to_be_visible()
 install_dialog.get_by_role('button',name='Done').click()
 expect(install_dialog).not_to_be_visible()
 page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
 expect(install_button).not_to_be_visible()
 def no_overflow(label):
  sizes=page.evaluate("({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})")
  assert sizes['scroll']<=sizes['w']+1,(label,sizes)
 def settings():
  page.get_by_role('button',name='Settings',exact=True).click()
  expect(page.get_by_role('heading',name='Settings',exact=True)).to_be_focused()
 settings()
 expect(page.get_by_label('Sound effects')).not_to_be_checked()
 expect(page.get_by_label('Vibration')).not_to_be_checked()
 page.get_by_label('Text size').select_option('extra-large')
 page.get_by_label('High contrast').check()
 page.get_by_label('Reduce motion').check()
 page.get_by_label('Vibration').check()
 page.get_by_label('Sound effects').check()
 assert page.evaluate("getComputedStyle(document.documentElement).fontSize")=='24px'
 assert page.evaluate("document.documentElement.dataset.contrast")=='high'
 assert page.evaluate("window.__vibrations.length")>=1
 no_overflow('settings 390 XL')
 
 page.get_by_role('button',name='How to play').click()
 page.get_by_role('button',name='Try the tutorial').click()
 expect(page.get_by_role('button',name='Letter 1: P')).to_be_focused()
 assert page.locator('.word-editor button[tabindex="0"]').count()==1
 page.keyboard.press('ArrowRight')
 expect(page.get_by_role('button',name='Letter 2: E')).to_be_focused()
 page.keyboard.press('Home')
 page.keyboard.type('B')
 expect(page.locator('.word-editor')).to_have_text('bear')
 expect(page.get_by_role('button',name='Letter 2: E')).to_be_focused()
 # Enter on another control must activate that control instead of committing the draft.
 page.get_by_role('button',name='Hint',exact=True).focus()
 page.keyboard.press('Enter')
 expect(page.locator('.feedback')).to_contain_text('Try ')
 expect(page.locator('.game-meta')).to_contain_text('0 moves + 1 hint')
 assert page.evaluate("window.__vibrations.length")>=2
 page.locator('.letter').nth(0).focus()
 page.keyboard.press('Enter')
 expect(page.locator('.game-meta')).to_contain_text('1 move')
 expect(page.locator('.sr-only[role=status]')).to_have_text('Accepted bear. 1 move.')
 # Letter editor reset and backspace work without committing.
 page.keyboard.type('z')
 page.keyboard.press('Escape')
 expect(page.locator('.word-editor')).to_have_text('bear')
 page.keyboard.type('x')
 page.keyboard.press('Enter')
 expect(page.locator('.feedback')).not_to_contain_text('Select a letter')
 expect(page.locator('.game-meta')).to_contain_text('1 move')
 # Modal keyboard containment and Escape; no move submitted.
 page.get_by_role('button',name='Give up',exact=True).focus()
 page.keyboard.press('Enter')
 dialog=page.get_by_role('dialog',name='Are you sure?')
 expect(dialog).to_be_visible()
 expect(dialog.get_by_role('button',name='Cancel')).to_be_focused()
 page.keyboard.press('Tab')
 expect(dialog.get_by_role('button',name='Confirm')).to_be_focused()
 page.keyboard.press('Escape')
 expect(dialog).not_to_be_visible()
 expect(page.get_by_role('button',name='Give up',exact=True)).to_be_focused()
 expect(page.locator('.game-meta')).to_contain_text('1 move')
 page.get_by_role('button',name='Report word',exact=True).click()
 expect(page.get_by_role('dialog',name='Report word')).to_be_visible()
 page.keyboard.press('Escape')
 expect(page.get_by_role('dialog',name='Report word')).not_to_be_visible()
 # Resume, on-screen keyboard + Enter physical editing.
 page.locator('.letter').nth(0).click()
 page.keyboard.press('Escape')
 page.keyboard.press('ArrowRight')
 page.get_by_role('group',name='On-screen keyboard').get_by_role('button',name='O',exact=True).click()
 expect(page.locator('.word-editor')).to_have_text('boar')
 page.get_by_role('button',name='Submit word').click()
 page.keyboard.press('End')
 page.keyboard.type('t')
 page.keyboard.press('Enter')
 expect(page.get_by_role('heading',name='Sharp')).to_be_visible() # 3 moves + 1 hint; tutorial reference goal 5
 no_overflow('result 390 XL')
 # Official daily attempts warn before conceding or switching puzzles.
 page.get_by_role('button',name='Worddrift home').click()
 page.get_by_role('button',name='Choose difficulty').click()
 page.locator('.daily-list .daily-row').first.click()
 expect(page.locator('.word-editor')).to_be_visible()
 page.get_by_role('button',name='Give up',exact=True).click()
 dialog=page.get_by_role('dialog',name='Are you sure?')
 expect(dialog).to_contain_text('only official attempt')
 expect(dialog).to_contain_text('will not count towards your streak')
 expect(dialog).to_contain_text('replay it as practice')
 dialog.get_by_role('button',name='Cancel').click()
 expect(page.locator('.word-editor')).to_be_visible()
 page.get_by_role('button',name='Worddrift home').click()
 page.get_by_role('button',name='Choose difficulty').click()
 page.locator('.daily-list .daily-row').nth(1).click()
 expect(dialog).to_contain_text('only official attempt')
 dialog.get_by_role('button',name='Cancel').click()
 page.get_by_role('button',name='Worddrift home').click()
 page.get_by_role('button',name='Continue playing').click()
 page.get_by_role('button',name='Give up',exact=True).click()
 dialog.get_by_role('button',name='Confirm').click()
 expect(page.get_by_role('heading',name='Unsolved')).to_be_visible()
 page.get_by_role('button',name='Back to home').click()
 page.get_by_role('button',name='Choose difficulty').click()
 expect(page.locator('.daily-list .daily-row').first).to_contain_text('Attempted')
 page.locator('.daily-list .daily-row').first.click()
 page.get_by_role('button',name='Give up',exact=True).click()
 expect(dialog).not_to_contain_text('only official attempt')
 dialog.get_by_role('button',name='Confirm').click()
 # System, black, forest, and custom theme preferences and accessibility.
 settings()
 page.get_by_label('High contrast').uncheck()
 page.get_by_label('Theme').select_option('system')
 page.emulate_media(color_scheme='dark')
 page.wait_for_function("document.documentElement.style.getPropertyValue('--bg')==='#000000'")
 page.emulate_media(color_scheme='light')
 page.wait_for_function("document.documentElement.style.getPropertyValue('--bg')==='#f6f4ed'")
 page.get_by_label('Theme').select_option('forest')
 page.wait_for_function("document.documentElement.style.getPropertyValue('--bg')==='#20251f'")
 page.get_by_label('Theme').select_option('custom')
 page.get_by_role('button',name='Black',exact=True).click()
 page.get_by_label('Background',exact=True).fill('#101820')
 page.get_by_label('Text',exact=True).fill('#f0f0f0')
 page.get_by_label('Button colour',exact=True).fill('#b1d9ff')
 page.get_by_label('Button text',exact=True).fill('#b1d9ff')
 expect(page.get_by_role('button',name='Apply colours')).to_be_disabled()
 expect(page.locator('.theme-errors')).to_contain_text('Button colour and button text need stronger contrast')
 page.get_by_label('Button text',exact=True).fill('#102030')
 page.get_by_role('button',name='Apply colours').click()
 page.wait_for_function("document.documentElement.style.getPropertyValue('--bg')==='#101820'")
 assert page.evaluate("document.documentElement.style.getPropertyValue('--button')")=='#b1d9ff'
 assert page.evaluate("document.documentElement.style.getPropertyValue('--button-text')")=='#102030'
 assert page.locator('meta[name="theme-color"]').get_attribute('content')=='#101820'
 no_overflow('custom settings 390 XL')
 page.set_viewport_size({'width':320,'height':720})
 no_overflow('custom settings 320 XL')
 page.wait_for_timeout(200)
 page.reload(wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 settings()
 expect(page.get_by_label('Theme')).to_have_value('custom')
 expect(page.get_by_label('Background',exact=True)).to_have_value('#101820')
 expect(page.get_by_label('Button text',exact=True)).to_have_value('#102030')
 page.get_by_label('High contrast').check()
 page.wait_for_function("document.documentElement.style.getPropertyValue('--bg')==='#000000'")
 page.get_by_label('High contrast').uncheck()
 page.wait_for_function("document.documentElement.style.getPropertyValue('--bg')==='#101820'")
 page.get_by_label('High contrast').check()
 page.get_by_label('Theme').select_option('dark')
 page.wait_for_timeout(200)
 page.reload(wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 settings()
 expect(page.get_by_label('Text size')).to_have_value('extra-large')
 expect(page.get_by_label('High contrast')).to_be_checked()
 expect(page.get_by_label('Theme')).to_have_value('dark')
 assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()")=='#ffffff'
 assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")=='#000000'
 # At 320px, large text should reflow without page-level horizontal scrolling.
 page.set_viewport_size({'width':320,'height':720})
 no_overflow('settings 320 XL dark')
 page.get_by_role('button',name='Statistics',exact=True).click()
 for tab in ['Overview','Daily','Endless','Time trial','Pass & play']:
  page.get_by_role('button',name=tab,exact=True).click()
  no_overflow('stats '+tab)
 page.get_by_role('button',name='Worddrift home').click()
 no_overflow('menu 320 XL')
 page.get_by_role('button',name='Endless',exact=False).click()
 # Long-word fit under extra-large typography.
 page.get_by_label('Difficulty',exact=True).select_option(label=page.get_by_label('Difficulty',exact=True).locator('option').all_text_contents()[-1])
 lengths=page.get_by_label('Word length',exact=True).locator('option').all_text_contents()
 print('Difficulty options:',lengths)
 page.get_by_label('Word length',exact=True).select_option(label=lengths[-1])
 page.get_by_role('button',name='Start playing').click()
 expect(page.locator('.word-editor')).to_be_visible(timeout=10000)
 no_overflow('long word 320 XL dark')
 assert page.locator('.word-editor').bounding_box()['width'] <= 296.5
 
 page.set_viewport_size({'width':844,'height':390})
 no_overflow('landscape XL')
 page.set_viewport_size({'width':1280,'height':800})
 no_overflow('desktop XL')
 # Wait for offline precache and reload with network disabled.
 page.wait_for_function("navigator.serviceWorker.controller !== null",timeout=45000)
 assert page.evaluate("caches.open('worddrift-dictionary-v1').then(c=>c.keys()).then(keys=>keys.filter(k=>k.url.endsWith('.json')).length)")==13
 ctx.set_offline(True)
 page.reload(wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 settings()
 expect(page.get_by_text('Full dictionary available offline.',exact=True)).to_be_visible(timeout=15000)
 page.get_by_role('button',name='Worddrift home').click()
 page.get_by_role('button',name='Continue playing').click()
 expect(page.locator('.word-editor')).to_be_visible()
 expect(page.locator('.definition .part')).to_be_visible(timeout=10000)
 # Open a different word-length pack while completely offline.
 page.get_by_role('button',name='Worddrift home').click()
 page.get_by_role('button',name='Endless',exact=False).click()
 page.get_by_label('Word length',exact=True).select_option(label='3 letters')
 page.get_by_role('button',name='Start playing').click()
 page.get_by_role('dialog',name='Are you sure?').get_by_role('button',name='Confirm').click()
 expect(page.locator('.word-editor .letter')).to_have_count(3)
 expect(page.locator('.definition .part')).to_be_visible(timeout=10000)
 page.get_by_role('button',name='Worddrift home').click()
 page.get_by_role('button',name='About',exact=True).click()
 expect(page.get_by_role('heading',name='About Worddrift')).to_be_visible()
 expect(page.get_by_text(json.loads((root/'package.json').read_text())['version'],exact=True)).to_be_visible()
 no_overflow('about offline XL')
 policy=ctx.new_page()
 policy.goto(URL+'privacy.html',wait_until='domcontentloaded')
 expect(policy.get_by_role('heading',name='Privacy policy',exact=True)).to_be_visible()
 policy.goto(URL+'terms.html',wait_until='domcontentloaded')
 expect(policy.get_by_role('heading',name='Terms of use',exact=True)).to_be_visible()
 policy.goto(URL+'license.txt',wait_until='domcontentloaded')
 expect(policy.locator('body')).to_contain_text('PolyForm Strict License 1.0.0')
 policy.goto(URL+'notice.txt',wait_until='domcontentloaded')
 expect(policy.locator('body')).to_contain_text('2026 Mahoukan')
 policy.close()
 assert not errors,errors
 print('PASS: keyboard, touch, dialogs, optional feedback, persisted settings, official daily warnings, custom colour validation, narrow/landscape/desktop layout, offline resume.')
 # A cold app with definition requests blocked still loads and can play.
 cold=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
 cp=cold.new_page()
 definition_requests=[]
 pattern=re.compile(r'/data/(?:wiktionary-)?definitions-[3-8]\.')
 def block_definition(route):
  definition_requests.append(route.request.url);route.abort()
 cp.route(pattern,block_definition)
 cp.goto(URL,wait_until='domcontentloaded')
 expect(cp.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 assert not definition_requests,definition_requests
 cp.get_by_role('button',name='How to play').click()
 cp.get_by_role('button',name='Try the tutorial').click()
 expect(cp.locator('.definition')).to_contain_text('Definition unavailable.')
 assert len(definition_requests)==2,definition_requests
 cp.unroute(pattern,block_definition)
 cp.get_by_role('button',name='Retry definition').click()
 expect(cp.locator('.definition .part')).to_be_visible(timeout=10000)
 cp.locator('.letter').first.press('b')
 cp.locator('.letter').first.press('Enter')
 expect(cp.locator('.game-meta')).to_contain_text('1 move')
 cold.close()
 # Real IndexedDB migration from the prior monolithic profile.
 legacy=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
 lp=legacy.new_page()
 lp.goto(URL+'data/report.json')
 old={'settings':{'theme':'forest','keyboard':True,'history':False,'dictionaryRules':1},'records':[{'id':'legacy-attempt','mode':'practice','puzzle':{'id':'v1-tutorial','start':'PEAR','target':'BOAT','difficulty':0,'length':4,'reference':3,'optimal':3,'dictionary':'dictionary-8'},'history':['PEAR','BEAR','BOAR','BOAT'],'moves':3,'hints':0,'seconds':20,'score':-2,'solved':True,'date':'2026-12-22','official':False}],'session':None,'match':None,'trial':None,'recent':[],'endlessResult':None}
 lp.evaluate("""async value=>{
  localStorage.setItem('worddrift-preview-v1',JSON.stringify(value));
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('worddrift-preview-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('state');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  await new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,'profile');tx.oncomplete=resolve;tx.onerror=reject;});db.close();
 }""",old)
 lp.goto(URL,wait_until='domcontentloaded')
 expect(lp.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 lp.get_by_role('button',name='Statistics',exact=True).click()
 expect(lp.get_by_role('button',name=re.compile('pear → boat'))).to_be_visible()
 lp.get_by_role('button',name='How to play').click()
 lp.get_by_role('button',name='Try the tutorial').click()
 expect(lp.locator('.word-editor')).to_be_visible()
 checkpoint=lp.evaluate("localStorage.getItem('worddrift-preview-v1')")
 lp.locator('.letter').first.press('b')
 lp.locator('.letter').first.press('Enter')
 expect(lp.locator('.game-meta')).to_contain_text('1 move')
 assert lp.evaluate("localStorage.getItem('worddrift-preview-v1')")==checkpoint
 journal=lp.evaluate("JSON.parse(localStorage.getItem('worddrift-preview-v1-journal-v2'))")
 assert journal['header']['session']['moves']==1
 assert 'records' not in journal['header']
 lp.wait_for_function("""async () => {
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('worddrift-preview-v1',1);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  return new Promise(resolve=>{const tx=db.transaction('state','readonly'),s=tx.objectStore('state'),a=s.get('profile'),b=s.get('profile-meta-v2'),c=s.get('profile-history-v2');tx.oncomplete=()=>{db.close();resolve(!a.result&&b.result?.header.session?.moves===1&&c.result?.records[0]?.id==='legacy-attempt'&&b.result.historyId===c.result.id);};});
 }""",timeout=10000)
 lp.reload(wait_until='domcontentloaded')
 expect(lp.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 lp.get_by_role('button',name='Continue playing').click()
 expect(lp.locator('.game-meta')).to_contain_text('1 move')
 legacy.close()
 print('PASS: lazy definitions, retry, full offline packs, legacy IndexedDB migration, incremental journal and resume.')
 # Mock only Google's external OAuth/Drive boundary. Exercise the real
 # Settings, local database, cloud manager, confirmation and merge flow.
 drive=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
 drive.add_init_script("""window.google={accounts:{oauth2:{initTokenClient:cfg=>({requestAccessToken:opts=>{window.oauthConfig={client:cfg.client_id,scope:cfg.scope,options:opts};setTimeout(()=>cfg.callback({access_token:'test-bearer',expires_in:3600,scope:cfg.scope}),0);}})}}};""")
 dp=drive.new_page();dp_errors=[];dp.on('pageerror',lambda e:dp_errors.append(str(e)))
 remote={**old,'version':1,'records':[dict(old['records'][0],id='remote-result')]}
 remote_meta={'id':'remote','name':'worddrift-backup-v1.json','version':'1','modifiedTime':'2026-12-22T00:00:00Z','appProperties':{'kind':'worddrift-v1','slot':'other','records':'1'}}
 drive_files={'remote':remote_meta};drive_uploads=[];drive_user=['account-a']
 def google_drive(source,req):
  from urllib.parse import urlparse,parse_qs
  parsed=urlparse(req['url']);q=parse_qs(parsed.query)
  assert req['headers'].get('authorization')=='Bearer test-bearer',req['headers']
  if parsed.path.endswith('/about'):return {'user':{'permissionId':drive_user[0],'emailAddress':drive_user[0]+'@example.test'}}
  if parsed.path.startswith('/upload/'):
   assert q.get('uploadType')==['multipart']
   assert req['headers'].get('content-type','').startswith('multipart/related')
   drive_uploads.append(req['method'])
   # Multipart made of text/blob parts: extract metadata independently of
   # the actual save body (the unit test verifies content and parent).
   raw=req['body'] or ''
   slot=re.search(r'"slot":"([^"]+)"',raw)
   assert slot,raw[:300]
   identifier='local-file' if req['method']=='POST' else parsed.path.rsplit('/',1)[1]
   meta={'id':identifier,'name':'worddrift-backup-v1.json','version':str(len(drive_uploads)), 'modifiedTime':'2026-12-23T00:00:0'+str(len(drive_uploads))+'Z','appProperties':{'kind':'worddrift-v1','slot':slot.group(1),'records':'1'}}
   drive_files[identifier]=meta;return meta
  if q.get('alt')==['media']:return remote
  assert q.get('spaces')==['appDataFolder'],req['url']
  return {'files':list(drive_files.values()) if drive_user[0]=='account-a' else []}
 drive.expose_binding('mockWorddriftDrive',google_drive)
 drive.add_init_script("""const originalFetch=window.fetch.bind(window);window.fetch=async (url,options={})=>{
  if(!String(url).startsWith('https://www.googleapis.com/'))return originalFetch(url,options);
  const result=await window.mockWorddriftDrive({url:String(url),method:options.method||'GET',headers:Object.fromEntries(new Headers(options.headers)),body:options.body instanceof Blob?await options.body.text():options.body||''});
  return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
 };""")
 dp.goto(URL,wait_until='domcontentloaded')
 expect(dp.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 dp.get_by_role('button',name='Settings',exact=True).click()
 dp.get_by_role('button',name='Continue with Google').click()
 expect(dp.get_by_text('Review needed',exact=True)).to_be_visible(timeout=10000)
 expect(dp.get_by_text('account-a@example.test',exact=True)).to_be_visible()
 assert not drive_uploads
 auth=dp.evaluate('window.oauthConfig')
 assert auth['scope']=='https://www.googleapis.com/auth/drive.appdata' and auth['client'].endswith('.apps.googleusercontent.com')
 dp.get_by_role('button',name='Merge saved results').click()
 dp.get_by_role('dialog',name='Are you sure?').get_by_role('button',name='Confirm').click()
 expect(dp.get_by_text('Merged 1 saved result.',exact=True)).to_be_visible(timeout=10000)
 dp.get_by_role('button',name='Back up now').click()
 expect(dp.get_by_text('Backup saved to Google Drive.',exact=True)).to_be_visible(timeout=10000)
 assert drive_uploads==['POST'],drive_uploads
 assert 'remote' in drive_files
 dp.get_by_label('Automatic backup').uncheck()
 dp.get_by_label('Sound effects').check()
 expect(dp.get_by_text('Backup pending',exact=True)).to_be_visible()
 dp.get_by_role('button',name='Back up now').click()
 expect(dp.get_by_text('Backup saved to Google Drive.',exact=True)).to_be_visible(timeout=10000)
 assert drive_uploads==['POST','PATCH'],drive_uploads
 assert 'test-bearer' not in dp.evaluate("localStorage.getItem('worddrift-drive-v1')")
 dp.set_viewport_size({'width':320,'height':720})
 assert dp.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1')
 dp.reload(wait_until='domcontentloaded')
 expect(dp.get_by_role('heading',name='Daily puzzles')).to_be_visible(timeout=45000)
 dp.get_by_role('button',name='Settings',exact=True).click()
 expect(dp.get_by_text('Reconnect required',exact=True)).to_be_visible()
 dp.get_by_role('button',name='Reconnect Google Drive').click()
 expect(dp.get_by_text('account-a@example.test',exact=True)).to_be_visible(timeout=10000)
 expect(dp.get_by_label('Automatic backup')).not_to_be_checked()
 assert drive_uploads==['POST','PATCH'],drive_uploads
 dp.get_by_label('Saved Google Drive backups').select_option('remote')
 dp.get_by_role('button',name='Restore selected backup').click()
 dp.get_by_role('dialog',name='Are you sure?').get_by_role('button',name='Confirm').click()
 expect(dp.get_by_text('Google Drive backup restored.',exact=True)).to_be_visible(timeout=10000)
 dp.get_by_role('button',name='Statistics',exact=True).click()
 expect(dp.get_by_role('button',name=re.compile('pear → boat'))).to_be_visible()
 dp.get_by_role('button',name='Settings',exact=True).click()
 drive_user[0]='account-b'
 dp.get_by_role('button',name='Switch Google account').click()
 expect(dp.get_by_text('Review needed',exact=True)).to_be_visible(timeout=10000)
 expect(dp.get_by_text('account-b@example.test',exact=True)).to_be_visible()
 assert drive_uploads==['POST','PATCH'],drive_uploads
 dp.get_by_role('button',name='Disconnect Google Drive').click()
 dp.get_by_role('dialog',name='Are you sure?').get_by_role('button',name='Confirm').click()
 expect(dp.get_by_text('Not connected',exact=True)).to_be_visible()
 assert not dp_errors,dp_errors
 drive.close()
 print('PASS: Google Drive consent scope, existing-file review, confirmed merge, local backup updates, explicit reconnect, restore, account switch and disconnect (mock Google endpoint).')
 browser.close()
server.shutdown()
