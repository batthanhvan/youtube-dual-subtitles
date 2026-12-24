<div align="center">

<img src="images/logo.svg" alt="" width="64" height="64">

# Development

Build, test and change **Dual Subtitles for YouTube - Auto Translate**.

[Getting started](#getting-started) · [Architecture](#architecture) · [Project structure](#project-structure) · [Testing](#testing) · [Guidelines](#coding-guidelines) · [Release](#release)

</div>

> Users: see [`README.md`](../README.md). Full spec, YouTube facts and roadmap:
> [`CLAUDE.md`](../CLAUDE.md).

## Prerequisites

| Tool | Version | For |
|---|---|---|
| Chrome | 111+ | running the extension (`"world": "MAIN"` scripts) |
| Node.js | 22+ | tests and the zip only |
| PlantUML | any | checking `docs/diagrams/*.puml` (optional) |

No dependencies, no build step: the repository **is** the extension.

## Getting started

```mermaid
flowchart LR
  A[Clone] --> B["chrome://extensions<br/>Developer mode"]
  B --> C[Load unpacked<br/>repo folder]
  C --> D[Edit code]
  D --> E["Reload extension ⟳<br/>+ reload YouTube tab"]
  E --> D
```

Debug log of the chosen source: in a youtube.com tab run `localStorage.ytdsDebug = "1"`, reload,
look for `[YTDS-DUAL]` lines.

## Architecture

```mermaid
flowchart LR
  subgraph Page["YouTube page (MAIN world)"]
    P[Player] -- "captionTracks, pot" --> I[inject.js]
    R[language-resolver.js] --> I
    DS[dual-sources.js] --> I
  end
  subgraph Ext["Extension (isolated world)"]
    C[content.js]
    DL[dual-lines.js] --> C
    AS[asr-sentences.js] --> C
    SF[subtitle-files.js] --> C
  end
  subgraph Worker["Service worker"]
    B[background.js]
    MS[ms-translate.js] --> B
  end
  I -- "dualcues {primary, secondary}" --> C
  C -- "translate" --> B
  B -- "gtx" --> G[(Google)]
  B -- "translatetext" --> M[(Microsoft)]
  I -- "timedtext, tlang" --> Y[(YouTube)]
```

```mermaid
sequenceDiagram
  participant Y as YouTube
  participant I as inject.js
  participant C as content.js
  participant B as background.js
  I->>Y: captionTracks → pick ONE source track
  I->>Y: fetch it (+ tlang for each translated line)
  I->>C: dualcues
  alt a line has no YouTube translation
    C->>B: sentences (packs ahead)
    B->>B: Google / Microsoft, cache 30 videos
    B-->>C: translations
  end
  C->>C: draw line 1 and line 2, each on its own timing
```

Detailed flows (PlantUML): [`docs/diagrams/`](diagrams/).

## Project structure

```
├── manifest.json            permissions, scripts
├── inject.js            ◆   page: pot, fetch source + tlang
├── language-resolver.js ✨  page: pick the one source track
├── dual-sources.js      ✨  page: timedtext URLs
├── content.js           ◆   overlay, menu, cue loop, download
├── dual-lines.js        ✨  as is / YouTube / Google per line
├── asr-sentences.js     ✨  captions → short sentences
├── line-languages.js    ✨  the two languages, swap
├── caption-size.js      ✨  size like YouTube's captions
├── subtitle-files.js    ✨  .txt, two-language .html, .zip
├── background.js        ◆   Google, Microsoft, cache, rate limit
├── ms-translate.js      ✨  Microsoft codes and requests
├── popup.* options.*    ◆   settings UI
├── icons/               ✨  logo (from docs/images/logo.svg)
├── tests/               ✨  node:test, hand-written fixtures
├── scripts/pack.js      ✨  release zip
└── docs/                ✨  diagrams, images, this file
```

✨ new in this project · ◆ from `yt-dual-subs`, changed (marked `// YTDS-DUAL:`) · the rest
from `yt-dual-subs`. New modules are pure functions: Node tests `require()` them; the browser
gets `globalThis.YTDS_*`.

## Testing

```powershell
npm test
```

| What | How |
|---|---|
| Rules (source choice, sentences, files, sizes…) | `tests/*.test.js`, Node's test runner |
| Manifest and zip contents | `tests/package.test.js` |
| Worker queues while Google / Microsoft refuse (background.js in a vm, stub fetch) | `tests/worker-queue.test.js` |
| Text style: LF, 2-space indent, no trailing spaces (`.editorconfig`) | `tests/text-style.test.js` |
| Real videos | Load unpacked; cases T01–T19 of `CLAUDE.md` 1.4; log in `tests/manual-videos.md` |

GitHub Actions runs `npm test` on every push and pull request (`.github/workflows/test.yml`).
Bug reports use `.github/ISSUE_TEMPLATE/bug_report.yml`, which asks for the
**Copy diagnostic info** text.

## Coding guidelines

| ✅ Do | ❌ Don't |
|---|---|
| Mark upstream edits `// YTDS-DUAL:` | Rewrite or clean up upstream code you don't need to touch |
| Put new logic in a new pure file | Grow `content.js` / `inject.js` |
| Wrap page hooks in `try/catch`, call the original | Break the YouTube page |
| Re-check the video id after every `await` | Apply results to the wrong video |
| Add a `.puml` diagram with each logic change | Commit rendered images |
| Short comments: why, not what | Copy or adapt **GPL / AGPL** code |
| Verify YouTube facts on a real video → `CLAUDE.md` §3 | Guess YouTube's behaviour |
| MIT / BSD / Apache-2.0 / ISC dependencies only | Ask for new permissions without the maintainer |

Commits: `feat(scope): …` / `fix(…)` / `docs: …` / `chore: …` + 2–4 bullets.
Contributions follow [`CONTRIBUTING.md`](../CONTRIBUTING.md) (GPLv3 + commercial).

Merge fixes from `yt-dual-subs`:

```powershell
git remote add upstream https://github.com/Gythiro/yt-dual-subs.git
```

```powershell
git fetch upstream
```

## Release

```mermaid
flowchart LR
  A["version in manifest.json<br/>+ package.json"] --> B[commit]
  B --> C[npm test]
  C --> D[npm run pack]
  D --> E["dist/…-version.zip"]
  E --> F[Load it in Chrome,<br/>try a few videos]
```

Add the version's user-facing changes to `CHANGELOG.md`.
`node scripts/store-images.js` draws the Chrome Web Store pictures (screenshots in English and
Vietnamese, icon, promo tiles) and GitHub's social preview from `docs/images/*.svg` into `store/`
(not committed; needs Chrome, `CHROME=<path>` if it is elsewhere;
`docs/diagrams/store-images.puml`).
`npm run pack` zips only **committed** files the extension needs and refuses while they have
uncommitted edits.
