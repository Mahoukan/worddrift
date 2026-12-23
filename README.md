# Worddrift

A minimal, offline-first word transformation game. Change exactly one letter per move, using dictionary words, and reach the target.

## Play

The GitHub Pages URL is **https://mahoukan.github.io/worddrift/**. In the repository's Settings → Pages, set the publishing source to **GitHub Actions**, then run the Deploy Worddrift workflow if necessary.

## Development

Requires Node.js 24, Python 3.12+ and curl. The first data build fetches two checksum-pinned lexical archives and caches the build inputs locally.

```sh
npm ci
npm run dev
npm run build
npm test
npm run preview
```

The production build generates the dictionary and puzzle graph from pinned spelling and lexical sources, compiles Svelte with Vite, and builds a versioned service worker. No backend is required. The content-addressed graph loads first; definition packs load by word length when needed. The service worker caches the full dictionary in the background for offline play and reuses unchanged packs across releases.

## Preview features

- Five versioned daily puzzles, archive and local streaks.
- Endless play with fixed, mixed and progressive difficulty.
- Time trials with local, settings-specific leaderboards.
- Local pass & play: multi-round score match, speed race and alternating duel.
- Word definitions, hints, undo, shortest-route review, scoring and detailed mode-specific statistics.
- Word reporting from accepted/rejected words and hints, with offline saved reports and optional anonymous submission through a pre-filled public Google Form.
- Editorial, typography-led responsive layout with selectable lowercase letters, light/black/forest/system themes and custom colours, adjustable text size and contrast, keyboard navigation, optional sound and vibration, IndexedDB progress with local storage fallback, manual JSON backup and offline cache.

## Dictionary and scoring

The dictionary combines SCOWL (Kevin Atkinson and contributors, through the pinned wordlist-english package), the February 2026 English Speller Database (ESDB revision 7e99eda), Princeton WordNet 3.1 and Open English WordNet 2025. It includes SCOWL sizes up to 60 across standard American, British, Canadian and Australian spellings, lowercase single-token WordNet entries of lengths 3–8, and SCOWL-confirmed morphological forms. Short WordNet entries need corroboration in the spelling sources. ESDB entries through size 70 are admitted with lexical part-of-speech metadata and spelling-variant checks; rarer size-80 spellings require lexical or morphological evidence. Source-tagged vulgar/offensive words and identified names, fragments, nonwords and abbreviations are filtered. Ordinary standalone lexicalized words such as app, apps, bot and bots are accepted; initialisms without independent lexical senses remain excluded. Definitions use WordNet sense-frequency ordering, SCOWL-attested morphology (including separately licensed WordNet 3.0 exception files), and reviewed original glosses for common function words, regional words and contemporary terms. A separate, pinned English Wiktionary gloss pack (CC BY-SA 4.0, via open-dictionary) and original reviewed definitions fill gaps in the existing lexicon without admitting new words or promoting their difficulty familiarity. The supplement is filtered for lexical senses, kept separate from other licensed definitions, attributed in the game and cached offline. Words still lacking a suitable definition display an honest fallback. An exact-word exclusion list (leo-profanity / Shutterstock LDNOOBW plus local corrections) and lexical checks identify unsuitable senses and words before graph creation. WordNet usage-domain pointers are evaluated at the specific synonym index when available, and marked senses are removed across both lexical sources. Reviewed generic scientific and clinical terms are retained, including when a source attaches a brand label to a synonym. A separate manual review file records lexicalized clippings, explicit exclusions, known slang-only words and a small allowlist of optional profanity. Filtering is conservative but imperfect; individually reviewed ordinary meanings such as butter, spice, bull, queen and fairy are retained even if a mechanical block or offensive alternate sense would otherwise exclude them. Fully lexicalised scientific terms such as laser and radar are also accepted (but initialisms and ordinary abbreviations are not). Slang and colloquial vocabulary (on by default), geographical names (off), and a reviewed subset of profanity/vulgar words (off) are configurable for new Endless and Pass & Play games. Daily and Time Trial use the fixed default. Identified discriminatory slurs, standalone fragments, names not explicitly geographical, trademarks without an ordinary meaning and misspellings remain excluded in every preset. Filtering is incomplete and geographical names and slang classifications are provisional. Settings are frozen per puzzle/session; custom reference and shortest paths are recomputed with the actual category mask. The build writes a local, ignored .dictionary-cache/review-report.json with source suspects, explicit exclusions, flagged senses and missing definitions ordered by frequency. Attribution and licenses are bundled in data/DICTIONARY-SOURCES.txt and its referenced notices.

The graph and definition files use the same explicit dictionary version. Version 8 retains the exact IDs and scoring goals of all 1,790 previously assigned daily puzzles through December 24, 2026 (frozen in scripts/released-dailies-v4.json). Safety updates may make some archived optimal paths longer than the original reference, but the original goal must remain reachable. New dates use difficulty-filtered pools: ordinary, defined endpoints at all levels; Easy and Medium bound the extra letter changes beyond the direct mismatch count, and Easy detours require multiple familiar routes. Hints prefer defined, familiar words, avoid optional vulgar/geographical intermediates when a suitable alternative exists, and take a limited detour only if it fits the remaining goal after the hint penalty. If no such path exists, hints use a true shortest route. Review and scoring retain their independent shortest/reference benchmarks. Existing completed results are untouched; if a future update invalidates a released word or route, it must be handled explicitly. Completed results retain their original rating, and unfinished puzzles are checked against the updated graph before continuing.

Edges represent exactly one letter changed; wildcard buckets create adjacency lists. BFS computes actual shortest routes and reference routes restricted by graded familiarity bands. These bands combine SCOWL spelling tiers, WordNet sense-tag counts, Peter Norvig's Google Books corpus frequency ranks (via norvig-frequencies), and reviewed common-word overrides. Corpus frequency is not a validity filter. New puzzles have defined endpoints and defined reference paths; each level has a move range, a minimum absolute distance and a maximum permissible shortcut. When multiple shortest full-graph paths exist, hints and review minimise cumulative unfamiliarity. The build reports word coverage, familiarity bands, components and per-level puzzle counts in data/report.json. Time trial records from the current dictionary are separated from previous-dictionary records. The move goal is the reference route plus two. The internal relative score is accepted moves plus hints minus goal. Daily puzzles display only the word rating. Endless, Time Trial and Score Match award 7/6/5/4/3/2/1 points for Pathbreaker/Flawless/Sharp/On Target/Detour/Long Way/Scenic Route; unsolved or skipped puzzles earn zero. Time Trials rank by solved count then points, while Speed Race uses completion count and elapsed time and Duel uses round wins.

## Next milestones

- Further dictionary curation, full category classification, additional lexical sources, and further review of existing category classifications and undefined rare words.
- Player-test difficulty calibration and continue correcting ambiguous or missing definitions.
- Google Drive backup via Google Identity Services (requires an OAuth client configuration).
- Device/browser QA, real-device performance checks, and final accessibility checks.

This is an early playable release, not a complete production implementation of the development brief.

### Dictionary feedback

Report an accepted word beneath its definition, a rejected word or suggested hint in the game, or any word from Settings. Reports store only the word, reason, current dictionary version, active dictionary rules and optional note; the local queue also tracks an ID and creation time. The queue is independent of game progress and supports JSON export. Opening the Google Form passes the five report fields in its prefilled responder URL. The player explicitly submits there and may mark the local report as submitted afterward; Worddrift cannot verify external form submission. No requests are sent automatically, and no dictionary changes are made from unreviewed reports.

### Local statistics

Statistics are derived from unique saved individual attempts, official daily results, complete Endless series totals, Time Trial summaries (grouped by exact settings and dictionary version), and completed local match summaries. Match player names serve as local identities; Duel outcomes are shown separately. Old records remain eligible for aggregate stats and daily streaks: the newest 2,000 records retain detailed route histories, while earlier records keep their score/date/puzzle/summary metadata. Earlier releases may have already discarded some records; no missing history is fabricated. New sessions, series, trials and matches carry stable local IDs to prepare for eventual backup merges.

### Accessibility and feedback

The default look is unchanged. Settings offer System, Light, Black (neutral OLED-black), Forest (the original green dark palette) and Custom themes. Custom colours are independently selectable for the background, main text, button fill and button text, with a scoped preview and contrast validation before applying. Supporting colours and visible button borders are derived automatically; high contrast temporarily takes priority without deleting the chosen colours. Settings also offer Standard, Large and Extra large text, high contrast in every theme, reduced motion (the operating system preference is always respected), and optional sound and vibration, both off by default. Unsupported feedback is disabled; some browsers or device settings may suppress feedback. Short sounds use synthesized Web Audio tones, with no audio assets or network calls. Puzzles retain a compact, single-line word editor.

Keyboard users can Tab to the selected letter, use Left/Right or Home/End to select a position, type a replacement, press Enter to submit, Backspace/Delete to restore, or Escape to reset the draft. Tab moves to the other game controls, and Enter/Space activate focused buttons normally outside the editor. Confirmation dialogs use native modal focus containment and Escape cancellation. Page navigation moves focus to the new heading or game editor; live messages announce accepted moves and validation feedback. Text and non-colour cues remain visible without sound or vibration. This is an accessibility improvement, not a claim of complete WCAG conformance or testing with every assistive technology.

Official daily attempts warn explicitly before giving up or starting another puzzle: the official result remains Attempted and cannot earn a streak; later retries are practice. Cancelling the warning preserves the active attempt.


### Performance, offline caching and local recovery

The production build publishes a content-addressed graph and separate, source-attributed definition packs for lengths 3–8. The monolithic dictionary JSON files are build-time QA fixtures only. The menu does not wait for definition downloads; gameplay remains available if a definition pack temporarily fails to load, and the player can retry it. At most two parsed definition packs are cached in memory (plus a current in-flight request); word lookups are built on demand and reused. Target-limited BFS stops once the destination distance is known, preserving all shorter-distance predecessors and existing route preferences. Full BFS remains available for build-time validation.

The service worker prepares the complete offline dictionary without blocking the menu. Immutable packs are reused across app updates, and the previous dictionary generation is temporarily retained for still-open older tabs. Offline availability is confirmed against the actual cache contents. Cache eviction can require reconnecting. First-time full offline downloads are still approximately the same size as before; the improvement is in critical startup data and avoiding repeat downloads on unchanged releases.

Progress uses the same logical backup schema as previous releases. A revisioned IndexedDB header and history slot commit atomically; the large history is written only when records change. A localStorage checkpoint plus a small synchronous journal provides fallback recovery, including on tab closure. Loading compares revisions from both stores, choosing the freshest valid snapshot; old unversioned saves retain the prior IndexedDB-first precedence. Rapid changes coalesce into one in-flight and one latest pending database write. Storage failures in both backends are reported. Existing record retention (all metadata, recent 2,000 detailed routes) and the independent word-report queue are unchanged. Simultaneous tabs are still last-writer-wins, not a multi-device merge system; exported backups remain compatible.
