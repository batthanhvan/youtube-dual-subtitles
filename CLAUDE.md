# CLAUDE.md — Dual Subtitles for YouTube - Auto Translate

Guidance for AI coding agents (and humans) working in this repository.

A Chrome extension (Manifest V3) that shows **two subtitle lines on YouTube, each in a language the user chooses: by default line 1 in English (EN) and line 2 in Vietnamese (VI)**, whatever language the video is in.

Throughout this file, "EN" and "VI" stand for the two lines' languages with their default values: line 1 = **primary** language, line 2 = **secondary** language (section 1.6).

## 0. Strategy: integrate, don't rewrite

**This project is a fork of [`Gythiro/yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs) (MIT) at commit `5657c8a` (v3.7.0)**, with the upstream history kept in git. Keep upstream's architecture, file names, caption capture, timing, rendering, sentence grouping, Google Translate client and i18n. The new work is:

1. **Language resolver**: picks the source of line 1 and of line 2 independently (section 1).
2. `inject.js`: fetch **up to two** different source tracks instead of only the track the player selected.
3. `content.js`: lines 1 and 2 get **two independent cue lists**, replacing upstream's "original line + translation aligned cue by cue".
4. UI: change only what **must** change: what contradicts the two-language model, anything that leads to AI services, and links or branding that point to upstream (section 1.8). Everything harmless stays as it is for now.

The long-term UI goal is minimal: a single button on the player. Until v1 ships, the focus is on the core feature.

**No AI.** Translation uses only YouTube's own auto-translate (`tlang`) and the free Google Translate endpoint (`gtx`). Every upstream path to AI (bring-your-own-key LLM/DeepL, video summary, cloud text-to-speech) is blocked in configuration and hidden in the UI; the dead code is deleted later (sections 1.8 and 9).

Rules for changing upstream code:

- Change as little as possible, and mark every change with a `// YTDS-DUAL:` comment so upstream fixes can still be merged.
- Put new code in new files where possible (like `language-resolver.js`) instead of growing `content.js` (5.6k lines) or `inject.js`.
- Do not clean up upstream code that the task does not touch.

**Language and tooling:** plain JavaScript (ES2022), like upstream: no bundler, no framework, no TypeScript (types in JSDoc). A Chrome extension can only run JavaScript and WebAssembly, and every core part (hooking `fetch`/XHR in the page, the player API, the DOM overlay, `chrome.*`) is JavaScript; another language would mean rewriting instead of reusing upstream.

---

## 1. Required behaviour (spec)

### 1.1. Choosing the source of each line

Each line (primary, secondary; EN and VI by default) is resolved **independently**, in this order:

1. The video has a caption track in the line's language → show it, **no translation**.
   - Both a manual and an auto-generated (ASR, `kind=asr`) track in that language → use the manual one.
2. Otherwise, the video has a track in the **other target language** → translate that track (EN missing: VI → EN; VI missing: EN → VI).
3. Neither EN nor VI exists → translate the **best source track directly** into each target (JA → EN and JA → VI). **Never relay** JA → EN → VI.
4. The video has no caption track → **show nothing** (no overlay, no empty lines, no message over the video).

"Has an EN track" means a track whose `languageCode` has base language `en` (`en`, `en-US`, `en-GB`…); the same for `vi` or whatever the user chose. A language other than the two chosen ones is **never shown**, only used as a translation source.

### 1.2. Source priority

Applied to each line:

1. Captions uploaded by the video owner (manual).
2. YouTube's automatic speech recognition captions (ASR).
3. YouTube's auto-translate (`tlang` parameter on `/api/timedtext`).
4. The free Google Translate endpoint (`gtx`), only when step 3 cannot be used: the track is not `isTranslatable`, an HTTP error, 429, an empty response, or a cue-count mismatch.
5. No source → show nothing.

Consequence: an ASR track in the target language beats a `tlang` translation of a manual track in another language, because step 2 comes before step 3.

### 1.3. "Best source track" when neither chosen language exists

The first track that matches, in this order:

1. A manual track in the video's spoken language. The spoken language comes from the ASR track (YouTube generates ASR only in the audio's language), or from `audioTracks[defaultAudioTrackIndex].audioTrackId` (like `"en-US.4"`: take the part before the `.`).
2. Any manual track, in YouTube's order.
3. An ASR track.

Several tracks in a target language (like `en` and `en-GB`): prefer the `languageCode` equal to the base code (`en`), then YouTube's order. The rules must be deterministic so they can be tested.

### 1.4. Acceptance table (must pass before release)

| ID | Tracks available | EN line | VI line | Lines translated |
|---|---|---|---|---:|
| T01 | EN, VI | EN as is | VI as is | 0 |
| T02 | EN | EN as is | EN → VI | 1 |
| T03 | VI | VI → EN | VI as is | 1 |
| T04 | JA | JA → EN | JA → VI | 2 |
| T05 | ZH | ZH → EN | ZH → VI | 2 |
| T06 | JA, EN | EN as is | EN → VI | 1 |
| T07 | JA, VI | VI → EN | VI as is | 1 |
| T08 | JA, EN, VI | EN as is | VI as is | 0 |
| T09 | EN (ASR) | EN ASR | EN ASR → VI | 1 |
| T10 | EN manual, EN ASR | EN manual | EN manual → VI | 1 |
| T11 | en-US, vi-VN | en-US | vi-VN | 0 |
| T12 | (none) | hidden | hidden | 0 |
| T13 | FR, EN | EN as is | EN → VI | 1 |
| T14 | VI manual, EN ASR | EN ASR | VI manual | 0 |
| T15 | JA ASR, ES manual | ES → EN | ES → VI | 2 |
| T16 | JA ASR, JA manual | JA manual → EN | JA manual → VI | 2 |

The table uses the default pair; the rules are the same for any pair the user chooses. Automated in `tests/language-resolver.test.js`, which also runs another pair (EN + JA). Also test by hand on real videos: seeking, SPA navigation between videos, fullscreen, Shorts, playback speed, pre-roll ads, a translation service answering 429, and no network.

### 1.5. Display

- **Upstream lines → project lines:** upstream's `orig*` block (`origEl`, `showOriginal`, `origFont`, …) **is line 1 = primary language (EN by default)**; the `trans*` block (`transEl`, `showTranslation`, `transFont`, …) **is line 2 = secondary language (VI by default)**. Keep the settings keys and CSS classes; only their meaning and labels change. This keeps all of upstream's font, size, colour, position and drag options working without changes.
- Line 1 on top, line 2 below by default (`order: "orig-top"`). Upstream's option to swap the lines stays.
- Each line is timed **independently** against `video.currentTime`: two original tracks have different cue timings, so **never pair cues by index**.
- A line with no cue at the current time is hidden on its own.
- YouTube's own captions are hidden while the overlay runs (upstream's `html.ytds-active` class, `content.css:5`).

### 1.6. Default configuration

Use upstream's `DEFAULTS` object (`content.js:59`; a copy lives in `popup.js` and the two must match). Changes:

- **Add** `primaryLanguage: "en"` and `secondaryLanguage: "vi"`. These are only **defaults**: the user can choose both (below). Code always reads the two keys; never hard-code `"en"`/`"vi"` anywhere else.
- **Replace** `targetLang` with those two keys, and stop using `deriveTargetLang()` in `background.js` (which guesses the target from the browser language): a fresh install starts with EN + VI.
- **Lock** `engine` to `"auto"`: `normalizeEngine()` (`content.js:328`) must return `"auto"` for `"byo"`, including values already in storage. `"auto"` means YouTube `tlang` first, then `gtx` (1.2).
- **Force** `ttsEnabled: false`; it cannot be turned on from the menu, the popup or a shortcut.

**Choosing the two languages (v1).** Reuse upstream's target-language picker instead of writing a new one:

- The popup's single `targetLang` select becomes two selects, "Line 1" (`primaryLanguage`) and "Line 2" (`secondaryLanguage`). Both are filled the way upstream fills `targetLang` (`paintLangs()` in `popup.js`): the list from `languages.js`, narrowed to the languages kept in the options page's "Translation languages" pane, plus a "Manage languages…" entry that opens that pane.
- The two lines can never have the same language (the resolver throws on that). Picking for one line the language the other line already uses **swaps** the two. A swap button between the two pickers does the same in one click.
- A change applies at once to the video being watched: the resolver runs again with the new pair, the same way upstream re-requests cues when `targetLang` changes (`needRecue` in `content.js`).
- Implemented in step 4: `line-languages.js` (`readPair`: missing value → its default, equal values → line 2 changed; `pickLanguage`: swap; `swapPair`: the swap button). `targetLang` is no longer stored; it survives only as a mirror of line 2 in the popup's state (preview, fonts) and in `sendConfig` for upstream code that still reads it. A line's language that the user removes from the kept list stays selected in its picker. Flow: `docs/diagrams/line-languages.puml`.

### 1.7. v1 features

"Upstream" = already in yt-dual-subs and kept; "Changed" = exists but must change; "New" = written for this project.

| ID | Feature | Description | Origin |
|---|---|---|---|
| F01 | Caption detection | Read the track list (manual, ASR, `isTranslatable`) of the current video; capture `pot` from the player's requests | Changed (`inject.js`) |
| F02 | Automatic source choice for both lines | Rules 1.1–1.3 for each line | **New** (`language-resolver.js`) |
| F03 | Load existing captions | Fetch json3 for up to two different source tracks (like EN manual and VI manual) | Changed (`inject.js`) |
| F04 | YouTube translation | YouTube auto-translate (`tlang`) for each line that needs it | Changed: two targets |
| F05 | Google Translate fallback | When `tlang` fails or is rate-limited: free `gtx`, ASR cues grouped into sentences, prefetch 28 s and at most 4 sentences, both × playback speed, "…" only after 400 ms, a failed sentence waits 10 s | Upstream (+ pass `sl`; per line in `dual-lines.js`) |
| F06 | Two lines | Line 1 on top, line 2 below, each timed independently, hidden when it has no cue | Changed (`content.js`) |
| F07 | Hide YouTube's captions / nothing without captions | Turn CC on to obtain `pot` and restore the previous state afterwards | Upstream |
| F08 | **Toggle button on the player** | In `.ytp-right-controls`; state kept in `chrome.storage.sync`. The ▾ menu stays without "Read aloud" and "Summary" (1.8) | Changed, small (`content.js:1689`, `:1885`) |
| F09 | Follows the player | Seeking, speed, SPA navigation, Shorts, embed, live, fullscreen, pre-roll ads | Upstream |
| F10 | Translation cache | No re-translation for the same video, track and target | Upstream |
| F11 | Fault tolerance | 429 or no network → switch source or retry with backoff; never break the YouTube page | Upstream |
| F12 | Drag to position | Drag the subtitle box on the video; double-click to reset | Upstream |
| F13 | Keyboard shortcut | `chrome.commands` `toggle-subtitles`, bound at `chrome://extensions/shortcuts` | Upstream |
| F14 | Choose the two languages | Two pickers in the popup with a swap button, EN + VI by default, swap instead of duplicates, applied at once (1.6) | Changed (`popup.*`, upstream's `targetLang` picker) |

### 1.8. Upstream UI: what exists and what to do with it

Surveyed in `popup.html`, `options.html`, `content.js` (`MENU_ROWS`, `ensureToggleButton`) and `background.js` (`onInstalled`) at `5657c8a`.

- **A — must change in v1:** contradicts the two-language model, leads to AI, or points to upstream.
- **B — keep:** harmless, works as is with the mapping in 1.5.
- **C — later:** harmless but cluttered or slightly wrong; handled in roadmap step 7.

**How to hide category A:** the `data-ytds-hidden` attribute on the HTML element (`popup.css` / `options.css` hide it with `display: none !important`, because upstream's JS removes `hidden` from some of these elements itself), or remove the row from `MENU_ROWS`, plus the configuration locks in 1.6. JS files are not deleted yet; mark the dead code `// YTDS-DUAL: hidden (AI)`, `// YTDS-DUAL: hidden (dual)` or `// YTDS-DUAL: hidden (upstream link)`.

#### On the YouTube player (`content.js`)

| Item | Today | Cat. | Action |
|---|---|:---:|---|
| Toggle button in `.ytp-right-controls`, with a ▾ arrow opening a menu | | B | Keep (its label already uses the new name) |
| Menu: "Subtitles" | on/off | B | Keep |
| Menu: "Read aloud" | text-to-speech | **A** | Remove from `MENU_ROWS` |
| Menu: "Select text" | lets the user select subtitle text | B | Keep |
| Menu: "Summary" | LLM video summary | **A** | Remove from `MENU_ROWS` |
| Menu: "Settings" | opens the options page | B | Keep |
| Two-line overlay, drag handle, double-click reset, first-run hints | | B | Keep (mapping 1.5) |
| Summary panel | | **A** | Unreachable once the menu row is gone |

#### Popup (`popup.html`, `popup.js`)

| Area | Today | Cat. | Action |
|---|---|:---:|---|
| Header | options button, on/off switch, "What's new" row | B / **A** | Keep header and switch. **Hide "What's new"** (`whatsNew`, upstream changelog) |
| Preview | sample "original" and "translation" lines | **A** | Relabel as line 1 and line 2 (`sampleOrig`, `sampleTrans` in `_locales/en`, `_locales/vi`) |
| Translation: target language (`targetLang`) | one target | **A** | Becomes the two language pickers "Line 1" / "Line 2" (1.6) |
| Translation: engine (`backend`: auto / tlang / gtx / byo) | | **A** | Hide (engine locked to `auto`, 1.6) |
| Translation: status, "Copy diagnostic info" | | B | Keep |
| Bring-your-own-key panel | | **A** | Hide |
| "Summary" button | | **A** | Hide |
| "Read aloud" card | | **A** | Hide |
| Layout: line order, position, drag hint, reset, line spacing, select text | | B | Keep |
| Line style: tabs "Translation" / "Original"; show, font, **font size**, text/background/outline colour, opacity | Font size: `lineSize` slider 12–48 px (`popup.html:323`), one value per line: `origSize` (default 22, EN line) and `transSize` (default 24, VI line), applied at `content.js:1162`/`:1169` | **A** (labels) / B | Relabel the tabs "Line 1" / "Line 2" (`tabOrig`, `tabTrans`); keep the controls |
| Export SRT | built for one source + one translation, offers BYO | **A** | Hide the section; rebuild in step 7 |
| Footer: Feedback, Site, GitHub, Rate | point to upstream's site, repo and store listing | **A** | Hide, or point to this project once it has them |
| Bottom: reset all settings, version, "Open release notes after updates" (`updateNotes`), "Not affiliated with YouTube or Google" | | B / **A** | Keep reset, version and disclaimer. **Hide `updateNotes`** (it opens upstream's site) |

#### Options page (`options.html`, `options.js`)

| Pane | Today | Cat. | Action |
|---|---|:---:|---|
| Getting started | upstream's guide | C | Keep, rewrite later |
| Translation service | API keys for LLM/DeepL, local model | **A** | Hide from the navigation |
| Translation languages | which languages the `targetLang` list offers | B | Keep: it now narrows both language pickers (1.6) |
| Subtitle fonts | system fonts, font import | B | Keep (needs the `fontSettings` permission) |
| Read aloud | voices, TTS keys | **A** | Hide from the navigation |
| About | UI language, appearance (skins), shortcuts, diagnostics, upstream links | B / **A** | Keep; **hide the upstream links** |

#### Background and manifest

| Item | Today | Cat. | Action |
|---|---|:---:|---|
| `onInstalled` on update | opens `gythiro.github.io/yt-dual-subs/updated.html` (`background.js:2617`) | **A** | Disable; keep only the badge |
| `onInstalled` on install | opens `options.html#start`, calls `deriveTargetLang()` | B / **A** | Keep opening options; drop `deriveTargetLang()` |
| `SITE_URL` in `background.js`, `popup.js`, `options.js` | upstream's site | **A** | Nothing may link to it any more |
| Icons | upstream's | C | Replace later |
| `optional_host_permissions` (14 AI/TTS services) | | **A** | Remove from the manifest |
| `commands.toggle-read-aloud` | | **A** | Remove from the manifest |
| `commands.toggle-translation-line` | toggles the `trans` line, now line 2 | B | Keep |
| The 42 locales other than EN/VI | new strings exist only in EN/VI | C | Chrome falls back to `default_locale` (`en`); delete later |
| `skins.*`, `fonts.*`, `diag.js` | | B | Keep |

Do not add: speech recognition (Whisper or similar), paid APIs, LLMs, new UI pages.

---

## 2. Architecture (upstream's)

### 2.1. Files

| Upstream file | Context | Role | Change in this project |
|---|---|---|---|
| `inject.js` | MAIN world, `document_start` | Hooks XHR / fetch / `PerformanceObserver` to capture the `/api/timedtext` URL that carries `pot`; fetches json3 same-origin; `tlang` | **Large**: read `captionTracks`, call the resolver, fetch up to two source tracks with the captured `pot`, one `tlang` per line; post `cues` as `{ primary, secondary }` |
| `content.js` | isolated world, `document_idle` | settings, overlay, cue loop, sentence-level gtx, fallback, player button, SPA | **Medium**: two independent cue lists (`orig` = line 1, `trans` = line 2); `sendConfig` sends both languages; engine and TTS locks (1.6); two menu rows removed (1.8) |
| `background.js` | service worker | gtx, rate-limit gate, cache, shortcuts, `onInstalled` | **Small**: pass `sl` when the source is known; cache per target; no upstream site; no `deriveTargetLang` |
| `popup.*`, `options.*` | UI | settings | **Category A only** (1.8), including the two language pickers (1.6) |
| `_locales/en`, `_locales/vi` | | strings | relabel per 1.8 |
| `languages.js`, `i18n-runtime.js`, `content.css`, `skins.*`, `fonts.*`, `diag.js`, other locales | | | keep (B/C) |
| `providers.js`, `provider-icons.js` | | AI | keep the files (popup/options load them) but unreachable; delete in step 7 |
| `language-resolver.js` | MAIN world (before `inject.js`); Node tests | which track each line comes from | **New**, pure functions (2.2) |
| `dual-sources.js` | MAIN world (before `inject.js`); Node tests | the timedtext URLs to fetch for each line (section 3, `pot`) | **New**, pure functions |
| `line-languages.js` | isolated world (before `content.js`), popup; Node tests | the two line languages: defaults, no duplicates, swap (1.6) | **New**, pure functions |
| `dual-lines.js` | isolated world (before `content.js`); Node tests | what each line draws from `dualcues` (as is / YouTube's translation / gtx) and which cue shows at a time | **New**, pure functions |

Messaging already exists: MAIN → isolated through `window.postMessage` with `source: "ytds-inject"` / `"ytds-content"` and a `nonce`; isolated → worker through `chrome.runtime.sendMessage({ type })`. Extend that protocol; do not add a new one.

### 2.2. Language resolver contract (`language-resolver.js`)

Pure: no `window`, `document`, `chrome.*` or network. Loaded as a content script (sets `globalThis.YTDS_resolver`) and with `require()` in Node tests. It must run in the **MAIN world**, where `inject.js` has the track list, so the manifest must list it before `inject.js` in the `"world": "MAIN"` entry.

```js
/** @typedef {{ languageCode: string, kind: "manual"|"asr", isTranslatable: boolean, vssId: string, name: string, baseUrl: string }} Track */
// tracks: YouTube's raw captionTracks (normalized inside); tracks without languageCode are ignored
resolveDualTracks(tracks, { primary: "en", secondary: "vi", spokenLang?, preferManualCaptions? = true })
// → null when there is no usable track (T12)
// → { primary: LineSource, secondary: LineSource }
// throws when primary/secondary is missing or both are the same language
/** @typedef {{ track: Track, target: string, translate: boolean, via: "native"|"other-target"|"best-source" }} LineSource */
spokenLanguageOf(tracks, playerCaptionsTracklistRenderer?)  // ASR track → default audio track → ""
sameLanguage(a, b)   // en-US = en; iw = he; zh-Hans ≠ zh-Hant; bare "zh" matches neither script
normalizeTrack(raw)  // → Track | null
```

Without `spokenLang` the resolver uses the ASR track's language; `inject.js` should pass `spokenLanguageOf(tracks, renderer)` so `audioTracks` is used too. When `translate === true`, try `tlang` first (only if `track.isTranslatable`), then gtx; this matches upstream's `"auto"` engine.

### 2.3. Flow

```
yt-navigate-finish / new videoId                                (upstream)
  → capture a pot-bearing timedtext URL for this videoId        (upstream)
  → read the video's captionTracks (playerResponseFor)          (upstream, extended)
  → resolveDualTracks → plan {line 1, line 2}                   (new)
  → fetch json3 for each distinct source: baseUrl + the player's client params incl. pot  (new, dual-sources.js + fetchJson3Retry)
  → each translated line: tlang on the source URL → on failure gtx per sentence  (upstream, per line)
  → content.js: two cue lists, binary search per line on currentTime → two lines (changed; dual-lines.js)
```

---

## 3. Facts about YouTube

These describe YouTube's behaviour, not anyone's code, so they may be relied on whatever the license of the repository that documents them. Write your own implementation. Line numbers for this repository refer to upstream commit `5657c8a` (`git show 5657c8a:inject.js`). Links to other projects are fixed to the commit that was checked.

- **Track list**: `player.getPlayerResponse().captions.playerCaptionsTracklistRenderer.captionTracks`, or `window.ytInitialPlayerResponse` (first page load only; compare `videoDetails.videoId`). Each track has `baseUrl`, `languageCode`, `kind` (`"asr"` or absent), `vssId` (`".en"` manual, `"a.en"` ASR), `name`, `isTranslatable`; `translationLanguages` sits next to `captionTracks`. See `inject.js:586` (`playerResponseFor`) and `:601` (`checkTrackMismatch`).
- **`pot` (proof-of-origin token)**: `/api/timedtext` without `pot` usually answers empty. A token is valid only for the video it was issued for, and during a pre-roll ad the player's track belongs to the ad. Upstream captures `pot` with hooks (`inject.js:1218-1273`). `player.getAudioTrack().captionTracks[i].url` also carries `pot` once the player has set up its audio track. To fetch a track **other** than the selected one, take that track's `baseUrl` and add **every** parameter of the player's own timedtext request that `baseUrl` lacks — `pot`, `potc` and the client parameters `c`, `cver`, `cplayer`, `cos`, `cosver`, `cplatform`, `cbr`, `cbrver`, `xorb`, `xobt`, `xovt` — but never the track-identifying `lang`, `kind`, `name`, nor `tlang`/`fmt`. Checked on a real video (2026-12-22, `iG9CE55wbtY`, 65 tracks): `baseUrl` + only `pot` + `potc` answers 200 with an **empty** body; with the client parameters too it returns the track, manual or ASR, and `tlang` on it works. The same `pot` stayed valid for the whole session (over 3 minutes). Implemented in `dual-sources.js` (`trackUrl`).
- **Our own requests echo back**: Resource Timing reports a request only after its body has downloaded, which for a large ASR track can be later than upstream's `selfUrls` remembers it; every URL fetched for the two lines is therefore remembered for the whole video (`dualUrls` in `inject.js`), or its echo would look like the player switching tracks.
- **A manual track can be mistimed by YouTube's data itself.** On `iG9CE55wbtY` (2026-12-22) the VI track runs about 21 s early through the whole video ("Xin chào" at 3.5 s, "Good morning" at 27.1 s), while EN matches the audio. Each line keeps its own track's timing; such tracks are shown as they are (not handled, by decision).
- **`tlang` cue counts can differ** from the source track (seen 243 vs 244, 1089 vs 1151). Upstream then drops the YouTube translation; with two independent lines it is still usable, because a translated line keeps its own timings.
- **The player fetches captions only when its captions module is on.** Upstream handles this in `nudgeCaptions` (`inject.js:818`) and `ensureCaptionsOn` / `restoreCaptionsIfWeEnabled` (`content.js:1994`, `:2022`).
- **`pot` rotates** for the same track. Track identity must ignore `pot` / `fmt` / `tlang` (`inject.js:107`, `normKey`).
- **json3**: `{ events: [{ tStartMs, dDurationMs, segs: [{ utf8, tOffsetMs }] }] }` (`inject.js:195`, `parseJson3`, which also strips ASR's `>>`).
- **`tlang`**: the source URL plus `&tlang=xx` returns a translation **aligned event by event** with the original when the event counts match (`inject.js:476-481`). Chinese targets are `zh-Hans` / `zh-Hant` (`mapTlang`, `:84`). The endpoint often answers **429** for minutes (`inject.js:729-734`); upstream's rate-limit gate is `tlangGate` in `background.js:454`.
- **Comparing languages**: by base language; `iw` → `he`, `in` → `id`; Chinese must keep Hans and Hant apart (`inject.js:152`, `isSameLang`; the resolver follows the same rules).
- **SPA and URL shapes**: `?v=`, `/shorts/<id>`, `/embed/<id>` (except `videoseries`, `live_stream`), `/live/<id>` (`inject.js:42`). Shorts use `#shorts-player`.
- **Google gtx**: `translate.googleapis.com/translate_a/single?client=gtx&sl=…&tl=…&dt=t&q=…`. Unofficial and rate-limited (`background.js:776`, `gtxFetch`). Upstream sends `sl=auto`; pass the source code when it is known.
- **ASR cues are fragmented**: group them into sentences before gtx (`content.js:4221`, `computeSentenceGroups`).

---

## 4. Licensing rules

This project is **dual-licensed under GPLv3 and a commercial license** granted by its copyright holder, batthanhvan (see `README.md`, `LICENSE`, `LICENSE-COMMERCIAL.md`, `CONTRIBUTING.md`). A commercial license can be offered only for code the copyright holder may license that way. Therefore:

| Source | License | May be copied into this project? |
|---|---|---|
| [`Gythiro/yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs) | MIT | **Yes.** It is the base of this project. Keep the notice in `THIRD_PARTY_NOTICES.md` |
| Code written for this project by its owner or by contributors under `CONTRIBUTING.md` | GPLv3 + commercial | Yes |
| Other MIT / BSD / Apache-2.0 / ISC code | permissive | Yes, with its notice added to `THIRD_PARTY_NOTICES.md` |
| GPL code | GPL-2.0 / GPL-3.0 | **No** |
| AGPL code | AGPL-3.0 | **No** |
| Files without a clear license (models, fonts, icons, images) | unknown | **No** |

- **Never** paste, translate line by line, or copy comments from GPL/AGPL projects, not even "one small function". Reading them to learn how YouTube behaves (section 3) and then writing your own code is fine.
- If a specific GPL/AGPL piece seems necessary, stop and report it (link, file:line, copyright holder) instead of adding it.
- Files derived from upstream: keep upstream comments. A new file that adapts upstream code says so in its header, like `language-resolver.js`: "follows `isSameLang()` in Gythiro/yt-dual-subs @5657c8a (MIT); see THIRD_PARTY_NOTICES.md."
- New dependencies (including dev dependencies): MIT / BSD / Apache-2.0 / ISC only; check the `license` field before adding; list bundled ones in `THIRD_PARTY_NOTICES.md`.
- **Name and branding**: the extension is "Dual Subtitles for YouTube - Auto Translate" (plain hyphen), popup heading "Dual Subtitles". It is not upstream's "Dual Subtitles for YouTube™" and not affiliated with Google, with yt-dual-subs or with other extensions named "Dual Subtitles for YouTube". Do not reintroduce upstream's name, links or store listing. "YouTube" is Google's trademark; use it only descriptively ("… for YouTube").

---

## 5. Setup and commands

Requirements: Node.js ≥ 22 (tests only), Chrome ≥ 111 (`"world": "MAIN"` content scripts).

```powershell
npm test
```

`npm test` runs `node --test "tests/**/*.test.js"`. There is no build step and no runtime dependency. To see which source each line uses, run `localStorage.ytdsDebug = "1"` in the console of a youtube.com tab and reload: `inject.js` then logs a `[YTDS-DUAL]` line per video. To try the extension: `chrome://extensions` → Developer mode → **Load unpacked** → choose this folder.

Upstream is available as a git remote for merging fixes:

```powershell
git remote add upstream https://github.com/Gythiro/yt-dual-subs.git
git fetch upstream
```

Manifest in v1 (category A changes only, 1.8):

- `permissions: ["storage", "fontSettings"]` (`fontSettings` because the Subtitle fonts pane stays)
- `host_permissions: ["https://translate.googleapis.com/*"]`
- **remove** `optional_host_permissions`
- `commands`: **remove** `toggle-read-aloud`; keep `toggle-subtitles` and `toggle-translation-line`
- keep `options_ui` and `action.default_popup` in v1 (removal is considered in step 7)

Do not request new permissions without asking the maintainer.

---

## 6. Code conventions (inherited from upstream)

- **Never break the YouTube page**: every hook in the MAIN world is wrapped in `try/catch` and always calls the original function.
- Every asynchronous result re-checks the current `videoId` and `nonce` before it is applied (upstream's `reqNonce` / `sourceVid` pattern).
- The extension's own requests must be recognisable so the hooks do not mistake them for the player's (`selfUrls` in `inject.js`). The second track's fetch goes through the same mechanism.
- Clean up on video change and on disable: extend upstream's `teardownAll()` (`content.js:5418`) with any new state.
- **Comments are short, precise and easy to understand.**
  - Say **why** (or which YouTube quirk), not what the next line does.
  - One idea per comment, in plain words; usually one or two lines. Put long explanations in this file or a diagram and point to it.
  - Only what is true now: name what was verified ("seen on a real video") versus assumed; mark planned behaviour with its roadmap step ("step 3").
  - Update or delete a comment in the same change as the code it describes.
  - Applies to code written for this project; upstream's own comments stay as they are.
- Plain JavaScript, `"use strict"`, IIFEs, as upstream.

---

## 7. Working in this repository

- A change to source selection or display updates section 1 and the acceptance table **in the same change**, with tests.
- **Every change or addition of logic comes with a PlantUML diagram in the same change**, in `docs/diagrams/` (one `.puml` per flow, English, `@startuml <file-name>`): a sequence diagram for messages and requests between files, the player and YouTube; an activity diagram for decision rules. Update the existing diagram when the flow it shows changes, instead of adding a new one. Mark what is new or changed (a `box` or colour, with a legend or note saying so) and keep upstream's unchanged steps visible for context. Check that it renders before committing:

  ```powershell
  java -jar "$env:USERPROFILE\.vscode\extensions\jebbs.plantuml-2.18.1\plantuml.jar" -tpng -failfast2 -o "$env:TEMP\uml" docs/diagrams/*.puml
  ```

  (any `plantuml.jar` works; sequence and activity diagrams need no Graphviz). Commit only the `.puml` sources, not rendered images.

  | Diagram | Shows | Since |
  |---|---|---|
  | `docs/diagrams/resolver-rules.puml` | how `resolveDualTracks()` picks each line's source (1.1–1.3) | step 1 |
  | `docs/diagrams/dual-fetch-sequence.puml` | how `inject.js` fetches both lines' sources next to upstream's single track | step 2, changed in steps 3 and 4 |
  | `docs/diagrams/dual-render-sequence.puml` | how `content.js` draws each line on its own timing, gtx with `sl` in `background.js` | step 3, changed after step 5 |
  | `docs/diagrams/line-languages.puml` | how the popup's two pickers set the pair and the video picks it up | step 4 |
- Write resolver tests before resolver code. `captionTracks` fixtures must look like YouTube's (`vssId`, `kind`, `isTranslatable`, `baseUrl`); they are hand-written, never copied from GPL/AGPL projects.
- Do not guess YouTube's behaviour. Verify a new fact (reference code or a real video) and add it to section 3 with a source.
- Before calling a feature done: `npm test`, load unpacked, try it on real YouTube, and say which cases of 1.4 were tried for real and which were not.
- Anything touching licensing (code from elsewhere, dependencies, assets) is checked against section 4 first.
- Personal, machine-specific notes go in `CLAUDE.local.md` (gitignored, loaded automatically by Claude Code); never commit it.

---

## 8. Roadmap

Steps are done **in order**; each has a done condition and its own commit.

```mermaid
flowchart TD
    S0["Step 0 · Fork yt-dual-subs @5657c8a<br/>license files, new name"] --> S1
    S1["Step 1 · Resolver + tests<br/>language-resolver.js<br/>T01–T16 pass"] --> S2
    S2["Step 2 · inject.js<br/>read captionTracks, attach pot<br/>fetch ≤2 tracks, tlang per line"] --> S3
    S3["Step 3 · content.js + background.js<br/>two independent cue lists<br/>gtx per line with sl"] --> S4
    S4["Step 4 · No AI + category A UI<br/>sections 1.6, 1.8"] --> S5
    S5{"Step 5 · Real YouTube<br/>T01–T16 + seek/SPA/Shorts/ads/429"}
    S5 -- "fails" --> S2
    S5 -- "passes" --> S6["Step 6 · Package v1<br/>zip, README, PRIVACY, license check"]
    S6 -. "after v1" .-> S7["Step 7 · Clean up category C<br/>delete AI/TTS/summary code, popup/options<br/>→ a single button on the player"]
```

| Step | Work | Files | Done when |
|---|---|---|---|
| 0 | Fork upstream @`5657c8a`; GPLv3 `LICENSE`, `LICENSE-COMMERCIAL.md`, `CONTRIBUTING.md`, `THIRD_PARTY_NOTICES.md`; rename the extension | repo root, `_locales/` | Behaves exactly like upstream under the new name |
| 1 | `captionTracks` fixtures and tests T01–T16 first, then `resolveDualTracks` (2.2) | `language-resolver.js`, `tests/`, `package.json` | `npm test` passes all cases |
| 2 | Load the resolver and `dual-sources.js` in the MAIN entry. In `inject.js` (`produceDual`), after upstream's unchanged `cues`: get this video's `captionTracks`, call the resolver, fetch json3 for each distinct source (section 3, `pot`), `tlang` per line; post `dualcues` `{ primary, secondary }` with their source, and log a `[YTDS-DUAL]` line | `inject.js`, `dual-sources.js`, `manifest.json` | The console shows the right plan and cue counts for both lines on several real videos |
| 3 | `content.js`: draw from `dualcues` instead of `cues` (then drop the extra upstream fetch in `produceCuesOnce` and gate the `[YTDS-DUAL]` log); the `orig` block draws line 1, the `trans` block draws line 2, each line looks up its own cue; sentence-level gtx for a line whose `tlang` failed. `background.js`: gtx takes `sl`, cache per target | `content.js`, `background.js` | The overlay shows the right two lines on T01, T02 and T04 videos |
| 4 | Lock engine `auto`, force TTS off, add `primaryLanguage`/`secondaryLanguage` with the two pickers in the popup, drop `targetLang` (1.6); every **category A** item of 1.8 | `content.js`, `popup.*`, `options.*`, `background.js`, `manifest.json`, `_locales/` | No path to AI, TTS or upstream's site in the UI; no `optional_host_permissions` |
| 5 | Manual tests: T01–T16 (record a sample video ID per case in `tests/manual-videos.md`), seek, speed, SPA, Shorts, fullscreen, ads, 429, offline | — | A report per case: pass / fail / not tried. Failures go back to step 2 or 3 |
| 6 | `npm test`; zip; README (usage, privacy); rewrite `PRIVACY.md` (still upstream's); check `THIRD_PARTY_NOTICES.md` | `README.md`, `PRIVACY.md` | A zip; complete notices |
| 7 (after v1) | Remove category C and dead code (`providers.js`, `provider-icons.js`, `tts*`, `sum*`, BYO, extra locales); SRT export for two lines; source tooltip on the button (uses `via`); consider removing popup/options for a single player button — **if the popup goes, the font size control and the two language pickers move to the ▾ menu**; font size that scales with the player and fullscreen (today fixed px; write it yourself, do not copy GPL code); new icons | many | As decided then |

Steps 0, 4 and 6 touch licensing, branding and the manifest: re-check section 4 after them.
