// Word reports remain local until the player explicitly opens and submits
// this public responder form. No API keys, account data, or puzzle IDs.
const FORM_URL='https://docs.google.com/forms/d/e/1FAIpQLSfQ5qWO8_GkgxzHn68UbCOS36URpwOJZquvzChcfiQzHFiGPw/viewform';
const FIELDS=Object.freeze({word:'entry.32688485',reason:'entry.1213597635',version:'entry.1105464057',settings:'entry.1501579202',note:'entry.1158150035'});
export const REPORT_REASONS=Object.freeze([
 'Valid word rejected',
 'Invalid word accepted',
 'Incorrect or missing definition',
 'Offensive or inappropriate word',
 'Incorrect word classification',
 'Other'
]);
export const REPORT_LIMIT=200;
export const REPORT_NOTE_LIMIT=500;
export function reasonForRejection(message){
 if(message==='That word is not in the dictionary.')return REPORT_REASONS[0];
 if(message==='That word is excluded by this puzzle’s dictionary settings.')return REPORT_REASONS[4];
 return null;
}
export function hintedWord(message){
 return /^Try ([a-z]{3,8})\.$/.exec(message)?.[1]||null;
}
export function validReportWord(word){return typeof word==='string'&&/^[a-z]{3,8}$/i.test(word.trim());}
export function createWordReport(input,{id=globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2),createdAt=Date.now()}={}){
 if(!validReportWord(input?.word))throw Error('Enter a word of 3–8 letters.');
 if(!REPORT_REASONS.includes(input.reason))throw Error('Choose a report reason.');
 if(typeof input.version!=='string'||!/^dictionary-\d+$/.test(input.version))throw Error('Dictionary version unavailable.');
 if(typeof input.id==='string'&&input.id.length>100)throw Error('Invalid report.');
 return {id,createdAt,word:input.word.trim().toLowerCase(),reason:input.reason,version:input.version,settings:String(input.settings||'').slice(0,100).trim(),note:String(input.note||'').trim().slice(0,REPORT_NOTE_LIMIT)};
}
export function normalizeWordReports(input){
 if(!Array.isArray(input))return [];
 const result=[],seen=new Set();
 for(const r of input){
  if(result.length>=REPORT_LIMIT)break;
  if(!r||typeof r.id!=='string'||!r.id||r.id.length>100||!Number.isFinite(r.createdAt)||seen.has(r.id))continue;
  try{result.push(createWordReport(r,{id:r.id,createdAt:r.createdAt}));seen.add(r.id);}catch{}
 }
 return result;
}
export function addWordReport(reports,report){
 const existing=reports.find(r=>r.word===report.word&&r.reason===report.reason&&r.version===report.version&&r.settings===report.settings&&r.note===report.note);
 if(existing)return {reports,report:existing,duplicate:true};
 if(reports.length>=REPORT_LIMIT)throw Error('Your local report queue is full. Submit or remove a saved report in Settings first.');
 return {reports:[report,...reports],report,duplicate:false};
}
export function reportFormUrl(report){
 const value=createWordReport(report,{id:report.id,createdAt:report.createdAt});
 const url=new URL(FORM_URL);url.searchParams.set('usp','pp_url');
 for(const [key,field] of Object.entries(FIELDS))url.searchParams.set(field,value[key]);
 return url.toString();
}
