// Accessibility preferences are optional, device-local and backwards compatible.
export const ACCESSIBILITY_DEFAULTS=Object.freeze({
 textSize:'standard',contrast:false,reducedMotion:false,sound:false,haptics:false
});
export function normalizeAccessibility(settings={}){
 return {
  textSize:['standard','large','extra-large'].includes(settings?.textSize)?settings.textSize:'standard',
  contrast:settings?.contrast===true,reducedMotion:settings?.reducedMotion===true,
  sound:settings?.sound===true,haptics:settings?.haptics===true
 };
}

// Keep global game shortcuts out of other controls and IME input.
// On a selected letter, Enter deliberately submits; regular buttons retain native activation.
export function gameKeyAction(event,scope='page'){
 if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||scope==='control')return null;
 const {key}=event;
 if(/^[a-z]$/i.test(key))return {type:'letter',letter:key.toUpperCase()};
 if(scope==='keyboard')return null;
 if(key==='Enter')return {type:'submit'};
 if(key==='Backspace'||key==='Delete')return {type:'backspace'};
 if(key==='ArrowLeft')return {type:'move',delta:-1};
 if(key==='ArrowRight')return {type:'move',delta:1};
 if(key==='Home'&&scope==='editor')return {type:'edge',end:false};
 if(key==='End'&&scope==='editor')return {type:'edge',end:true};
 if(key==='Escape'&&scope==='editor')return {type:'reset'};
 return null;
}

// Short synthesized tones avoid an audio download. Nothing plays automatically;
// the caller invokes this only for a deliberate game action or settings toggle.
const SOUNDS={
 accept:[[440,.06],[554,.07]],invalid:[[220,.09]],complete:[[392,.07],[523,.07],[659,.12]],
 hint:[[440,.08]],undo:[[330,.06]],preview:[[440,.06],[554,.08]]
};
const VIBRATIONS={accept:12,invalid:[20,25,20],complete:[20,40,30],hint:12,undo:10,preview:15};
export function createFeedback(env=globalThis){
 let context;
 return {
  get supportsSound(){return typeof (env.AudioContext||env.webkitAudioContext)==='function';},
  get supportsHaptics(){return typeof env.navigator?.vibrate==='function';},
  play(kind,preferences){
   if(preferences.haptics&&VIBRATIONS[kind]!=null){
    try{env.navigator?.vibrate?.(VIBRATIONS[kind]);}catch{}
   }
   if(!preferences.sound||!SOUNDS[kind])return;
   try{
    const Audio=env.AudioContext||env.webkitAudioContext;if(!Audio)return;
    if(!context||context.state==='closed')context=new Audio();
    const ctx=context;
    const tone=()=>{
     if(ctx.state!=='running')return;
     let at=ctx.currentTime+.005;
     for(const [frequency,length] of SOUNDS[kind]){
      const oscillator=ctx.createOscillator(),gain=ctx.createGain();
      oscillator.type='sine';oscillator.frequency.value=frequency;
      gain.gain.setValueAtTime(.0001,at);
      gain.gain.exponentialRampToValueAtTime(.045,at+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,at+length);
      oscillator.connect(gain);gain.connect(ctx.destination);
      oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
      oscillator.start(at);oscillator.stop(at+length);at+=length+.025;
     }
    };
    if(ctx.state==='running')tone();else ctx.resume().then(tone).catch(()=>{});
   }catch{}
  },
  close(){try{context?.close()?.catch(()=>{});}catch{}context=null;}
 };
}
