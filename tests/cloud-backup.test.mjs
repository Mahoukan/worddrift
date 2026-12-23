import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudBackup,CLOUD_PREF_KEY} from '../src/cloud-backup.js';
import {encodeBackup,decodeBackup,mergeBackup} from '../src/backup-data.js';
import {createDriveAPI,DRIVE_SCOPE,CLIENT_ID,BACKUP_NAME,DriveError} from '../src/drive-api.js';
const puzzle={id:'p',start:'PEAR',target:'BOAT',length:4,difficulty:0,reference:3,dictionary:'dictionary-8'};
const row=(id,extra={})=>({id,mode:'daily',puzzle,history:['PEAR','BEAR','BOAR','BOAT'],solved:true,score:-2,moves:3,hints:0,seconds:20,date:'2026-12-23',official:true,countsForStreak:true,...extra});
const state=(records=[],extra={})=>({settings:{theme:'black'},records,session:null,match:null,trial:null,recent:[],endlessResult:null,...extra});
function setup({storageMap=new Map(),accounts=new Map(),profile='A',initial=state(),failure=null}={}){
 let now=Date.parse('2026-12-23T00:00:00Z'),seq=0,snapshot=initial,selected=profile,fail=failure,network=true,writes=0,auths=0;
 const storage={getItem:k=>storageMap.get(k)??null,setItem:(k,v)=>storageMap.set(k,v)};
 const files=()=>{if(!accounts.has(selected))accounts.set(selected,new Map());return accounts.get(selected);};
 function insert(record=state([row('remote')]),slot='other',id='remote'){
  const meta={id,version:'1',modifiedTime:new Date(now+=1000).toISOString(),appProperties:{kind:'worddrift-v1',slot,records:String(record.records.length)}};
  files().set(id,{meta,data:JSON.parse(encodeBackup(record))});return meta;
 }
 const timers=new Map();let timer=0;
 const api={
  async account(){if(fail==='auth')throw new DriveError(403,'Access denied.');return {id:selected,email:selected+'@example.test'};},
  async list(){if(fail==='list')throw new DriveError(0,'Offline');return [...files().values()].map(v=>structuredClone(v.meta)).sort((a,b)=>Date.parse(b.modifiedTime)-Date.parse(a.modifiedTime));},
  async read(token,file){if(fail==='read')throw new DriveError(404,'Missing');return structuredClone(files().get(file.id).data);},
  async write(token,{file,slot,body,records}){
   if(fail==='expired')throw new DriveError(401,'Expired');
   if(fail==='upload')throw new DriveError(503,'Upload interrupted');
   if(typeof fail==='function')await fail();
   writes++;const id=file?.id||'file-'+(++seq)+'-'+slot;
   const meta={id,version:String(Number(files().get(id)?.meta.version||0)+1),modifiedTime:new Date(now+=1000).toISOString(),appProperties:{kind:'worddrift-v1',slot,records:String(records)}};
   files().set(id,{meta,data:JSON.parse(body)});return meta;
  }
 };
 const cloud=createCloudBackup({api,authorize:async()=>{auths++;return {accessToken:'private-token',expiresAt:now+3600000};},storage,getSnapshot:()=>snapshot,applySnapshot:async s=>{snapshot=s;cloud.noteChange(s);},clock:()=>now,unique:()=>String(++seq),fingerprint:async body=>body.length+':'+body,online:()=>network,setTimer:(fn,ms)=>{timers.set(++timer,{fn,ms});return timer;},clearTimer:key=>timers.delete(key)});
 cloud.initial(snapshot);
 return {cloud,storageMap,accounts,insert,files,timers,get writes(){return writes;},get auths(){return auths;},get snapshot(){return snapshot;},set(s){snapshot=s;cloud.noteChange(s);},switchAccount:p=>selected=p,fail:v=>fail=v,advance:ms=>now+=ms,online:v=>network=v};
}
test('first connection creates one private backup, changes are batched and no token is persisted',async()=>{
 const f=setup();await f.cloud.connect();assert.equal(f.cloud.state().connected,true);assert.equal(f.cloud.state().dirty,true);assert.equal(f.timers.size,1);
 assert.equal(await f.cloud.backupNow(),true);assert.equal(f.writes,1);assert.equal(f.cloud.state().dirty,false);
 await f.cloud.backupNow();assert.equal(f.writes,1);
 f.set(state([row('1')]));f.set(state([row('2')]));assert.equal(f.timers.size,1);
 await f.cloud.backupNow();assert.equal(f.writes,2);assert.equal(f.files().size,1);
 assert.equal([...f.files().values()][0].data.records[0].id,'2');
 assert.doesNotMatch(f.storageMap.get(CLOUD_PREF_KEY),/private-token/);
});
test('existing backups are never overwritten on first connection and merge keeps local settings',async()=>{
 const f=setup({initial:state([row('local')])});const remote=f.insert();
 await f.cloud.connect();assert.equal(f.cloud.state().review,true);assert.equal(await f.cloud.backupNow(),false);assert.equal(f.writes,0);
 assert.equal(await f.cloud.useBackup(remote.id,'merge'),true);assert.equal(f.snapshot.records.length,2);assert.equal(f.snapshot.records.find(r=>r.id==='remote').official,false);
 await f.cloud.backupNow();assert.equal(f.files().size,2);assert.equal(f.files().get(remote.id).data.records[0].official,true);
});
test('a newer remote backup pauses automatic writes; explicit local fork preserves both',async()=>{
 const f=setup();await f.cloud.connect();await f.cloud.backupNow();const original=[...f.files().keys()][0];
 f.insert();f.set(state([row('local')]));assert.equal(await f.cloud.backupNow(),false);
 assert.equal(f.cloud.state().review,true);assert.equal(f.files().get(original).meta.version,'1');
 f.cloud.keepLocal();await new Promise(r=>setImmediate(r));assert.equal(f.files().size,3);
});
test('an unexpected backup appearing between first list and first upload is reviewed',async()=>{
 const f=setup();await f.cloud.connect();f.insert();assert.equal(await f.cloud.backupNow(),false);assert.equal(f.cloud.state().review,true);assert.equal(f.writes,0);
});
test('reconnect compares account and known revisions and never uploads to a different account without review',async()=>{
 const f=setup();await f.cloud.connect();await f.cloud.backupNow();f.switchAccount('B');
 await f.cloud.connect({switchAccount:true});assert.equal(f.cloud.state().review,true);assert.equal(f.files().size,0);assert.equal(await f.cloud.backupNow(),false);
 f.cloud.keepLocal();await new Promise(r=>setImmediate(r));assert.equal(f.files().size,1);assert.equal(f.accounts.get('A').size,1);
});
test('reconnect with the same unchanged backup resumes without rewriting and expiry is detected',async()=>{
 const a=setup();await a.cloud.connect();await a.cloud.backupNow();const b=setup({storageMap:a.storageMap,accounts:a.accounts});assert.equal(b.cloud.state().connected,false);assert.equal(b.cloud.state().dirty,false);
 await b.cloud.connect();assert.equal(b.cloud.state().ready,true);assert.equal(b.cloud.state().dirty,false);assert.equal(await b.cloud.backupNow(),true);assert.equal(b.writes,0);
 b.advance(3600000);b.cloud.checkExpiry();assert.equal(b.cloud.state().connected,false);b.set(state([row('new')]));assert.equal(b.auths,1);assert.equal(b.cloud.state().dirty,true);
});
test('expired or failed uploads keep local progress and never report success',async()=>{
 const f=setup({initial:state([row('local')])});await f.cloud.connect();f.fail('upload');assert.equal(await f.cloud.backupNow(),false);
 assert.equal(f.cloud.state().dirty,true);assert.equal(f.cloud.state().lastBackup,null);assert.equal(f.snapshot.records.length,1);
 f.fail('expired');assert.equal(await f.cloud.backupNow(),false);assert.equal(f.cloud.state().connected,false);assert.equal(f.snapshot.records[0].id,'local');
});
test('reset pauses auto backup across reloads and does not remove the prior file',async()=>{
 const a=setup({initial:state([row('local')])});await a.cloud.connect();await a.cloud.backupNow();a.cloud.pause();a.set(state());assert.equal(await a.cloud.backupNow(),false);
 const b=setup({storageMap:a.storageMap,accounts:a.accounts});await b.cloud.connect();assert.equal(b.cloud.state().review,true);assert.equal(b.files().size,1);assert.equal([...b.files().values()][0].data.records.length,1);
});
test('disconnect keeps previous files and disables prompts and backup',async()=>{
 const f=setup();await f.cloud.connect();await f.cloud.backupNow();f.cloud.disconnect();assert.equal(f.cloud.state().enabled,false);assert.equal(f.cloud.state().connected,false);f.set(state([row('new')]));assert.equal(f.timers.size,0);assert.equal(f.files().size,1);
});
test('restore validates payload and never mutates local state on missing/malformed data',async()=>{
 const f=setup({initial:state([row('local')])});const remote=f.insert();await f.cloud.connect();f.fail('read');assert.equal(await f.cloud.useBackup(remote.id,'restore'),false);assert.equal(f.snapshot.records[0].id,'local');
 f.fail(null);f.files().get(remote.id).data={wrong:true};assert.equal(await f.cloud.useBackup(remote.id,'restore'),false);assert.equal(f.snapshot.records[0].id,'local');
 f.files().get(remote.id).data=JSON.parse(encodeBackup(state([row('remote')],{settings:{theme:'forest'}})));assert.equal(await f.cloud.useBackup(remote.id,'restore'),true);assert.equal(f.snapshot.records[0].id,'remote');assert.equal(f.snapshot.settings.theme,'forest');
});
test('merge deduplicates attempt IDs, retains complete histories and resolves daily conflicts',()=>{
 const local=state([row('1'),{...row('2',{date:'2026-12-22'}),history:undefined}]);
 const remote=state([row('1'),row('2',{date:'2026-12-22'}),row('3'),row('4',{date:'2026-12-21'})],{settings:{theme:'forest'}});
 const merged=mergeBackup(local,remote);assert.equal(merged.added,2);assert.equal(merged.conflicts,1);assert.equal(merged.snapshot.records.length,4);
 assert.equal(merged.snapshot.records.find(r=>r.id==='2').history.length,4);assert.equal(merged.snapshot.records.find(r=>r.id==='3').official,false);assert.equal(merged.snapshot.settings.theme,'black');
 assert.throws(()=>decodeBackup({version:1,settings:{},records:[null]}));
 assert.deepEqual(decodeBackup(JSON.parse(encodeBackup(remote))),remote);
});
test('Drive REST requests use appDataFolder, narrow bearer auth and multipart JSON',async()=>{
 const seen=[];const api=createDriveAPI(async(url,options)=>{seen.push({url:new URL(url),options});const u=new URL(url);
  if(u.pathname.endsWith('/about'))return Response.json({user:{permissionId:'account',emailAddress:'a@example.test'}});
  if(options.method==='POST'||options.method==='PATCH')return Response.json({id:'file',version:'1',modifiedTime:'2026-12-23T00:00:00Z',appProperties:{kind:'worddrift-v1',slot:'slot'}});
  if(u.searchParams.get('alt')==='media')return Response.json(JSON.parse(encodeBackup(state())));
  return Response.json({files:[]});
 });
 const token='token';assert.equal((await api.account(token)).id,'account');await api.list(token);
 await api.write(token,{slot:'slot',body:encodeBackup(state()),records:0});await api.write(token,{slot:'slot',file:{id:'file'},body:encodeBackup(state()),records:0});await api.read(token,{id:'file'});
 assert.equal(seen[1].url.searchParams.get('spaces'),'appDataFolder');assert.match(seen[1].url.searchParams.get('q'),new RegExp(BACKUP_NAME.replaceAll('.','\\.')));
 assert.match(await seen[2].options.body.text(),/"parents":\["appDataFolder"\]/);assert.doesNotMatch(await seen[3].options.body.text(),/"parents"/);
 assert.equal(seen[3].options.method,'PATCH');assert.ok(seen.every(x=>x.options.headers.Authorization==='Bearer token'&&x.options.cache==='no-store'&&x.options.credentials==='omit'));
 assert.equal(DRIVE_SCOPE,'https://www.googleapis.com/auth/drive.appdata');assert.match(CLIENT_ID,/\.apps\.googleusercontent\.com$/);
});
