import test from 'node:test';
import assert from 'node:assert/strict';
import {ACCESSIBILITY_DEFAULTS,normalizeAccessibility,gameKeyAction,createFeedback} from '../src/accessibility.js';

test('old and invalid preferences use safe accessibility defaults',()=>{
 assert.deepEqual(normalizeAccessibility(),ACCESSIBILITY_DEFAULTS);
 assert.deepEqual(normalizeAccessibility({textSize:'huge',contrast:'true',sound:1,haptics:null}),ACCESSIBILITY_DEFAULTS);
 assert.deepEqual(normalizeAccessibility({textSize:'extra-large',contrast:true,reducedMotion:true,sound:true,haptics:true}),
  {textSize:'extra-large',contrast:true,reducedMotion:true,sound:true,haptics:true});
});
test('game shortcuts are scoped to editing and never hijack another control',()=>{
 assert.deepEqual(gameKeyAction({key:'b'},'editor'),{type:'letter',letter:'B'});
 assert.deepEqual(gameKeyAction({key:'Enter'},'editor'),{type:'submit'});
 assert.deepEqual(gameKeyAction({key:'ArrowLeft'},'editor'),{type:'move',delta:-1});
 assert.deepEqual(gameKeyAction({key:'End'},'editor'),{type:'edge',end:true});
 assert.deepEqual(gameKeyAction({key:'Escape'},'editor'),{type:'reset'});
 assert.deepEqual(gameKeyAction({key:'Backspace'},'page'),{type:'backspace'});
 for(const key of ['Enter',' ','a','ArrowLeft','Backspace','Escape'])assert.equal(gameKeyAction({key},'control'),null);
 assert.equal(gameKeyAction({key:'Enter'},'keyboard'),null);
 assert.equal(gameKeyAction({key:'Tab'},'editor'),null);
 for(const flag of ['defaultPrevented','isComposing','ctrlKey','metaKey','altKey'])assert.equal(gameKeyAction({key:'a',[flag]:true},'editor'),null);
 assert.equal(gameKeyAction({key:'a',keyCode:229},'editor'),null);
});
test('feedback is silent by default and degrades safely on unsupported devices',()=>{
 const patterns=[];
 const supported=createFeedback({navigator:{vibrate:p=>patterns.push(p)}});
 assert.equal(supported.supportsHaptics,true);
 assert.equal(supported.supportsSound,false);
 supported.play('invalid',ACCESSIBILITY_DEFAULTS);
 assert.deepEqual(patterns,[]);
 supported.play('invalid',{haptics:true,sound:false});
 assert.deepEqual(patterns,[[20,25,20]]);
 const unsupported=createFeedback({});
 assert.doesNotThrow(()=>unsupported.play('complete',{haptics:true,sound:true}));
 assert.doesNotThrow(()=>unsupported.close());
});
test('optional audio is lazily created, plays brief cues, and cleans up',()=>{
 let created=0,starts=0,stops=0,closed=0;
 class Audio {
  state='running';currentTime=0;destination={};
  constructor(){created++;}
  createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){starts++},stop(){stops++;this.onended?.()}};}
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
  close(){closed++;return Promise.resolve();}
 }
 const f=createFeedback({AudioContext:Audio,navigator:{}});
 f.play('complete',ACCESSIBILITY_DEFAULTS);
 assert.equal(created,0);
 f.play('complete',{sound:true});
 assert.equal(created,1);assert.equal(starts,3);assert.equal(stops,3);
 f.play('invalid',{sound:true});
 assert.equal(created,1);assert.equal(starts,4);
 f.close();assert.equal(closed,1);
});
