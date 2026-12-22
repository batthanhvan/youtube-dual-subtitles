# Manual tests on real YouTube (roadmap step 5)

Run on 2026-12-22 at commit `d8e22f9`, default pair (line 1 = `en`, line 2 = `vi`), engine `auto`.

**How it was run.** Not with Load unpacked. The extension's scripts were evaluated in a real youtube.com tab (signed out, desktop layout), in Claude Code's built-in browser:

- `language-resolver.js`, `dual-sources.js` and `inject.js` as they are;
- `dual-lines.js`, `line-languages.js` and `content.js` inside a stub `chrome` object, plus `content.css`.

The stub reads settings from an in-page object and answers `translate` messages by calling Google's `gtx` endpoint directly. So **`background.js` did not run**: its `sl` parameter, cache, rate-limit gate and `tlangGate` are untested here.

All videos were opened one after another by SPA navigation in one tab, except the Short.

"Tracks" lists the video's `captionTracks` as `vssId` (`.xx` manual, `a.xx` ASR), cut to the first twelve. A case passes when each line's source matches section 1.1–1.3 of `CLAUDE.md`, and the overlay shows the cue of that line's own track at the current time.

## Acceptance table (`CLAUDE.md` 1.4)

Recorded under the earlier rule (each line chose its own track). Under the one-source rule decided after this run (`CLAUDE.md` 1.1, step 5a), line 2 of T01, T08, T11 and T14 becomes a translation of line 1's track; those four must be run again.

Step 5a, checked on real YouTube the same way (2026-12-22):

| Case | Video | Result |
|---|---|---|
| T01 | `1SwFbLWMKV8` (`.en`, `.vi`, `a.vi`) | pass: line 1 `.en` as is, line 2 `.en` → vi (Google, the tlang gate was closed after a 429 on the video before); lines match sentence by sentence |
| T18 | `cIh-quZu8TQ` (original Thai, English auto-dub; `a.en-US`, `a.th`) | pass: the player played the English dub by itself, so `a.en-US` as is, → vi; after switching the audio to Thai the plan changed by itself within ~3 s to `a.th` → en and `a.th` → vi |
| T19 shape | `IuTDuvYr7f0` (`.en`, `a.en`, 5 audio tracks) | pass: the manual `.en` is still used |

T08, T11, T14 and T17 were not run again.

| ID | Video | Tracks | Line 1 (en) | Line 2 (vi) | Result |
|---|---|---|---|---|---|
| T01 | `1SwFbLWMKV8` | `.en`, `.vi`, `a.vi` | `.en` as is | `.vi` as is (manual beats `a.vi`) | pass |
| T02 | `byjBNKyQXJ0` | `.en` | `.en` as is | `.en` → vi, tlang (930 vs 882 cues) | pass |
| T03 | `wKEI9n_Xs5Q` | `.vi` | `.vi` → en, tlang (286 vs 280 cues) | `.vi` as is | pass |
| T04 | `6_dXN8Ww1iM` | `a.ja` | `a.ja` → en, tlang (best source) | `a.ja` → vi, tlang (best source) | pass |
| T05 | `e2WXcsihbkE` | `.zh-Hans` | `.zh-Hans` → en, tlang | `.zh-Hans` → vi, tlang | pass |
| T06 | `mFriErgd3sQ` | `.en`, `a.ja` | `.en` as is | `.en` → vi, tlang | pass |
| T07 | `sk9Waxzs-7M` | `.my`, `.zh`, `.hi`, `.id`, `.ja`, `a.ja`, `.ko`, `.ms`, `.ne`, `.es`, `.th`, `.vi` (no en) | `.vi` → en, tlang | `.vi` as is | pass |
| T08 | `LEkm1U9Dsl4` | `.zh`, `.zh-Hant`, `.en`, `a.ja`, `.ko`, `.vi` | `.en` as is | `.vi` as is | **fail once, then pass**; see finding 1 |
| T09 | `xJpMskGaTVI` | `a.en` | `a.en` as is | `a.en` → vi, tlang | pass |
| T10 | `IuTDuvYr7f0` | `.en`, `a.en` | `.en` as is (manual beats ASR) | `.en` → vi, tlang | pass |
| T11 | `FWI9GEwJNzc` | `.en-GB`, `.vi`, and others (no `.en`) | `.en-GB` as is | `.vi` as is | pass. A video with exactly `en-US` + `vi-VN` was not found; this one checks a regional code |
| T12 | `d8DMqvfvuTo` | (none) | hidden | hidden | pass: no text over the video, playback unaffected |
| T13 | `hEqLGCteRcc` | `.ar`, `.zh-Hans`, `.en`, `.fr`, `.de`, … (no vi) | `.en` as is | `.en` → vi, tlang | pass |
| T14 | `thOIS7mfd-8` | `a.en-US`, `.fr`, `a.fr`, `.vi` | `a.en-US` as is | `.vi` as is | pass. The `.vi` track ("Vietnamese - Duo") is the uploader's French + Vietnamese text; shown as is |
| T15 | `jQQ6_L_76f8` | `.ja`, `a.es` | `.ja` → en, tlang | `.ja` → vi, tlang | pass, mirrored shape (spoken es by ASR, the only manual track ja). JA ASR + ES manual was not found |
| T16 | `IxcAKhB3_HI` | `.ja`, `a.ja` | `.ja` → en, tlang (manual beats ASR) | `.ja` → vi, tlang | pass |

Also seen earlier, step 3 and step 4:

- `UF8uR6Z6KLc` (`.en`, `.ja`): T06 shape. With line 2 = ja, the `.ja` track was shown as is; with the pair ja + vi, line 2 was `.ja` → vi.
- `iG9CE55wbtY` (65 tracks): T08 shape. Its VI track runs about 21 s early by YouTube's own data (`CLAUDE.md` section 3).

## Player cases

| Case | Video | Result | Notes |
|---|---|---|---|
| Seek | `IuTDuvYr7f0` | pass | Six jumps, forward and back; each line showed its own cue at the new time |
| Playback speed | `IuTDuvYr7f0` | pass | At 2×, 172 samples over 30 s: 5 differed from the expected cue, all within 400 ms of a cue boundary (the 120 ms draw loop). Also tried 0.5× and 1.5× |
| SPA navigation | all of T03–T16 | pass | Each next video loaded its own plan; no leftover lines from the previous video |
| Shorts | `coEAcsuz368` (`/shorts/`, `.en`, `a.en`) | pass | "Can I sit here? — Sure." over "Tôi có thể ngồi đây được không…" |
| Pre-roll ad | `1SwFbLWMKV8` | pass | Both lines blank during the ad; both appeared as soon as it was skipped |
| tlang 429 | `hVfBTUF4cHM` | pass (simulated) | Every `tlang` request answered 429 by a fetch wrapper. Line 2 switched to Google translation per sentence (7 gtx calls) and showed Vietnamese |
| Offline: Google translation | `hVfBTUF4cHM` | pass (simulated) | gtx failing: line 1 kept working, line 2 showed "…". Back online: line 2 translated again within about 1 s. About 15 failed requests in 6 s, one per new sentence, no tight loop |
| Offline: timedtext | `hEqLGCteRcc` | pass (simulated) | Every timedtext request failing on a new video: nothing shown, video kept playing. Back online: both lines came back in about 15 s without a reload |
| Fullscreen | — | not tried | The built-in browser does not enter fullscreen |
| Live, embed | — | not tried | |
| Real 429 / real offline | — | not tried | Only simulated, as above |
| Load unpacked in Chrome, `background.js` | — | not tried | See "How it was run" |

## Findings

1. **A failed fetch of the two lines' tracks is not retried while upstream's own track loaded** (T08, first visit).
   - What happened: upstream's `cues` arrived at once. About 12 s later `dualcues` came with `status: -1` for both lines: an empty body or a network error after `fetchJson3Retry`'s three tries. The video then showed nothing.
   - Why nothing recovered:
     - `inject.js` leaves `lastDualKey` unset after a failure, so that "the next produce" can try again.
     - But upstream's recovery only produces again when upstream's own track fails, and here it had not failed.
     - The "Offline: timedtext" case did recover, because there both fetches failed.
   - Not reproduced: a second visit, and a T07 → T08 navigation that repeated the first order, both worked.
   - Goes back to step 2: retry `produceDual` later on its own when a line's source fetch fails.
2. Changes made after this report, after looking at how other subtitle extensions time and translate their lines. Only general ideas were used; the code is this project's own.
   - "…" appears only after 400 ms (upstream's delay). Line 2 keeps its sentence meanwhile only when playback moves on to the next one; after a seek it is empty, so the old sentence never sits next to the new line 1. Measured on `hVfBTUF4cHM` after a seek: the old sentence was gone in about 100 ms, the new one appeared at about 200 ms, and there was no "…".
   - Prefetch covers 28 s and at most 4 sentences, both × playback speed (1–4). Before, it was 4 sentences at any speed. The cap stays because `background.js` sends gtx one sentence per 1.2 s; on `hVfBTUF4cHM`, whose sentences are about 2 s long, 28 s alone meant 10–27 requests per jump.
   - A failed sentence waits 10 s before it is asked again, also while it is still on screen. Measured on `hVfBTUF4cHM` with gtx failing: 9 requests in 8 s of playback, against about 15 in 6 s before; each new sentence is still asked once. A sentence held on a paused frame was asked again once, 10 s after it failed, and then showed.
   - A seek or play redraws at once (`seeking` and `play` events), instead of waiting for the next tick. Measured on `IuTDuvYr7f0`: line 1 showed the new cue 1–2 ms after the seek in 19 of 20 seeks (14 ms once), paused or playing; before, it waited 0–120 ms.
   - Kept as is: the 120 ms draw loop. `timeupdate` and `onVideoProgress` both fire about every 265 ms (measured), so polling every 120 ms is faster.
3. Upstream's subtitle data can contain raw ASS override tags (`{\pos(1193.5,223.4)}` on `hVfBTUF4cHM`, line 1). They are shown as text. This is upstream behaviour and was not changed.
