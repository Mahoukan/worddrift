"""Prepare pinned, licensed dictionary inputs at build time, not on players' devices."""
import hashlib
import json
import pathlib
import re
import sqlite3
import subprocess
import sys
import tarfile
import zipfile

cache = pathlib.Path('.dictionary-cache').resolve()
cache.mkdir(exist_ok=True)
sources = [
    ('esdb.tar.gz', 'https://codeload.github.com/en-wl/wordlist/tar.gz/7e99eda',
     '4abd9fc55c2c6310b4a90f194a478ed98e1ff9a61b725652affe39c4c1964bcb'),
    ('oewn.zip', 'https://github.com/globalwordnet/english-wordnet/releases/download/2025-edition/english-wordnet-2025.zip',
     '73355e48f8117a24ca9ebc23ed75b35434e6cd21cc9dd3984e80aff5a5f63636'),
]
for filename, url, digest in sources:
    file = cache / filename
    if not file.exists():
        temp = file.with_suffix('.download')
        subprocess.run(['curl', '--fail', '--location', '--retry', '3', '--silent', '--show-error',
                        url, '--output', str(temp)], check=True)
        temp.replace(file)
    if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
        raise RuntimeError(f'Checksum mismatch for {filename}; delete cached archive and retry')

esdb = cache / 'wordlist-7e99eda'
if not esdb.exists():
    with tarfile.open(cache / 'esdb.tar.gz') as archive:
        archive.extractall(cache, filter='data')
db = esdb / 'scowl.db'
if not db.exists():
    tmp_db = esdb / 'scowl-building.db'
    tmp_db.unlink(missing_ok=True)
    subprocess.run([sys.executable, 'combine.py', 'create-db', str(tmp_db)], cwd=esdb, check=True)
    tmp_db.replace(db)
with zipfile.ZipFile(cache / 'oewn.zip') as archive:
    for filename in archive.namelist():
        if re.fullmatch(r'oewn2025/(?:data\.(?:noun|verb|adj|adv)|(?:noun|verb|adj|adv)\.exc)', filename):
            archive.extract(filename, cache)

# Only tagged lexical entries, not raw strings from the larger spelling lists.
# Unmarked and regional variant spellings are permitted; questionable variants,
# fragments, initialisms, names, trademarks, and source-flagged insults are not.
# Tier 80 is retained only as potential corroboration for a lexical definition.
with sqlite3.connect(db) as conn:
    rows = conn.execute("""
      SELECT DISTINCT s.word, l.lemma, s.pos, s.size
      FROM scowl_ s JOIN lemmas l USING(lemma_id)
      WHERE s.size <= 80 AND length(s.word) BETWEEN 1 AND 8
        AND s.word NOT GLOB '*[^a-z]*' AND l.lemma NOT GLOB '*[^a-z]*'
        AND s.category = '' AND s.pos_category = '' AND s.pos_class = ''
        AND s.base_pos NOT IN ('','abbr','pre','suf','x','wp','we')
        AND (s.variant_level <= 6 OR s.variant_level = 8) AND s.group_rank NOT IN ('-','!') AND s.entry_rank NOT IN ('-','!')
        AND s.usage_note NOT LIKE 'vulgar%' AND s.usage_note NOT LIKE 'offensive%'
        AND s.usage_note <> 'nonstandard'
      ORDER BY s.word, s.size, l.lemma, s.pos
    """).fetchall()
    unsafe = [row[0] for row in conn.execute("""
      SELECT DISTINCT word FROM scowl_v0
      WHERE word NOT GLOB '*[^a-z]*' AND length(word) BETWEEN 3 AND 8
        AND (usage_note LIKE 'vulgar%' OR usage_note LIKE 'offensive%')
      ORDER BY word
    """)]
    geo = [r[0] for r in conn.execute("""
      SELECT DISTINCT word FROM scowl_v0
      WHERE pos_class='place' AND size<=60 AND length(word) BETWEEN 3 AND 8
        AND word NOT GLOB '*[^A-Za-z]*' AND word GLOB '[A-Z]*'
        AND variant_level<=6
      ORDER BY word
    """)]
    # Only disqualified spellings are suspects: a verified lowercase lexical
    # meaning from another source can redeem an otherwise excluded homograph.
    meta = conn.execute("""
      SELECT DISTINCT word, base_pos, pos_category, pos_class, variant_level, usage_note, category
      FROM scowl_v0 WHERE length(word) BETWEEN 3 AND 8 AND word NOT GLOB '*[^A-Za-z]*'
      ORDER BY word
    """).fetchall()
    lexical, suspect, informals = set(), set(), set()
    for word,pos,category,cls,variant,note,tag in meta:
        w = word.lower()
        bad = (word != w or pos in ('abbr','pre','suf','x','wp','we') or
               category in ('special','nonword','wordpart') or
               cls in ('abbr','abbr?','person','surname','name','name?','place','trademark','upper','upper?','demonym') or
               variant == 9 or note == 'nonstandard' or tag == 'roman-numerals')
        if bad: suspect.add(w)
        elif pos: lexical.add(w)
        if word == w and note in ('informal','colloquial'): informals.add(w)
(cache / 'esdb-words.json').write_text(json.dumps({'rows': rows, 'unsafe': unsafe, 'geo': geo,
    'suspect': sorted(suspect - lexical), 'informal': sorted(informals)}, separators=(',', ':')))
print('Prepared ESDB and Open English WordNet 2025.')
