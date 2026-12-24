# CLAUDE.md — Dual Subtitles for YouTube - Auto Translate

Guidance for AI coding agents (and humans) working in this repository.

A Chrome extension (Manifest V3) that shows **two subtitle lines on YouTube, each in a language the user chooses: by default line 1 in English (EN) and line 2 in Vietnamese (VI)**, whatever language the video is in.

Throughout this file, "EN" and "VI" stand for the two lines' languages with their default values: line 1 = **primary** language, line 2 = **secondary** language (section 1.6).

## 0. Strategy: integrate, don't rewrite

**This project is a fork of [`Gythiro/yt-dual-subs`](https://github.com/Gythiro/yt-dual-subs) (MIT) at commit `5657c8a` (v3.7.0)**, with the upstream history kept in git. Keep upstream's architecture, file names, caption capture, timing, rendering, sentence grouping, Google Translate client and i18n. The new work is:

1. **Language resolver**: picks **one** source track for the video; each line shows it as is or translated from it (section 1).
2. `inject.js`: fetch the chosen source track (it may differ from the track the player selected), and a `tlang` translation of it for each line that needs one.
3. `content.js`: lines 1 and 2 each draw from their own cue list, both built from that one source track, replacing upstream's "original line + translation aligned cue by cue".
4. UI: change only what **must** change: what contradicts the two-language model, anything that leads to AI services, and links or branding that point to upstream (section 1.8). Everything harmless stays as it is for now.

The long-term UI goal is minimal: a single button on the player. Until v1 ships, the focus is on the core feature.

**No AI.** Translation uses only YouTube's own auto-translate (`tlang`), the free Google Translate endpoint (`gtx`) and, since 2026-12-23 (owner's decision), Microsoft's free translation endpoint used by Edge as a second translator (`ms-translate.js`; a popup switch, on by default). Every upstream path to AI (bring-your-own-key LLM/DeepL, video summary, cloud text-to-speech) is blocked in configuration and hidden in the UI; the dead code is deleted later (sections 1.8 and 9).

Rules for changing upstream code:

- Change as little as possible, and mark every change with a `// YTDS-DUAL:` comment so upstream fixes can still be merged.
- Put new code in new files where possible (like `language-resolver.js`) instead of growing `content.js` (5.6k lines) or `inject.js`.
- Do not clean up upstream code that the task does not touch.

**Language and tooling:** plain JavaScript (ES2022), like upstream: no bundler, no framework, no TypeScript (types in JSDoc). A Chrome extension can only run JavaScript and WebAssembly, and every core part (hooking `fetch`/XHR in the page, the player API, the DOM overlay, `chrome.*`) is JavaScript; another language would mean rewriting instead of reusing upstream.

---

## 1. Required behaviour (spec)

### 1.1. Choosing the source track

Both lines come from **one** source track, so their timings always match. (Decided after step 5: two tracks made separately can be mistimed against each other, section 3.) The source is, in this order:

1. The video has a caption track in the **primary** language (EN by default) → it is the source. Line 1 shows it **as is**; line 2 is translated from it (EN → VI).
   - Both a manual and an auto-generated (ASR, `kind=asr`) track in that language → use the manual one.
2. Otherwise, the video has a track in the **secondary** language (VI) → it is the source. Line 2 shows it as is; line 1 is translated from it (VI → EN).
3. Neither exists → the **best source track** (1.3); both lines are translated **directly** from it (JA → EN and JA → VI). **Never relay** JA → EN → VI.
4. The video has no caption track → **show nothing** (no overlay, no empty lines, no message over the video). Known at once from the player response (changed 2026-12-24: it used to take the nudge and two 6 s windows, about 12 s on a Short); the diagnostic then says "this video has no captions". Text burned into the picture is not a caption track.

**Dubbed videos.** When the video has more than one audio track (dubs, including YouTube's automatic dubbing), an **ASR** track counts only if its language is the language of the audio **being played**; manual tracks always count. YouTube makes an ASR track for each dub, timed to that dub's speech, and plays the dub of the viewer's language by itself (section 3). If no track is left after this filter, all tracks count again. Example: an English video playing its Vietnamese auto-dub has `a.en` and `a.vi`; only `a.vi` counts, so line 2 shows it as is and line 1 is translated from it. With a single audio track nothing is filtered.

Consequence: when the primary language exists, a secondary-language track of the video is **not used**, even a manual one; line 2 is then a translation (T01, T08, T11, T14). Showing such a track when its timing matches may come back as an option after v1.

"Has an EN track" means a track whose `languageCode` has base language `en` (`en`, `en-US`, `en-GB`…); the same for `vi` or whatever the user chose. A language other than the two chosen ones is **never shown**, only used as a translation source.

### 1.2. Source priority

Applied to the source track, and to each line that translates it:

1. Captions uploaded by the video owner (manual).
2. YouTube's automatic speech recognition captions (ASR).
3. YouTube's auto-translate (`tlang` parameter on `/api/timedtext`).
4. The free Google Translate endpoint (`gtx`), only when step 3 cannot be used (changed 2026-12-23: when it cannot be used for one translated line, the other translated line uses `gtx` too, so both lines are cut the same way; `prepareLines` in `dual-lines.js`): the track is not `isTranslatable`, an HTTP error, 429, an empty response, or a cue-count mismatch. **Microsoft** (free, no key) works beside it: it translates the rest of the line ahead in large packs, and takes single sentences while `gtx` is rate-limited; Google takes over what Microsoft fails or does not support (`docs/diagrams/ms-translate.puml`). A connection reset within 1 s is asked again at once, once (2026-12-24, measured on the user's network with curl: 4 of 20 requests answered over IPv6, the rest reset in ~90 ms; 20 of 20 over IPv4 and 20 of 20 with one immediate retry); before, each reset cost the pack and a 5 s wait. When Google starts refusing, every job still queued for it moves to Microsoft at once (`moveToMs`), and the sentence on screen is asked on its own even when a pack ahead holds it (changed 2026-12-24: the start of a video waited out Google's 2–60 s backoff). While a service refuses, each subtitle line keeps only its sentence on screen in Google's and Microsoft's queues (`supersedeSlot`, slot = tab + line; changed 2026-12-24: every sentence that passed during a block stayed queued, about 20 in a 60 s block, all sent when the service opened, the one on screen last; `tests/worker-queue.test.js` runs the worker against a refusing stub). A refusal (429, 403, a redirect such as Google's CAPTCHA page) gates the service for its `Retry-After`, else a fixed 60 s, plus 0–25 % jitter; a server error (5xx) or no network gates it 5 s, doubling to 60 s (`limitWaitMs`, `transientBaseMs`; changed 2026-12-24 to follow another subtitle extension: before, 2 s doubling for both, so a block was asked five times in its first minute, and errors did not gate). For 10 minutes after Google refused (`googleLately`, kept across worker restarts), the sentence on screen goes to Microsoft first, on a pump of its own that never waits behind a pack (Microsoft requests 250 ms apart). The diagnostic prints the worker's last 40 translation events (`worker timeline`, clock time) and when the page loaded, to line the two timelines up; each time a service refused until it answered again (`blocked:` when, refusals, seconds); and per Google line how long the sentences on screen waited (`waits`: ready at once, median, 90 %, max, never translated while shown); and every Google / Microsoft request actually sent since the browser started (`reqLog` in `background.js`, `storage.session`, at most 2,000, no text): by result and kind (screen, ahead, pack, bridge, download), answers from the cache, the busiest minute, the last 10 minutes, and what was sent in the 10 minutes and the minute before each block, to find what gets the network blocked.
5. No source → show nothing.

Consequence: as the source, an ASR track in the primary language beats a manual track in the secondary language (T14), because 1.1 looks at the primary language first.

### 1.3. "Best source track" when neither chosen language exists

The first track that matches, in this order:

1. A manual track in the video's spoken language. The spoken language is the language of the audio being played when the video has several audio tracks (1.1); otherwise the ASR track's language (YouTube generates ASR only in the audio's language), or `audioTracks[defaultAudioTrackIndex].audioTrackId` (like `"en-US.4"`: take the part before the `.`).
2. Any manual track, in YouTube's order.
3. An ASR track.

Several tracks in a target language (like `en` and `en-GB`): prefer the `languageCode` equal to the base code (`en`), then YouTube's order. The rules must be deterministic so they can be tested.

### 1.4. Acceptance table (must pass before release)

| ID | Tracks available | EN line | VI line | Lines translated |
|---|---|---|---|---:|
| T01 | EN, VI | EN as is | EN → VI | 1 |
| T02 | EN | EN as is | EN → VI | 1 |
| T03 | VI | VI → EN | VI as is | 1 |
| T04 | JA | JA → EN | JA → VI | 2 |
| T05 | ZH | ZH → EN | ZH → VI | 2 |
| T06 | JA, EN | EN as is | EN → VI | 1 |
| T07 | JA, VI | VI → EN | VI as is | 1 |
| T08 | JA, EN, VI | EN as is | EN → VI | 1 |
| T09 | EN (ASR) | EN ASR | EN ASR → VI | 1 |
| T10 | EN manual, EN ASR | EN manual | EN manual → VI | 1 |
| T11 | en-US, vi-VN | en-US | en-US → VI | 1 |
| T12 | (none) | hidden | hidden | 0 |
| T13 | FR, EN | EN as is | EN → VI | 1 |
| T14 | VI manual, EN ASR | EN ASR | EN ASR → VI | 1 |
| T15 | JA ASR, ES manual | ES → EN | ES → VI | 2 |
| T16 | JA ASR, JA manual | JA manual → EN | JA manual → VI | 2 |
| T17 | EN ASR, VI ASR; playing the VI dub | VI ASR → EN | VI ASR as is | 1 |
| T18 | EN ASR, TH ASR; playing the TH original | TH ASR → EN | TH ASR → VI | 2 |
| T19 | EN manual, EN ASR, JA ASR; playing the JA dub | EN manual | EN manual → VI | 1 |

The table uses the default pair; the rules are the same for any pair the user chooses. In every case both lines come from the same track. Automated in `tests/language-resolver.test.js`, which also runs another pair (EN + JA). Also test by hand on real videos: seeking, SPA navigation between videos, fullscreen, Shorts, playback speed, pre-roll ads, a translation service answering 429, and no network.

### 1.5. Display

- **Upstream lines → project lines:** upstream's `orig*` block (`origEl`, `showOriginal`, `origFont`, …) **is line 1 = primary language (EN by default)**; the `trans*` block (`transEl`, `showTranslation`, `transFont`, …) **is line 2 = secondary language (VI by default)**. Keep the settings keys and CSS classes; only their meaning and labels change. This keeps all of upstream's font, size, colour, position and drag options working without changes.
- Line 1 on top, line 2 below by default (`order: "orig-top"`). Upstream's option to swap the lines stays.
- **ASR source with a Google line** (changed 2026-12-23): the track is cut into short sentences word by word (`asr-sentences.js`, `docs/diagrams/asr-sentences.puml`): at most two subtitle lines (84 characters; Chinese and Korean 32, Japanese 26) and 7 s, cut at a sentence end, a comma, a pause, a new speaker or before a link word. The Google line and the line shown as is both use these sentences, so they change together; a line with YouTube's translation keeps YouTube's timing. Manual tracks have no word timing: a cue longer than two subtitle lines is split at sentence ends, then commas, then the middle space, with the cue's time shared in proportion to characters (`splitLongCues`); then the cues of one sentence are joined into one block within the same limits, from the first cue's start to the last cue's end (`joinManualCues`), and both lines show these blocks. Before this, upstream's grouping read a manual cue's whole length as a pause, so a Google line translated cue by cue. **A download is what the screen shows** (changed 2026-12-23): each line keeps its source and its cutting; YouTube is not asked again at download, and Google / Microsoft translate only the sentences still missing (`docs/diagrams/export-partial-google.puml`).
- Each line looks up its own cue against `video.currentTime`; **never pair cues by index**: a `tlang` translation can have a different number of events than its source (section 3), and a gtx line is made of sentence groups.
- A line with no cue at the current time is hidden on its own.
- The line shown as is draws as soon as the source track is in (changed 2026-12-24: a whole-track `tlang` took 4.6 s for an 80-minute video, and both lines used to wait for it). A line waiting for YouTube's translation (`tlangPending`) is a **bridge** meanwhile: Microsoft / Google translate the source cues one by one (one small pack each, plus the cue on screen), keeping YouTube's timing, so YouTube's answer replaces them in place; the sentence on screen stays until its cue ends. YouTube's answer is kept in `storage.local` under `ytdsTl:` + a hash of the track language, target and cue text (same 30-entry index as Google lines), so a video opened again has it at once, even when YouTube refuses (429). `docs/diagrams/dual-render-sequence.puml`. While one line shows text, an empty line keeps one unseen row (`ytds-hold` in `updateEmptyState`), so the box anchored at the bottom does not shrink (changed 2026-12-24: line 1 dropped 38 px at 24 px text while line 2 waited for its translation, and jumped back when it came; a line that wraps to a second row still moves the other).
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
| F02 | Automatic source choice | Rules 1.1–1.3: one source track; each line shows it as is or translated | **New** (`language-resolver.js`) |
| F03 | Load existing captions | Fetch json3 for the source track, which may differ from the track the player selected | Changed (`inject.js`) |
| F04 | YouTube translation | YouTube auto-translate (`tlang`) for each line that needs it | Changed: two targets |
| F05 | Google Translate fallback | When `tlang` fails or is rate-limited: free `gtx`, ASR cues grouped into sentences (changed: also a break at a comma or semicolon, a sound tag, a new speaker `>>` and before a link word such as "and" once the group has two cues; `docs/diagrams/sentence-groups.puml`), no sentence asked alone ahead any more (changed 2026-12-24, was upstream's prefetch of 28 s and at most 4 sentences, one request each: those took the next sentences before a pack could, so Google sent no pack and Microsoft's held one sentence; only the sentence on screen is still asked alone when it has no translation), while watching the pack workers never stop (what both services failed is asked again after 10 s; a download still stops after two empty packs), a sentence not yet translated leaves the line empty after 400 ms (changed 2026-12-24: was "…"; when every service refused it, "Translation paused by the service, retrying in N s"), a failed sentence is asked again when a service opens, within 1–10 s (was 10 s). Changed: the line is also translated ahead in packs of 50 sentences (Microsoft: 1,000) from where it plays, while watching at most 5 minutes of video ahead, refilled one 60 s pack at a time once less than 4 minutes are left (`AHEAD_SEC`; changed 2026-12-24, was the whole line: fewer requests while watching, so Google limits less; a download translates the rest), the first pack of each service as many sentences as play until its next pack can answer (two answers, ~0.5 s Microsoft (measured 160–270 ms) / ~1.5 s Google (a guess), plus the pause after the pack, times the playback rate; `firstPackSpan`) and 3 more, at most 20 sentences and 1,500 characters, so the sentences on screen come at once (changed 2026-12-24: was 20 sentences); while watching each later pack covers 60 s of video times the playback rate (`PACK_SPAN_SEC`, under the service's caps; fixed like the subtitle extensions compared on 2026-12-24, none of which grows its packs), and a download takes full packs from the start, and kept in `storage.local` for 30 videos under a hash of the text, so a video opened again asks nothing for what was translated (`docs/diagrams/pretranslate.puml`) | Upstream (+ pass `sl`; per line in `dual-lines.js`) |
| F06 | Two lines | Line 1 on top, line 2 below, each timed independently, hidden when it has no cue | Changed (`content.js`) |
| F07 | Hide YouTube's captions / nothing without captions | Turn CC on to obtain `pot` and restore the previous state afterwards | Upstream |
| F08 | **Toggle button on the player** | In `.ytp-right-controls`; state kept in `chrome.storage.sync`. The ▾ menu stays without "Read aloud" and "Summary" (1.8) | Changed, small (`content.js:1689`, `:1885`) |
| F09 | Follows the player | Seeking, speed, SPA navigation, Shorts, embed, live, fullscreen, pre-roll ads | Upstream |
| F10 | Translation cache | No re-translation for the same video, track and target | Upstream |
| F11 | Fault tolerance | 429 or no network → switch source or retry with backoff; never break the YouTube page | Upstream |
| F12 | Drag to position | Turn on "Drag subtitles", then drag the subtitle text; "Reset style" puts it back. No corner grip, no double-click reset (`docs/diagrams/drag-text.puml`) | Changed |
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
| Toggle button in `.ytp-right-controls`, with a ▾ arrow opening a menu | | B | Keep (its label already uses the new name). On Shorts, which have no `.ytp-right-controls`, the same button sits in the Short's own top bar (`ytd-shorts-player-controls #right-controls`, left of ⋮) as a 48 px capsule like its buttons, and the menu opens below it; that bar is rebuilt on every swipe, so the reel renderer is watched to put the button back (added 2026-12-24, `docs/diagrams/menu-controls.puml`) |
| Menu: "Subtitles" | on/off | B | Keep |
| Menu: languages and size | — | new | Added under "Subtitles": Line 1 / Line 2 language pickers with a swap button (kept languages + "Manage languages…"), the size − N % + for both lines (±10 %), and a Bold tick beside it (both lines; half-ticked when only one is bold). The everyday controls; the rest stays in Settings (`docs/diagrams/menu-controls.puml`) |
| Menu: "Read aloud" | text-to-speech | **A** | Remove from `MENU_ROWS` |
| Menu: "Select text" | lets the user select subtitle text | — | Replaced by "Drag subtitles" (`dragText`, off by default): off = the text is selectable, on = dragging the text moves the subtitles (`docs/diagrams/drag-text.puml`) |
| Menu: "Summary" | LLM video summary | **A** | Remove from `MENU_ROWS` |
| Menu: "Download subtitles (.zip)" | — | new | Added: one `.zip` with `.srt` and `.txt` for each line and one `.html` page with both lines (each time links to `watch?v=<id>&t=<seconds>s`), progress over the player (`docs/diagrams/export-srt.puml`) |
| Menu: "Reset style" | — | new | Added: both lines back to the defaults for position, font, size, bold, colours, background and outline (`STYLE_KEYS`); the popup's button (upstream's "Reset position") does the same. (`docs/diagrams/reset-position.puml`) |
| Menu: "Settings" | opens the options page | B | Keep |
| Menu: "Report a problem" | — | new | Added 2026-12-24, shown only while something is wrong (`dualHasProblem`: an error in the two lines' code in the last 10 minutes, or subtitle data with no line to draw): opens Settings → About, where Copy diagnostic info and GitHub Issues are (`docs/diagrams/menu-controls.puml`) |
| Two-line overlay, drag handle, double-click reset, first-run hints | | B / changed | Keep the overlay and the menu hint (mapping 1.5). The corner grip, its icon, its double-click reset and its first-run hint are removed: the text is dragged instead; a double-click on it does nothing (YouTube did not go full screen from it on a real video) |
| Summary panel | | **A** | Unreachable once the menu row is gone |

#### Popup (`popup.html`, `popup.js`)

| Area | Today | Cat. | Action |
|---|---|:---:|---|
| Header | options button, on/off switch, "What's new" row | B / **A** | Keep header and switch. **Hide "What's new"** (`whatsNew`, upstream changelog). The subtitle "YouTube™ · single layer" (`headerSub`, upstream's wording and ™ styling) is hidden too (2026-12-24) |
| Preview | sample "original" and "translation" lines | **A** | Relabel as line 1 and line 2 (`sampleOrig`, `sampleTrans` in `_locales/en`, `_locales/vi`) |
| Translation: target language (`targetLang`) | one target | **A** | Becomes the two language pickers "Line 1" / "Line 2" (1.6) |
| Translation: engine (`backend`: auto / tlang / gtx / byo) | | **A** | Hide (engine locked to `auto`, 1.6) |
| Translation: status, "Copy diagnostic info" | | B | Keep. Added 2026-12-24: a `dual:` part (`dual-diag.js`, from `content.js` `dualStatus()` and the worker's `queueStatus`): a verdict on what keeps the lines off the screen, the source track and playing audio, each line's mode, counts and the text shown now (≤ 40 characters), the download, the last error, the worker's queues, and a timeline of the last 30 events (config, plan, dualcues drawn or ignored and why, teardowns, ads, downloads, errors), so one copy is enough to find a fault (`docs/diagrams/diagnostic-dual.puml`). The status line follows the two lines, not upstream's player track (its "already in your translation language" showed over two empty lines); both lines without a source say the subtitles could not be loaded. The button is always shown, in the popup and in Settings → Options. The report starts with `build:` (a fingerprint of the running code, `node scripts/build-print.js` gives the folder's) and gives a `link:` to the video at the second watched (id and time only), `extension-errors:` (the last errors of the popup, Settings and worker, kept by `err-log.js`, so a page that fails is reported from another) and `strings:` (empty = Chrome gives this build no text). Added 2026-12-24: the snapshots of the last 5 videos of every tab (`content.js` sends `diagSnap` on leaving a video, on `pagehide` and every 10 s; `background.js` keeps them in `storage.session` `ytdsDiagSnaps`, gone when Chrome closes), printed in full as "earlier #N" (`earlierLines`), after "it only showed after I reloaded" left nothing to read |
| Bring-your-own-key panel | | **A** | Hide |
| "Summary" button | | **A** | Hide |
| "Read aloud" card | | **A** | Hide |
| Layout: line order, position, drag hint, reset, line spacing, select text | | B / changed | Keep; "select text" becomes "Drag subtitles on the video", the hint's "try it" link is hidden |
| Line style: tabs "Translation" / "Original"; show, font, **font size**, text/background/outline colour, opacity | Font size: `lineSize` slider 12–48 px (`popup.html:323`), one value per line: `origSize` (default 22, EN line) and `transSize` (default 24, VI line), applied at `content.js:1162`/`:1169` | **A** (labels) / B | Relabel the tabs "Line 1" / "Line 2" (`tabOrig`, `tabTrans`). Changed after step 6: font size is a percentage of YouTube's caption size (50–300 %, 100 % = YouTube's 100 %; default 80 %, since two lines stand where YouTube shows one, changed 2026-12-23), scaled with the player (`caption-size.js`); on Shorts YouTube scales by width only (16 px per 480 px, measured 2026-12-24) and the size is set apart (`origSizeShorts` / `transSizeShorts`, popup "Size on Shorts", the menu −/+ changes the size of the page you are on); a row holds about 42 characters (Netflix's line; 16 for CJK), a longer text widens its row so it stays on two (`rowWidthEm`, changed 2026-12-24), and a wrapped line's box fits its widest row (`fitRowWidth`); default font "YouTube" (YouTube's caption font stack), background opacity 0.75 like YouTube (`docs/diagrams/caption-size.puml`). A "Bold" checkbox per line (`origBold` / `transBold`, off by default = weight 400 like YouTube; on = upstream's 600); "Reset style" includes it. The card is open by default (`uiLineOpen`, local); folded stays folded |
| Export SRT | built for one source + one translation, offers BYO | **A** | Rebuilt for the two lines (`exportDualFiles` in `content.js`, `subtitle-files.js`, `docs/diagrams/export-srt.puml`): one `.zip`, each line in its own `.srt` and `.txt` with its own timing, plus one `.html` with both lines paired by time (changed 2026-12-23; four views chosen in the page without script: stacked, side by side, line 2 blurred, line 1 only); the choice of lines and the own-key row stay hidden |
| Footer: Feedback, Site, GitHub, Rate | point to upstream's site, repo and store listing | **A** | Hide, or point to this project once it has them |
| Bottom: reset all settings, version, "Open release notes after updates" (`updateNotes`), "Not affiliated with YouTube or Google" | | B / **A** | Keep reset, version and disclaimer; the reset's confirmation no longer mentions API keys or providers (`resetConfirmText`). **Hide `updateNotes`** (it opens upstream's site) |

#### Options page (`options.html`, `options.js`)

| Pane | Today | Cat. | Action |
|---|---|:---:|---|
| Getting started | upstream's guide | C | Replaced 2026-12-24 by this project's welcome (`secWelcome`, first in the navigation, first run opens `#start`): three steps with upstream's drawing style (open a video; the ▾ menu; on a Short the button at the top right, size kept apart), then cards to star the repository, report a problem (Issues), GitHub Sponsors and PayPal, the same links as the README's Support. Upstream's `secStart` stays hidden. Next comes **Options**, the popup's settings in a frame (`popup.html?in=settings`, no gear, no Download card); a Settings page opened without a hash still lands on Options (`docs/diagrams/options-pane.puml`). The HTML itself starts on Getting started with English text, and upstream's API key pane and provider list carry `data-ytds-hidden`, so a page whose script does not run never shows upstream's form (seen 2026-12-24 in a real Chrome: the key form in Chinese) |
| Translation service | API keys for LLM/DeepL, local model | **A** | Hide from the navigation |
| Translation languages | which languages the `targetLang` list offers | B | Keep: it now narrows both language pickers (1.6) |
| Subtitle fonts | system fonts, font import | B | Keep (needs the `fontSettings` permission). Its preview shows the two lines as the popup does: line 1 and line 2 languages, order and look; two font pickers (Line 1, Line 2), each with two ticks, "Preview here" (a font from the lists is tried on that line) and "Only fonts that can draw <its language>" (one or both lines), replace "Check for" (`docs/diagrams/font-mirror.puml`) |
| Read aloud | voices, TTS keys | **A** | Hide from the navigation |
| About | UI language, appearance (skins), shortcuts, diagnostics, upstream links | B / **A** | Keep; **hide the upstream links**. "Report a problem" now opens this project's GitHub Issues |

#### Background and manifest

| Item | Today | Cat. | Action |
|---|---|:---:|---|
| `onInstalled` on update | opens `gythiro.github.io/yt-dual-subs/updated.html` (`background.js:2617`) | **A** | Disable; keep only the badge |
| `onInstalled` on install | opens `options.html#start`, calls `deriveTargetLang()` | B / **A** | Keep opening options; drop `deriveTargetLang()` |
| `SITE_URL` in `background.js`, `popup.js`, `options.js` | upstream's site | **A** | Nothing may link to it any more |
| Icons | upstream's | C | Replaced 2026-12-23 by this project's logo (`docs/images/logo.svg`: a "DA" monogram (Dual, Auto Translate), white D and amber A over two subtitle lines, on a deep purple tile; deliberately unlike upstream's dark tile with two bars and other subtitle extensions' speech bubbles), drawn for the project; `icons/icon16/48/128.png` and the popup / Settings header mark |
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
| `inject.js` | MAIN world, `document_start` | Hooks XHR / fetch / `PerformanceObserver` to capture the `/api/timedtext` URL that carries `pot`; fetches json3 same-origin; `tlang` | **Large**: read `captionTracks`, call the resolver, fetch the source track with the captured `pot`, one `tlang` per translated line; post `cues` as `{ primary, secondary }` |
| `content.js` | isolated world, `document_idle` | settings, overlay, cue loop, sentence-level gtx, fallback, player button, SPA | **Medium**: two independent cue lists (`orig` = line 1, `trans` = line 2); `sendConfig` sends both languages; engine and TTS locks (1.6); two menu rows removed (1.8) |
| `background.js` | service worker | gtx, rate-limit gate, cache, shortcuts, `onInstalled` | **Small**: pass `sl` when the source is known; cache per target; no upstream site; no `deriveTargetLang` |
| `popup.*`, `options.*` | UI | settings | **Category A only** (1.8), including the two language pickers (1.6) |
| `_locales/en`, `_locales/vi` | | strings | relabel per 1.8 |
| `languages.js`, `i18n-runtime.js`, `content.css`, `skins.*`, `fonts.*`, `diag.js`, other locales | | | keep (B/C) |
| `providers.js`, `provider-icons.js` | | AI | keep the files (popup/options load them) but unreachable; delete in step 7 |
| `language-resolver.js` | MAIN world (before `inject.js`); Node tests | the source track, and which lines translate it | **New**, pure functions (2.2) |
| `dual-sources.js` | MAIN world (before `inject.js`); Node tests | the timedtext URLs to fetch for each line (section 3, `pot`) | **New**, pure functions |
| `line-languages.js` | isolated world (before `content.js`), popup; Node tests | the two line languages: defaults, no duplicates, swap (1.6) | **New**, pure functions |
| `caption-size.js` | isolated world (before `content.js`), popup; Node tests | font size like YouTube's captions: 16 px × min(width/640, height/360) × % | **New**, pure functions |
| `subtitle-files.js` | isolated world (before `content.js`); Node tests | the TXT file of a line, the HTML page with both lines, and the stored `.zip` of a download | **New**, pure functions |
| `dual-lines.js` | isolated world (before `content.js`); Node tests | what each line draws from `dualcues` (as is / YouTube's translation / gtx) and which cue shows at a time; pack sizes and pace per service | **New**, pure functions |
| `asr-sentences.js` | isolated world (before `content.js`); Node tests | an ASR track cut into short sentences word by word (1.5) | **New**, pure functions |
| `ms-translate.js` | worker (`importScripts`); Node tests | Microsoft's language codes, request address and answer | **New**, pure functions |
| `dual-diag.js` | popup, options (before `diag.js`); Node tests | the diagnostic's `dual:` part: verdict, lines, queues, timeline; the kept errors; the build print's file list | **New**, pure functions |
| `err-log.js` | first script of popup and options, first import of the worker | keeps the last 12 errors (script errors, scripts that fail to load, rejections) in `storage.local` `ytdsErrLog`, for the diagnostic | **New** |

Messaging already exists: MAIN → isolated through `window.postMessage` with `source: "ytds-inject"` / `"ytds-content"` and a `nonce`; isolated → worker through `chrome.runtime.sendMessage({ type })`. Extend that protocol; do not add a new one.

### 2.2. Language resolver contract (`language-resolver.js`)

Pure: no `window`, `document`, `chrome.*` or network. Loaded as a content script (sets `globalThis.YTDS_resolver`) and with `require()` in Node tests. It must run in the **MAIN world**, where `inject.js` has the track list, so the manifest must list it before `inject.js` in the `"world": "MAIN"` entry.

```js
/** @typedef {{ languageCode: string, kind: "manual"|"asr", isTranslatable: boolean, vssId: string, name: string, baseUrl: string }} Track */
// tracks: YouTube's raw captionTracks (normalized inside); tracks without languageCode are ignored
resolveDualTracks(tracks, { primary: "en", secondary: "vi", spokenLang?, playingLang?, preferManualCaptions? = true })
// playingLang: language of the audio being played; given only when the video has several audio tracks (1.1)
// → null when there is no usable track (T12)
// → { primary: LineSource, secondary: LineSource }
// primary.track and secondary.track are always the same track (1.1)
// throws when primary/secondary is missing or both are the same language
/** @typedef {{ track: Track, target: string, translate: boolean, via: "native"|"other-target"|"best-source" }} LineSource */
spokenLanguageOf(tracks, playerCaptionsTracklistRenderer?)  // ASR track → default audio track → ""
playingLanguageOf(audioTrackIdOfPlayer)  // player.getAudioTrack().id → "vi", "en-US" or ""
sameLanguage(a, b)   // en-US = en; iw = he; zh-Hans ≠ zh-Hant; bare "zh" matches neither script
normalizeTrack(raw)  // → Track | null
```

Without `spokenLang` the resolver uses the ASR track's language; `inject.js` should pass `spokenLanguageOf(tracks, renderer)` so `audioTracks` is used too. When `translate === true`, try `tlang` first (only if `track.isTranslatable`), then gtx; this matches upstream's `"auto"` engine.

### 2.3. Flow

```
yt-navigate-finish / new videoId                                (upstream)
  → capture a pot-bearing timedtext URL for this videoId        (upstream)
  → read the video's captionTracks (playerResponseFor)          (upstream, extended)
  → resolveDualTracks → one source track; line 1 / line 2 as is or translated  (new)
  → fetch json3 for the source track: baseUrl + the player's client params incl. pot  (new, dual-sources.js + fetchJson3Retry)
  → each translated line: tlang on the source URL → on failure gtx per sentence  (upstream, per line)
  → content.js: two cue lists, binary search per line on currentTime → two lines (changed; dual-lines.js)
```

---

## 3. Facts about YouTube

These describe YouTube's behaviour, not anyone's code, so they may be relied on whatever the license of the repository that documents them. Write your own implementation. Line numbers for this repository refer to upstream commit `5657c8a` (`git show 5657c8a:inject.js`).

- **Track list**: `player.getPlayerResponse().captions.playerCaptionsTracklistRenderer.captionTracks`, or `window.ytInitialPlayerResponse` (first page load only; compare `videoDetails.videoId`). Each track has `baseUrl`, `languageCode`, `kind` (`"asr"` or absent), `vssId` (`".en"` manual, `"a.en"` ASR), `name`, `isTranslatable`; `translationLanguages` sits next to `captionTracks`. See `inject.js:586` (`playerResponseFor`) and `:601` (`checkTrackMismatch`).
- **`pot` (proof-of-origin token)**: `/api/timedtext` without `pot` usually answers empty. A token is valid only for the video it was issued for, and during a pre-roll ad the player's track belongs to the ad. Upstream captures `pot` with hooks (`inject.js:1218-1273`). `player.getAudioTrack().captionTracks[i].url` also carries `pot` once the player has set up its audio track. To fetch a track **other** than the selected one, take that track's `baseUrl` and add **every** parameter of the player's own timedtext request that `baseUrl` lacks — `pot`, `potc` and the client parameters `c`, `cver`, `cplayer`, `cos`, `cosver`, `cplatform`, `cbr`, `cbrver`, `xorb`, `xobt`, `xovt` — but never the track-identifying `lang`, `kind`, `name`, nor `tlang`/`fmt`. If a URL built this way still comes back empty, `inject.js` tries the player's own request with only `lang`/`kind`/`name`/`variant` swapped (`swapTrack`), then the player's own URL for that track (`getAudioTrack().captionTracks[i].url` + client parameters, `playerTrackInfo`), and writes one timeline line with why each failed and the names of the parameters the player sent. Added after `ULbBsjtjKTs` (2026-12-24, the user's signed-in Chrome 159): the player's `.vi` request gave 511 cues, the built `.en` URL came back empty for both lines, and the old fallback wrote nothing. Not reproduced signed out (every built URL answered there), so the refusing parameter is still unknown. Also never `variant`: the player's ASR request carries `variant=timing-optimized`, and a manual track asked with it answers 200 with an **empty** body (2026-12-24, `BDmDnxz-y44`: `.en` empty with it, 910 cues without; `a.vi` the same either way). Checked on a real video (2026-12-22, `iG9CE55wbtY`, 65 tracks): `baseUrl` + only `pot` + `potc` answers 200 with an **empty** body; with the client parameters too it returns the track, manual or ASR, and `tlang` on it works. The same `pot` stayed valid for the whole session (over 3 minutes). Implemented in `dual-sources.js` (`trackUrl`).
- **A Short's caption URL is ready when it starts** (checked 2026-12-24 on 10 real Shorts, captions off): `player.getAudioTrack().captionTracks[0].url` already holds the new video's `pot` when it starts playing, and no timedtext request is made. That URL alone answers 200 with an empty body; adding only `c=WEB` (the client name) returns the track, and `tlang` on it works. `inject.js` therefore takes it at once on Shorts, with the client parameters from `ytcfg.get("INNERTUBE_CONTEXT").client` (`shortsCaptionUrl`): cues ~150 ms after the swipe, the video at 0.1 s; before, the first line came 1–3 s late (track selected by the nudge, then the player's own fetch). **The same on a watch page** (checked 2026-12-24 on `ULbBsjtjKTs`, after a skipped ad): every track's URL had `pot` for that video, the player had made no timedtext request 2.8 s in, and the URL with the client parameters answered 511 cues in 82 ms; the lines had waited 6.4 s for the nocues nudge. A watch page now gives the player's own request 0.8 s, then takes that URL. **During an ad** the tracks' URLs carry no `pot` (same video); the polling waits the ad out without spending its tries (`playerAdShowing`). The poll says in the timeline when an ad holds it, and why it has no URL after 5 s (`playerTrackInfo`: no pot, other video, …); a watch page then keeps looking every 0.5 s for 25 s more. A watch page whose tracks still have no `pot` after 1.5 s (not an ad) gets captions turned off and on at once (`nocues { early }` → `rearmCaptions`), instead of after the 6 s nocues: on `K1KFYypm-mo` (2026-12-24) nothing had `pot` for 5 s, the 6 s toggle made the player fetch and the cues came 0.4 s later. Added after `yaq1obr6jmg` (2026-12-24): 10.2 s from navigation to the first lines with nothing in the timeline to say why (content notes ads only once lines exist).
- **A track's label can be wrong** (seen 2026-12-24 on Short `-k2pmVZUHrc`): its only track, `a.en` (English, auto-generated), holds Chinese lyrics ("說 要 珍惜 [music] 你是"). Shown as English, line 1 was Chinese and Google, told `sl=en`, gave the Chinese back on line 2. `prepareLines` now checks the script (`mislabeledScript` in `dual-lines.js`: fewer than 40 % of at least 8 letters in the scripts of the label's language, sound tags ignored; languages it does not know are not judged) and then translates every line with the source left to Google's detection, without YouTube's translation.
- **The player response is final when the URL changes** (checked 2026-12-24 on 10 real Shorts): once `location.pathname` names the new Short, `getPlayerResponse()` already belongs to it, and its `captions` never appeared later when it was missing at first (3 Shorts without captions, confirmed from their pages).
- **Our own requests echo back**: Resource Timing reports a request only after its body has downloaded, which for a large ASR track can be later than upstream's `selfUrls` remembers it; every URL fetched for the two lines is therefore remembered for the whole video (`dualUrls` in `inject.js`), or its echo would look like the player switching tracks.
- **A manual track can be mistimed by YouTube's data itself.** On `iG9CE55wbtY` (2026-12-22) the VI track runs about 21 s early through the whole video ("Xin chào" at 3.5 s, "Good morning" at 27.1 s), while EN matches the audio. Each line keeps its own track's timing; this is why both lines now come from one track (1.1).
- **Dubbed audio** (checked 2026-12-22): a video can have several audio tracks (`renderer.audioTracks`, ids like `"th.4"` for the original and `"en-US.10"` for a dub). With YouTube's automatic dubbing the caption list also holds an **ASR track of each dub** (`rAHBjQE-cJo`: 21 dubs, 21 ASR tracks), timed to that dub's speech: sentence starts differ from the original's ASR by about 0.5–2 s. The player **plays the dub of the viewer's language by itself**: on `cIh-quZu8TQ` (original Thai, `defaultAudioTrackIndex` → `th.4`) a browser in English heard the English auto-dub. So `defaultAudioTrackIndex` is not what is heard. What is playing: `player.getAudioTrack().id`, `"<itag>;<base64>"`, where the base64 is a protobuf list of key/value pairs such as `acont` = `original` / `dubbed-auto` and `lang` = `en-US` (the other fields of that object have minified names). Upstream checks the default audio track once per video (`checkTrackMismatch`, `inject.js:601`).
- **`tlang` cue counts can differ** from the source track (seen 243 vs 244, 1089 vs 1151). Upstream then drops the YouTube translation; with two independent lines it is still usable, because a translated line keeps its own timings.
- **The player fetches captions only when its captions module is on.** Upstream handles this in `nudgeCaptions` (`inject.js:818`) and `ensureCaptionsOn` / `restoreCaptionsIfWeEnabled` (`content.js:1994`, `:2022`).
- **`pot` rotates** for the same track. Track identity must ignore `pot` / `fmt` / `tlang` (`inject.js:107`, `normKey`).
- **json3**: `{ events: [{ tStartMs, dDurationMs, segs: [{ utf8, tOffsetMs }] }] }` (`inject.js:195`, `parseJson3`, which also strips ASR's `>>`).
- **`tlang`**: the source URL plus `&tlang=xx` returns a translation **aligned event by event** with the original when the event counts match (`inject.js:476-481`). Chinese targets are `zh-Hans` / `zh-Hant` (`mapTlang`, `:84`). The endpoint often answers **429** for minutes (`inject.js:729-734`); upstream's rate-limit gate is `tlangGate` in `background.js:454`. Checked on a real video (2026-12-23, `IuTDuvYr7f0`): the same URL answered 200 without `tlang` and 429 with `&tlang=vi`, the player's own `tlang` request too; the body is Google's "automated queries" page, so the refusal is per network/IP for the translation, not a wrong parameter, and nothing in the request can avoid it.
- **Comparing languages**: by base language; `iw` → `he`, `in` → `id`; Chinese must keep Hans and Hant apart (`inject.js:152`, `isSameLang`; the resolver follows the same rules).
- **The same video can be announced twice**: seen 2026-12-24 on `bDRJCBCWqc8`, two navigations 0.7 s apart. `onNav` has two callers, upstream's 500 ms URL poll and `yt-navigate-finish`; the URL changes first and the event comes after (confirmed by the diagnostic's `navigation (poll)` then `navigation (event)`, 0.2 s apart, on `BDmDnxz-y44` the same day). A second teardown of lines already drawn left the video blank until CC was toggled (nothing asked the player for the track again); `onNav` now keeps them, and since 2026-12-24 also keeps a request still running for that video (sent under 5 s ago): asking again dropped the first answer, right for that video, and the lines came about 0.1–0.6 s later. An older request's answer is drawn when `inject.js` read it from the player's own data for this video (`playerVid`) with the same languages and mode; an empty answer because the player's data was not yet this video's (`playerVid` "") asks again once (`keepRequestOnNav`, `oldAnswerUsable`, `playerNotReady` in `dual-lines.js`). Other extensions compared detect the change the same way (the page event, some with a 500 ms URL poll or a DOM observer on Shorts); none uses the Navigation API, so the poll stays.
- **SPA and URL shapes**: `?v=`, `/shorts/<id>`, `/embed/<id>` (except `videoseries`, `live_stream`), `/live/<id>` (`inject.js:42`). Shorts use `#shorts-player`.
- **Google gtx**: `translate.googleapis.com/translate_a/single?client=gtx&sl=…&tl=…&dt=t&q=…`. Unofficial and rate-limited (`background.js:776`, `gtxFetch`). Upstream sends `sl=auto`; pass the source code when it is known. Long text can go in a POST body (`q=` form-encoded): 55 lines, 8000 characters answered in 1.3 s with 55 lines back (2026-12-23); downloads use that (`GTX_GET_MAX_CHARS`). When Google blocks the network, gtx answers with a 302 to its CAPTCHA page `www.google.com/sorry/index?continue=…` (seen in Chrome's console, 2026-12-23); followed, the fetch fails on CORS and looks like no network, so `gtxFetch` does not follow redirects and counts one as a rate limit.
- **Transcript panel** (checked 2026-12-23, `IuTDuvYr7f0`, network where `tlang` answered 429): the "Show transcript" panel now loads through `POST /youtubei/v1/get_panel` (`panelId: "PAmodern_transcript_view"`, `params` = protobuf with the video id, `formData.timelineViewFormData.selectedLanguageCode` = a track's `vssId` such as `.en` or `a.en`), not `get_transcript` (which answered 400 "Precondition check failed"). It returned the whole track (221 segments) with no 429, but **only the video's own tracks**: its language list held "English" and "English (auto-generated)" while the player offered 156 translation languages; `vi`, `.vi`, extra `formData` fields and extra `params` fields all returned English. So it cannot replace `tlang`.
- **Microsoft's free translation** (checked 2026-12-23 with test sentences): the token address Edge used before, `edge.microsoft.com/translate/auth`, answers 404 (removed 2026-07-30 according to another project's notes). `POST https://edge.microsoft.com/translate/translatetext?from=en&to=vi` with a JSON array of strings and no key answers like Azure Translator v3: `[{ translations: [{ text, to }] }]`, one entry per string, in order; without `from` it detects the language (`detectedLanguage`). 300 strings / 22,000 characters took 1.0 s; 52,000 characters or 1,001 strings answered 400 "Request exceeds the maximum allowed translation size"; an unknown target (`xx`, `iw`) answers 400; 100 identical strings once answered 500 after 20 s. All 50 languages of `languages.js` were accepted after `msCode()` (zh-CN → zh-Hans, zh-TW → zh-Hant, iw → he, no → nb, sr → sr-Cyrl). It is not CORS-open to web pages; the worker reaches it through `host_permissions`. Azure documents its free tier as 2 million characters an hour, paced at 33,300 a minute.
- **ASR cues are fragmented**: group them into sentences before gtx (`content.js:4221`, `computeSentenceGroups`). `>>` at the start of an ASR event marks a new speaker (`>>>` a new topic); `parseJson3` strips it from the text and keeps it as `newSpeaker` for grouping. ASR segs carry each word's start (`tStartMs + tOffsetMs`; the first seg of an event has no `tOffsetMs`, i.e. 0); manual tracks have one seg per event and no word times. Seen on `xJpMskGaTVI` (2026-12-23): 81 of 93 ASR events had word times; cut word by word they gave 98 sentences, the longest 79 characters and 4.4 s. Subtitle guides for the limits: Netflix Timed Text Style Guide (42 characters a line for Latin scripts, 16 Chinese, 13 Japanese, 5/6 s to 7 s).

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

`npm test` runs `node --test "tests/**/*.test.js"`. There is no build step and no runtime dependency. `npm run pack` (`scripts/pack.js`) zips the committed files the extension needs into `dist/` (refuses while they have uncommitted edits); `tests/package.test.js` checks the manifest's permissions and what the zip ships. To see which source each line uses, run `localStorage.ytdsDebug = "1"` in the console of a youtube.com tab and reload: `inject.js` then logs a `[YTDS-DUAL]` line per video. To try the extension: `chrome://extensions` → Developer mode → **Load unpacked** → choose this folder.

Upstream is available as a git remote for merging fixes:

```powershell
git remote add upstream https://github.com/Gythiro/yt-dual-subs.git
git fetch upstream
```

Manifest in v1 (category A changes only, 1.8):

- `permissions: ["storage", "fontSettings"]` (`fontSettings` because the Subtitle fonts pane stays)
- `host_permissions: ["https://translate.googleapis.com/*", "https://edge.microsoft.com/translate/*"]` (Microsoft added 2026-12-23)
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
- Text files: UTF-8, LF, 2-space indent, no trailing spaces, a final newline (`.editorconfig`; `.gitattributes` keeps LF in every checkout; `tests/text-style.test.js` checks it). No formatter is run over the code: reformatting upstream's files would make merging its fixes conflict everywhere.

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
  | `docs/diagrams/resolver-rules.puml` | how `resolveDualTracks()` picks the one source track (1.1–1.3) | step 1, changed in step 5a |
  | `docs/diagrams/dual-fetch-sequence.puml` | how `inject.js` fetches the lines' source next to upstream's single track, and plans again when the audio changes | step 2, changed in steps 3, 4 and 5a |
  | `docs/diagrams/dual-render-sequence.puml` | how `content.js` draws each line on its own timing, gtx with `sl` in `background.js` | step 3, changed after step 5 |
  | `docs/diagrams/line-languages.puml` | how the popup's two pickers set the pair and the video picks it up | step 4 |
| `docs/diagrams/pack.puml` | how `npm run pack` builds the zip | step 6 |
| `docs/diagrams/reset-position.puml` | "Reset style" (menu, popup) | step 6 |
| `docs/diagrams/drag-text.puml` | select the text (default) or drag it to move the subtitles | step 6 |
| `docs/diagrams/export-srt.puml` | how the two lines become one .zip (SRT and TXT per line, one HTML with both lines) | step 6 |
| `docs/diagrams/export-line-source.puml` | where a line's text comes from: YouTube's translation or Google; the download keeps it (YouTube not asked again since 2026-12-23) | step 6 |
| `docs/diagrams/pretranslate.puml` | a Google line translated ahead in packs and kept per video | step 6 |
| `docs/diagrams/asr-sentences.puml` | an ASR source with a Google line cut into short sentences word by word, both lines on the same sentences | step 6 |
| `docs/diagrams/sentence-groups.puml` | how a Google line's cues are grouped into sentences: upstream's rules plus breaks at commas, sound tags, a new speaker and link words | step 6 |
| `docs/diagrams/ms-translate.puml` | Microsoft as the second translator: packs ahead side by side with Google, single sentences while Google is limited | step 6 |
| `docs/diagrams/export-partial-google.puml` | download of a line played from Google: the missing sentences translated, same cutting as the screen | step 6 |
| `docs/diagrams/options-pane.puml` | Settings → Options: the popup's settings inside the options page | step 6 |
| `docs/diagrams/font-mirror.puml` | Settings → Subtitle fonts: the preview follows the two lines' languages and look | step 6 |
| `docs/diagrams/menu-controls.puml` | the player menu's language pickers, swap and size −/+ | step 6 |
| `docs/diagrams/caption-size.puml` | font size like YouTube's captions, following the player's size | step 6 |
| `docs/diagrams/diagnostic-dual.puml` | "Copy diagnostic info": the two lines' state, the verdict, queues and timeline | after v1 |
| `docs/diagrams/store-images.puml` | `node scripts/store-images.js`: store and GitHub pictures from `docs/images/*.svg` into `store/` | after v1 |
- Write resolver tests before resolver code. `captionTracks` fixtures must look like YouTube's (`vssId`, `kind`, `isTranslatable`, `baseUrl`); they are hand-written, never copied from GPL/AGPL projects.
- Do not guess YouTube's behaviour. Verify a new fact (reference code or a real video) and add it to section 3 with a source.
- Before calling a feature done: `npm test`, load unpacked, try it on real YouTube, and say which cases of 1.4 were tried for real and which were not.
- Anything touching licensing (code from elsewhere, dependencies, assets) is checked against section 4 first.
- `README.md` is for users (features, marked new in this fork or kept); `docs/DEVELOPMENT.md` is for developers (commands, architecture, rules). Update them in the same change when a feature or a rule changes.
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
    S5 -- "passes" --> S5a["Step 5a · One source track<br/>both lines from the same track (1.1)<br/>re-run T01, T08, T11, T14"]
    S5a --> S6["Step 6 · Package v1<br/>zip, README, PRIVACY, license check"]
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
| 5a | Both lines from one source track (1.1, decided after step 5): resolver, `inject.js` fetches one track, tests for T01, T08, T11, T14; on dubbed videos only the ASR of the audio being played counts (T17–T19), and the plan is made again when that audio changes | `language-resolver.js`, `inject.js`, `dual-sources.js`, `tests/` | `npm test` passes; T01, T08, T11, T14 and a dubbed video pass on real YouTube |
| 6 | `npm test`; zip (`npm run pack`); README (usage, privacy); rewrite `PRIVACY.md`; check `THIRD_PARTY_NOTICES.md`; remove upstream's issue templates | `README.md`, `PRIVACY.md`, `scripts/pack.js`, `tests/package.test.js` | A zip; complete notices |
| 7 (after v1) | Remove category C and dead code (`providers.js`, `provider-icons.js`, `tts*`, `sum*`, BYO, extra locales); source tooltip on the button (uses `via`); consider removing popup/options for a single player button — **if the popup goes, the font size control and the two language pickers move to the ▾ menu**; new icons | many | As decided then |

Steps 0, 4 and 6 touch licensing, branding and the manifest: re-check section 4 after them.
