"""Build a separate, attributed English Wiktionary gloss source (not a wordlist)."""
import hashlib
import html
import json
import pathlib
import re
import subprocess
import tarfile

cache = pathlib.Path('.dictionary-cache')
cache.mkdir(exist_ok=True)
revision = '8c59b17fd91d744aeecc8c3b59b57a3d5353dbe6'
archive = cache / 'wiktionary-2023.tar.gz'
digest = '4280bddc0e6a7ffd28d5685d28378d37f57f7a50188bdacce36974ef169228be'
if not archive.exists():
    tmp = archive.with_suffix('.download')
    subprocess.run(['curl', '-fL', '--retry', '3', '--silent', '--show-error',
                    f'https://codeload.github.com/mhollingshead/open-dictionary/tar.gz/{revision}',
                    '-o', str(tmp)], check=True)
    tmp.replace(archive)
if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
    raise RuntimeError('Wiktionary supplement checksum mismatch; remove cached archive and retry')

pos_allowed = {'noun', 'verb', 'adjective', 'adverb', 'interjection', 'pronoun',
               'preposition', 'conjunction', 'determiner', 'particle', 'numeral'}
# Reject non-lexical, unsafe, and malformed senses; real archaic/dialectal,
# technical/regional senses and ordinary inflections remain legitimate.
bad_label = re.compile(r'\b(?:vulgar|profane|profanity|obscene|offensive|derogatory|pejorative|disparaging|slur|racist|sexist|homophobic|taboo|misspelling|nonstandard|eye dialect|pronunciation spelling|in combination|non-lexical|trademark|nonce word|unattested)\b', re.I)
bad_form = re.compile(r'^(?:(?:an?|the)\s+)?(?:abbreviation|acronym|initialism|short(?:ened)? (?:form of|for)|clipping of|roman numeral|alternative letter-case form|capitalized form|lowercase form|uppercase form|misspelling|common misspelling|incorrect spelling|nonstandard spelling|prefix|suffix|combining form|trademark|given name|surname|family name)\b', re.I)
slang_label = re.compile(r'\b(?:slang|colloquial|informal|argot)\b', re.I)
pos_label = re.compile(r'^\s*(?:\([^()]*\)\s*)+')
data = {}
def clean(text):
    if not isinstance(text, str):
        return None
    text = ' '.join(html.unescape(text).split()).strip()
    # Keep plain text only. Never display extraction artifacts or quotations.
    if not 4 <= len(text) <= 280 or re.search(r'[<>\[\]{}]|https?://|\|\||\b(?:ISBN|ISSN)\b', text):
        return None
    label = pos_label.match(text)
    labels = label.group(0) if label else ''
    body = text[len(labels):].strip()
    if len(body) < 3 or bad_label.search(labels) or bad_form.search(body):
        return None
    if re.search(r'\b(?:misspelling of|incorrect spelling of|racial slur|ethnic slur|offensive term|derogatory term|trademark for)\b', body, re.I):
        return None
    # A short gloss can be a meaningful synonym, not a bare cross-reference
    # to an uppercase proper name. No alternative forms of uppercase tokens.
    if re.match(r'^(?i:(?:(?:alternative|obsolete|archaic|dated|dialectal|rare)\s+(?:form|spelling)\s+of|synonym of))\s+[A-Z]', body):
        return None
    return text, bool(slang_label.search(labels))

with tarfile.open(archive, 'r|gz') as tar:
    for member in tar:
        if not member.isfile() or '/api/' not in member.name or not member.name.endswith('.json'):
            continue
        entries = json.load(tar.extractfile(member))
        if not isinstance(entries, dict):
            continue
        for word, item in entries.items():
            if not re.fullmatch(r'[a-z]{3,8}', word) or not isinstance(item, dict) or item.get('word') != word:
                continue
            senses = []
            for etymology in item.get('etymologies', []):
                for part in etymology.get('partsOfSpeech', []):
                    pos = part.get('partOfSpeech', '').lower()
                    if pos not in pos_allowed:
                        continue
                    for sense in part.get('senses', []):
                        result = clean(sense.get('sense'))
                        if not result:
                            continue
                        text, slang = result
                        if text.rstrip('.').lower() == word:
                            continue
                        entry = {'pos': pos, 'text': text, 'slang': slang}
                        if entry not in senses:
                            senses.append(entry)
            if senses:
                data[word] = senses
(cache / 'wiktionary-glosses.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'Prepared {len(data):,} lowercase Wiktionary gloss candidates (not accepted words).')
