// Explicit lexical review decisions. Only ordinary meanings may override a
// coincidental capitalised spelling. No automatic case-folding of proper names.
export const excludeReviewed = new Set([
 'jew','jews','jewed','jewing','caffre','caffres','polack','polacks','kaffir','kaffirs','pikey','pikeys',
 'muzak','google','googles','googled','googling','jello','jellos','realtor','realtors','levis','theelin','theelins','aqualung','aqualungs','skype','skyped','skypes','skyping','alundum','centrex','veronal','lilly','lillys',
 'multi','enzed','asap','lol','lols','lmao','rofl','nvm','tbh','idk','imo','imho','omg','www','yolo','fomo'
]);
// Clippings with an established standalone lexical meaning. A shortened origin
// is not enough to exclude an ordinary word: an app is a software application.
export const lexicalized = new Set(['app','apps','bot','bots','laser','lasers','radar','radars','sonar','sonars','scuba','bio','bios']);
export const slangReviewed = new Set([
 'bro','bros','bruv','bruvs','cig','cigs','dox','doxx','doxed','doxxed','doxes','doxxes','doxing','doxxing',
 'pwn','pwns','pwned','pwning','gonna','wanna','gotta','dunno','lemme','gimme','sorta','kinda','betcha','innit','nah','yep','yup','gawd','woop','sus','suss','noob','noobs','newbie','newbies','simp','simps','camo','carb','carbs','repo','repos','bloke','blokes','yucky','tush','tushes','betcha','tho','hon','hons'
]);
// Only reviewed vulgar or profane words are optional. The much broader
// exclusion list (including discriminatory slurs) is NEVER made available.
export const vulgarReviewed = [
 ['damn','interjection','An exclamation expressing anger or frustration.'],
 ['damned','adjective','Used for emphasis, often expressing anger.'],
 ['dammit','interjection','An exclamation of annoyance.'],
 ['hell','noun','A place of punishment in some religious traditions; also used as an exclamation.'],
 ['crap','noun','Vulgar slang for something worthless or of poor quality.'],
 ['craps','noun','Plural of crap.'],
 ['crappy','adjective','Of very poor quality.'],
 ['crapped','verb','Past tense of crap.'],
 ['crapping','verb','Present participle of crap.'],
 ['fart','verb','To release intestinal gas.'],
 ['farts','verb','Third-person singular of fart.'],
 ['farted','verb','Past tense of fart.'],
 ['farting','verb','Present participle of fart.'],
 ['fuck','verb','A highly vulgar term meaning to have sexual intercourse.'],
 ['fucks','verb','Third-person singular of fuck.'],
 ['fucked','verb','Past tense of fuck.'],
 ['fucking','verb','Present participle of fuck; also a vulgar intensifier.'],
 ['fucker','noun','A vulgar insult for a person.'],
 ['fuckers','noun','Plural of fucker.'],
 ['shit','noun','Vulgar term for faeces.'],
 ['shits','noun','Plural of shit.'],
 ['shitted','verb','Past tense of shit.'],
 ['shitting','verb','Present participle of shit.'],
 ['shitty','adjective','Vulgar term for something of poor quality.'],
 ['shitter','noun','A vulgar term for a toilet.'],
 ['shittier','adjective','Comparative of shitty.'],
 ['wank','verb','British vulgar slang for masturbating.'],
 ['wanks','verb','Third-person singular of wank.'],
 ['wanked','verb','Past tense of wank.'],
 ['wanking','verb','Present participle of wank.'],
 ['wanker','noun','A vulgar British insult.'],
 ['wankers','noun','Plural of wanker.'],
 ['piss','verb','Vulgar term meaning to urinate.'],
 ['pisses','verb','Third-person singular of piss.'],
 ['pissed','verb','Past tense of piss; also informal for angry or drunk.'],
 ['pissing','verb','Present participle of piss.'],
 ['arse','noun','Vulgar British term for the buttocks.'],
 ['arses','noun','Plural of arse.'],
 ['arsehole','noun','Vulgar insult for a person.'],
 ['asshole','noun','Vulgar insult for a person.'],
 ['assholes','noun','Plural of asshole.'],
 ['bollock','noun','Vulgar British term for a testicle.'],
 ['bollocks','noun','Vulgar British expression for nonsense.'],
 ['bugger','noun','A mildly vulgar British insult.'],
 ['buggers','noun','Plural of bugger.'],
 ['buggered','verb','Past tense of bugger.'],
 ['tosser','noun','A vulgar British insult.'],
 ['tossers','noun','Plural of tosser.'],
 ['twat','noun','A vulgar insult.'],
 ['twats','noun','Plural of twat.']
];

// Independently reviewed generic scientific names, not product-brand spellings.
// WordNet's sense groups can carry a trademark label from a brand synonym.
export const genericTechnical = new Set('aspirin digoxin digoxins esmolol estrone lactase nadolol timolol timolols amrinone cortisol diazepam dopamine etodolac levodopa loxapine mannitol naloxone naproxen neomycin nystatin oestrone oxazepam oxytocin pindolol prazosin procaine ramipril rifampin sulindac warfarin'.split(' '));

// Clinical terminology is not profanity. Exact reviewed forms only; never
// unblock strings merely because they contain a legitimate anatomy term.
export const clinicalReviewed=new Set('sex sexes penis penises vagina vaginas anus anuses vulva vulvas rectum rectums nipple nipples semen anal clitoris'.split(' '));
export const geoReviewed=new Map([['india','A country in South Asia.'],['london','The capital city of the United Kingdom.'],['paris','The capital city of France.'],['europe','A continent west of Asia.'],['alaska','A state in the northwestern part of North America.']]);
