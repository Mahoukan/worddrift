// Whole-word exclusions for ordinary, default-safe play. The upstream
// list is necessarily incomplete; keep explicit corrections here.
import leo from 'leo-profanity';
import {clinicalReviewed} from './reviewed-words.mjs';
const explicit=[
 'wank','wanker','wankers','wanking','wanked','wanks',
 'fuck','fucks','fucked','fucker','fuckers','fucking','fuckup','fuckups',
 'shit','shits','shitty','shitting','shitter','shitters',
 'bitch','bitches','bitchy','bitching','bitchier','bitchiest',
 'cunt','cunts','twat','twats','bollock','bollocks','bollocky',
 'dickhead','dickheads','arse','arses','arsehole','asshole','assholes','arseholes',
 'pussy','pussies','pussier','pussiest','piss','pisses','pissed','pissing','pisser','pissers',
 'motherfucker','douchebag','douchebags','dick','dicks','prick','pricks',
 'whore','whores','slut','sluts','slutty','skank','skanks',
 'bastard','bastards','tosser','tossers','bugger','buggers','buggered',
 'jerkoff','jerkoffs','jackoff','jackoffs','knobhead','knobheads',
 'shag','shags','shagged','shagging','shagger','shaggers',
 'bloody','damn','damned','dammit','goddamn','goddamned',
 'crap','craps','crappy','crapped','crapping','poofter','poofters',
 'dyke','dykes','fag','fags','fagot','fagots','faggot','faggots','retard','retards','retarded',
 'nigger','niggers','nigga','niggas','chink','chinks','spic','spics',
 'kike','kikes','gook','gooks','paki','pakis',
 'spaz','spazz','spazzes','spazzing','spazzed','mong','mongs','ofay','ofays','chav','chavs'
];
export const blockedWords=new Set([...leo.getDictionary('en'),...explicit].map(w=>w.toLowerCase().trim()).filter(w=>/^[a-z]+$/.test(w)));
for(const w of [...blockedWords]){
 for(const variant of [w+'s',w+'es',w+'ed',w+'ing',w+'er',w+'ers',w.endsWith('e')?w+'d':w+'ed',w.endsWith('e')?w.slice(0,-1)+'ing':w+'ing'])blockedWords.add(variant);
}
// Explicitly reviewed non-offensive words that happened to be matched by
// a mechanical suffix expansion of a blocked word. No substring allow rules.
const benignForms=new Set(['butter','butters','buttered','buttering','spice','spices','spiced','spicing','monger','mongers']);
export const isBlocked=word=>{const w=word.toLowerCase();return ['awol','emf','amu','wifi'].includes(w)||(blockedWords.has(w)&&!benignForms.has(w)&&!clinicalReviewed.has(w));};
// These exact words are deliberately excluded unless a normal, non-numeral
// lexical meaning is independently supported elsewhere.
export const isRomanNumeral=word=>/^m{0,4}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i.test(word);
export const slurGloss=gloss=>/\b(racial|ethnic|racist|homophobic|antisemitic|discriminatory) (?:and \w+ )?(?:slur|epithet|insult)|\bslur on someone.s race|\boffensive and insulting term\b/i.test(gloss);
export const offensiveGloss=gloss=>slurGloss(gloss)||/\b(offensive term|racial slur|ethnic slur|disparaging term|derogatory term|vulgar term|obscene term|profanity|pejorative term|taboo word)\b/i.test(gloss)||/^\(?\s*(vulgar|obscene|derogatory|offensive|disparaging|pejorative|taboo)\b/i.test(gloss);
export const abbreviationGloss=gloss=>/^(abbreviation|acronym|initialism|roman numeral|a shortened form|short for|an abbreviation|an acronym|an initialism)\b/i.test(gloss);
