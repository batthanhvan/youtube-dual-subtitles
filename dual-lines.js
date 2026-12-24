// dual-lines.js — turns one line of inject.js's "dualcues" into what the
// overlay draws, and finds the cue to show at a given time.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md. withEnds() and activeIndex() follow computeCueEnds()
// and activeCueIdxAt() in Gythiro/yt-dual-subs @5657c8a content.js (MIT); see
// THIRD_PARTY_NOTICES.md.
//
// Pure functions (no DOM, chrome.* or network). Used by content.js
// (globalThis.YTDS_dualLines) and by the Node tests (module.exports).

(function (root) {
  "use strict";

  // Shortest time a zero-length last cue stays up (upstream's value).
  const ZERO_DUR_FLOOR_MS = 1000;

  /**
   * Start-sorted copy of a cue list, each cue with `end`. A cue without a
   * duration lasts until the next one starts.
   * @param {Array<{start:number, dur:number, text:string}>} list
   */
  function withEnds(list) {
    const out = list.map((c) => Object.assign({}, c)).sort((a, b) => a.start - b.start);
    for (let i = 0; i < out.length; i++) {
      const c = out[i];
      let end = c.start + (c.dur > 0 ? c.dur : 0);
      if (!(c.dur > 0)) {
        end = i + 1 < out.length ? out[i + 1].start : c.start + ZERO_DUR_FLOOR_MS;
        if (end <= c.start) end = c.start + ZERO_DUR_FLOOR_MS;
      }
      c.end = end;
    }
    return out;
  }

  /**
   * Index of the cue showing at time `t` (ms) in a withEnds() list, or -1.
   * Overlapping cues (ASR) are allowed: an earlier, longer cue still counts.
   */
  function activeIndex(list, t) {
    if (!list || !list.length) return -1;
    let lo = 0, hi = list.length - 1, at = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].start <= t) { at = mid; lo = mid + 1; } else hi = mid - 1;
    }
    for (let i = at; i >= 0 && at - i <= 8; i--) {
      if (t < list[i].end) return i;
    }
    return -1;
  }

  /**
   * Google's `sl` code for a YouTube track language; "" lets Google detect it.
   * A bare "zh" does not say which script, so it is left to detection.
   */
  function gtxSourceCode(code) {
    const c = String(code || "").trim();
    if (!c) return "";
    const lower = c.toLowerCase();
    if (lower === "zh-hans" || lower === "zh-cn" || lower === "zh-sg") return "zh-CN";
    if (lower === "zh-hant" || lower === "zh-tw" || lower === "zh-hk") return "zh-TW";
    const base = lower.split("-")[0];
    return base === "zh" ? "" : base;
  }

  /**
   * What one line draws, from one side of a "dualcues" message.
   *   "as-is": the track is already in the line's language;
   *   "tlang": YouTube's translation, with its own timings;
   *   "gtx":   source cues, translated by Google sentence by sentence.
   *   "gtx" with `bridge`: YouTube's translation is still coming
   *            (`tlangPending`); Microsoft / Google translate the first
   *            cues, one per cue, so YouTube's answer replaces them in place.
   * null when there is nothing to draw (no source, or its fetch failed).
   */
  function prepareLine(line, opts) {
    if (!line || !Array.isArray(line.cues) || !line.cues.length) return null;
    // A track in another script than its label: Google detects the language,
    // and every line is translated (YouTube's own translation trusts the label).
    if (opts && opts.mislabeled) {
      return { target: line.target, via: line.via, sourceLang: "", mislabeled: true,
        mode: "gtx", cues: withEnds(line.cues) };
    }
    const sourceLang = gtxSourceCode(line.track && line.track.languageCode);
    const base = { target: line.target, via: line.via, sourceLang };
    if (!line.translate) return Object.assign(base, { mode: "as-is", cues: withEnds(line.cues) });
    if (line.tlangPending) return Object.assign(base, { mode: "gtx", bridge: true, cues: withEnds(line.cues) });
    // An empty translation is a failed one (YouTube answers 200 with no body).
    if (Array.isArray(line.tcues) && line.tcues.length) {
      return Object.assign(base, { mode: "tlang", cues: withEnds(line.tcues) });
    }
    return Object.assign(base, { mode: "gtx", cues: withEnds(line.cues) });
  }

  /**
   * Both lines of one dualcues message. When one translated line has to use
   * Google (YouTube refused it), the other translated line uses Google too,
   * dropping YouTube's translation: YouTube's cues and Google's sentences are
   * cut differently, so the two lines would change at different times.
   * @param {{ primary?: object, secondary?: object }} d
   * @returns {{ primary: object|null, secondary: object|null }}
   */
  function prepareLines(d) {
    const src = d && (d.primary || d.secondary);
    if (src && Array.isArray(src.cues) && src.track && mislabeledScript(src.track.languageCode, src.cues)) {
      const opts = { mislabeled: true };
      return { primary: prepareLine(d.primary, opts), secondary: prepareLine(d.secondary, opts) };
    }
    const out = { primary: prepareLine(d && d.primary), secondary: prepareLine(d && d.secondary) };
    // A bridge waits for YouTube: it does not move the other line to Google.
    if (!["primary", "secondary"].some((w) => out[w] && out[w].mode === "gtx" && !out[w].bridge)) return out;
    for (const w of ["primary", "secondary"]) {
      if (out[w] && out[w].mode === "tlang") out[w] = prepareLine(Object.assign({}, d[w], { tcues: null }));
    }
    return out;
  }

  // ---- A track whose text is not in its label's script --------------------
  // Seen 2026-12-24 on Short -k2pmVZUHrc: YouTube's only track, "a.en"
  // (English, auto-generated), held Chinese lyrics ("說 要 珍惜 …"). Line 1
  // showed it as English and Google, told it was English, gave "要" back.

  const SCRIPTS = [
    ["latin", /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/],
    ["han", /[\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/],   // Han and kana
    ["hangul", /[\u1100-\u11FF\uAC00-\uD7AF\u3130-\u318F]/],
    ["cyrillic", /[\u0400-\u04FF]/],
    ["greek", /[\u0370-\u03FF]/],
    ["arabic", /[\u0600-\u06FF\u0750-\u077F]/],
    ["hebrew", /[\u0590-\u05FF]/],
    ["thai", /[\u0E00-\u0E7F]/],
    ["devanagari", /[\u0900-\u097F]/]
  ];
  const NON_LATIN = {
    zh: ["han"], ja: ["han"], ko: ["hangul", "han"], ru: ["cyrillic"], uk: ["cyrillic"],
    bg: ["cyrillic"], be: ["cyrillic"], mk: ["cyrillic"], sr: ["cyrillic", "latin"],
    kk: ["cyrillic"], mn: ["cyrillic"], el: ["greek"], ar: ["arabic"], fa: ["arabic"],
    ur: ["arabic"], he: ["hebrew"], iw: ["hebrew"], yi: ["hebrew"], th: ["thai"],
    hi: ["devanagari"], mr: ["devanagari"], ne: ["devanagari"]
  };
  // Latin-script languages checked; any other language is not judged.
  const LATIN = new Set(("en fr de es it pt nl sv da no nb fi is pl cs sk sl hr bs ro hu " +
    "tr az vi id ms tl fil sw ca eu gl et lv lt sq af ga cy mt eo la uz").split(" "));

  /**
   * True when most letters of the track are in a script its language does
   * not use (at least 8 letters, 60 %). Sound tags like [music] do not count.
   * @param {string} code  the track's languageCode
   * @param {{ text: string }[]} cues
   */
  function mislabeledScript(code, cues) {
    const base = String(code || "").toLowerCase().split("-")[0];
    const allowed = LATIN.has(base) ? ["latin"] : NON_LATIN[base];
    if (!allowed || !Array.isArray(cues)) return false;
    const count = {};
    let letters = 0;
    for (const c of cues) {
      const text = String((c && c.text) || "").replace(/\[[^\]]*\]/g, "");
      for (const ch of text) {
        for (const [name, re] of SCRIPTS) {
          if (re.test(ch)) { count[name] = (count[name] || 0) + 1; letters++; break; }
        }
      }
      if (letters > 2000) break;
    }
    if (letters < 8) return false;
    const inScript = allowed.reduce((n, k) => n + (count[k] || 0), 0);
    return inScript / letters < 0.4;
  }

  // ---- Google-translated lines: when to ask and what to show meanwhile ----
  // Ideas compared with other projects in step 5 (tests/manual-videos.md);
  // the code is this project's own.

  const PENDING_ELLIPSIS_MS = 400;   // upstream's delay before "…"
  const LOOKAHEAD_MS = 28000;        // upstream's ~28 s of prefetch, in video time
  const LOOKAHEAD_GROUPS = 4;        // upstream's PREFETCH_GROUPS
  const LOOKAHEAD_MAX_RATE = 4;
  const RETRY_WAIT_MS = 10000;       // a failed sentence waits this long

  /**
   * Text for a sentence still being translated. For the first 400 ms: null
   * (leave the line as it is) when playback just moved on to the next
   * sentence, "" after a jump (the old sentence would sit next to the wrong
   * line 1). Then "" (YTDS-DUAL, changed 2026-12-24: was "…", which told the
   * viewer nothing), or `status` when one is given (both services refusing).
   * @param {number} sinceMs when the sentence became current
   * @param {number} nowMs
   * @param {boolean} [next] the sentence follows the one shown before
   * @param {string} [status] shown instead of nothing, e.g. "retrying in 12 s"
   * @returns {string|null}
   */
  function pendingText(sinceMs, nowMs, next, status) {
    if (nowMs - sinceMs >= PENDING_ELLIPSIS_MS) return status || "";
    return next ? null : "";
  }

  /**
   * YTDS-DUAL: when a failed sentence is asked again: when a service opens
   * (`waitMs`, from the worker), at least 1 s and at most RETRY_WAIT_MS later.
   * @param {number} nowMs
   * @param {number} [waitMs]
   * @returns {number} the failedAt value for retryReady
   */
  function failedAtFor(nowMs, waitMs) {
    const w = Number.isFinite(waitMs) && waitMs > 0 ? Math.min(RETRY_WAIT_MS, Math.max(1000, waitMs)) : RETRY_WAIT_MS;
    return nowMs - RETRY_WAIT_MS + w;
  }

  // YTDS-DUAL: a video is announced twice, the URL poll then
  // yt-navigate-finish 0.2-0.7 s later (2026-12-24, BDmDnxz-y44): the second
  // asked again and dropped the first answer, right for that video (0.6 s lost).
  const NAV_AGAIN_MS = 5000;

  /**
   * YTDS-DUAL: a second navigation to the video whose request is still
   * running keeps that request instead of tearing down and asking again.
   * @param {string} navVid the video in the URL now
   * @param {string} currentVid the video the last navigation was for
   * @param {{ vid: string, at: number }|null} sent the last request
   * @param {number} nowMs
   * @param {string} [navBy] "event" | "poll" | "bfcache"
   * @returns {boolean}
   */
  function keepRequestOnNav(navVid, currentVid, sent, nowMs, navBy) {
    return navBy !== "bfcache" && !!navVid && navVid === currentVid && !!sent &&
      sent.vid === navVid && nowMs - sent.at < NAV_AGAIN_MS;
  }

  /**
   * YTDS-DUAL: an answer to an older request is still drawn when the player's
   * own data said it is for the video on the page and it was asked with the
   * same languages and mode (a language change asks again and must win).
   * @param {{ videoId?: string, playerVid?: string }} answer
   * @param {{ vid: string, key: string }|undefined} sent the request it answers
   * @param {string} nowKey languages and mode now
   * @param {string} vid the video on the page
   * @returns {boolean}
   */
  function oldAnswerUsable(answer, sent, nowKey, vid) {
    return !!(answer && sent && vid && answer.playerVid === vid &&
      (!answer.videoId || answer.videoId === vid) && sent.vid === vid && sent.key === nowKey);
  }

  /**
   * YTDS-DUAL: an answer with no line because the player's data was not yet
   * this video's (playerVid ""), not because it has no captions: ask again.
   * @param {{ primary?: object|null, secondary?: object|null, playerVid?: string }} answer
   * @returns {boolean}
   */
  function playerNotReady(answer) {
    return !!answer && answer.playerVid === "" && !answer.primary && !answer.secondary;
  }

  /**
   * YTDS-DUAL: how long the sentences on screen waited for their translation
   * (content.js records it; the diagnostic prints it).
   * @param {{ ready: number, waited: number[], missed: number[] }} w
   *   ready: there when the sentence came on screen; waited: ms until it
   *   came; missed: ms on screen without it
   * @returns {{ shown: number, ready: number, waited: number, p50: number, p90: number, max: number, missed: number, missedMax: number }}
   */
  function waitSummary(w) {
    const v = (w && w.waited || []).slice().sort((a, b) => a - b);
    const m = w && w.missed || [];
    const at = (p) => v.length ? v[Math.min(v.length - 1, Math.floor(p * v.length))] : 0;
    const ready = w && w.ready || 0;
    return { shown: ready + v.length + m.length, ready, waited: v.length, p50: at(0.5), p90: at(0.9),
      max: v.length ? v[v.length - 1] : 0, missed: m.length, missedMax: m.length ? Math.max(...m) : 0 };
  }

  /**
   * Groups to translate ahead of group g: those starting within 28 s of
   * video time from now, at most 4 groups; both times the playback speed
   * (1–4), so 2× still gets 28 s of real time. The cap matters because the
   * worker sends gtx one sentence per 1.2 s. Always at least the next group.
   * @param {{ start: number }[]} groups sorted by start (ms)
   * @param {number} g current group
   * @param {number} nowMs video time
   * @param {number} [rate] playback speed
   * @returns {number[]}
   */
  // YTDS-DUAL: no longer called by content.js (2026-12-24): one request per
  // sentence took the next sentences before a pack could, so Google's packs
  // were empty and Microsoft's held one sentence. Packs alone translate ahead.
  function lookaheadGroups(groups, g, nowMs, rate) {
    const r = Math.min(Math.max(Number(rate) || 1, 1), LOOKAHEAD_MAX_RATE);
    const until = nowMs + LOOKAHEAD_MS * r;
    const max = Math.round(LOOKAHEAD_GROUPS * r);
    const out = [];
    for (let k = g + 1; k < groups.length && out.length < max; k++) {
      if (out.length && groups[k].start > until) break;
      out.push(k);
    }
    return out;
  }

  /**
   * Whether a sentence may be asked for again: never failed, or failed at
   * least 10 s ago. Stops a burst of requests while offline.
   * @param {number|undefined} failedAtMs
   * @param {number} nowMs
   */
  function retryReady(failedAtMs, nowMs) {
    return failedAtMs === undefined || nowMs - failedAtMs >= RETRY_WAIT_MS;
  }

  // ---- SRT export (docs/diagrams/export-srt.puml) ----

  /**
   * A line as SRT entries. A Google-translated line gives one entry per
   * sentence, empty where the sentence has no translation.
   * @param {object|null} L a prepared line; gtx lines carry groups and trans
   * @returns {{start:number,end:number,text:string}[]}
   */
  function lineEntries(L) {
    if (!L) return [];
    if (L.mode !== "gtx") {
      return L.cues.map((c) => ({ start: c.start, end: c.end, text: String(c.text || "").trim() }));
    }
    return (L.groups || []).map((g, i) => ({ start: g.start, end: g.end,
      text: String((L.trans && L.trans.get(i)) || "").trim() }));
  }

  // YTDS-DUAL: a pack goes out as a POST (background.js gtxFetch), so its size
  // is not capped by the address length. Seen on a real video (2026-12-23):
  // 55 lines, 8000 characters in one POST, answered in 1.3 s, 55 lines back.
  const BATCH_MAX = 50;          // sentences per Google request when exporting
  const BATCH_MAX_CHARS = 5000;  // characters per request (margin under 8000)

  /**
   * Splits sentences into packs for one Google request each, one sentence
   * per line. The worker sends one request per 1.2 s, so one request per
   * sentence would take minutes for a long video.
   * @param {string[]} texts
   * @returns {number[][]} indexes into texts
   */
  function exportBatches(texts) {
    const out = [];
    let cur = [], chars = 0;
    texts.forEach((t, i) => {
      const n = oneLine(t).length + 1;
      if (cur.length && (cur.length >= BATCH_MAX || chars + n > BATCH_MAX_CHARS)) {
        out.push(cur); cur = []; chars = 0;
      }
      cur.push(i); chars += n;
    });
    if (cur.length) out.push(cur);
    return out;
  }

  /** A sentence on one line, so a pack can be split back by line. */
  function oneLine(t) { return String(t || "").replace(/\s*\n\s*/g, " ").trim(); }

  /**
   * The translations of a pack, or null when Google did not give back one
   * line per sentence (then each sentence is asked on its own).
   * @param {string} translated
   * @param {number} n sentences in the pack
   * @returns {string[]|null}
   */
  function splitBatch(translated, n) {
    const lines = String(translated || "").split("\n").map((l) => l.trim());
    return lines.length === n && lines.every(Boolean) ? lines : null;
  }

  // ---- whole line ahead, kept per video (docs/diagrams/pretranslate.puml) ----

  const PRE_MAX_PACKS = 60;      // packs per service per video; longer videos: as played

  // Pack size and pace of each service when translating ahead.
  // gtx: Google advises under 100 characters a second (CLAUDE.md section 3).
  // ms: Microsoft refuses about 50,000 characters or 1,000 texts a request
  //     (seen) and paces its free tier at 33,300 characters a minute.
  const PACK = {
    gtx: { items: BATCH_MAX, chars: BATCH_MAX_CHARS, cps: 100 },
    ms: { items: 1000, chars: 25000, cps: 550 }
  };

  // The first pack of a video is small: a big one (Microsoft: up to 1,000
  // sentences) made the sentences on screen wait for all of it, and with
  // YouTube and Google refusing, line 1 stayed empty ~20 s (seen 2026-12-24).
  const FIRST_PACK = { items: 20, chars: 1500 };   // ceilings; the time rule below decides

  // YTDS-DUAL: the first pack covers the video that plays until the NEXT pack
  // can answer: this answer + the pause after it (paceMs) + the next answer,
  // times the playback rate, then FIRST_EXTRA sentences more in case the
  // guess is short (asked 2026-12-24: "about the gap between requests, a bit more").
  // Answer times: Microsoft measured 160-270 ms a request (worker timeline,
  // 2026-12-24), doubled for larger packs; Google not measured yet (it was
  // refusing), a guess.
  const ANSWER_MS = { gtx: 1500, ms: 500 };
  const FIRST_EXTRA = 3;

  // YTDS-DUAL: while watching, translate at most this far ahead of the play
  // position (seconds of video); the rest waits for playback or a download
  // (asked 2026-12-24: fewer requests while watching, so Google limits less).
  const AHEAD_SEC = 300;

  // YTDS-DUAL: while watching, a later pack covers this much video (× rate).
  // Fixed, not growing: the subtitle extensions compared (2026-12-24) all use
  // fixed packs over a short window ahead; 60 s keeps ahead of playback with
  // one request a minute per service, and a 5-minute horizon is 5 packs.
  const PACK_SPAN_SEC = 60;

  /** Seconds of video the first pack must cover, for `chars` characters in it. */
  function firstPackSpan(chars, service, rate) {
    const answer = ANSWER_MS[service] || ANSWER_MS.gtx;
    return (2 * answer + paceMs(chars, service)) / 1000 * Math.max(1, Number(rate) || 1);
  }

  /** How long to wait after a pack of `chars` characters, in ms. */
  function paceMs(chars, service) {
    const p = PACK[service] || PACK.gtx;
    return Math.round((Math.max(0, chars) / p.cps) * 1000);
  }

  /** Sentences with text that still have no translation. */
  function untranslated(groups, trans) {
    let n = 0;
    groups.forEach((g, i) => { if (oneLine(g.text) && !trans.has(i)) n++; });
    return n;
  }
  const STORE_MAX = 30;          // videos whose translations are kept

  /**
   * The next pack to translate ahead: sentences not translated and not being
   * asked, from group `from` to the end, then from the start; same caps as a
   * download pack.
   * @param {{text:string, start?:number}[]} groups start in ms
   * @param {Map<number,string>} trans
   * @param {Set<number>} busy
   * @param {number} from
   * @param {"gtx"|"ms"} [service] its pack caps (default gtx)
   * @param {boolean} [first] the service's first pack: as many sentences as
   *   play until the next pack can answer (firstPackSpan), FIRST_PACK caps it
   * @param {number} [rate] playback rate, for the first pack's span
   * @param {boolean} [watching] a later pack while watching: the sentences of
   *   PACK_SPAN_SEC of video (× rate), under the service's caps. Left out (a
   *   download): full packs at once.
   * @param {number} [until] while watching: no sentence starting after this
   *   time (seconds), and no wrap to the start (AHEAD_SEC)
   * @returns {number[]}
   */
  function nextPack(groups, trans, busy, from, service, first, rate, watching, until) {
    const full = PACK[service] || PACK.gtx;
    const cap = first ? { items: Math.min(full.items, FIRST_PACK.items),
      chars: Math.min(full.chars, FIRST_PACK.chars) } : full;
    const out = [];
    let chars = 0;
    const n = groups.length;
    const start = Math.min(Math.max(from | 0, 0), n);
    // Sentence times known (seconds): the first pack ends FIRST_EXTRA sentences
    // after the span it must cover; it never wraps to the start of the video.
    // YTDS-DUAL: sentence times are in ms (YouTube's tStartMs); the spans,
    // the horizon and `until` are in seconds. Comparing ms with seconds cut
    // every pack after its first sentence (2026-12-24: Google sent no pack,
    // Microsoft's held one sentence).
    const sec = (i) => (Number.isFinite(groups[i].start) ? groups[i].start / 1000 : NaN);
    const t0 = first && start < n && Number.isFinite(sec(start)) ? sec(start) : null;
    const horizon = Number.isFinite(until) ? until : null;   // YTDS-DUAL: AHEAD_SEC
    const span = watching && !first ? PACK_SPAN_SEC * Math.max(1, Number(rate) || 1) : 0;   // YTDS-DUAL
    let spanFrom = null;
    let extra = 0;
    for (let k = 0; k < n && out.length < cap.items; k++) {
      const i = (start + k) % n;
      if ((t0 !== null || horizon !== null) && i < start) break;
      if (horizon !== null && sec(i) > horizon) break;
      if (span && spanFrom !== null && sec(i) - spanFrom > span) break;
      // YTDS-DUAL: refill only when less than AHEAD_SEC - one pack is left
      // translated ahead: one 60 s pack a minute, not one sentence a pack.
      if (span && horizon !== null && !out.length && sec(i) > horizon - span) break;
      const t = oneLine(groups[i].text);
      if (!t || trans.has(i) || busy.has(i)) continue;
      if (out.length && chars + t.length + 1 > cap.chars) break;
      if (t0 !== null && out.length && sec(i) - t0 > firstPackSpan(chars + t.length + 1, service, rate) &&
          ++extra > FIRST_EXTRA) break;
      out.push(i);
      if (spanFrom === null && Number.isFinite(sec(i))) spanFrom = sec(i);
      chars += t.length + 1;
    }
    return out;
  }

  // FNV-1a, 32 bits, from a given seed.
  function fnv(str, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  /**
   * Where a line's translations are kept: a hash of the languages and the
   * sentences, so the same subtitles find them again and no video id is stored.
   * @param {string} sl source language ("" = detect)
   * @param {string} tl target language
   * @param {{text:string}[]} groups
   */
  function storeKey(sl, tl, groups) {
    const s = (sl || "") + ">" + tl + "\n" + groups.map((g) => oneLine(g.text)).join("\n");
    return "ytdsTr:" + fnv(s, 0x811c9dc5) + fnv(s, 0x9747b28c);
  }

  /**
   * Where YouTube's translation of a track is kept (B): a hash of the source
   * language, the target and the source cues' text, so a video opened again
   * has line 2 at once and asks YouTube nothing it already answered.
   * @param {{ track?: { languageCode?: string }, target: string, cues: {text:string}[] }} line
   */
  function tlangKey(line) {
    const s = String((line.track && line.track.languageCode) || "") + ">" + line.target + "\n" +
      line.cues.map((c) => oneLine(c.text)).join("\n");
    return "ytdsTl:" + fnv(s, 0x811c9dc5) + fnv(s, 0x9747b28c);
  }

  /** YouTube's translated cues, compact for storage.local. */
  function packCues(cues) {
    return { n: cues.length, c: cues.map((c) => [c.start, c.dur || 0, c.text]) };
  }

  /** The cues back from packCues; null when the value is not one. */
  function unpackCues(v) {
    if (!v || !Array.isArray(v.c) || v.c.length !== v.n || !v.n) return null;
    const out = [];
    for (const x of v.c) {
      if (!Array.isArray(x) || typeof x[0] !== "number" || typeof x[2] !== "string") return null;
      out.push({ start: x[0], dur: Number(x[1]) || 0, text: x[2], lastOff: x[0] });
    }
    return out;
  }

  /**
   * The keys to drop so that at most STORE_MAX are kept, oldest first.
   * @param {Object<string,number>} index key -> when it was last saved
   * @returns {string[]}
   */
  function storeOverflow(index, max) {
    const keys = Object.keys(index || {}).sort((a, b) => index[a] - index[b]);
    return keys.slice(0, Math.max(0, keys.length - (max || STORE_MAX)));
  }

  // ---- sentence groups: extra breaks (docs/diagrams/sentence-groups.puml) --
  // Cue-level only: a cue is never split. Added to upstream's rules
  // (punctuation, pause, caps) in content.js computeSentenceGroups().

  // A clause ends: comma or semicolon at the end of the cue.
  const CLAUSE_END_RE = /[,;，；]["'”’)）\]]?\s*$/;
  // A sound or music tag ("[Music]", "[Applause]", "♪ …").
  const TAG_RE = /^\s*(\[[^\]]*\]|♪)/;
  // English words that often open a new clause. A break goes before them only
  // once the group already holds two cues, so short sentences stay whole.
  const LINK_WORDS = new Set(["and", "but", "so", "or", "because", "then", "also",
    "however", "although", "though", "if", "when", "while", "until", "unless",
    "since", "which", "where", "actually", "basically", "anyway", "now", "well",
    "okay", "ok", "plus", "otherwise", "instead", "meanwhile"]);
  const LINK_MIN_CUES = 2;

  function firstWord(text) {
    const m = String(text || "").trim().toLowerCase().match(/^[\p{L}']+/u);
    return m ? m[0] : "";
  }

  /**
   * Start a new group at this cue? `inGroup` = cues already in the group.
   * @param {{ text: string, newSpeaker?: boolean }} cue
   * @param {number} inGroup
   */
  function breakBefore(cue, inGroup) {
    if (!cue || inGroup < 1) return false;
    if (cue.newSpeaker) return true;                     // ">>": another speaker
    if (TAG_RE.test(cue.text || "")) return true;
    return inGroup >= LINK_MIN_CUES && LINK_WORDS.has(firstWord(cue.text));
  }

  /**
   * End the group after this cue?
   * @param {{ text: string }} cue
   */
  function breakAfter(cue) {
    const t = (cue && cue.text) || "";
    return CLAUSE_END_RE.test(t) || TAG_RE.test(t);
  }

  const api = { prepareLine, prepareLines, mislabeledScript, activeIndex, withEnds, gtxSourceCode,
    pendingText, lookaheadGroups, retryReady, lineEntries, failedAtFor, waitSummary,
    keepRequestOnNav, oldAnswerUsable, playerNotReady, NAV_AGAIN_MS,
    exportBatches, oneLine, splitBatch,
    nextPack, storeKey, storeOverflow, tlangKey, packCues, unpackCues, PRE_MAX_PACKS, STORE_MAX,
    PACK, FIRST_PACK, paceMs, firstPackSpan, AHEAD_SEC, PACK_SPAN_SEC, untranslated, breakBefore, breakAfter };
  root.YTDS_dualLines = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
