# Implementation notes

## Dictionary

The build creates one graph per word length (3–8). Wildcard buckets connect words that differ by one letter. Breadth-first search finds shortest routes; familiarity bands define reference routes and help choose hints. Target-limited searches stop once the destination distance is known.

Sources: SCOWL (wordlist-english), English Speller Database revision 7e99eda, Princeton WordNet 3.1 and Open English WordNet 2025. Additional Wiktionary definitions fill gaps without adding unreviewed words. Regional spelling, rare and scientific words are accepted. Slang, geographical names and a reviewed set of vulgar words can be toggled for Endless and Pass & Play. Daily and Time Trial use fixed rules (slang on; places and profanity off). Abbreviations, proper names apart from eligible places, misspellings and identified discriminatory slurs are excluded. Filtering is imperfect; review reports are generated in `.dictionary-cache/`.

Full source and licence notices are generated at `data/DICTIONARY-SOURCES.txt`. The original app licence does not replace those notices. Additional Wiktionary glosses remain in their own CC BY-SA 4.0 definition packs.

Released daily puzzle IDs and scoring goals are preserved in `scripts/released-dailies-v4.json`. Changing the graph requires checking all released puzzles and in-progress game migrations. The current daily schedule covers 2026–2030; future dictionary releases should freeze already-published dates before changing the schedule.

## Scoring and modes

The goal is the reference route plus two moves. Relative score is accepted moves + hints − goal. Undo never refunds a move. Ratings are Pathbreaker, Flawless, Sharp, On Target, Detour, Long Way and Scenic Route; multi-round modes award 7–1 points respectively. Unsolved and skipped puzzles earn zero.

Daily puzzles are dated by the player's local calendar. One official attempt per difficulty; replays and past dates are practice. Time Trial uses a stored deadline and five-second skip penalty, disables hints and excludes interrupted trials from its local leaderboard. Endless retains explicit word length in all styles. Pass & Play preserves handover privacy, rotates starting turns and ranks Score Match by points, Speed Race by solves/time/moves and Duel by wins.

## Persistence

IndexedDB uses a revisioned atomic header and history, with a localStorage checkpoint and synchronous journal as a fallback. History is rewritten when records change, not on each move. Route details are retained for the latest 2,000 records; older result metadata remains for statistics. The version-1 JSON backup format is unchanged. Old saves are migrated on load. Multiple open tabs are last-writer-wins.

Optional Google Drive backup uses the browser-only Google Identity Services token model and the non-sensitive `drive.appdata` scope. No client secret or refresh-token service. Access tokens stay in memory. Account and backup revision checks prevent automatic overwrites of a different account or a newer remote backup. An explicit merge retains results, keeps local settings and unfinished games, and demotes conflicting incoming official daily attempts to practice. Restoring requires confirmation. Each backup branch has a separate file; old cloud files are not automatically deleted. This is backup, not continuous multi-device sync.

Cloud changes are batched every 30 seconds with a best-effort attempt when the app becomes hidden or reconnects. Backups are limited to 25 MB; manual export remains available. A real test-account sign-in has been confirmed. The OAuth client ID is public and the production origin is `https://mahoukan.github.io`.

Word-report drafts are separate from game progress. Opening Google Forms passes the word, reason, dictionary version, rules and optional note; submission is voluntary and the app cannot verify it.

## Offline and accessibility

The service worker caches the complete dictionary in the background, reuses content-addressed dictionary packs between releases, and confirms actual offline availability. The app loads the graph first and only loads definitions for the active word length; two parsed length packs are cached. Old app shell updates do not clear local progress. Cache eviction can require a connection.

Keyboard input, native modal dialogs, focus management, optional sound and vibration, custom colour contrast validation, text scaling and reduced motion are implemented. See the browser tests for exercised layouts. Full accessibility conformance is not claimed.

## Tests

```sh
npm run build
npm test
python -m pip install playwright==1.62.0
python tests/browser_smoke.py
python tests/release_modes.py
```

A system Chromium/Chrome installation is required (or set `CHROME_BIN`). Tests use isolated profiles, production dictionary files and a local HTTP server. The release suite independently computes routes and submits them through the UI. Coverage includes 272 supported difficulty/length/rule combinations, all game modes, midnight rollover, scoring, offline recovery, keyboard controls, compact and desktop layouts, manual backup and mock Google Drive integration. GitHub Actions gates deployment on both browser suites and unit tests.

Real-device Safari/iOS, Firefox and assistive-technology testing remain manual checks.
