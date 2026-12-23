import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
const dir='dist';
// Monolithic source fixtures are for build QA only, never the deployed app.
for(const name of ['graph.json','definitions.json','wiktionary-definitions.json'])fs.rmSync(path.join(dir,'data',name),{force:true});
fs.mkdirSync(path.join(dir,'licenses'),{recursive:true});
for(const family of ['newsreader','source-sans-3'])fs.copyFileSync('node_modules/@fontsource-variable/'+family+'/LICENSE',path.join(dir,'licenses',family+'-OFL.txt'));
fs.copyFileSync('LICENSE',path.join(dir,'license.txt'));
fs.copyFileSync('NOTICE',path.join(dir,'notice.txt'));
fs.copyFileSync('node_modules/svelte/LICENSE.md',path.join(dir,'licenses','svelte-MIT.txt'));
const files=[];function visit(d){for(const item of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,item.name);if(item.isDirectory())visit(p);else if(item.name!=='sw.js')files.push(p);}}visit(dir);
const h=createHash('sha256');for(const p of files.sort()){h.update(p);h.update(fs.readFileSync(p));}const version=h.digest('hex').slice(0,12);
const list=files.map(p=>'./'+p.replace(/^dist\//,''));
const immutablePattern=/^\.\/data\/(?:graph|definitions-[3-8]|wiktionary-definitions-[3-8])\.[a-f0-9]{16}\.json$/;
const dictionary=list.filter(p=>immutablePattern.test(p)),shell=list.filter(p=>!immutablePattern.test(p));
if(dictionary.length!==13)throw Error('Expected graph and 12 definition packs, got '+dictionary.length);
fs.writeFileSync('dist/sw.js',`const CACHE='worddrift-shell-${version}',DICTIONARY='worddrift-dictionary-v1';
const SHELL=${JSON.stringify(shell)},PACKS=${JSON.stringify(dictionary)};
const absolute=p=>new URL(p,self.registration.scope).href;
const packed=/\\/data\\/(?:graph|definitions-[3-8]|wiktionary-definitions-[3-8])\\.[a-f0-9]{16}\\.json$/;
const manifest=absolute('./__worddrift_dictionary_manifest__');
async function fillPacks(dict){
 await Promise.all(PACKS.map(async p=>{
  const url=absolute(p);if(await dict.match(url))return;
  const response=await fetch(url,{cache:'force-cache'});
  if(!response.ok)throw Error('Dictionary pack unavailable: '+p);
  await dict.put(url,response);
 }));
}
async function fillShell(shell){
 const missing=(await Promise.all(SHELL.map(async p=>await shell.match(absolute(p))?null:p))).filter(Boolean);
 if(missing.length)await shell.addAll(missing.map(p=>new Request(absolute(p),{cache:p.startsWith('./assets/')?'force-cache':'reload'})));
}
// Install atomically with respect to activation. Unchanged dictionary packs
// are shared across releases instead of being downloaded and stored again.
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const [shell,dict]=await Promise.all([caches.open(CACHE),caches.open(DICTIONARY)]);
 await Promise.all([fillShell(shell),fillPacks(dict)]);
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 // Retain the prior dictionary generation for a still-open older tab, but
 // remove obsolete shell caches and older packs. Normally all pack hashes
 // remain identical across app-only releases.
 const dict=await caches.open(DICTIONARY);
 let previous=[];try{const old=await dict.match(manifest);if(old)previous=(await old.json()).current||[];}catch{}
 const current=PACKS.map(absolute),keep=new Set([manifest,...current,...previous]);
 await dict.put(manifest,new Response(JSON.stringify({current}),{headers:{'Content-Type':'application/json'}}));
 await Promise.all((await dict.keys()).filter(r=>!keep.has(r.url)).map(r=>dict.delete(r)));
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('worddrift-')&&k!==CACHE&&k!==DICTIONARY).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 if(e.request.mode==='navigate'){
  const url=new URL(e.request.url);url.search='';url.hash='';
  const page=url.href===self.registration.scope?absolute('./index.html'):SHELL.some(p=>absolute(p)===url.href)?url.href:null;
  if(page)e.respondWith(caches.open(CACHE).then(c=>c.match(page)).then(r=>r||fetch(e.request)));
  return;
 }
 if(packed.test(new URL(e.request.url).pathname)){
  e.respondWith((async()=>{
   const dict=await caches.open(DICTIONARY),cached=await dict.match(e.request);if(cached)return cached;
   const response=await fetch(e.request);
   // Restore a known pack when online if the browser evicted its cache.
   if(response.ok&&PACKS.some(p=>absolute(p)===e.request.url))try{await dict.put(e.request,response.clone());}catch{}
   return response;
  })());return;
 }
 e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));
});
self.addEventListener('message',e=>{
 if(e.data?.type!=='WORDDRIFT_OFFLINE_STATUS'||!e.ports[0])return;
 e.waitUntil((async()=>{
  const [shell,dict]=await Promise.all([caches.open(CACHE),caches.open(DICTIONARY)]);
  const graphKnown=PACKS.includes('./'+e.data.graph);
  if(graphKnown&&e.data.repair)await Promise.all([fillShell(shell),fillPacks(dict)]);
  const ready=graphKnown&&(await Promise.all([...SHELL.map(p=>shell.match(absolute(p))),...PACKS.map(p=>dict.match(absolute(p)))])).every(Boolean);
  e.ports[0].postMessage({ready:!!ready});
 })().catch(()=>e.ports[0].postMessage({ready:false})));
});\n`);
console.log('Offline cache',version,shell.length,'shell files,',dictionary.length,'reusable dictionary packs');
