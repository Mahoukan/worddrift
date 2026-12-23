# Worddrift

A word puzzle. Change one letter at a time to get from one word to another. Every step has to be a real word.

**[Play Worddrift](https://mahoukan.github.io/worddrift/)**

`PEAR → BEAR → BOAR → BOAT`

## Game modes

- **Daily** — five puzzles a day, with streaks and an archive.
- **Endless** — fixed, progressive or mixed difficulty.
- **Time Trial** — solve as many puzzles as you can before time runs out.
- **Pass & Play** — score matches, speed races and alternating-turn duels on one device.

Progress is saved locally. The game works offline once the dictionary has downloaded. Google Drive backup is optional; no account is needed to play.

Use **Install app** on the home screen, or your browser’s **Add to Home Screen** option.

## Development

Built with Svelte, Vite and plain JavaScript. Hosted on GitHub Pages, with no backend.

Requires Node.js 24, Python 3.12+ and curl.

```sh
npm ci
npm run dev
```

The first build downloads the dictionary source files. Subsequent builds reuse the local cache.

```sh
npm run build
npm test
```

GitHub Actions builds, tests and deploys the app. Both the unit tests and browser tests must pass before publishing.

[Implementation notes](docs/implementation.md) · [Release checklist](docs/release.md) · [Changelog](CHANGELOG.md)

## Feedback

Use **Report a word** in the game for dictionary issues. For bugs or suggestions, [open an issue](https://github.com/Mahoukan/worddrift/issues).

[Privacy policy](https://mahoukan.github.io/worddrift/privacy.html)

## Licence

Copyright © 2026 Mahoukan. Licensed under the [PolyForm Strict License 1.0.0](LICENSE). Personal and other permitted non-commercial uses, including educational institutions, are allowed. Commercial uses outside the licence, modifications and redistribution require separate permission. Sharing the game link is welcome. See [NOTICE](NOTICE).

Dictionary data, definitions, fonts and other third-party components retain their own licences. Full [dictionary attribution](https://mahoukan.github.io/worddrift/data/DICTIONARY-SOURCES.txt) is included with the game.
