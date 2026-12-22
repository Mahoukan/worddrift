import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
const dir='dist';
// Include the license notices alongside the redistributable font assets.
fs.mkdirSync(path.join(dir,'licenses'),{recursive:true});
for(const family of ['newsreader','source-sans-3'])fs.copyFileSync('node_modules/@fontsource-variable/'+family+'/LICENSE',path.join(dir,'licenses',family+'-OFL.txt'));
const files=[];function visit(d){for(const item of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,item.name);if(item.isDirectory())visit(p);else if(item.name!=='sw.js')files.push(p);}}visit(dir);
const h=createHash('sha256');for(const p of files.sort()){h.update(p);h.update(fs.readFileSync(p));}const version=h.digest('hex').slice(0,12);
const list=files.map(p=>'./'+p.replace(/^dist\//,''));
fs.writeFileSync('dist/sw.js',`const CACHE='worddrift-${version}',ASSETS=${JSON.stringify(list)};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('worddrift-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;if(e.request.mode==='navigate'){e.respondWith(caches.open(CACHE).then(c=>c.match('./index.html')).then(r=>r||fetch(e.request)));return;}e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));});
`);
console.log('Offline cache',version,files.length,'files');
