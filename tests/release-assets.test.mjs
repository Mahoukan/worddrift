import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
test('release version, licence and changelog agree',()=>{
 const pkg=json('package.json'),lock=json('package-lock.json');
 assert.equal(pkg.version,lock.version);
 assert.equal(pkg.version,lock.packages[''].version);
 assert.equal(pkg.license,'SEE LICENSE IN LICENSE');
 assert.match(fs.readFileSync('CHANGELOG.md','utf8'),new RegExp(pkg.version.replaceAll('.','\\.')));
 assert.match(fs.readFileSync('LICENSE','utf8'),/^# PolyForm Strict License 1\.0\.0/);
 assert.match(fs.readFileSync('NOTICE','utf8'),/Copyright © 2026 Mahoukan/);
 assert.match(fs.readFileSync('NOTICE','utf8'),/retain their respective licences/);
 assert.match(fs.readFileSync('LICENSE','utf8'),/other than distributing the software or\s+making changes or new works/);
});
test('PWA manifest has correctly sized icon files',()=>{
 const manifest=json('public/manifest.webmanifest');
 assert.equal(manifest.id,'./');
 assert.equal(manifest.start_url,'./');
 assert.equal(manifest.scope,'./');
 for(const [purpose,size] of [['any',192],['any',512],['maskable',512]]){
  const icon=manifest.icons.find(i=>i.purpose===purpose&&i.sizes===size+'x'+size);
  assert.ok(icon);
  const buffer=fs.readFileSync('public/'+icon.src);
  assert.equal(buffer.toString('hex',0,8),'89504e470d0a1a0a');
  assert.equal(buffer.readUInt32BE(16),size);
  assert.equal(buffer.readUInt32BE(20),size);
 }
 const apple=fs.readFileSync('public/apple-touch-icon.png');
 assert.equal(apple.readUInt32BE(16),180);
 assert.equal(apple.readUInt32BE(20),180);
});
test('public pages link to the local terms/privacy and attribution',()=>{
 const privacy=fs.readFileSync('public/privacy.html','utf8');
 const terms=fs.readFileSync('public/terms.html','utf8');
 assert.match(privacy,/drive\.appdata/);
 assert.match(privacy,/href="\.\/terms\.html"/);
 assert.match(terms,/href="\.\/license\.txt"/);
 assert.match(terms,/href="\.\/notice\.txt"/);
 assert.match(terms,/PolyForm Strict License 1\.0\.0/);
 assert.match(terms,/href="\.\/privacy\.html"/);
 assert.match(terms,/href="\.\/data\/DICTIONARY-SOURCES\.txt"/);
});
