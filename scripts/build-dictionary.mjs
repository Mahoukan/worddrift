import fs from 'node:fs';
import path from 'node:path';
import {buildGraph,bfs,distance,shortestPathMultiplicity,RANGES,MIN_OPTIMAL,MAX_SHORTCUTS,MAX_EXTRA_CHANGES,REFERENCE_BANDS,ENDPOINT_BANDS,seedFrom,rng,TYPICAL_LENGTHS,CATEGORY,DEFAULT_RULES,wordAllowed} from '../src/engine.js';
import frequencyWords from 'norvig-frequencies';
import {curated} from './curated-words.mjs';
import {isBlocked,isRomanNumeral,offensiveGloss,abbreviationGloss,slurGloss} from './word-policy.mjs';

import {excludeReviewed,lexicalized,slangReviewed,vulgarReviewed,genericTechnical,clinicalReviewed,geoReviewed} from './reviewed-words.mjs';
import {reviewedDefinitions} from './definition-review.mjs';
const VERSION='dictionary-8';
const frequencyRank=new Map(frequencyWords.map((w,i)=>[w.toLowerCase(),i+1]));
const familiarityOverrides=new Map(curated.filter(x=>Number.isInteger(x[3])).map(x=>[x[0],x[3]]));
const dir=path.resolve('node_modules/wordnet-db/dict');
const scowlDir=path.resolve('node_modules/wordlist-english');
const out=path.resolve('public/data');
fs.mkdirSync(out,{recursive:true});
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const isWord=w=>/^[a-z]{3,8}$/.test(w);
const isLemma=w=>/^[a-z]{1,8}$/.test(w);
const lex=new Map(), scowl=new Map(), flaggedOffensive=new Set(), flaggedAbbreviation=new Set();
const counts=new Map(), senseRank=new Map();
const sensePos={1:"noun",2:"verb",3:"adj",4:"adv",5:"adj"};
for(const size of [10,20,35,40,50,55,60,70]){
 for(const dialect of ['english','american','australian','british','canadian']){
  for(const w of JSON.parse(fs.readFileSync(path.join(scowlDir,dialect+'-words-'+size+'.json'),'utf8'))){
   // Preserve case at input: proper names, initialisms, punctuation and fragments
   // cannot get into the graph merely because they can be lowercased.
   if(!isLemma(w))continue;
   scowl.set(w,Math.min(scowl.get(w)??Infinity,size));
  }
 }
}
const modern=JSON.parse(fs.readFileSync('.dictionary-cache/esdb-words.json','utf8'));
const modernSizes=new Map();
const geoNames=new Map(modern.geo.map(w=>[w.toLowerCase(),{proper:w,defs:[]}]));
const suspect=new Set(modern.suspect), informal=new Set(modern.informal), flaggedSlur=new Set(), flaggedUsage=new Set(), flaggedDomain=new Set(), rejectedSenses=new Map();
const glossKey=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function rejectSense(word,gloss){if(!rejectedSenses.has(word))rejectedSenses.set(word,new Set());rejectedSenses.get(word).add(glossKey(gloss));}
const previousSpelling=new Map(scowl);
for(const [word,lemma,pos,size] of modern.rows){
 if(!isLemma(word))continue;
 modernSizes.set(word,Math.min(modernSizes.get(word)??Infinity,size));
 // Metadata-certified entries corroborate short lemmas and inflections.
 scowl.set(word,Math.min(scowl.get(word)??Infinity,size));
}
for(const word of modern.unsafe)flaggedOffensive.add(word);
const readModern=name=>fs.readFileSync(path.join('.dictionary-cache/oewn2025',name),'utf8');
for(const line of read('index.sense').split(/\r?\n/)){
 const [key,offset,number,count]=line.split(' ');if(!key||!offset)continue;
 const [lemma,type]=key.split('%');if(!isLemma(lemma))continue;
 const freq=Number(count)||0;counts.set(lemma,(counts.get(lemma)||0)+freq);
 senseRank.set(lemma+':'+sensePos[type?.[0]]+':'+offset,{freq,number:Number(number)||999});
}
const posNames={noun:'noun',verb:'verb',adj:'adjective',adv:'adverb'};
function addDef(w,def,source='wordnet'){
 if(!lex.has(w))lex.set(w,{tier:scowl.get(w)??80,rank:counts.get(w)||0,defs:[],sources:new Set()});
 const item=lex.get(w);item.sources.add(source);
 if(def&&!item.defs.some(d=>d.text===def.text&&d.pos===def.pos))item.defs.push(def);
}
for(const [reader,source] of [[read,'wordnet'],[readModern,'oewn']]){
 const domains=new Map();
 for(const line of reader('data.noun').split(/\r?\n/)){
  if(!/^\d{8} /.test(line))continue;
  const [fields,gloss]=line.split('|');if(!gloss)continue;
  const f=fields.trim().split(/\s+/);const lemmas=f.slice(4,4+parseInt(f[3],16)*2).filter((_,i)=>i%2===0);
  if(lemmas.some(w=>['colloquialism','slang','argot','cant','street_name'].includes(w)))domains.set(f[0],'slang');
  if(lemmas.some(w=>['vulgarism','obscenity','profanity','dirty_word','curse_word','swearword'].includes(w)))domains.set(f[0],'vulgar');
  if(lemmas.some(w=>['racial_slur','ethnic_slur'].includes(w))||/a slur on someone.s race/.test(gloss))domains.set(f[0],'slur');
  if(lemmas.some(w=>['trademark','brand_name','combining_form','acronym','initialism','abbreviation'].includes(w)))domains.set(f[0],'invalid');
  if(lemmas.some(w=>['disparagement','denigration'].includes(w)))domains.set(f[0],'derogatory');
 }
 for(const pos of Object.keys(posNames)){
 for(const line of reader('data.'+pos).split(/\r?\n/)){
  if(!/^\d{8} /.test(line))continue;
  const pipe=line.indexOf('|');if(pipe===-1)continue;
  const fields=line.slice(0,pipe).trim().split(/\s+/),count=parseInt(fields[3],16);
  const gloss=line.slice(pipe+1).trim().split(/;\s*"/)[0].trim();if(!gloss)continue;
  const pointers=fields.slice(4+count*2);
  const proper=pos==='noun'&&pointers.includes('@i');
  for(let j=0;j<count;j++){
   const usage=new Set();
   for(let k=1;k<=Number(pointers[0])*4;k+=4){
    // WordNet's hexadecimal source word index is 00 for the entire synset.
    // A nonzero index labels just that synonym, not all synonyms in the group.
    const sourceIndex=parseInt(pointers[k+3]?.slice(0,2),16);
    if(pointers[k]===';u'&&domains.has(pointers[k+1])&&(sourceIndex===0||sourceIndex===j+1))usage.add(domains.get(pointers[k+1]));
   }
   const slang=usage.has('slang')||/^\(?\s*(slang|colloquial|informal)\b/i.test(gloss);
   const word=fields[4+j*2],lower=word.toLowerCase();
   if(proper&&fields[1]==='15'&&/^[A-Z][A-Za-z]{2,7}$/.test(word)&&!offensiveGloss(gloss)){
    const geo=geoNames.get(lower)||{proper:word,defs:[]};
    if(!geo.defs.some(d=>d.text===gloss))geo.defs.push({pos:'proper noun',text:gloss});
    geoNames.set(lower,geo);
   }
   if(!isLemma(word))continue;
   if(usage.has('slur')||slurGloss(gloss)){flaggedSlur.add(word);rejectSense(word,gloss);continue;}
   if(usage.has('invalid')&&!genericTechnical.has(word)){flaggedUsage.add(word);rejectSense(word,gloss);continue;}
   // Disparagement alone is not profanity: ordinary negative adjectives remain eligible.
   if(usage.has('vulgar')){flaggedDomain.add(word);rejectSense(word,gloss);continue;}
   if(offensiveGloss(gloss)){flaggedOffensive.add(word);rejectSense(word,gloss);continue;}
   if(abbreviationGloss(gloss)){flaggedAbbreviation.add(word);rejectSense(word,gloss);continue;}
   if(proper||isBlocked(word))continue;
   addDef(word,{pos:posNames[pos],text:gloss,slang,...(source==='wordnet'?senseRank.get(word+':'+pos+':'+fields[0]):null)||{freq:0,number:999}},source);
  }
 }
}
}
for(const [word,keys] of rejectedSenses)if(lex.has(word))lex.get(word).defs=lex.get(word).defs.filter(d=>!keys.has(glossKey(d.text)));
const manualVocabulary=new Set(curated.map(([word])=>word));
// These spellings have independently valid, ordinary meanings. Offensive
// senses themselves are still never imported; ambiguous entries outside this
// explicit review list continue to be filtered conservatively.
const benignPolysemy=new Set([...clinicalReviewed,'boy','boys','bull','bulls','queen','queens','fairy','fairies','shaft','shafts','slit','slits','dike','dikes']);
const prohibited=w=>excludeReviewed.has(w)||isBlocked(w)||
 ((flaggedSlur.has(w)||flaggedDomain.has(w))&&!benignPolysemy.has(w)&&!lex.get(w)?.defs.length&&!manualVocabulary.has(w))||
 (flaggedOffensive.has(w)&&!benignPolysemy.has(w))||
 ((flaggedUsage.has(w)||flaggedAbbreviation.has(w)||suspect.has(w))&&!lex.get(w)?.defs.length&&!manualVocabulary.has(w)&&!lexicalized.has(w)&&!genericTechnical.has(w))||
 (w.length<=4&&!scowl.has(w)&&!manualVocabulary.has(w))||
 (isRomanNumeral(w)&&(!scowl.has(w)||!lex.get(w)?.defs.some(d=>!/(denoting a quantity|being one more than|being one less than|roman numeral)/i.test(d.text))));


// SCOWL sizes <=60 are a conservative starting spelling list. Size 70 is more
// error-prone, so accept those entries only with an independent WordNet sense
// or a licensed spelling-list-confirmed inflection of a confirmed lemma.
for(const [w,size] of previousSpelling)if(size<=60&&!prohibited(w))addDef(w,null,'scowl');
for(const [w,size] of modernSizes)if(size<=70&&!prohibited(w))addDef(w,null,'esdb');
for(const [w,item] of lex){if(prohibited(w))lex.delete(w);else item.defs.sort((a,b)=>(b.freq||0)-(a.freq||0)||(a.number||999)-(b.number||999));}
// Manually reviewed entries may supply a missing modern meaning or a function word.
// Keep all independent lexical senses; the concise curated gloss is displayed first.
for(const [word,pos,meaning] of curated){
 if(!isWord(word)||prohibited(word))continue;
 addDef(word,{pos,text:meaning,slang:slangReviewed.has(word)},'curated');
 const item=lex.get(word),index=item.defs.findIndex(d=>d.pos===pos&&d.text===meaning);
 if(index>0)item.defs.unshift(...item.defs.splice(index,1));
}

function plural(w){return /[^aeiou]y$/.test(w)?w.slice(0,-1)+'ies':/(s|x|z|ch|sh)$/.test(w)?w+'es':w+'s';}
function doubled(w){return /[^aeiou][aeiou][^aeiouwxy]$/.test(w)?w+w.at(-1):null;}
function inflections(w,pos){
 if(pos==='noun')return [[plural(w),'Plural of'],[w+'s','Plural of'],...(/o$/.test(w)?[[w+'es','Plural of']]:[]),...(/fe?$/.test(w)?[[w.replace(/fe?$/,'ves'),'Plural of']]:[]),...(w.endsWith('quiz')?[[w+'zes','Plural of']]:[])];
 if(pos==='verb'){
  const d=doubled(w),single=d&&((w.match(/[aeiou]+/g)||[]).length===1);
  return [[plural(w),'Third-person singular of'],...(!single?[[/[^aeiou]y$/.test(w)?w.slice(0,-1)+'ied':w.endsWith('e')?w+'d':w+'ed','Past tense of'],[w.endsWith('ie')?w.slice(0,-2)+'ying':/[^e]e$/.test(w)?w.slice(0,-1)+'ing':w+'ing','Present participle of']]:[]),...(d?[[d+'ed','Past tense of'],[d+'ing','Present participle of']]:[]),...(/c$/.test(w)?[[w+'ked','Past tense of'],[w+'king','Present participle of']]:[]),...(w.endsWith('e')?[[w+'ing','Present participle of']]:[])];
 }
 if(pos==='adjective'){
  const root=/[^aeiou]y$/.test(w)?w.slice(0,-1)+'i':w.endsWith('e')?w.slice(0,-1):w;
  const d=doubled(w),single=d&&((w.match(/[aeiou]+/g)||[]).length===1);
  return [...(!single?[[root+'er','Comparative of'],[root+'est','Superlative of']]:[]),...(d?[[d+'er','Comparative of'],[d+'est','Superlative of']]:[])];
 }
 return [];
}
const irregular={
 children:['child','noun','Plural of'],men:['man','noun','Plural of'],women:['woman','noun','Plural of'],teeth:['tooth','noun','Plural of'],feet:['foot','noun','Plural of'],mice:['mouse','noun','Plural of'],geese:['goose','noun','Plural of'],oxen:['ox','noun','Plural of'],
 went:['go','verb','Past tense of'],gone:['go','verb','Past participle of'],was:['be','verb','Past tense of'],were:['be','verb','Past tense of'],been:['be','verb','Past participle of'],did:['do','verb','Past tense of'],done:['do','verb','Past participle of'],had:['have','verb','Past tense of'],ran:['run','verb','Past tense of'],saw:['see','verb','Past tense of'],seen:['see','verb','Past participle of'],ate:['eat','verb','Past tense of'],eaten:['eat','verb','Past participle of'],took:['take','verb','Past tense of'],taken:['take','verb','Past participle of'],wrote:['write','verb','Past tense of'],written:['write','verb','Past participle of'],broke:['break','verb','Past tense of'],broken:['break','verb','Past participle of'],bought:['buy','verb','Past tense of'],brought:['bring','verb','Past tense of'],thought:['think','verb','Past tense of'],caught:['catch','verb','Past tense of'],swam:['swim','verb','Past tense of'],swum:['swim','verb','Past participle of'],sang:['sing','verb','Past tense of'],sung:['sing','verb','Past participle of'],drank:['drink','verb','Past tense of'],drunk:['drink','verb','Past participle of']
};
function addInflection(form,base,pos,prefix,meaning){
 if(!isWord(form)||form===base||(!scowl.has(form)&&!manualVocabulary.has(form))||prohibited(form))return;
 const existing=lex.get(form);
 // Direct lexical definitions take precedence; don't obscure an independent meaning.
 if(existing?.defs.some(d=>d.pos===pos&&!d.formOf))return;
 addDef(form,{pos,text:prefix+' '+base+(meaning?': '+meaning:'.'),formOf:base,slang:slangReviewed.has(base)||lex.get(base)?.defs.every(d=>d.slang)},'inflection');
}
// WordNet 3.0 morphology exception data is separately licensed and vendored.
// Only accept forms also corroborated by the spelling list and a current lexical
// base, never because a form is mentioned by a corpus or exception file alone.
for(const [file,pos] of Object.entries(posNames)){
 const contents=fs.readFileSync(new URL('./wordnet-3.0-exceptions/'+file+'.exc',import.meta.url),'utf8')+'\n'+readModern(file+'.exc');
 for(const line of contents.split(/\r?\n/)){
  const [form,...bases]=line.trim().split(/\s+/);if(!isWord(form))continue;
  for(const base of bases){
   const meaning=lex.get(base)?.defs.find(d=>d.pos===pos&&!d.formOf)?.text;
   if(!meaning)continue;
   const prefix=pos==='noun'?'Plural of':pos==='verb'?(form.endsWith('ing')?'Present participle of':'Inflected form of'): 'Inflected form of';
   addInflection(form,base,pos,prefix,meaning);
  }
 }
}
const lemmas=[...lex].filter(([,item])=>item.sources.has('wordnet')||item.sources.has('oewn')||item.sources.has('curated'));
for(const [base,item] of lemmas){
 const parts=new Map();for(const def of item.defs)if(!parts.has(def.pos))parts.set(def.pos,def.text);
 for(const [pos,meaning] of parts)for(const [form,prefix] of inflections(base,pos))addInflection(form,base,pos,prefix,meaning);
}
for(const [form,[base,pos,prefix]] of Object.entries(irregular)){
 const meaning=lex.get(base)?.defs.find(d=>d.pos===pos)?.text;
 addInflection(form,base,pos,prefix,meaning);
}
// The current spelling database encodes actual lemma/form relationships, rather
// than relying solely on guessed suffixes. Permit rare forms with a known base.
const formTypes={ns:['noun','Plural of'],vs:['verb','Third-person singular of'],vd:['verb','Past tense of'],vg:['verb','Present participle of'],vn:['verb','Past participle of'],aj1:['adjective','Comparative of'],aj2:['adjective','Superlative of'],av1:['adverb','Comparative of'],av2:['adverb','Superlative of']};
for(const [word,base,form,size] of modern.rows){
 const types=formTypes[form]?[formTypes[form]]:form==='ms'?[['noun','Plural of'],['verb','Third-person singular of']]:[];
 for(const [pos,prefix] of types){
  const meaning=lex.get(base)?.defs.find(d=>d.pos===pos&&!d.formOf)?.text;
  if(meaning)addInflection(word,base,pos,prefix,meaning);
 }
}
// Curated common forms must work even when an overloaded WordNet entry has an
// unrelated sense. Spellings are still verified against SCOWL.
if(!lex.has('walls')||!lex.get('walls').defs.length)throw Error('Missing walls definition');
for(const w of lex.keys())if(!isWord(w))lex.delete(w);else if(prohibited(w))throw Error('Excluded word in dictionary: '+w);
// Record sense-level classification, preserving ordinary homographs. A reviewed
// slang word gets the toggle even when an old definition lacked the label.
for(const [w,item] of lex){
 item.category=slangReviewed.has(w)||informal.has(w)||item.defs.length&&item.defs.every(d=>d.slang)?CATEGORY.SLANG:0;
 if(!item.category)item.defs.sort((a,b)=>Number(!!a.slang)-Number(!!b.slang));
}
// Optional content is added only after the standard lexicon has passed the
// permanent exclusion checks. Slurs are not offered as an option.
for(const [word,pos,text] of vulgarReviewed){
 if(!isWord(word)||excludeReviewed.has(word)||flaggedSlur.has(word))continue;
 // Retain an independently accepted ordinary meaning (e.g. religious hell).
 if(lex.has(word))continue;
 addDef(word,{pos,text},'reviewed-vulgar');lex.get(word).category=CATEGORY.VULGAR;
}
for(const [word,geo] of geoNames){
 if(!isWord(word)||lex.has(word)||isRomanNumeral(word)||isBlocked(word)||excludeReviewed.has(word)||flaggedSlur.has(word)||flaggedOffensive.has(word))continue;
 if(geoReviewed.has(word))addDef(word,{pos:'proper noun',text:geoReviewed.get(word)},'reviewed-geographical');
 else if(geo.defs.length)for(const def of geo.defs)addDef(word,def,'geographical');
 else addDef(word,null,'geographical');
 const item=lex.get(word);item.category=CATEGORY.GEO;item.proper=geo.proper;
}


// Definition-only pass: do not admit new words or change categories, graph
// edges, familiarity bands or previously published goals. Imported glosses
// are offered only for accepted spelling entries that had no definition.
const previousUndefined=new Set([...lex].filter(([,v])=>!v.defs.length).map(([w])=>w));
const supplemented=new Map(), reviewedDefinitionWords=new Set();
for(const [word,pos,text] of reviewedDefinitions){
 const item=lex.get(word);
 if(!item||item.defs.length||item.category&(CATEGORY.GEO|CATEGORY.VULGAR))continue;
 addDef(word,{pos,text,slang:!!(item.category&CATEGORY.SLANG)},'definition-review');
 reviewedDefinitionWords.add(word);
}
const wiki=JSON.parse(fs.readFileSync('.dictionary-cache/wiktionary-glosses.json','utf8'));
const referencePattern=/^(?:(?:the )?(?:plural|singular|simple past tense(?: and past participle)?|past tense(?: and past participle)?|past participle|present participle|third-person singular(?: simple present indicative)?(?: form)?|comparative(?: form)?|superlative(?: form)?|alternative (?:form|spelling)|obsolete (?:form|spelling)|archaic (?:form|spelling)|synonym) of)\s+([a-z]+)\b/i;
function usableWiki(w,d,item){
 const text=d.text,body=text.replace(/^(?:\([^()]*\)\s*)+/,'');
 if(offensiveGloss(text)||offensiveGloss(body)||slurGloss(text)||abbreviationGloss(body))return false;
 if(d.slang&&!(item.category&CATEGORY.SLANG))return false;
 const reference=body.match(referencePattern);
 if(reference){
  const root=reference[1];
  if(root===w||root!==root.toLowerCase()||isBlocked(root)||excludeReviewed.has(root)||flaggedSlur.has(root)||flaggedOffensive.has(root))return false;
  // Do not make a form of an unknown or unsuitable word look verified.
  const base=lex.get(root);
  if(!base||base.category&(CATEGORY.VULGAR|CATEGORY.GEO)||base.category&CATEGORY.SLANG&&!(item.category&CATEGORY.SLANG))return false;
  if(!base.defs.length&&!wiki[root]?.some(s=>!s.slang&&!referencePattern.test(s.text.replace(/^(?:\([^()]*\)\s*)+/,''))&&!offensiveGloss(s.text)&&!slurGloss(s.text)&&!abbreviationGloss(s.text)))return false;
 }
 return true;
}
for(const [word,item] of lex){
 if(item.defs.length||item.category&(CATEGORY.GEO|CATEGORY.VULGAR))continue;
 const candidates=(wiki[word]||[]).filter(d=>usableWiki(word,d,item));
 // Prefer a real explanatory sense, then synonyms and inflection references.
 // Preserve sense order within each class and never promote the familiarity.
 const quality=d=>Number(d.slang)*4+Number(referencePattern.test(d.text.replace(/^(?:\([^()]*\)\s*)+/,'')))*2+Number(!/\s/.test(d.text.replace(/^(?:\([^()]*\)\s*)+/,'')));
 candidates.sort((a,b)=>quality(a)-quality(b));
 if(!candidates.length)continue;
 const defs=candidates.slice(0,3).map(({slang,...d})=>({...d,...(slang?{slang:true}:{}),source:'wiktionary'}));
 supplemented.set(word,defs);
 for(const d of defs)addDef(word,d,'wiktionary');
}

// Written-corpus rank is a familiarity signal, never an acceptance criterion.
// SCOWL tiers and WordNet sense-tag counts provide additional evidence; a small
// curated override list handles familiar everyday words and regional variants.
function familiarity(word,item){
 if(item.category&(CATEGORY.VULGAR|CATEGORY.GEO))return 4;
 if(!item.defs.length||previousUndefined.has(word))return 4;
 if(familiarityOverrides.has(word))return familiarityOverrides.get(word);
 const tier=item.tier,rank=frequencyRank.get(word)??Infinity,tags=item.rank;
 if(tier<=20&&(rank<=18000||tags>=12))return 0;
 if(tier<=35&&(rank<=35000||tags>=4))return 1;
 if(tier<=50&&(rank<=60000||tags>=2))return 2;
 if(tier<=60&&(Number.isFinite(rank)||tags>0))return 3;
 return 4;
}

const graphs={},definitions={},supplement={},pools=[[],[],[],[],[]],report=[];
const random=rng(seedFrom('worddrift-'+VERSION));
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};

for(let length=3;length<=8;length++){
 const entries=[...lex].filter(([w])=>w.length===length).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const categories=entries.map(([,v])=>v.category||0),defaultAllowed=i=>(categories[i]&~DEFAULT_RULES)===0;
 const words=entries.map(([w])=>w.toUpperCase()),bands=entries.map(([w,v])=>familiarity(w,v)),ranks=entries.map(([w])=>frequencyRank.get(w)??100000),defined=entries.map(([,v])=>v.defs.length>0),edges=buildGraph(words);
 // Prefer familiarity over rank; ties retain deterministic alphabetic order.
 for(const list of edges)list.sort((a,b)=>bands[a]-bands[b]||ranks[a]-ranks[b]||a-b);
 graphs[length]={words,edges,familiarity:bands,categories,defined:defined.map(Number)};definitions[length]=entries.map(([,v])=>v.defs.filter(d=>d.source!=='wiktionary').slice(0,5).map(({freq,number,slang,...def})=>slang?{...def,slang:true}:def));supplement[length]=Object.fromEntries(entries.flatMap(([w],i)=>supplemented.has(w)?[[i,supplemented.get(w)]]:[]));
 const seen=new Set();let components=0,largest=0;for(let i=0;i<words.length;i++)if(defaultAllowed(i)&&!seen.has(i)){components++;let q=[i];seen.add(i);for(let h=0;h<q.length;h++)for(const n of edges[q[h]])if(defaultAllowed(n)&&!seen.has(n)){seen.add(n);q.push(n);}largest=Math.max(largest,q.length);}
 report.push({length,words:words.filter((_,i)=>defaultAllowed(i)).length,totalWords:words.length,defined:entries.filter(([,v],i)=>defaultAllowed(i)&&v.defs.length).length,categories:{slang:categories.filter(c=>c===CATEGORY.SLANG).length,vulgar:categories.filter(c=>c===CATEGORY.VULGAR).length,geographical:categories.filter(c=>c===CATEGORY.GEO).length},edges:edges.reduce((s,v,i)=>s+(defaultAllowed(i)?v.filter(defaultAllowed).length:0),0)/2,components,largestComponent:largest,familiarityBands:[0,1,2,3,4].map(b=>bands.filter((x,i)=>defaultAllowed(i)&&x===b).length),commonMissingDefinitions:entries.filter(([w,v],i)=>defaultAllowed(i)&&v.tier<=35&&(frequencyRank.get(w)??Infinity)<=35000&&!v.defs.length).length});
 for(let level=0;level<5;level++){
  const [min,max]=RANGES[level];
  const allowed=i=>defaultAllowed(i)&&defined[i]&&bands[i]<=REFERENCE_BANDS[level];
  const end=words.map((_,i)=>i).filter(i=>bands[i]<=ENDPOINT_BANDS[level]&&categories[i]===0&&allowed(i)&&edges[i].length);
  const used=new Set(),usage=new Map();let added=0;
  for(const a of shuffle(end.slice()).slice(0,420)){
   if((usage.get(a)||0)>=5)continue;
   const ref=bfs(edges,a,allowed).dist;
   const paths=level===0?shortestPathMultiplicity(edges,ref,a):null;
   const candidates=end.filter(b=>b!==a&&ref[b]>=min&&ref[b]<=max&&(usage.get(b)||0)<5&&ref[b]-distance(words[a],words[b])<=MAX_EXTRA_CHANGES[level]&&
    // Easy detours must offer more than one familiar shortest route.
    (level!==0||ref[b]===distance(words[a],words[b])||paths[b]>=2));
   if(!candidates.length)continue;
   const all=bfs(edges,a,defaultAllowed).dist;
   const targets=shuffle(candidates.filter(b=>all[b]>=MIN_OPTIMAL[level]&&ref[b]-all[b]<=MAX_SHORTCUTS[level]));
   for(const b of targets.slice(0,Math.min(4,5-(usage.get(a)||0)))){
    const key=[words[a],words[b]].sort().join(':');if(used.has(key))continue;used.add(key);
    usage.set(a,(usage.get(a)||0)+1);usage.set(b,(usage.get(b)||0)+1);
    pools[level].push({id:'v8-'+level+'-'+words[a]+'-'+words[b],start:words[a],target:words[b],difficulty:level,length,reference:ref[b],optimal:all[b],dictionary:VERSION,rules:DEFAULT_RULES});
    if(++added>=160)break;
   }
   if(added>=160)break;
  }
 }
}
const tutorial={id:'v1-tutorial',start:'PEAR',target:'BOAT',difficulty:0,length:4,reference:3,optimal:3,dictionary:VERSION};
const g=graphs[4],a=g.words.indexOf('PEAR'),b=g.words.indexOf('BOAT');
if(a<0||b<0||bfs(g.edges,a,i=>wordAllowed(g,i,DEFAULT_RULES)).dist[b]!==3)throw Error('Tutorial path failed');
pools[0].unshift(tutorial);
const daily={},dailyArchive={},legacy=JSON.parse(fs.readFileSync(new URL('./released-dailies-v4.json',import.meta.url),'utf8'));
const lookups=Object.fromEntries(Object.entries(graphs).map(([n,g])=>[n,new Map(g.words.map((w,i)=>[w,i]))]));
let preserved=0,replaced=0,shortestLonger=0;
const start=new Date('2026-01-01T12:00:00Z'),endDate=new Date('2030-12-31T12:00:00Z');
for(let d=start;d<=endDate;d.setUTCDate(d.getUTCDate()+1)){
 const key=d.toISOString().slice(0,10);
 daily[key]=pools.map((items,level)=>{
  const old=legacy[key]?.[level];
  if(old){
   const [id,ref]=old;
   if(id===tutorial.id){preserved++;return id;}
   const [,,start,target]=id.split('-'),length=start.length,graph=graphs[length],lookup=lookups[length];
   const from=lookup?.get(start),to=lookup?.get(target);
   if(from!==undefined&&to!==undefined){
    if(dailyArchive[id]){preserved++;return id;}
    const actual=bfs(graph.edges,from,i=>wordAllowed(graph,i,DEFAULT_RULES)).dist[to];
    if(actual>=0&&actual<=ref+2){if(actual>ref)shortestLonger++;dailyArchive[id]={id,start,target,difficulty:level,length,reference:ref,optimal:actual,dictionary:VERSION,rules:DEFAULT_RULES};preserved++;return id;}
   }
   console.error('Archive affected',key,id,ref,{start:from!==undefined,target:to!==undefined,actual:from!==undefined&&to!==undefined?bfs(graph.edges,from,i=>wordAllowed(graph,i,DEFAULT_RULES)).dist[to]:null,source:[start,target].map(w=>({word:w,slur:flaggedSlur.has(w.toLowerCase()),offensive:flaggedOffensive.has(w.toLowerCase()),usage:flaggedUsage.has(w.toLowerCase()),suspect:suspect.has(w.toLowerCase()),defs:lex.get(w.toLowerCase())?.defs.length}))});
   replaced++;
  }
  const [lo,hi]=TYPICAL_LENGTHS[level];const pool=items.filter(p=>p.length>=lo&&p.length<=hi);
  const list=pool.length?pool:items;if(!list.length)throw Error('No puzzles for level '+level);
  return list[Math.floor(rng(seedFrom('daily-v8:'+key+':'+level))()*list.length)].id;
 });
}
if(replaced){fs.writeFileSync('.dictionary-cache/failed-graph.json',JSON.stringify({version:VERSION,graphs}));throw Error('Published daily assignments require review: '+replaced);}
fs.writeFileSync('.dictionary-cache/review-report.json',JSON.stringify({excludedReview:[...excludeReviewed].sort(),sourceSuspects:[...suspect].filter(w=>isWord(w)&&!lex.has(w)),taggedSlurs:[...flaggedSlur].filter(w=>isWord(w)&&!lex.has(w)),taggedUsage:[...flaggedUsage].filter(w=>isWord(w)&&!lex.has(w)),missingDefinitions:[...lex].filter(([w,v])=>!v.defs.length&&!(v.category&~DEFAULT_RULES)).sort((a,b)=>(frequencyRank.get(a[0])??Infinity)-(frequencyRank.get(b[0])??Infinity)).map(([w,v])=>({word:w,sources:[...v.sources]}))},null,2));
fs.writeFileSync(path.join(out,'graph.json'),JSON.stringify({version:VERSION,graphs,pools,daily,dailyArchive}));
fs.writeFileSync(path.join(out,'definitions.json'),JSON.stringify({...definitions,version:VERSION}));
fs.writeFileSync(path.join(out,'wiktionary-definitions.json'),JSON.stringify({...supplement,version:VERSION,license:'CC BY-SA 4.0',attribution:'English Wiktionary contributors; see WIKTIONARY-LICENSE.txt'}));
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({version:VERSION,report,definitionReview:{reviewed:reviewedDefinitionWords.size,wiktionary:supplemented.size,defaultAdded:[...previousUndefined].filter(w=>lex.get(w)?.defs.length&&!(lex.get(w).category&~DEFAULT_RULES)).length,remaining:[...lex].filter(([,v])=>!v.defs.length&&!(v.category&~DEFAULT_RULES)).length},pools:pools.map(p=>p.length),archive:{preserved,replaced,shortestLonger},quality:pools.map((p,level)=>({level,referenceRange:RANGES[level],minOptimal:MIN_OPTIMAL[level],referenceBand:REFERENCE_BANDS[level],endpointBand:ENDPOINT_BANDS[level],maxExtraChanges:Number.isFinite(MAX_EXTRA_CHANGES[level])?MAX_EXTRA_CHANGES[level]:null,maxShortcut:MAX_SHORTCUTS[level],standardEndpoints:true,byLength:Object.fromEntries([3,4,5,6,7,8].map(n=>[n,p.filter(x=>x.length===n).length])),shortcuts:p.filter(x=>x.reference>x.optimal).length})),notes:'English Speller Database (2026) and Open English WordNet 2025 supplement SCOWL and Princeton WordNet 3.1, spelling-attested WordNet 3.0 exception inflections and reviewed contemporary/function words. Norvig corpus ranks plus spelling tiers and sense tags estimate familiarity; these do not determine valid moves. New puzzle benchmarks require defined, familiarity-appropriate paths and bounded shortcuts. Content filtering and definition coverage remain incomplete.'},null,2));
const header=read('data.noun').split(/\r?\n/).filter(l=>/^  \d+ /.test(l)).slice(0,29).map(l=>l.replace(/^\s*\d+ /,'')).join('\n');
fs.writeFileSync(path.join(out,'WORDNET-LICENSE.txt'),header+'\n');
fs.copyFileSync(path.join(scowlDir,'Copyright'),path.join(out,'SCOWL-LICENSE.txt'));
fs.copyFileSync('node_modules/leo-profanity/LICENSE',path.join(out,'PROFANITY-FILTER-LICENSE.txt'));
fs.copyFileSync(new URL('./wordnet-3.0-exceptions/LICENSE',import.meta.url),path.join(out,'WORDNET-3.0-EXCEPTIONS-LICENSE.txt'));
fs.copyFileSync(new URL('./NORVIG-FREQUENCY-LICENSE.txt',import.meta.url),path.join(out,'NORVIG-FREQUENCY-LICENSE.txt'));
fs.copyFileSync('.dictionary-cache/wordlist-7e99eda/Copyright',path.join(out,'ESDB-LICENSE.txt'));
const oewnHeader=readModern('data.noun').split(/\r?\n/).filter(l=>/^\s+\d+ /.test(l)).map(l=>l.replace(/^\s*\d+ /,'')).join('\n');
fs.writeFileSync(path.join(out,'OEWN-LICENSE.txt'),oewnHeader+'\nOpen English WordNet 2025: https://github.com/globalwordnet/english-wordnet/releases/tag/2025-edition\nCC BY 4.0: https://creativecommons.org/licenses/by/4.0/\n');
fs.writeFileSync(path.join(out,'DICTIONARY-SOURCES.txt'),'English Speller Database (ESDB), Kevin Atkinson and contributors, February 2026, revision 7e99eda (https://github.com/en-wl/wordlist), see ESDB-LICENSE.txt. Filtered spelling and inflection data.\nOpen English WordNet 2025, Open English WordNet team, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), https://github.com/globalwordnet/english-wordnet/releases/tag/2025-edition; derived from Princeton WordNet. Filtered single-word entries and selected glosses and morphology; see OEWN-LICENSE.txt.\nWordNet 3.1, Princeton University, see WORDNET-LICENSE.txt.\nSCOWL (Kevin Atkinson and contributors), via wordlist-english 1.2.1, see SCOWL-LICENSE.txt.\nEnglish exclusion list: leo-profanity (MIT), drawing on the List of Dirty, Naughty, Obscene and Otherwise Bad Words by Shutterstock and contributors, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words. Used at build time to exclude words, with original supplemental exclusions and inflection checks. See PROFANITY-FILTER-LICENSE.txt.\nWordNet 3.0 morphology exception lists, Princeton University, via wndb-with-exceptions 3.0.2 (vendored exception files only); see WORDNET-3.0-EXCEPTIONS-LICENSE.txt.\nFamiliarity: Peter Norvig, English Letter Frequency Counts: Mayzner Revisited (https://norvig.com/mayzner.html), based on Google Books Ngram (https://books.google.com/ngrams), rankings via norvig-frequencies 0.0.0 (https://github.com/colinscape/norvig-frequencies). See NORVIG-FREQUENCY-LICENSE.txt. Only derived familiarity bands are shipped; corpus entries never establish lexical validity.\nOriginal curated definitions and familiarity overrides by Worddrift.\n');
fs.writeFileSync(path.join(out,'WIKTIONARY-LICENSE.txt'),'Supplemental glosses in the wiktionary-definitions length packs are adapted from English Wiktionary contributors, via the 2023 open-dictionary extraction (https://github.com/mhollingshead/open-dictionary/tree/8c59b17fd91d744aeecc8c3b59b57a3d5353dbe6). Licensed CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/. Original entries and contributor histories are available at https://en.wiktionary.org/wiki/<word> and their History tabs; the game links to each entry. Changes: selected English lexical senses, normalized whitespace and entities, omitted examples and incompatible senses, and mapped entries to accepted Worddrift words. This separate glossary is not a license change to the game source code or other dictionary sources.\n');
fs.appendFileSync(path.join(out,'DICTIONARY-SOURCES.txt'),'Additional English Wiktionary glosses (CC BY-SA 4.0), separately distributed in the wiktionary-definitions length packs; see WIKTIONARY-LICENSE.txt. Used only to fill missing definitions of accepted words.\n');
console.log('Dictionary:',report,'Candidate counts:',pools.map(p=>p.length),'Legacy dates:',{preserved,replaced});
