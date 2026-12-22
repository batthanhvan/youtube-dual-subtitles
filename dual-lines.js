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
   * null when there is nothing to draw (no source, or its fetch failed).
   */
  function prepareLine(line) {
    if (!line || !Array.isArray(line.cues) || !line.cues.length) return null;
    const sourceLang = gtxSourceCode(line.track && line.track.languageCode);
    const base = { target: line.target, via: line.via, sourceLang };
    if (!line.translate) return Object.assign(base, { mode: "as-is", cues: withEnds(line.cues) });
    // An empty translation is a failed one (YouTube answers 200 with no body).
    if (Array.isArray(line.tcues) && line.tcues.length) {
      return Object.assign(base, { mode: "tlang", cues: withEnds(line.tcues) });
    }
    return Object.assign(base, { mode: "gtx", cues: withEnds(line.cues) });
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
   * line 1). Then "…". Most answers arrive within 400 ms, so the line does
   * not flash "…".
   * @param {number} sinceMs when the sentence became current
   * @param {number} nowMs
   * @param {boolean} [next] the sentence follows the one shown before
   * @returns {string|null}
   */
  function pendingText(sinceMs, nowMs, next) {
    if (nowMs - sinceMs >= PENDING_ELLIPSIS_MS) return "…";
    return next ? null : "";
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

  /**
   * Pairs line 1 and line 2 for one SRT file. The line with fewer entries
   * sets the timing; each entry of the other joins the entry its middle falls
   * in (or the nearest one), so no text is lost or written twice.
   * @param {{start:number,end:number,text:string}[]} one line 1
   * @param {{start:number,end:number,text:string}[]} two line 2
   * @returns {{start:number,end:number,text:string,trans:string}[]} text = line 1, trans = line 2
   */
  function pairForSrt(one, two) {
    const oneIsBase = two.length === 0 || (one.length > 0 && one.length <= two.length);
    const base = oneIsBase ? one : two;
    const rest = oneIsBase ? two : one;
    const joined = base.map(() => []);
    for (const e of rest) {
      if (!e.text) continue;
      const mid = (e.start + e.end) / 2;
      let best = -1, bestGap = Infinity;
      for (let i = 0; i < base.length; i++) {
        const b = base[i];
        const gap = mid < b.start ? b.start - mid : mid >= b.end ? mid - b.end : 0;
        if (gap < bestGap) { bestGap = gap; best = i; }
        if (gap === 0) break;
      }
      if (best >= 0) joined[best].push(e.text);
    }
    return base.map((b, i) => {
      const other = joined[i].join(" ");
      return { start: b.start, end: b.end,
        text: oneIsBase ? b.text : other, trans: oneIsBase ? other : b.text };
    });
  }

  const BATCH_MAX = 20;          // sentences per Google request when exporting
  const BATCH_MAX_CHARS = 1500;  // keeps the GET address short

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

  const api = { prepareLine, activeIndex, withEnds, gtxSourceCode,
    pendingText, lookaheadGroups, retryReady, lineEntries, pairForSrt,
    exportBatches, oneLine, splitBatch };
  root.YTDS_dualLines = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
