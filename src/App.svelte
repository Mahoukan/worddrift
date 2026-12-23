<script>
import { onMount, tick } from 'svelte';
import { version as APP_VERSION } from '../package.json';
import { LEVELS, distance, friendlyRoute, hintRoute, makeLookup, validateMove, rating, score, pickPuzzle, dailyPuzzle, localDate, timeText, getDailyStreak, pointsForScore, pointsForRecord, emptySeries, addToSeries, restoreSeries, trialPoints, matchTotals, matchWinner, migratePuzzle, CATEGORY, DEFAULT_RULES, normalizeRules, wordAllowed, rulesLabel, permittedWordCount } from './engine.js';
import { loadState,saveState,loadWordReports,saveWordReports } from './storage.js';
import { createDefinitionLoader } from './definitions.js';
import { createDriveAPI, authorizeGoogle, prepareGoogle, googleReady } from './drive-api.js';
import { createCloudBackup } from './cloud-backup.js';
import { decodeBackup } from './backup-data.js';
import { availableLengths, pickModePuzzle, trialSummary } from './mode-flow.js';
import { GRAPH_PATH } from './generated-dictionary.js';
import Stats from './Stats.svelte';
import ThemeEditor from './ThemeEditor.svelte';
import { THEME_OPTIONS,CUSTOM_DEFAULT,normalizeThemeSettings,resolveTheme } from './themes.js';
import { retainRecords } from './stats.js';
import { ACCESSIBILITY_DEFAULTS,normalizeAccessibility,gameKeyAction,createFeedback } from './accessibility.js';
import { REPORT_REASONS, REPORT_NOTE_LIMIT, validReportWord, reasonForRejection, hintedWord, createWordReport, normalizeWordReports, addWordReport, reportFormUrl } from './reports.js';

let data=null, defs=null, definitionLoader=null, definitionLength=null, definitionLoading=false, definitionError=false, definitionRequest=0, screen='menu', loading=true, error='', saveError='', dictionaryNotice='', offlineReady=false;
const defaultSettings=()=>({theme:'system',customPalette:{...CUSTOM_DEFAULT},keyboard:true,history:false,dictionaryRules:DEFAULT_RULES,...ACCESSIBILITY_DEFAULTS});
const gameFeedback=createFeedback();
const schemeQuery=matchMedia('(prefers-color-scheme: dark)');
let systemDark=schemeQuery.matches;
let today=localDate(), now=Date.now(), settings=defaultSettings(), records=[], session=null, match=null, trial=null, endlessResult=null;
let selected=0, chosenLength='auto', endlessStyle='fixed', duration=120, matchStyle='score', matchRounds=3, player1='Player 1',player2='Player 2';
let current='',draft='',cursor=0,feedback='',historyOpen=false,result=null,review=null,reviewOrigin='stats', archiveDate=today, setupMode='endless', pending=null,confirmText='';
const standaloneQuery=matchMedia('(display-mode: standalone)');
let recent=[],installPrompt=null,installing=false,installDialog,statsTab='overview',installed=standaloneQuery.matches||navigator.standalone===true;
let mainContent,confirmDialog,editor,announcement='';
let wordReports=[],reportEditor=null,reportDialog,reportSaved=null,reportBusy=false,reportError='',reportOpened=false,online=navigator.onLine;
let driveView,googlePrepared=googleReady(),googlePreparing=false,googleError='',selectedBackup='';
const cloud=createCloudBackup({
 api:createDriveAPI(),authorize:authorizeGoogle,storage:{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},
 getSnapshot:snapshot,applySnapshot:applyCloudSnapshot,notify:view=>driveView=view,online:()=>navigator.onLine
});
driveView=cloud.state();
$: if(!driveView.files.some(f=>f.id===selectedBackup))selectedBackup=driveView.files[0]?.id||'';
$: if(screen==='settings'&&online&&driveView.enabled&&!googlePrepared&&!googlePreparing&&!googleError)prepareGoogleClick();
function backupDate(date){const d=new Date(date);return Number.isFinite(d.getTime())?d.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Unknown date';}
function fileLabel(file){
 const n=Number(file.appProperties?.records),suffix=file.id===driveView.lastFileId?' · This device':'';
 return backupDate(file.modifiedTime)+(Number.isFinite(n)?' · '+n+' results':'')+suffix;
}
async function prepareGoogleClick(){
 if(googlePreparing||googlePrepared)return;
 googlePreparing=true;googleError='';
 try{await prepareGoogle();googlePrepared=true;}
 catch(e){googleError=e.message||'Google authorization could not load.';}
 finally{googlePreparing=false;}
}
function connectDrive(switchAccount=false){
 if(!online)return;
 if(!googleReady()){prepareGoogleClick();return;}
 googlePrepared=true;googleError='';
 void cloud.connect({switchAccount});
}
function confirmKeepLocal(){ask('Create a separate backup of this device’s current progress? Existing Google Drive backups will be kept.',()=>cloud.keepLocal());}
function confirmCloudUse(mode){
 const id=selectedBackup;if(!id)return;
 const text=mode==='merge'?'Merge completed results from this Google Drive backup? Current settings and unfinished game stay on this device. If two official daily results conflict, this device’s result stays official.':'Replace progress and settings on this device with the selected Google Drive backup? Export a manual backup first if you want to keep your current progress.';
 ask(text,()=>cloud.useBackup(id,mode));
}
async function applyCloudSnapshot(value){
 const old=snapshot();
 try{
  loadProgress(value);hydrateGame();if(trial&&trial.deadline<=Date.now())finishTrial(false);
  if(!await persist())throw Error('Could not save the restored progress on this device.');
  navigate('settings');
 }catch(e){loadProgress(old);hydrateGame();await persist();throw e;}
}
$: rejectionReason=reasonForRejection(feedback);
$: suggestedReportWord=hintedWord(feedback);
const keyRows=['QWERTYUIOP','ASDFGHJKL','ZXCVBNM'];
const modes=[{id:'endless',title:'Endless',desc:'Untimed puzzles'},{id:'trial',title:'Time trial',desc:'Solve against the clock'},{id:'pass',title:'Pass & play',desc:'Two players, one device'}];
$: graph=session&&data?data.graphs[session.puzzle.length]:null;
$: graphLookup=graph?makeLookup(graph):null;
$: reviewPath=review&&data?optimal(review.puzzle):[];
$: requestedLength=screen==='game'&&session?session.puzzle.length:null;
$: if(requestedLength!==definitionLength)loadActiveDefinitions(requestedLength);
$: definition=graph&&defs&&current?defs[graphLookup?.get(current)]?.find(d=>!d.slang||normalizeRules(session.puzzle.rules)&CATEGORY.SLANG):null;
$: elapsed=session?Math.max(0,Math.floor(((session.ended||now)-session.started)/1000)):0;
$: remaining=trial?Math.max(0,Math.ceil((trial.deadline-now)/1000)):0;
$: dictionaryRules=normalizeRules(settings.dictionaryRules);
$: customWordCount=data?permittedWordCount(data,dictionaryRules):0;
$: dailyCompleted=records.filter(r=>r.mode==='daily'&&r.date===today&&r.official&&r.solved).length;
$: applyAppearance(settings,systemDark);
function applyAppearance(s,dark){
 const root=document.documentElement,{palette,scheme}=resolveTheme(s,dark);
 root.dataset.theme=s.theme;root.dataset.textSize=s.textSize;root.dataset.contrast=s.contrast?'high':'standard';root.dataset.reduceMotion=s.reducedMotion?'true':'false';
 root.style.colorScheme=scheme;
 for(const [name,value] of Object.entries(palette))root.style.setProperty('--'+name,value);
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',palette.bg);
}
$: lengths=data?availableLengths(data,selected,setupMode==='endless'?endlessStyle:'fixed'):[];
$: if(chosenLength!=='auto'&&lengths.length&&!lengths.includes(Number(chosenLength)))chosenLength='auto';
function snapshot(){return {settings,records,session,match,trial,recent,endlessResult};}
function loadProgress(s){
 settings={...defaultSettings(),...s.settings,...normalizeThemeSettings(s.settings),...normalizeAccessibility(s.settings),dictionaryRules:normalizeRules(s.settings?.dictionaryRules)};records=retainRecords(s.records||[]);session=s.session||null;match=s.match||null;trial=s.trial||null;recent=s.recent||[];endlessResult=s.endlessResult||null;
 records=records.map(r=>r.mode==='trial-summary'?{...r,totalPoints:trialPoints(r,records)}:r);
 if(trial)trial={...trial,totalPoints:trialPoints(trial,records),dictionary:trial.dictionary===data.version?data.version:'mixed'};
 if(session?.mode==='endless')session={...session,series:restoreSeries(session,records)};
 if(match&&!match.rounds)match={...match,rounds:[],roundCount:1,round:1,level:match.puzzle.difficulty,lengthChoice:match.puzzle.length,results:(match.results||[]).map((r,i)=>({...r,player:r.player??i}))};
 dictionaryNotice='';
 let updated=session?migratePuzzle(data,session.puzzle,session.history):null;
 let updatedMatch=match&&!match.between?migratePuzzle(data,match.puzzle,match.results?.[0]?.history||[]):null;
 if((session&&!updated)||(match&&!match.between&&!updatedMatch)){
  if(trial)records=retainRecords([{...trial,mode:'trial-summary',id:'trial-interrupted-'+Date.now(),date:localDate(),interrupted:true},...records]);
  if(match?.results?.length)records=retainRecords([...match.results,...records]);
  session=null;trial=null;match=null;
  dictionaryNotice='An unfinished puzzle contained a word removed by the updated dictionary. Completed results are saved; start a new puzzle.';
 }else{
  if(updated)session={...session,puzzle:updated};
  if(updatedMatch)match={...match,puzzle:updatedMatch};
 }
}
function persist(){if(loading||error||!data)return Promise.resolve(false);const s=snapshot(),saving=saveState(s);cloud.noteChange(s);return saving.then(()=>{saveError='';return true;}).catch(()=>{saveError='Progress could not be saved on this device.';return false;});}
function hydrateGame(){if(!session)return;current=session.history.at(-1);draft=current;cursor=0;historyOpen=settings.history;feedback='';}
async function loadActiveDefinitions(length){
 const request=++definitionRequest;
 definitionLength=length;defs=null;definitionError=false;definitionLoading=!!length;
 if(!length||!definitionLoader)return;
 try{const loaded=await definitionLoader.load(length);if(request===definitionRequest)defs=loaded;}
 catch{if(request===definitionRequest)definitionError=true;}
 finally{if(request===definitionRequest)definitionLoading=false;}
}
// The service worker only answers yes after this content-addressed dictionary
// and its app shell are installed. An older worker cannot claim readiness.
function checkOfflineReady(){
 const controller=navigator.serviceWorker?.controller;
 if(!controller)return;
 const channel=new MessageChannel();
 const timeout=setTimeout(()=>channel.port1.close(),60000);
 channel.port1.onmessage=e=>{clearTimeout(timeout);channel.port1.close();if(navigator.serviceWorker.controller===controller)offlineReady=e.data?.ready===true;};
 controller.postMessage({type:'WORDDRIFT_OFFLINE_STATUS',graph:GRAPH_PATH,repair:navigator.onLine},[channel.port2]);
}
onMount(()=>{
 let alive=true;
 (async()=>{try{
  const base=new URL(import.meta.env.BASE_URL,document.baseURI);
  const [g,s,storedReports]=await Promise.all([fetch(new URL(GRAPH_PATH,base)).then(r=>{if(!r.ok)throw Error('Dictionary unavailable');return r.json();}),loadState(),loadWordReports()]);
  if(!alive)return;
  if(!g.definitionPacks)throw Error('Dictionary files are updating. Please try again.');
  data=g;definitionLoader=createDefinitionLoader(g,base);
  if(s)loadProgress(s);wordReports=normalizeWordReports(storedReports);
  hydrateGame();loading=false;cloud.initial(snapshot());if(dictionaryNotice)persist();
  if(trial&&trial.deadline<=Date.now())finishTrial();
  if('serviceWorker' in navigator)navigator.serviceWorker.ready.then(checkOfflineReady);
 }catch(e){error=e.message;loading=false;}})();
 let t=setInterval(()=>{now=Date.now();today=localDate();cloud.checkExpiry();if(trial&&trial.deadline<=now)finishTrial();},250);
 navigator.serviceWorker?.addEventListener('controllerchange',checkOfflineReady);
 const install=e=>{e.preventDefault();installPrompt=e;};
 window.addEventListener('beforeinstallprompt',install);
 const appInstalled=()=>{installed=true;installPrompt=null;installDialog?.close();};window.addEventListener('appinstalled',appInstalled);
 const displayChanged=e=>{if(e.matches)appInstalled();};standaloneQuery.addEventListener('change',displayChanged);
 const schemeChanged=e=>systemDark=e.matches;schemeQuery.addEventListener('change',schemeChanged);
 const network=()=>{online=navigator.onLine;if(online){checkOfflineReady();cloud.flush();}};window.addEventListener('online',network);window.addEventListener('offline',network);
 const vis=()=>{if(document.visibilityState==='hidden'){persist();cloud.flush();}};document.addEventListener('visibilitychange',vis);
 return()=>{alive=false;cloud.shutdown();gameFeedback.close();navigator.serviceWorker?.removeEventListener('controllerchange',checkOfflineReady);schemeQuery.removeEventListener('change',schemeChanged);clearInterval(t);window.removeEventListener('beforeinstallprompt',install);window.removeEventListener('appinstalled',appInstalled);standaloneQuery.removeEventListener('change',displayChanged);window.removeEventListener('online',network);window.removeEventListener('offline',network);document.removeEventListener('visibilitychange',vis);};
});
async function focusScreen(next){
 await tick();
 if(screen!==next||pending||reportEditor)return;
 if(next==='game'&&editor){focusEditor();return;}
 const heading=mainContent?.querySelector('h1')||mainContent;
 if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});}
}
function navigate(next){screen=next;feedback='';announcement='';window.scrollTo({top:0,behavior:'instant'});focusScreen(next);}
function menu(){persist();navigate('menu');}
async function ask(text,action){if(pending)return;confirmText=text;pending=action;await tick();if(pending&&!confirmDialog?.open)confirmDialog?.showModal();}
function resolveConfirm(yes){const action=pending;confirmDialog?.close();pending=null;if(yes)action?.();}
function newLocalId(){return Date.now()+'-'+(globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2));}
function begin(puzzle,mode,extra={}){
 if(!puzzle){feedback='No puzzles available with those settings.';return;}
 session={puzzle,mode,history:[puzzle.start],moves:0,hints:0,undos:0,sessionId:newLocalId(),started:Date.now(),...extra};
 now=Date.now();recent=[puzzle.id,...recent.filter(id=>id!==puzzle.id)].slice(0,30);hydrateGame();persist();navigate('game');
}
function abandonCurrent(action){
 if(!session&&!trial&&!match&&!endlessResult){action();return;}
 ask(session?.mode==='daily'&&session.official?'Starting a new puzzle will end your only official attempt for this daily puzzle. It will be marked Attempted and will not count towards your streak. You can replay it as practice, but the official result cannot be changed.':'End the current session and start a new one? Your completed results stay saved.',()=>{
  if(session?.mode==='daily'&&session.official)record(false,'abandoned');
  if(trial)finishTrial(false,Date.now()<trial.deadline);
  // An unfinished match is not ranked as complete, but a player's already
  // completed attempt can be retained once its privacy handover is ended.
  if(match?.results?.length)records=retainRecords([...match.results,...records]);
  session=null;match=null;trial=null;endlessResult=null;persist();action();
 });
}
function startDaily(level,date=today){
 if(session?.mode==='daily'&&session.date===date&&session.puzzle.difficulty===level){resume();return;}
 const p=dailyPuzzle(data,date,level);if(!p){feedback='No puzzle is scheduled for this date.';return;}
 abandonCurrent(()=>{const official=date===localDate()&&!records.some(r=>r.mode==='daily'&&r.date===date&&r.puzzle.difficulty===level&&r.official);begin(p,'daily',{date,official});});
}
function statusDaily(level,date,saved,active){const r=saved.find(r=>r.mode==='daily'&&r.date===date&&r.puzzle.difficulty===level&&r.official);return r?(r.solved?'✓ Solved':'Attempted'):active?.mode==='daily'&&active.date===date&&active.puzzle.difficulty===level?'In progress':'';}
function setup(mode){setupMode=mode;selected=0;chosenLength='auto';navigate('setup');}
function pick(level=selected,length=chosenLength,rules=DEFAULT_RULES){return pickPuzzle(data,level,length,recent,Math.random,rules);}
function startSetup(){
 const rules=setupMode==='trial'?DEFAULT_RULES:normalizeRules(settings.dictionaryRules);
 const style=setupMode==='endless'?endlessStyle:'fixed';
 const p=pickModePuzzle(data,{style,level:selected,length:chosenLength,recent,rules});
 if(!p){feedback='No puzzles available for that word length and dictionary settings.';return;}
 const level=p.difficulty;
 abandonCurrent(()=>{
  if(setupMode==='endless')begin(p,'endless',{style:endlessStyle,lengthChoice:chosenLength,level,round:1,runId:newLocalId(),series:emptySeries()});
  else if(setupMode==='trial'){trial={trialId:newLocalId(),rules:DEFAULT_RULES,deadline:Date.now()+duration*1000,duration,started:Date.now(),level:selected,lengthChoice:chosenLength,dictionary:data.version,solved:0,totalPoints:0,skips:0,lastSolvedAt:0};begin(p,'trial');}
  else {match={matchId:newLocalId(),style:matchStyle,players:[player1.trim()||'Player 1',player2.trim()||'Player 2'],puzzle:p,turn:0,results:[],rounds:[],round:1,roundCount:matchRounds,level:selected,lengthChoice:chosenLength,rules,winner:null};startMatchTurn();}
 });
}
function resume(){
 if(trial&&trial.deadline<=Date.now()){finishTrial();return;}
 if(match?.handover){navigate('handover');return;}
 if(match?.between){navigate('roundResult');return;}
 if(session){hydrateGame();navigate('game');return;}
 if(endlessResult){result=endlessResult;navigate('results');}
}
function focusEditor(){editor?.querySelectorAll('.letter')[cursor]?.focus({preventScroll:true});}
function followCursor(){if(editor?.contains(document.activeElement))tick().then(focusEditor);}
function selectTile(i){cursor=i;feedback='';followCursor();}
function resetDraft(){draft=current;cursor=0;feedback='';followCursor();}
function typeLetter(letter){
 if(!session||screen!=='game')return;
 draft=draft.slice(0,cursor)+letter+draft.slice(cursor+1);cursor=Math.min(draft.length-1,cursor+1);feedback='';followCursor();
}
function backspace(){if(!session)return;let i=cursor;if(draft[i]===current[i]&&i>0)i--;draft=draft.slice(0,i)+current[i]+draft.slice(i+1);cursor=i;feedback='';followCursor();}
function keydown(e){
 if(screen!=='game'||!session||pending||reportEditor)return;
 const target=e.target;
 const scope=editor?.contains(target)?'editor':target?.closest?.('.keyboard')?'keyboard':target?.closest?.('button,a,input,textarea,select,[contenteditable],summary,[role=button]')?'control':'page';
 const action=gameKeyAction(e,scope);if(!action)return;
 e.preventDefault();
 if(action.type==='letter')typeLetter(action.letter);
 else if(action.type==='submit')submit();
 else if(action.type==='backspace')backspace();
 else if(action.type==='move'){cursor=Math.min(draft.length-1,Math.max(0,cursor+action.delta));followCursor();}
 else if(action.type==='edge'){cursor=action.end?draft.length-1:0;followCursor();}
 else if(action.type==='reset')resetDraft();
}
async function focusAfterMove(){await tick();if(screen==='game'&&!pending&&!reportEditor)focusEditor();}
function submit(){
 if(!session||!graph)return;
 if(trial&&Date.now()>=trial.deadline){finishTrial();return;}
 const msg=validateMove(graph,graphLookup,current,draft,session.history,session.duel,session.puzzle.rules);
 if(msg){feedback=msg;gameFeedback.play('invalid',settings);focusAfterMove();return;}
 current=draft;session={...session,history:[...session.history,current],moves:session.moves+1};cursor=0;feedback='';
 if(current===session.puzzle.target){gameFeedback.play('complete',settings);completePuzzle();return;}
 gameFeedback.play('accept',settings);announcement='Accepted '+current.toLowerCase()+'. '+session.moves+(session.moves===1?' move.':' moves.')+(session.duel?' '+match.players[1-session.turn]+'’s turn.':'');
 if(session.duel){let next=1-session.turn;session={...session,turn:next};match={...match,turn:next};if(!graph.edges[graphLookup.get(current)].some(i=>wordAllowed(graph,i,session.puzzle.rules)&&!session.history.includes(graph.words[i]))){finishRound(1-next,'No legal move remaining');return;}}
 persist();focusAfterMove();
}
function undo(){if(!session||session.duel||session.history.length<=1)return;session={...session,history:session.history.slice(0,-1),undos:Number.isFinite(session.undos)?session.undos+1:undefined};current=session.history.at(-1);draft=current;cursor=0;feedback='Move undone. Its cost still counts.';gameFeedback.play('undo',settings);persist();focusAfterMove();}
function hint(){if(!graph||session.mode==='trial'||session.duel||(session.mode==='pass'&&match?.style==='speed'))return;const ids=hintRoute(graph,graphLookup.get(current),graphLookup.get(session.puzzle.target),{rules:session.puzzle.rules,level:session.puzzle.difficulty,remainingMoves:session.puzzle.reference+2-session.moves-session.hints-1});if(!ids||ids.length<2){feedback='No route available.';return;}session={...session,hints:session.hints+1};feedback='Try '+graph.words[ids[1]].toLowerCase()+'.';gameFeedback.play('hint',settings);persist();}
function optimal(p){const g=data.graphs[p.length],l=g?makeLookup(g):null;if(!g||!l?.has(p.start)||!l.has(p.target))return [];return (friendlyRoute(g,l.get(p.start),l.get(p.target),i=>wordAllowed(g,i,p.rules))||[]).map(i=>g.words[i]);}
function record(solved,reason=''){
 const p=session.puzzle;const r={id:newLocalId(),sessionId:session.sessionId,runId:session.runId,trialId:trial?.trialId,matchId:match?.matchId,undos:session.undos,mode:session.mode,puzzle:p,history:[...session.history],moves:session.moves,hints:session.hints,seconds:Math.max(0,Math.floor((Date.now()-session.started)/1000)),score:score(session.moves,session.hints,p),solved,date:session.date||today,official:!!session.official,countsForStreak:!!session.official&&session.date===localDate(),reason,style:session.style,lengthChoice:session.lengthChoice,round:session.round??match?.round,player:session.player};
 r.points=pointsForRecord(r);
 if(session.mode==='endless')r.series=addToSeries(restoreSeries(session,records),r);
 if(session.mode!=='pass')records=retainRecords([r,...records]);return r;
}
function completePuzzle(){
 if(session.mode==='trial'){
  const r=record(true);
  trial={...trial,solved:trial.solved+1,totalPoints:trial.totalPoints===null?null:trial.totalPoints+r.points,lastSolvedAt:Math.max(0,Date.now()-trial.started)};
  nextTrial(rating(r.score)+' · '+r.points+' points');return;
 }
 if(session.mode==='pass'){
  if(session.duel){finishRound(session.turn,'Reached the target');return;}
  completeMatchAttempt(true);return;
 }
 result=record(true);if(session.mode==='endless')endlessResult=result;session=null;persist();navigate('results');
}
function giveUp(){
 if(session.mode==='trial'){skipTrial();return;}
 ask(session.mode==='pass'?'Concede this round?':session.mode==='daily'&&session.official?'Giving up ends your only official attempt for this daily puzzle. It will be marked Attempted and will not count towards your streak. You can replay it as practice, but the official result cannot be changed. You can review a shortest route afterwards.':'Give up this puzzle and reveal an optimal route?',()=>{
  if(session.mode==='pass'){
   if(session.duel){finishRound(1-session.turn,'Opponent conceded');return;}
   completeMatchAttempt(false);return;
  }
  result=record(false,'gave up');if(session.mode==='endless')endlessResult=result;session=null;persist();navigate('results');
 });
}
function advanceEndless(){
 const old=result,style=old.style||'fixed',lengthChoice=old.lengthChoice||'auto';
 const level=Math.min(4,old.puzzle.difficulty+(style==='progressive'&&old.solved?1:0));
 const p=pickModePuzzle(data,{style,level,length:lengthChoice,recent,rules:old.puzzle.rules});
 if(!p){navigate('results');feedback='No further puzzles with these settings. Your results are saved; end this session to change settings.';return;}
 endlessResult=null;
 begin(p,'endless',{style,lengthChoice,level:p.difficulty,round:(old.round||1)+1,runId:old.runId||newLocalId(),series:old.series||emptySeries()});
}
function skipEndless(){ask('Skip this puzzle?',()=>{result=record(false,'skipped');endlessResult=result;session=null;persist();advanceEndless();});}
function nextTrial(message=''){if(Date.now()>=trial.deadline){finishTrial();return;}const p=pick(trial.level,trial.lengthChoice,DEFAULT_RULES);if(!p){finishTrial(true,true);feedback='No further puzzles available. Your completed results are saved.';return;}begin(p,'trial');feedback=message;}
function skipTrial(){if(!trial)return;if(Date.now()>=trial.deadline){finishTrial();return;}record(false,'skipped');trial={...trial,deadline:trial.deadline-5000,skips:trial.skips+1};nextTrial('Skipped · 5 seconds used');}
function finishTrial(show=true,interrupted=false){if(!trial)return;if(show&&pending)resolveConfirm(false);let summary=trialSummary({...trial,trialId:trial.trialId||newLocalId()},localDate(),{interrupted});records=retainRecords([summary,...records]);result=summary;trial=null;session=null;persist();if(show&&data)navigate('trialResult');}
function startMatchTurn(){
 if(match.style==='duel')begin(match.puzzle,'pass',{duel:true,turn:match.turn,round:match.round});
 else begin(match.puzzle,'pass',{player:match.turn,round:match.round});
}
function handover(){match={...match,handover:false};startMatchTurn();}
function completeMatchAttempt(solved){
 const r=record(solved,solved?'':'gave up');match={...match,results:[...match.results,r]};
 if(match.results.length===1){match={...match,handover:true,turn:1-session.player};session=null;persist();navigate('handover');return;}
 const winner=matchWinner(match.style,matchTotals([{results:match.results}]));
 finishRound(winner,match.style==='speed'?'Speed race':'Score match');
}
function finishRound(winner,reason){
 const round={number:match.round,puzzle:match.puzzle,winner,reason,results:match.results,history:session?.duel?[...session.history]:undefined};
 match={...match,rounds:[...match.rounds,round],winner,reason,results:[],handover:false};
 // Only release individual results to history once both players have finished the puzzle.
 records=retainRecords([...round.results.slice().reverse(),...records]);
 session=null;
 if(match.round>=match.roundCount){finishMatch();return;}
 match={...match,between:true};persist();navigate('roundResult');
}
function nextMatchRound(){
 const p=pick(match.level,match.lengthChoice,match.rules??match.puzzle.rules);
 if(!p){feedback='No puzzles available for the next round.';return;}
 const round=match.round+1;
 match={...match,puzzle:p,round,turn:(round-1)%2,results:[],winner:null,reason:'',between:false,handover:true};session=null;persist();navigate('handover');
}
function finishMatch(){
 const totals=matchTotals(match.rounds);
 const winner=matchWinner(match.style,totals);
 const summary={...match,between:false,handover:false,totals,winner,reason:match.style==='duel'?'Duel':match.style==='speed'?'Speed race':'Score match',mode:'match-summary',id:'match-'+(match.matchId||newLocalId()),date:today};
 result=summary;records=retainRecords([summary,...records]);match=null;session=null;persist();navigate('matchResult');
}
function matchStanding(style,t,roundCount){
 if(style==='duel')return t.wins+' '+(t.wins===1?'win':'wins');
 if(style==='speed')return timeText(t.seconds)+' · '+t.solved+'/'+roundCount+' solved';
 return t.points+' points · '+t.solved+'/'+roundCount+' solved';
}
function openReview(r){review=r;reviewOrigin=screen==='results'?'results':'stats';navigate('review');}
function shareResult(){if(!result?.puzzle)return;const r=result;const txt='Worddrift · '+LEVELS[r.puzzle.difficulty]+' '+r.date+'\n'+(r.solved?rating(r.score)+' · '+r.moves+' moves'+(r.hints?' + '+r.hints+' '+(r.hints===1?'hint':'hints'):''):'Unsolved')+' · '+timeText(r.seconds)+'\n'+(r.mode==='endless'?pointsForRecord(r)+' points · ':'')+'Goal: '+(r.puzzle.reference+2)+'\n'+window.location.href.split('#')[0];if(navigator.share)navigator.share({text:txt}).catch(()=>{});else navigator.clipboard?.writeText(txt).then(()=>feedback='Copied to clipboard.').catch(()=>feedback='Could not copy result.');}
function changeDictionaryRule(bit,value){const rules=normalizeRules(settings.dictionaryRules);changeSetting('dictionaryRules',value?rules|bit:rules&~bit);}
function changeSetting(name,value){settings={...settings,[name]:value};persist();
 if(value&&name==='sound')gameFeedback.play('preview',{sound:true,haptics:false});
 if(value&&name==='haptics')gameFeedback.play('preview',{sound:false,haptics:true});
}
async function openWordReport(word='',reason=REPORT_REASONS[0],rules=settings.dictionaryRules){
 if(!data||reportEditor||reportBusy)return;
 reportEditor={word:word.toLowerCase(),reason,version:data.version,settings:rulesLabel(rules),note:''};
 reportSaved=null;reportOpened=false;reportError='';
 await tick();
 reportDialog?.showModal();
}
function closeWordReport(){
 if(reportBusy)return;
 reportDialog?.close();reportEditor=null;reportSaved=null;reportOpened=false;reportError='';if(!document.activeElement||document.activeElement===document.body)focusScreen(screen);
}
function reportDialogClosed(){if(!reportBusy){reportEditor=null;reportSaved=null;reportOpened=false;reportError='';if(document.activeElement===document.body)focusScreen(screen);}}
async function saveReport(e){
 e.preventDefault();
 if(reportBusy||!reportEditor)return;
 reportBusy=true;reportError='';
 try{
  const added=addWordReport(wordReports,createWordReport(reportEditor));
  await saveWordReports(added.reports);wordReports=added.reports;reportSaved=added.report;await tick();reportDialog?.querySelector('h2')?.focus();
 }catch(err){reportError=err.message||'Could not save this report.';}
 finally{reportBusy=false;}
}
async function removeWordReport(id,submitted=false){
 if(reportBusy)return;
 reportBusy=true;reportError='';
 try{
  const remaining=wordReports.filter(r=>r.id!==id);
  await saveWordReports(remaining);wordReports=remaining;
  if(reportSaved?.id===id){reportBusy=false;closeWordReport();}
  if(screen==='reports')feedback=submitted?'Report marked submitted on this device.':'Saved report removed.';
 }catch(err){reportError=err.message||'Could not update saved reports.';}
 finally{reportBusy=false;}
}
function requestRemoveReport(id){ask('Remove this saved report from this device? This does not change any Google Form response.',()=>removeWordReport(id));}
function exportWordReports(){
 const blob=new Blob([JSON.stringify({schema:'worddrift-word-reports-v1',reports:wordReports},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='worddrift-word-reports-'+today+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadBackup(){const blob=new Blob([JSON.stringify({version:1,...snapshot()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='worddrift-backup-'+today+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function restoreBackup(e){
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 try{
  const restored=decodeBackup(JSON.parse(await file.text()));
  ask('Replace local progress with this backup?',async()=>{
   cloud.pause();
   try{await applyCloudSnapshot(restored);feedback='Backup restored.';}
   catch{feedback='Could not restore this backup. Your previous progress was retained.';}
  });
 }catch{feedback='This is not a valid Worddrift backup.';}
}
async function install(){
 if(installed||installing)return;
 if(!installPrompt){installDialog?.showModal();return;}
 const prompt=installPrompt;installPrompt=null;installing=true;
 try{await prompt.prompt();}
 catch{if(!installed)installDialog?.showModal();}
 finally{installing=false;}
}
</script>

<svelte:window onkeydown={keydown}/>
<a class="skip-link" href="#main-content" onclick={e=>{e.preventDefault();mainContent?.focus();}}>Skip to content</a>
<header class="topbar">
 <button class="brand" onclick={menu} aria-label="Worddrift home">worddrift<span class="branddot">.</span></button>
 <nav aria-label="Main navigation"><button title="How to play" aria-label="How to play" aria-current={screen==='how'?'page':undefined} onclick={()=>navigate('how')}>Help</button><button title="Statistics" aria-label="Statistics" aria-current={screen==='stats'?'page':undefined} onclick={()=>navigate('stats')}>Stats</button><button title="Settings" aria-label="Settings" aria-current={['settings','reports'].includes(screen)?'page':undefined} onclick={()=>navigate('settings')}>Settings</button></nav>
</header>
<main id="main-content" tabindex="-1" bind:this={mainContent} class:game-page={screen==='game'} class="shell">
{#if loading}<div class="center-state" role="status"><div class="spinner" aria-hidden="true"></div><h2>Preparing your dictionary.</h2><p>Just a moment on your first visit.</p></div>
{:else if error}<div class="center-state"><h2>Couldn't load Worddrift.</h2><p>{error}</p><button class="primary" onclick={()=>location.reload()}>Try again</button></div>
{:else if screen==='menu'}
 {#if session||match||trial||endlessResult}<button class="resume" onclick={resume}><span><strong>Continue playing</strong><small>{session?session.puzzle.start.toLowerCase()+' → '+session.puzzle.target.toLowerCase():match?'Pass & play':endlessResult?'Endless · '+(endlessResult.series?.points||0)+' points':'Time trial'}</small></span><span class="arrow">→</span></button>{/if}
 <div class="menu-grid">
  <section class="daily-panel"><div class="section-line"><h1>Daily puzzles</h1><span class="date-label">{new Date(today+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></div>
   <div class="daily-progress"><span>{dailyCompleted} of 5 solved</span><div class="progressdots">{#each LEVELS as level,i}<span class:done={statusDaily(i,today,records,session)==='✓ Solved'}></span>{/each}</div></div>
   <div class="desktop-daily">{#each LEVELS as level,i}<button class="daily-row" onclick={()=>startDaily(i)}><span>{level}</span><small>{statusDaily(i,today,records,session)||'Play'}</small><span class="arrow" aria-hidden="true">→</span></button>{/each}</div>
   <button class="mobile-daily primary" onclick={()=>navigate('daily')}>Choose difficulty <span aria-hidden="true">→</span></button>
   <button class="textbutton" onclick={()=>{archiveDate=today;navigate('archive');}}>Puzzle archive</button>
  </section>
  <section class="other-modes"><h2>Other modes</h2>{#each modes as m}<button class="mode-card" onclick={()=>setup(m.id)}><span><strong>{m.title}</strong><small>{m.desc}</small></span><span class="arrow" aria-hidden="true">→</span></button>{/each}</section>
 </div>
 <footer class="home-footer">{#if !installed}<button class="cloud-footer-link install-link" onclick={install} disabled={installing}>Install app</button>{/if}{#if driveView.enabled&&driveView.dirty&&(!driveView.connected||driveView.review||driveView.paused)}<button class="cloud-footer-link" onclick={()=>navigate('settings')}>{driveView.connected?'Cloud backup needs attention':'Reconnect backup'}</button>{/if}<div class="footer-links"><button class="cloud-footer-link" onclick={()=>navigate('about')}>About</button><a href="./privacy.html">Privacy</a></div></footer>
{:else if screen==='daily'||screen==='archive'}
 <button class="back" onclick={menu}>← Home</button><h1 class="page-title">{screen==='daily'?'Daily puzzles':'Puzzle archive'}</h1>
 {#if screen==='archive'}<label class="field">Puzzle date <input type="date" bind:value={archiveDate} min="2026-01-01" max={today}/></label><p class="muted">Past puzzles are practice and do not restore streaks.</p>{:else}<p class="muted">Five new puzzles every day. One official attempt per difficulty.</p>{/if}
 <section class="panel daily-list">{#each LEVELS as level,i}<button class="daily-row" onclick={()=>startDaily(i,screen==='archive'?archiveDate:today)}><span>{level}</span><small>{statusDaily(i,screen==='archive'?archiveDate:today,records,session)||'Play'}</small><span class="arrow" aria-hidden="true">→</span></button>{/each}</section>
{:else if screen==='setup'}
 <button class="back" onclick={menu}>← Home</button><h1 class="page-title">{modes.find(m=>m.id===setupMode)?.title}</h1>
 <section class="panel config">
 {#if setupMode==='endless'}<label class="field">Play style <select aria-label="Play style" bind:value={endlessStyle}><option value="fixed">Fixed difficulty</option><option value="progressive">Progressive</option><option value="mixed">Mixed difficulties</option></select></label>{/if}
 {#if setupMode!=='endless'||endlessStyle!=='mixed'}<label class="field">Difficulty <select aria-label="Difficulty" bind:value={selected}>{#each LEVELS as level,i}<option value={i}>{level}</option>{/each}</select></label>{/if}
 <label class="field">Word length <select aria-label="Word length" bind:value={chosenLength}><option value="auto">Any length</option>{#each lengths as len}<option value={len}>{len} letters</option>{/each}</select></label>
 {#if setupMode==='trial'}<label class="field">Duration <select aria-label="Duration" bind:value={duration}>{#each [60,120,180,300] as secs}<option value={secs}>{secs/60} {secs===60?'minute':'minutes'}</option>{/each}</select></label><p class="muted">No hints. Skipping costs 5 seconds. The clock keeps running when you leave.</p>{/if}
 {#if setupMode==='pass'}<label class="field">Match type <select aria-label="Match type" bind:value={matchStyle}><option value="score">Score match</option><option value="speed">Speed race</option><option value="duel">Duel</option></select></label><label class="field">Rounds <select aria-label="Rounds" bind:value={matchRounds}>{#each [1,3,5,10] as n}<option value={n}>{n} {n===1?'round':'rounds'}</option>{/each}</select></label><label class="field">First player <input bind:value={player1} maxlength="24"/></label><label class="field">Second player <input bind:value={player2} maxlength="24"/></label><p class="muted">{matchStyle==='duel'?'Take turns changing a letter. No repeats, hints or undo.':matchStyle==='speed'?'Both players solve the same puzzle. Fastest time wins; no hints.':'Both players solve the same puzzle. Highest cumulative points wins.'}</p>{/if}
 <p class="muted">{setupMode==='trial'?'Fixed dictionary rules':rulesLabel(settings.dictionaryRules)}</p>
 <button class="primary" onclick={startSetup}>Start playing <span>→</span></button>
 </section>
{:else if screen==='game'&&session}
 <div class="game-heading"><button class="back" onclick={menu}>← Home</button><span class="mode-badge">{session.mode==='daily'?(session.official?'Daily':'Practice'):session.mode==='trial'?'Time trial':session.mode==='pass'?'Pass & play':session.mode==='practice'?'Practice':'Endless'} · {LEVELS[session.puzzle.difficulty]}</span>{#if trial}<strong class:urgent={remaining<=10} class="timer">{timeText(remaining)}</strong>{:else}<span class="timer">{timeText(elapsed)}</span>{/if}</div>
 <div class="game-layout"><section class="play-area">
 {#if session.mode==='pass'&&match}<p class="turn-label">{match.players[session.duel?session.turn:session.player]}{session.duel?'’s turn':''} · Round {match.round}/{match.roundCount}</p>{/if}
 <div class="word-section"><span class="word-label">Target</span><div class="target-word" style="--n:{session.puzzle.length}">{session.puzzle.target.toLowerCase()}</div></div>
 <div class="drift-line" aria-hidden="true">↓</div>
 <div class="word-section"><span class="word-label">Current word</span><div class="word-editor" bind:this={editor} style="--n:{session.puzzle.length}" role="group" aria-label="Edit one letter" aria-describedby="editor-help">{#each draft.split('') as char,i}<button aria-label={'Letter '+(i+1)+': '+char+(char!==current[i]?', changed':'')} tabindex={cursor===i?0:-1} aria-pressed={cursor===i} class="letter" class:selected={cursor===i} class:changed={char!==current[i]} onclick={()=>selectTile(i)}>{char.toLowerCase()}</button>{/each}</div></div>
 <div class="definition">{#if draft!==current}<span class="accepted-label">{current.toLowerCase()} · </span>{/if}{#if definition}<span class="part">{definition.pos}</span><p>{definition.text}</p>{#if definition.source==='wiktionary'}<a class="definition-source" href={'https://en.wiktionary.org/wiki/'+encodeURIComponent(current.toLowerCase())+'#English'} target="_blank" rel="noopener noreferrer">Wiktionary</a>{/if}{:else if definitionLoading}<p class="muted" role="status">Loading definition…</p>{:else if definitionError}<p class="muted">Definition unavailable.</p><button class="report-link" onclick={()=>loadActiveDefinitions(session.puzzle.length)}>Retry definition</button>{:else}<p>No offline definition available.</p>{/if}<button class="report-link" onclick={()=>openWordReport(current,REPORT_REASONS[2],session.puzzle.rules)}>Report word</button></div>
 <div class="game-meta"><span>{session.moves} {session.moves===1?'move':'moves'}{session.hints?' + '+session.hints+(session.hints===1?' hint':' hints'):''}</span><span>Goal <strong>{session.puzzle.reference+2}</strong></span>{#if trial}<span>{trial.solved} solved{trial.totalPoints===null?'':' · '+trial.totalPoints+' pts'}</span>{:else if session.mode==='endless'&&session.series?.played}<span>{session.series.points} pts</span>{/if}</div>
 <div class="game-actions"><button class="secondary" disabled={session.history.length<=1||session.duel} onclick={undo}>Undo</button><button class="primary submit" onclick={submit}>Submit word</button><button class="secondary" disabled={session.mode==='trial'||session.duel||(session.mode==='pass'&&match?.style==='speed')} onclick={hint}>Hint</button></div>
 <div id="editor-help" class="sr-only">Use arrow keys to select a letter, type its replacement, and press Enter to submit. Backspace restores a letter. Escape resets the draft. Tab moves to other controls.</div>
 <div class="sr-only" role="status" aria-atomic="true">{announcement}</div>
 <div class="feedback"><span role="status" aria-atomic="true">{feedback||'Select a letter to change.'}</span>{#if rejectionReason}<button class="report-link rejection-report" onclick={()=>openWordReport(draft,rejectionReason,session.puzzle.rules)}>{rejectionReason===REPORT_REASONS[0]?'Report missing word':'Report classification'}</button>{:else if suggestedReportWord}<button class="report-link rejection-report" onclick={()=>openWordReport(suggestedReportWord,REPORT_REASONS[3],session.puzzle.rules)}>Report suggested word</button>{/if}</div>
 {#if settings.keyboard}<div class="keyboard" role="group" aria-label="On-screen keyboard">{#each keyRows as row,i}<div class="key-row">{#if i===2}<button class="key wide" onclick={resetDraft} aria-label="Reset letters">↺</button>{/if}{#each row.split('') as k}<button class="key" aria-label={k} onclick={()=>typeLetter(k)}>{k.toLowerCase()}</button>{/each}{#if i===2}<button class="key wide" onclick={backspace} aria-label="Backspace">⌫</button>{/if}</div>{/each}</div>{/if}
 <div class="bottom-actions">{#if session.mode==='endless'}<button class="textbutton" onclick={skipEndless}>Skip puzzle</button>{:else if session.mode==='trial'}<button class="textbutton" onclick={skipTrial}>Skip (5s)</button>{/if}{#if session.mode!=='trial'}<button class="textbutton" onclick={giveUp}>{session.duel?'Concede':'Give up'}</button>{/if}</div>
 </section><aside class="history panel"><button class="history-toggle" onclick={()=>historyOpen=!historyOpen} aria-expanded={historyOpen} aria-controls="route-history"><span>Your route <small>{session.history.length} {session.history.length===1?'word':'words'}</small></span><span>{historyOpen?'−':'+'}</span></button><ol id="route-history" hidden={!historyOpen}>{#each session.history as word,i}<li><span class="route-number">{i}</span><strong>{#each word.toLowerCase().split('') as letter,j}<span class:route-change={i>0&&word[j]!==session.history[i-1][j]}>{letter}</span>{/each}</strong></li>{/each}</ol></aside></div>
{:else if screen==='results'&&result}
 <button class="back" onclick={menu}>← Home</button><section class="result-page"><p class="eyebrow">{result.puzzle.start.toLowerCase()} → {result.puzzle.target.toLowerCase()}</p><h1>{result.solved?rating(result.score):'Unsolved'}</h1><div class="stat-grid"><div><strong class="move-total">{result.moves}{#if result.hints}{' '}<small class="hint-adjustment">+ {result.hints}</small>{/if}</strong><span>{result.hints?'Moves + hints':'Moves'}</span></div><div><strong>{result.puzzle.reference+2}</strong><span>Goal</span></div>{#if result.mode==='endless'}<div><strong>{pointsForRecord(result)}</strong><span>Points</span></div>{/if}<div><strong>{timeText(result.seconds)}</strong><span>Time</span></div></div>
 {#if result.mode==='endless'}{#if result.series}<div class="series-summary"><h2>{result.series.partial?'Session (available results)':'Session'}</h2><div class="series-stats"><span><strong>{result.series.points}</strong> points</span><span><strong>{result.series.solved}</strong> solved</span><span><strong>{(result.series.points/Math.max(1,result.series.played)).toFixed(1)}</strong> avg/puzzle</span>{#if result.series.skips}<span><strong>{result.series.skips}</strong> skipped</span>{/if}</div></div>{/if}<button class="primary" onclick={advanceEndless}>Next puzzle →</button>{:else}<button class="primary" onclick={menu}>Back to home</button>{/if}
 <div class="button-row"><button class="secondary" onclick={()=>openReview(result)}>Review route</button><button class="secondary" onclick={shareResult}>Share result</button></div>{#if result.mode==='endless'}<button class="textbutton end-session" onclick={()=>{endlessResult=null;menu();}}>End session</button>{/if}</section>
{:else if screen==='review'&&review}
 <button class="back" onclick={()=>navigate(reviewOrigin)}>← Back</button><h1 class="page-title">Puzzle review</h1><p class="muted">{review.puzzle.start.toLowerCase()} → {review.puzzle.target.toLowerCase()}</p><div class="review-grid"><section class="panel"><h2>Your route</h2><p class="muted">{review.moves} {review.moves===1?'move':'moves'}{#if review.hints} + {review.hints} {review.hints===1?'hint':'hints'}{/if} · Goal {review.puzzle.reference+2}</p><ol class="route-list">{#each review.history as w,i}<li>{#each w.toLowerCase().split('') as letter,j}<span class:route-change={i>0&&w[j]!==review.history[i-1][j]}>{letter}</span>{/each}</li>{/each}</ol></section><section class="panel"><h2>Shortest route</h2>{#if reviewPath.length}<p class="muted">{reviewPath.length-1} moves{reviewPath.length-1!==review.puzzle.optimal?' · Current dictionary':''}</p><ol class="route-list">{#each reviewPath as w}<li>{w.toLowerCase()}</li>{/each}</ol>{:else}<p class="muted">No route in the current dictionary.</p>{/if}</section></div>
{:else if screen==='handover'&&match}
 <section class="result-page"><p class="eyebrow">PASS & PLAY</p><h1>Pass the device.</h1><p class="muted">{match.players[match.turn]}, it's your turn.{match.style==='duel'?'':' Your opponent’s route stays hidden until you both finish.'}</p><button class="primary" onclick={handover}>I'm ready →</button><button class="textbutton" onclick={menu}>Home</button></section>
{:else if screen==='roundResult'&&match}
 <section class="result-page"><p class="eyebrow">Round {match.round} of {match.roundCount}</p><h1>{match.winner===null?'Draw':match.players[match.winner]+' wins'}</h1>
 {#each matchTotals(match.rounds) as t,i}<div class="panel match-score"><strong>{match.players[i]}</strong><span>{matchStanding(match.style,t,match.round)}</span></div>{/each}
 <button class="primary" onclick={nextMatchRound}>Next round →</button><button class="textbutton" onclick={menu}>Home</button></section>
{:else if screen==='matchResult'&&result}
 <section class="result-page"><p class="eyebrow">{result.reason} · {result.roundCount} {result.roundCount===1?'round':'rounds'}</p><h1>{result.winner===null?'Draw':result.players[result.winner]+' wins'}</h1>{#each result.totals as t,i}<div class="panel match-score"><strong>{result.players[i]}</strong><span>{matchStanding(result.style,t,result.roundCount)}</span></div>{/each}<button class="primary" onclick={()=>setup('pass')}>Play again</button><button class="textbutton" onclick={menu}>Home</button></section>
{:else if screen==='trialResult'&&result}
 <section class="result-page"><p class="eyebrow">TIME TRIAL COMPLETE</p><h1>{result.interrupted?'Trial ended.':"Time's up."}</h1><div class="stat-grid"><div><strong>{result.solved}</strong><span>Solved</span></div><div><strong>{result.totalPoints===null?'—':result.totalPoints}</strong><span>Points</span></div><div><strong>{result.skips}</strong><span>Skipped</span></div></div><button class="primary" onclick={()=>setup('trial')}>Play again</button><button class="textbutton" onclick={()=>{statsTab='trial';navigate('stats');}}>Local leaderboard</button></section>
{:else if screen==='stats'}
 <button class="back" onclick={menu}>← Home</button><h1 class="page-title">Your stats</h1>
 <Stats {records} {today} dictionaryVersion={data.version} bind:active={statsTab} onReview={openReview} onArchive={date=>{archiveDate=date;navigate('archive');}}/>
{:else if screen==='about'}
 <button class="back" onclick={menu}>← Home</button><h1 class="page-title">About Worddrift</h1>
 <section class="panel config about-panel">
  <p>A word puzzle by Mahoukan. Change one letter at a time to find your way from one word to another.</p>
  <p>No account is required. Progress is stored on your device, with optional Google Drive backup.</p>
  <dl class="about-details"><div><dt>Version</dt><dd>{APP_VERSION}</dd></div><div><dt>Dictionary</dt><dd>{data.version}</dd></div></dl>
  <h2>Licence</h2><p>Copyright © 2026 Mahoukan. PolyForm Strict License 1.0.0. Personal, educational and other permitted non-commercial uses are allowed.</p>
  <div class="about-links"><a href="./terms.html">Terms of use</a><a href="./license.txt">Full licence</a><a href="./notice.txt">Copyright and notices</a><a href="./privacy.html">Privacy policy</a></div>
  <h2>Credits &amp; feedback</h2><p>Dictionary data and third-party components retain their own licences.</p>
  <div class="about-links"><a href="./data/DICTIONARY-SOURCES.txt">Dictionary sources</a><a href="./licenses/newsreader-OFL.txt">Newsreader font</a><a href="./licenses/source-sans-3-OFL.txt">Source Sans 3 font</a><a href="./licenses/svelte-MIT.txt">Svelte licence</a><a href="https://github.com/Mahoukan/worddrift" target="_blank" rel="noreferrer">Project on GitHub ↗</a><button class="textbutton" onclick={()=>openWordReport()}>Report a word</button></div>
 </section>
{:else if screen==='settings'}
 <button class="back" onclick={menu}>← Home</button><h1 class="page-title">Settings</h1><section class="panel config"><h2>Appearance</h2><label class="field">Theme <select aria-label="Theme" value={settings.theme} onchange={e=>changeSetting('theme',e.target.value)}>{#each THEME_OPTIONS as [id,label]}<option value={id}>{label}</option>{/each}</select></label>{#if settings.theme==='custom'}<ThemeEditor saved={settings.customPalette} highContrast={settings.contrast} onSave={palette=>changeSetting('customPalette',palette)}/>{/if}<label class="field">Text size <select aria-label="Text size" value={settings.textSize} onchange={e=>changeSetting('textSize',e.target.value)}><option value="standard">Standard</option><option value="large">Large</option><option value="extra-large">Extra large</option></select></label><label class="toggle">High contrast <input type="checkbox" checked={settings.contrast} onchange={e=>changeSetting('contrast',e.target.checked)}/></label><label class="toggle">Reduce motion <input type="checkbox" checked={settings.reducedMotion} onchange={e=>changeSetting('reducedMotion',e.target.checked)}/></label><label class="toggle">On-screen keyboard <input type="checkbox" checked={settings.keyboard} onchange={e=>changeSetting('keyboard',e.target.checked)}/></label><label class="toggle">Expand history in game <input type="checkbox" checked={settings.history} onchange={e=>changeSetting('history',e.target.checked)}/></label></section>
 <section class="panel config"><h2>Feedback</h2><label class="toggle">Sound effects <input type="checkbox" checked={settings.sound} disabled={!gameFeedback.supportsSound} onchange={e=>changeSetting('sound',e.target.checked)}/></label><label class="toggle">Vibration <input type="checkbox" checked={settings.haptics} disabled={!gameFeedback.supportsHaptics} onchange={e=>changeSetting('haptics',e.target.checked)}/></label>{#if !gameFeedback.supportsHaptics}<p class="muted">Vibration is not supported in this browser.</p>{/if}{#if !gameFeedback.supportsSound}<p class="muted">Sound effects are not supported in this browser.</p>{/if}</section>
 <section class="panel config"><h2>Progress &amp; backup</h2><p class="muted">Progress is saved on this device, even offline.</p>
 <div class="cloud-panel">
  <div class="section-line"><h3>Google Drive</h3><span class="cloud-status" role="status">{driveView.busy?'Working…':driveView.connected?(driveView.review||driveView.paused?'Review needed':driveView.dirty?'Backup pending':'Connected'):driveView.enabled?'Reconnect required':'Not connected'}</span></div>
  {#if driveView.account}<p class="cloud-account">{driveView.account.email||driveView.account.name}</p>{/if}
  <p class="muted">{driveView.lastBackup?'Last confirmed backup: '+backupDate(driveView.lastBackup):'No confirmed backup from this device.'}</p>
  {#if !online}<p class="muted">Offline. Cloud backup will resume when connected and authorised.</p>{/if}
  {#if googleError&&!driveView.connected}<p class="cloud-error" role="status">{googleError}</p>{/if}
  {#if driveView.error}<p class="cloud-error" role="status">{driveView.error}</p>{:else if driveView.message}<p class="muted" role="status">{driveView.message}</p>{/if}
  {#if !driveView.connected}
   <button class="primary" disabled={!online||googlePreparing||driveView.busy} onclick={()=>connectDrive()}>{googlePreparing?'Loading Google…':driveView.busy?'Connecting…':driveView.enabled?'Reconnect Google Drive':googlePrepared?'Continue with Google':'Connect Google Drive'}</button>
  {:else}
   <label class="toggle">Automatic backup <input type="checkbox" checked={driveView.auto} onchange={e=>cloud.toggleAuto(e.target.checked)}/></label>
   {#if driveView.review||driveView.paused}
    <button class="secondary" disabled={driveView.busy||!online} onclick={confirmKeepLocal}>Back up this device separately</button>
   {:else}
    <button class="secondary" disabled={driveView.busy||!online||!driveView.ready} onclick={()=>cloud.backupNow()}>Back up now</button>
   {/if}
   <button class="textbutton" disabled={driveView.busy||!online} onclick={()=>cloud.refresh()}>Check for backups</button>
   {#if driveView.files.length}
    <label class="field">Saved Google Drive backups<select aria-label="Saved Google Drive backups" bind:value={selectedBackup} disabled={driveView.busy}>{#each driveView.files as file}<option value={file.id}>{fileLabel(file)}</option>{/each}</select></label>
    <button class="secondary" disabled={driveView.busy||!online||!selectedBackup} onclick={()=>confirmCloudUse('merge')}>Merge saved results</button>
    <button class="secondary" disabled={driveView.busy||!online||!selectedBackup} onclick={()=>confirmCloudUse('restore')}>Restore selected backup</button>
    <p class="muted">Merge keeps current settings and unfinished games; restore replaces this device’s progress. Other devices’ backup files are not overwritten.</p>
   {/if}
   <button class="textbutton" disabled={driveView.busy||!online} onclick={()=>connectDrive(true)}>Switch Google account</button>
  {/if}
  {#if driveView.enabled}<button class="textbutton danger" disabled={driveView.busy} onclick={()=>ask('Disconnect Google Drive on this device? Local progress and existing cloud backups will be kept.',()=>cloud.disconnect())}>Disconnect Google Drive</button>{/if}
  <p class="muted">Optional. Only Worddrift’s app-data storage and account identification are accessed. Access expires; reconnect to keep backing up. No password or access token is saved in persistent storage. <a href="./privacy.html">Privacy policy</a>.</p>
 </div>
 <p class="muted">{offlineReady?'Full dictionary available offline.':'Offline dictionary is not ready yet. Keep Worddrift open with a connection until it is cached.'}</p><button class="secondary" onclick={downloadBackup}>Export backup</button><label class="secondary file-button">Import backup<input type="file" accept=".json,application/json" disabled={driveView.busy} onchange={restoreBackup}/></label>{#if !installed}<button class="secondary" disabled={installing} onclick={install}>Install app</button>{/if}<button class="textbutton danger" disabled={driveView.busy} onclick={()=>ask('Delete all local progress and settings? Existing Google Drive backups will be kept.',()=>{cloud.pause();settings=defaultSettings();records=[];session=null;trial=null;match=null;endlessResult=null;recent=[];dictionaryNotice='';persist();feedback='Local progress reset.';})}>Reset progress</button></section>
 <section class="panel config"><h2>Dictionary</h2><p class="muted">{customWordCount.toLocaleString()} permitted words in custom games. Regional spellings, rare and scientific words remain included.</p>
 <label class="toggle">Slang & colloquial words <input type="checkbox" checked={!!(settings.dictionaryRules&CATEGORY.SLANG)} onchange={e=>changeDictionaryRule(CATEGORY.SLANG,e.target.checked)}/></label>
 <label class="toggle">Geographical names <input type="checkbox" checked={!!(settings.dictionaryRules&CATEGORY.GEO)} onchange={e=>changeDictionaryRule(CATEGORY.GEO,e.target.checked)}/></label>
 <label class="toggle">Profanity & vulgar words <input type="checkbox" checked={!!(settings.dictionaryRules&CATEGORY.VULGAR)} onchange={e=>changeDictionaryRule(CATEGORY.VULGAR,e.target.checked)}/></label>
 <p class="muted">Applies to new Endless and Pass &amp; Play sessions. Daily and Time Trial use fixed rules: slang on, places and profanity off. Identified discriminatory slurs, abbreviations, names and misspellings are excluded; classification is not exhaustive.</p><a class="textbutton" href="./data/DICTIONARY-SOURCES.txt" target="_blank" rel="noreferrer">Dictionary attribution ↗</a></section>
 <section class="panel config"><h2>Word reports</h2><p class="muted">Flag missing or unsuitable words and incorrect definitions. Reports stay on this device until you choose to open Google Forms.</p><button class="secondary" onclick={()=>openWordReport()}>Report a word</button><button class="secondary" onclick={()=>{reportError='';navigate('reports');}}>Saved reports ({wordReports.length})</button></section>
 <section class="panel config"><h2>About</h2><button class="secondary" onclick={()=>navigate('about')}>About Worddrift</button><a class="textbutton" href="./privacy.html">Privacy policy</a><a class="textbutton" href="./terms.html">Terms of use</a></section>
{:else if screen==='reports'}
 <button class="back" onclick={()=>navigate('settings')}>← Settings</button><h1 class="page-title">Saved word reports</h1>
 <section class="panel config"><p class="muted">{online?'Open a report in Google Forms, review the details and tap Submit. Then mark it submitted here.':'You are offline. Saved reports can be opened in Google Forms when you reconnect.'}</p>
 <button class="secondary" onclick={()=>openWordReport()}>Report a word</button>
 {#each wordReports as r (r.id)}
  <article class="saved-report"><div class="report-summary"><strong>{r.word}</strong><small>{r.reason} · {r.version}</small></div>{#if r.note}<p>{r.note}</p>{/if}
   <div class="report-actions">{#if online}<a class="secondary" href={reportFormUrl(r)} target="_blank" rel="noopener noreferrer">Open Google Form ↗</a>{:else}<button class="secondary" disabled>Offline</button>{/if}<button class="textbutton" disabled={reportBusy} onclick={()=>ask('Have you submitted this report in Google Forms?',()=>removeWordReport(r.id,true))}>Mark submitted</button><button class="textbutton danger" disabled={reportBusy} onclick={()=>requestRemoveReport(r.id)} aria-label={'Remove '+r.word+' report'}>Remove</button></div>
  </article>
 {:else}<p class="muted">No saved reports.</p>{/each}
 {#if wordReports.length}<button class="secondary" onclick={exportWordReports}>Export reports (.json)</button>{/if}
 {#if reportError}<p class="notice" role="alert">{reportError}</p>{/if}
 </section>
{:else if screen==='how'}
 <button class="back" onclick={menu}>← Home</button><h1 class="page-title">How to play</h1><section class="panel how"><h2>One letter. One move.</h2><p>Change one letter at a time until you reach the target. Every new word must exist in the dictionary.</p><div class="example">{#each ['pear','bear','boar','boat'] as w,i}<div>{#each w.split('') as c,j}<span class:example-change={i>0&&c!==['pear','bear','boar','boat'][i-1][j]}>{c}</span>{/each}</div>{/each}</div><p>Tap a letter or use the left and right arrow keys, then type its replacement. Press Enter to submit, Backspace to restore a letter, or Escape to reset the draft. Use Tab to reach other controls.</p><p>Invalid words do not cost a move. Undo puts you back one step without refunding the move. Hints affect your rating.</p><h2>Beat the goal</h2><p>Reach the target using fewer moves than the goal for a stronger rating. Hints count towards the rating. Daily puzzles show the rating alone; Endless, Time Trial and Score Match award points for completed puzzles.</p>{#each [-3,-2,-1,0,1,2,3] as s}<div class="list-row"><span>{rating(s)}</span><strong>{pointsForScore(s)} {pointsForScore(s)===1?'point':'points'}</strong></div>{/each}<div class="list-row"><span>Unsolved or skipped</span><strong>0 points</strong></div><button class="primary" onclick={()=>abandonCurrent(()=>begin(data.pools[0].find(p=>p.id==='v1-tutorial'),'practice'))}>Try the tutorial →</button></section>
{/if}
{#if feedback&&screen!=='game'}<div class="notice" role="status">{feedback}</div>{/if}
{#if dictionaryNotice}<p class="notice" role="status">{dictionaryNotice}</p>{/if}
{#if saveError}<p class="notice" role="alert">{saveError}</p>{/if}
</main>
<dialog class="modal install-dialog" bind:this={installDialog} aria-labelledby="install-title">
 <h2 id="install-title">Install Worddrift</h2>
 <p class="muted">Use your browser’s install option to open Worddrift like an app.</p>
 <dl class="install-steps">
  <div><dt>Android</dt><dd>Open the browser menu and choose Install app or Add to Home screen.</dd></div>
  <div><dt>iPhone &amp; iPad</dt><dd>In Safari, open the Share menu, choose Add to Home Screen, then Add. Enable Open as Web App if shown.</dd></div>
  <div><dt>Desktop</dt><dd>In a supported browser, use the install icon in the address bar or the browser’s install menu.</dd></div>
 </dl>
 <p class="muted">If the option isn’t available, open Worddrift in a supported browser. You can always play in your browser.</p>
 <button class="primary" onclick={()=>installDialog.close()}>Done</button>
</dialog>
{#if pending}<dialog class="modal" bind:this={confirmDialog} aria-labelledby="confirm-title" aria-describedby="confirm-description" oncancel={e=>{e.preventDefault();resolveConfirm(false);}}><h2 id="confirm-title">Are you sure?</h2><p id="confirm-description">{confirmText}</p><div class="button-row"><button class="secondary" onclick={()=>resolveConfirm(false)}>Cancel</button><button class="primary" onclick={()=>resolveConfirm(true)}>Confirm</button></div></dialog>{/if}

{#if reportEditor}
 <dialog class="report-dialog" bind:this={reportDialog} onclose={reportDialogClosed} oncancel={e=>{if(reportBusy)e.preventDefault();}} aria-labelledby="report-title">
  {#if reportSaved}
   <h2 id="report-title" tabindex="-1">Report saved</h2><p class="report-intro"><strong>{reportSaved.word}</strong> · {reportSaved.reason}</p>
   <p class="muted">{online?'Review and submit the pre-filled Google Form. Nothing has been sent yet.':'Saved offline. Open Saved reports in Settings when you reconnect.'}</p>
   <div class="report-dialog-actions">{#if online}<a class="primary" href={reportFormUrl(reportSaved)} target="_blank" rel="noopener noreferrer" onclick={()=>reportOpened=true}>Open Google Form ↗</a>{/if}
   {#if reportOpened}<button class="secondary" disabled={reportBusy} onclick={()=>removeWordReport(reportSaved.id,true)}>I've submitted it</button>{/if}<button class="secondary" disabled={reportBusy} onclick={closeWordReport}>Done</button></div>
  {:else}
   <h2 id="report-title">Report word</h2>
   <form class="report-form" onsubmit={saveReport}>
    <label class="field">Word <input bind:value={reportEditor.word} maxlength="8" pattern={'[A-Za-z]{3,8}'} required autocapitalize="none" autocomplete="off" spellcheck="false"/></label>
    <label class="field">Report reason <select aria-label="Report reason" bind:value={reportEditor.reason}>{#each REPORT_REASONS as reason}<option value={reason}>{reason}</option>{/each}</select></label>
    <label class="field">Additional details (optional) <textarea bind:value={reportEditor.note} maxlength={REPORT_NOTE_LIMIT} rows="3" placeholder="What should be corrected? Please avoid personal information."></textarea></label>
    <p class="muted report-context">{reportEditor.version} · {reportEditor.settings}</p>
    <p class="muted">Saved locally first. You can choose to submit it via Google Forms when online.</p>
    {#if session?.mode==='trial'||session?.mode==='pass'&&match?.style==='speed'}<p class="muted">The game clock keeps running.</p>{/if}
    <div class="button-row"><button type="button" class="secondary" disabled={reportBusy} onclick={closeWordReport}>Cancel</button><button type="submit" class="primary" disabled={reportBusy||!validReportWord(reportEditor.word)}>{reportBusy?'Saving…':'Save report'}</button></div>
   </form>
  {/if}
  {#if reportError}<p class="notice" role="alert">{reportError}</p>{/if}
 </dialog>
{/if}
