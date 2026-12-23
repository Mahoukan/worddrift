import {test} from 'node:test';
import assert from 'node:assert/strict';
import {REPORT_REASONS,createWordReport,normalizeWordReports,addWordReport,reportFormUrl,reasonForRejection,hintedWord,REPORT_LIMIT,REPORT_NOTE_LIMIT} from '../src/reports.js';

const sample={word:' WAlLs ',reason:REPORT_REASONS[0],version:'dictionary-8',settings:'Slang · No profanity · No places',note:'Synonym & plural? #1 — test + ü'};
test('prefilled URL uses the exact five fields and safely encodes every value',()=>{
 const r=createWordReport(sample,{id:'local-only',createdAt:42});
 const url=new URL(reportFormUrl(r));
 assert.equal(url.origin,'https://docs.google.com');
 assert.equal(url.pathname,'/forms/d/e/1FAIpQLSfQ5qWO8_GkgxzHn68UbCOS36URpwOJZquvzChcfiQzHFiGPw/viewform');
 assert.equal(url.searchParams.get('entry.32688485'),'walls');
 assert.equal(url.searchParams.get('entry.1213597635'),sample.reason);
 assert.equal(url.searchParams.get('entry.1105464057'),sample.version);
 assert.equal(url.searchParams.get('entry.1501579202'),sample.settings);
 assert.equal(url.searchParams.get('entry.1158150035'),sample.note);
 assert.equal([...url.searchParams.keys()].length,6);assert.equal(url.searchParams.has('id'),false);
 for(const reason of REPORT_REASONS)assert.equal(new URL(reportFormUrl({...r,reason})).searchParams.get('entry.1213597635'),reason);
});
test('report validation and local queue protect against bad entries and accidental duplicates',()=>{
 for(const invalid of ['ab','abcdefghi','two words','abc!','<b>'])assert.throws(()=>createWordReport({...sample,word:invalid}));
 assert.throws(()=>createWordReport({...sample,reason:'unknown'}));assert.throws(()=>createWordReport({...sample,version:'unknown'}));
 const a=createWordReport(sample,{id:'first',createdAt:1}),b=createWordReport(sample,{id:'second',createdAt:2});
 assert.equal(addWordReport([a],b).report.id,'first');
 assert.equal(addWordReport([a],{...b,note:'A different note'}).reports.length,2);
 assert.deepEqual(normalizeWordReports([null,{},a,a,{...a,word:'wrong!'}]),[a]);
 assert.equal(createWordReport({...sample,note:'x'.repeat(1000)}).note.length,REPORT_NOTE_LIMIT);
 assert.throws(()=>addWordReport(Array.from({length:REPORT_LIMIT},(_,i)=>({...a,id:String(i),note:String(i)})),b),/queue is full/);
});
test('game reporting only links genuine dictionary/category rejection and suggested hint messages',()=>{
 assert.equal(reasonForRejection('That word is not in the dictionary.'),REPORT_REASONS[0]);
 assert.equal(reasonForRejection('That word is excluded by this puzzle’s dictionary settings.'),REPORT_REASONS[4]);
 assert.equal(reasonForRejection('Change exactly one letter.'),null);
 assert.equal(hintedWord('Try six.'),'six');assert.equal(hintedWord('No route available.'),null);
});
