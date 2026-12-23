// asr-sentences.js — cuts an auto-generated (ASR) track into short sentences
// word by word, from the start time YouTube gives each word (json3 tOffsetMs).
// Flow: docs/diagrams/asr-sentences.puml.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md.
//
// Pure functions (no DOM, chrome.* or network). Used by content.js
// (globalThis.YTDS_asrSentences) and by the Node tests (module.exports).

(function (root) {
  "use strict";

  // Length of one subtitle: two lines of the common subtitle guides (Netflix:
  // 42 characters a line for Latin scripts, 16 for Chinese and Korean, 13 for
  // Japanese; at most 7 s on screen, at least 5/6 s).
  const LIMITS = {
    latin: { maxChars: 84, minChars: 20 },
    cjk: { maxChars: 32, minChars: 8 },
    ja: { maxChars: 26, minChars: 6 }
  };
  const MAX_MS = 7000;
  const MIN_MS = 833;
  const PAUSE_MS = 700;        // silence that ends a sentence
  const HOLD_MS = 1000;        // a sentence stays this long after its last word…
  const MS_PER_CHAR = 70;      // …which is assumed spoken at about this pace
  const WORD_MIN_MS = 200;

  const END_RE = /[.!?…。！？]["'”’)）」』\]]?$/;
  const COMMA_RE = /[,;，；、]["'”’)）」』\]]?$/;
  const TAG_RE = /^(\[[^\]]*\]|♪)/;
  const SPEAKER_RE = /(^|\s)>{2,}\s*/g;
  const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;
  const KANA_RE = /[\u3040-\u30ff]/;
  // English words that often open a clause; a long sentence is cut before them.
  const LINK_WORDS = new Set(["and", "but", "so", "or", "because", "then", "also",
    "however", "although", "though", "if", "when", "while", "until", "unless",
    "since", "which", "where", "actually", "basically", "anyway", "now", "well",
    "okay", "ok", "plus", "otherwise", "instead", "meanwhile"]);
  // Words a sentence should not end on (they belong to what follows).
  const NO_END_WORDS = new Set(["a", "an", "the", "to", "of", "my", "your", "our",
    "their", "his", "her", "its", "this", "that", "these", "those", "into", "with"]);

  /** Script family of a track's text: "ja", "cjk" or "latin". */
  function scriptOf(text) {
    const s = String(text || "");
    const cjk = (s.match(CJK_RE) || []).length;
    const letters = (s.match(/\p{L}/gu) || []).length || 1;
    if (cjk / letters < 0.3) return "latin";
    return KANA_RE.test(s) ? "ja" : "cjk";
  }

  /**
   * The words of a cue list, in time order: { t, text, newSpeaker, until }.
   * A cue without word times (cue.words) counts as one word at its start.
   * `until` = the end of the cue the word came from.
   */
  function wordsOf(cues) {
    const out = [];
    for (const c of cues || []) {
      const until = c.start + (c.dur > 0 ? c.dur : 0);
      const list = Array.isArray(c.words) && c.words.length ? c.words : [[c.start, c.text]];
      let speaker = !!c.newSpeaker;
      for (const [t, raw] of list) {
        let text = String(raw || "");
        if (/^\s*>{2,}/.test(text)) speaker = true;
        text = text.replace(SPEAKER_RE, " ").trim();
        if (!text) continue;
        out.push({ t, text, newSpeaker: speaker, until });
        speaker = false;
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }

  function firstWord(text) {
    const m = String(text || "").toLowerCase().match(/^[\p{L}']+/u);
    return m ? m[0] : "";
  }

  /**
   * Short sentences from an ASR cue list: { start, dur, text } each, start-sorted.
   * Cut at a sentence end, a pause, a new speaker or a sound tag; a comma ends
   * a sentence once it is long enough; past the length or time limit the cut
   * goes back to the best place (end of sentence, comma, before a link word,
   * longest pause).
   * @param {{ start: number, dur?: number, text: string, words?: [number, string][], newSpeaker?: boolean }[]} cues
   */
  function segmentWords(cues) {
    const words = wordsOf(cues);
    if (!words.length) return [];
    const script = scriptOf(words.map((w) => w.text).join(""));
    const lim = LIMITS[script];
    const sep = script === "latin" ? " " : "";
    const join = (ws) => ws.map((w) => w.text).join(sep);
    const len = (ws) => join(ws).length;

    // When each word ends: its own pace, never past the next word or its cue.
    words.forEach((w, i) => {
      const next = words[i + 1];
      let end = w.t + Math.max(WORD_MIN_MS, w.text.length * MS_PER_CHAR);
      if (w.until > w.t) end = Math.min(end, w.until);
      if (next) end = Math.min(end, next.t);
      w.end = Math.max(end, w.t);
      w.pauseAfter = next ? Math.max(0, next.t - w.end) : Infinity;
    });

    const groups = [];
    let cur = [];
    const close = (n) => { if (n > 0) groups.push(cur.slice(0, n)); cur = cur.slice(n); };

    // Where to cut a run that is too long: after word k, keeping at least
    // minChars on the left. Higher score wins; the later place on a tie.
    const bestCut = () => {
      let best = cur.length - 1, bestScore = -1;
      for (let k = 0; k < cur.length - 1; k++) {
        if (len(cur.slice(0, k + 1)) < lim.minChars) continue;
        const w = cur[k];
        let score = Math.min(w.pauseAfter, 3000) / 3000;                // 0…1
        if (END_RE.test(w.text)) score += 4;
        else if (COMMA_RE.test(w.text)) score += 3;
        else if (LINK_WORDS.has(firstWord(cur[k + 1].text))) score += 2;
        const last = firstWord(w.text);
        if (LINK_WORDS.has(last) || NO_END_WORDS.has(last)) score -= 2;
        if (score >= bestScore) { bestScore = score; best = k; }
      }
      return best + 1;
    };

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const prev = cur[cur.length - 1];
      if (prev && (w.newSpeaker || TAG_RE.test(w.text) || TAG_RE.test(prev.text) ||
          prev.pauseAfter > PAUSE_MS)) close(cur.length);
      cur.push(w);
      while (cur.length > 1 && (len(cur) > lim.maxChars || w.end - cur[0].t > MAX_MS)) {
        close(bestCut());
      }
      if (END_RE.test(w.text) || (COMMA_RE.test(w.text) && len(cur) >= lim.minChars)) {
        close(cur.length);
      }
    }
    close(cur.length);

    return groups.map((g, i) => {
      const start = g[0].t;
      const last = g[g.length - 1];
      const next = groups[i + 1];
      let end = Math.max(last.end + HOLD_MS, start + MIN_MS);
      if (next) end = Math.min(end, next[0].t);
      return { start, dur: Math.max(1, end - start), text: join(g).replace(/\s+/g, " ").trim(),
        lastOff: last.t };
    });
  }

  /**
   * Manual tracks: a cue longer than two subtitle lines is split at sentence
   * ends, then commas, then the space nearest the middle. There are no word
   * times, so each part gets the cue's time in proportion to its characters.
   * Shorter cues stay as the author timed them.
   * @param {{ start: number, dur?: number, text: string }[]} cues
   */
  function splitLongCues(cues) {
    const list = cues || [];
    const script = scriptOf(list.map((c) => c.text).join(""));
    const lim = LIMITS[script];
    const split = (text) => {
      if (text.length <= lim.maxChars) return [text];
      // Korean and Latin text use spaces; Chinese and Japanese do not.
      const sep = /\s/.test(text) ? " " : "";
      // With spaces, a mark counts only before a space: "3.5", "1,000", "U.S."
      // and "youtube.com" stay whole.
      const gap = sep ? "\\s+" : "\\s*";
      const res = [
        new RegExp(`(?<=[.!?…。！？]["'”’)）」』\\]]*)(?![.!?…。！？"'”’)）」』\\]])${gap}`),
        new RegExp(`(?<=[,;，；、])${gap}`)
      ];
      for (const re of res) {
        const bits = text.split(re).filter(Boolean);
        if (bits.length < 2) continue;
        const parts = [];
        let cur = "";
        for (const b of bits) {
          const next = cur ? cur + sep + b : b;
          if (cur && next.length > lim.maxChars) { parts.push(cur); cur = b; } else cur = next;
        }
        parts.push(cur);
        if (parts.length > 1) return parts.flatMap(split);
      }
      // No punctuation: the space nearest the middle (CJK: the middle).
      let at = Math.floor(text.length / 2);
      if (sep) {
        const l = text.lastIndexOf(" ", at), r = text.indexOf(" ", at);
        at = l < 0 ? r : r < 0 ? l : (at - l <= r - at ? l : r);
        if (at <= 0) return [text];
      }
      return [text.slice(0, at).trim(), text.slice(at).trim()].filter(Boolean).flatMap(split);
    };
    const out = [];
    for (const c of list) {
      const parts = split(String(c.text || "").replace(/\s+/g, " ").trim());
      if (parts.length < 2) { out.push(c); continue; }
      const dur = c.dur > 0 ? c.dur : 0;
      const total = parts.reduce((n, p) => n + p.length, 0) || 1;
      let t = c.start, done = 0;
      parts.forEach((p, i) => {
        done += p.length;
        const end = i === parts.length - 1 ? c.start + dur : c.start + Math.round(dur * done / total);
        out.push(Object.assign({}, c, { start: t, dur: Math.max(1, end - t), text: p, lastOff: t, words: undefined }));
        t = end;
      });
    }
    return out;
  }

  /**
   * Manual tracks: the author's cues of one sentence joined into one block,
   * shown by both lines (the Google line translates whole sentences). A block
   * ends after a sentence end, or a comma once it has minChars; before a gap
   * over PAUSE_MS, a new speaker ("- " or >>) or a sound tag; and stays within
   * two subtitle lines and MAX_MS, cut at a comma inside it when it can.
   * Times stay the author's: a block runs from its first cue's start to its
   * last cue's end.
   * @param {{ start: number, end?: number, dur?: number, text: string }[]} cues
   */
  function joinManualCues(cues) {
    const list = cues || [];
    if (!list.length) return [];
    const lim = LIMITS[scriptOf(list.map((c) => c.text).join(""))];
    const endOf = (c) => (typeof c.end === "number" ? c.end : c.start + (c.dur > 0 ? c.dur : 0));
    // Chinese and Japanese join without a space; other scripts with one.
    const NO_SPACE = /[\u3040-\u30ff\u3400-\u9fff。！？，、]/;
    const join = (arr) => arr.reduce((t, c) => {
      const s = String(c.text || "").trim();
      if (!t) return s;
      return NO_SPACE.test(t.slice(-1)) && NO_SPACE.test(s[0] || "") ? t + s : t + " " + s;
    }, "");
    const over = (arr) => join(arr).length > lim.maxChars || endOf(arr[arr.length - 1]) - arr[0].start > MAX_MS;
    const out = [];
    const emit = (arr) => {
      const a = arr[0], z = arr[arr.length - 1];
      out.push(Object.assign({}, a, { start: a.start, dur: Math.max(1, endOf(z) - a.start), end: undefined,
        text: join(arr), lastOff: typeof z.lastOff === "number" ? z.lastOff : z.start, words: undefined }));
    };
    let cur = [];
    for (const c of list) {
      if (cur.length) {
        const prev = cur[cur.length - 1];
        if (c.start - endOf(prev) > PAUSE_MS || c.newSpeaker || /^\s*[-–—]\s/.test(c.text) ||
            TAG_RE.test(c.text) || TAG_RE.test(prev.text)) {
          emit(cur); cur = [];
        }
      }
      // Over the limit with c: close at the last comma inside, else before c.
      while (cur.length && over(cur.concat([c]))) {
        let k = -1;
        for (let j = cur.length - 1; j >= 0; j--) if (COMMA_RE.test(cur[j].text.trim())) { k = j; break; }
        if (k < 0) k = cur.length - 1;
        emit(cur.slice(0, k + 1));
        cur = cur.slice(k + 1);
      }
      cur.push(c);
      const t = String(c.text || "").trim();
      if (END_RE.test(t) || (COMMA_RE.test(t) && join(cur).length >= lim.minChars)) { emit(cur); cur = []; }
    }
    if (cur.length) emit(cur);
    return out;
  }

  /** One sentence group per cue, the shape content.js uses for Google lines. */
  function oneGroupPerCue(cues) {
    return {
      groups: cues.map((c, i) => ({ startIdx: i, endIdx: i, text: c.text, start: c.start, end: c.end })),
      cueToGroup: cues.map((_c, i) => i)
    };
  }

  const api = { segmentWords, splitLongCues, joinManualCues, oneGroupPerCue, scriptOf, wordsOf, LIMITS, MAX_MS };
  root.YTDS_asrSentences = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
