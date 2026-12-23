// Theme choices are local preferences, not game rules. All colours are opaque RGB.
export const THEME_OPTIONS=Object.freeze([
 ['system','System'],['light','Light'],['dark','Black'],['forest','Forest'],['custom','Custom']
]);
const presets={
 light:{bg:'#f6f4ed',ink:'#262b25',muted:'#646b60',line:'#d5d5c9','control-line':'#858b7f',accent:'#3d5944',button:'#3d5944','button-text':'#ffffff',key:'#e9e8de',hover:'#e8e9df',surface:'#fdfcf7',danger:'#994e42'},
 dark:{bg:'#000000',ink:'#f1f1f1',muted:'#b4b4b4',line:'#363636','control-line':'#858585',accent:'#e6e6e6',button:'#e6e6e6','button-text':'#141414',key:'#1c1c1c',hover:'#262626',surface:'#141414',danger:'#f0a59b'},
 forest:{bg:'#20251f',ink:'#f1f0e7',muted:'#adb4a6',line:'#424b40','control-line':'#828d7f',accent:'#b9cdb1',button:'#b9cdb1','button-text':'#1d2c20',key:'#30372e',hover:'#373e34',surface:'#2a3028',danger:'#e4a49b'}
};
const highPresets={
 light:{...presets.light,ink:'#101610',muted:'#333e30',line:'#70786b','control-line':'#454f41',accent:'#244b33',button:'#244b33',key:'#e3e5da',hover:'#e1e5d9',danger:'#842d24'},
 dark:{...presets.dark,ink:'#ffffff',muted:'#dedede',line:'#a5a5a5','control-line':'#c5c5c5',accent:'#ffffff',button:'#ffffff','button-text':'#000000',key:'#252525',hover:'#303030',danger:'#ffc0b5'},
 forest:{...presets.forest,ink:'#fffef7',muted:'#d2d9cb',line:'#a3ac9d','control-line':'#c1cbb9',accent:'#d0ebc5',button:'#d0ebc5','button-text':'#142415',key:'#394337',hover:'#3c473a',danger:'#ffc0b5'}
};
export function paletteFromPreset(name='light'){
 const p=presets[name]||presets.light;
 return {background:p.bg,text:p.ink,button:p.button,buttonText:p['button-text']};
}
export const CUSTOM_DEFAULT=Object.freeze(paletteFromPreset());
const fields=Object.keys(CUSTOM_DEFAULT);
export function hexColor(value){
 if(typeof value!=='string')return null;
 const hex=value.trim().toLowerCase();
 if(/^#[0-9a-f]{6}$/.test(hex))return hex;
 if(/^#[0-9a-f]{3}$/.test(hex))return '#'+[...hex.slice(1)].map(c=>c+c).join('');
 return null;
}
function rgb(value){return hexColor(value)?.slice(1).match(/../g).map(v=>parseInt(v,16));}
export function luminance(colour){
 const c=rgb(colour);if(!c)return NaN;
 const [r,g,b]=c.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b;
}
export function contrastRatio(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function paletteErrors(p){
 if(!p||fields.some(k=>!hexColor(p[k])))return ['Enter valid colours.'];
 const errors=[];
 if(contrastRatio(p.background,p.text)<4.5)errors.push('Background and text need stronger contrast.');
 if(contrastRatio(p.button,p.buttonText)<4.5)errors.push('Button colour and button text need stronger contrast.');
 return errors;
}
export function normalizePalette(p){
 const candidate=Object.fromEntries(fields.map(k=>[k,hexColor(p?.[k])||CUSTOM_DEFAULT[k]]));
 return paletteErrors(candidate).length?{...CUSTOM_DEFAULT}:candidate;
}
export function normalizeThemeSettings(s={}){
 return {theme:THEME_OPTIONS.some(([id])=>id===s?.theme)?s.theme:'system',customPalette:normalizePalette(s?.customPalette)};
}
function mix(a,b,t){
 const x=rgb(a),y=rgb(b);
 return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('');
}
// Keep text contrast on secondary surfaces, even for a palette exactly at the threshold.
function safeSurface(bg,ink,amount){
 for(let f=amount;f>.001;f*=.5){
  const c=mix(bg,ink,f);if(contrastRatio(c,ink)>=4.5)return c;
 }
 return bg;
}
function readableMix(bg,ink,amount,minimum,surfaces=[bg]){
 for(let f=amount;f<=1;f+=.05){
  const c=mix(bg,ink,Math.min(1,f));if(surfaces.every(s=>contrastRatio(s,c)>=minimum))return c;
 }
 return ink;
}
function schemeFor(background){return luminance(background)<.179?'dark':'light';}
function customColours(p){
 const {background:bg,text:ink,button,buttonText}=normalizePalette(p);
 const key=safeSurface(bg,ink,.1),hover=safeSurface(bg,ink,.15),surface=safeSurface(bg,ink,.045);
 const surfaces=[bg,key,hover,surface],control=readableMix(bg,ink,.4,3,surfaces);
 const accent=surfaces.every(s=>contrastRatio(s,button)>=4.5)?button:ink;
 const muted=readableMix(bg,ink,.6,4.5,surfaces);
 const red=schemeFor(bg)==='dark'?'#ffc0b5':'#842d24';
 return {bg,ink,muted,line:mix(bg,ink,.24),'control-line':control,accent,button,'button-text':buttonText,
  'button-outline':contrastRatio(bg,button)>=3?button:control,key,hover,surface,danger:surfaces.every(s=>contrastRatio(s,red)>=4.5)?red:ink};
}
// High contrast takes priority over a custom palette, without deleting the chosen colours.
export function resolveTheme(settings={},systemDark=false){
 const {theme,customPalette}=normalizeThemeSettings(settings);
 let name=theme==='system'?(systemDark?'dark':'light'):theme;
 if(name==='custom'&&settings.contrast)name=schemeFor(customPalette.background);
 const palette=name==='custom'?customColours(customPalette):{...(settings.contrast?highPresets[name]:presets[name])};
 palette['button-outline']??=palette.button;
 return {scheme:schemeFor(palette.bg),palette};
}
export function paletteStyle(palette){return Object.entries(palette).map(([name,value])=>'--'+name+':'+value).join(';');}
