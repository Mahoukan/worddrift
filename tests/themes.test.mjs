import test from 'node:test';
import assert from 'node:assert/strict';
import {THEME_OPTIONS,CUSTOM_DEFAULT,hexColor,contrastRatio,paletteErrors,normalizePalette,normalizeThemeSettings,resolveTheme,paletteFromPreset,paletteStyle} from '../src/themes.js';

test('theme migration retains old selections, defaults to System, and replaces dark green with black',()=>{
 assert.equal(normalizeThemeSettings({theme:'dark'}).theme,'dark');
 assert.deepEqual(normalizeThemeSettings({theme:'unknown'}),{theme:'system',customPalette:CUSTOM_DEFAULT});
 assert.equal(resolveTheme({theme:'dark'}).palette.bg,'#000000');
 assert.equal(resolveTheme({theme:'system'},true).palette.bg,'#000000');
 assert.equal(resolveTheme({theme:'system'},false).palette.bg,'#f6f4ed');
 assert.equal(resolveTheme({theme:'forest'}).palette.bg,'#20251f');
 assert.equal(resolveTheme({theme:'dark',contrast:true}).palette.ink,'#ffffff');
 assert.equal(hexColor('#ABC'),'#aabbcc');
 assert.equal(hexColor('var(--ink)'),null);
});
test('custom colours require readable text and buttons and invalid imports are normalized',()=>{
 assert.deepEqual(paletteErrors(CUSTOM_DEFAULT),[]);
 const p={background:'#101820',text:'#f0f0f0',button:'#b1d9ff',buttonText:'#102030'};
 assert.deepEqual(normalizePalette(p),p);
 assert.equal(paletteErrors({...p,text:p.background}).length,1);
 assert.equal(paletteErrors({...p,buttonText:p.button}).length,1);
 assert.deepEqual(normalizePalette({...p,buttonText:p.button}),CUSTOM_DEFAULT);
 assert.equal(paletteErrors({...p,buttonText:'red'}).length,1);
 assert.deepEqual(paletteFromPreset('dark'),{background:'#000000',text:'#f1f1f1',button:'#e6e6e6',buttonText:'#141414'});
});
test('custom button colours can be independent of accent; a low-contrast button gets a visible outline',()=>{
 const p={background:'#ffffff',text:'#222222',button:'#eeeeee',buttonText:'#111111'};
 const {palette,scheme}=resolveTheme({theme:'custom',customPalette:p});
 assert.equal(scheme,'light');assert.equal(palette.button,p.button);assert.equal(palette['button-text'],p.buttonText);
 assert.equal(palette.accent,p.text);
 assert.ok(contrastRatio(palette['button-outline'],palette.bg)>=3);
 assert.match(paletteStyle(palette),/--button:#eeeeee/);
});
test('all built-in palettes and representative custom palettes have readable text and controls',()=>{
 const samples=[
  ...THEME_OPTIONS.filter(([id])=>id!=='custom').flatMap(([theme])=>[false,true].flatMap(contrast=>[false,true].map(dark=>resolveTheme({theme,contrast},dark).palette))),
  ...[
   {background:'#ffffff',text:'#777676',button:'#142233',buttonText:'#eeeeee'},
   {background:'#080808',text:'#b0b0b0',button:'#ffb7a2',buttonText:'#111111'},
   {background:'#777777',text:'#000000',button:'#ffffff',buttonText:'#000000'},
   {background:'#0f1830',text:'#fffafa',button:'#4037b9',buttonText:'#ffffff'},
   {background:'#ffead7',text:'#482a20',button:'#e2ceb9',buttonText:'#352010'}
  ].map(customPalette=>resolveTheme({theme:'custom',customPalette}).palette)
 ];
 for(const p of samples){
  for(const field of ['ink','muted','accent'])assert.ok(contrastRatio(p.bg,p[field])>=4.5,JSON.stringify({field,p}));
  assert.ok(contrastRatio(p.button,p['button-text'])>=4.5);
  assert.ok(contrastRatio(p.bg,p['control-line'])>=3);
  assert.ok(contrastRatio(p.bg,p['button-outline'])>=3);
  assert.ok(contrastRatio(p.key,p.ink)>=4.5);
  assert.ok(contrastRatio(p.hover,p.accent)>=4.5);
  assert.ok(contrastRatio(p.surface,p.ink)>=4.5);
 }
});
test('high contrast overrides custom colours without modifying the saved palette',()=>{
 const customPalette={background:'#101820',text:'#f0f0f0',button:'#b1d9ff',buttonText:'#102030'};
 const settings={theme:'custom',customPalette,contrast:true};
 assert.equal(resolveTheme(settings).palette.bg,'#000000');
 assert.equal(resolveTheme({...settings,contrast:false}).palette.bg,customPalette.background);
 assert.deepEqual(settings.customPalette,customPalette);
});
