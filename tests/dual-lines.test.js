"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { prepareLine, activeIndex, withEnds, gtxSourceCode,
  pendingText, lookaheadGroups, retryReady, lineEntries,
  exportBatches, oneLine, splitBatch, nextPack, storeKey, storeOverflow, paceMs, untranslated,
  breakBefore, breakAfter } = require("../dual-lines.js");
const DL = require("../dual-lines.js");

const cue = (start, dur, text) => ({ start, dur, text, lastOff: start });
const track = (languageCode, kind) => ({ languageCode, kind: kind || "manual", vssId: "." + languageCode });

test("prepareLine: a native line is drawn as is", () => {
  const L = prepareLine({ target: "en", translate: false, via: "native", track: track("en"),
    cues: [cue(2000, 1000, "b"), cue(0, 1000, "a")] });
  assert.equal(L.mode, "as-is");
  assert.deepEqual(L.cues.map((c) => c.text), ["a", "b"]);   // sorted by start
});

test("prepareLine: a translated line uses YouTube's translation with its own timings", () => {
  const L = prepareLine({ target: "vi", translate: true, via: "other-target", track: track("en"),
    cues: [cue(0, 1000, "hi"), cue(1000, 1000, "there")],
    tcues: [cue(0, 2000, "xin chào")] });
  assert.equal(L.mode, "tlang");
  assert.deepEqual(L.cues.map((c) => [c.text, c.end]), [["xin chào", 2000]]);
});

test("prepareLine: no or empty translation falls back to Google on the source", () => {
  const base = { target: "vi", translate: true, via: "best-source", track: track("ja"),
    cues: [cue(0, 1000, "こんにちは")] };
  for (const tcues of [null, []]) {
    const L = prepareLine(Object.assign({}, base, { tcues }));
    assert.equal(L.mode, "gtx");
    assert.equal(L.sourceLang, "ja");
    assert.equal(L.cues[0].text, "こんにちは");
  }
});

test("prepareLine: nothing to draw without source cues", () => {
  assert.equal(prepareLine(null), null);
  assert.equal(prepareLine({ target: "en", translate: false, cues: null, status: 429 }), null);
  assert.equal(prepareLine({ target: "en", translate: false, cues: [] }), null);
});

test("prepareLines: while YouTube's translation comes, the line is a bridge, one cue at a time", () => {
  const { prepareLines } = require("../dual-lines.js");
  const cues = [cue(0, 2000, "Hello there."), cue(2000, 1500, "How are you?")];
  const d = {
    primary: { target: "en", translate: false, via: "native", track: track("en"), cues },
    secondary: { target: "vi", translate: true, via: "native", track: track("en"), cues, tlangPending: true }
  };
  const out = prepareLines(d);
  assert.equal(out.primary.mode, "as-is");                  // not moved to Google
  assert.equal(out.secondary.mode, "gtx");
  assert.equal(out.secondary.bridge, true);
  assert.deepEqual(out.secondary.cues.map((c) => c.end), [2000, 3500]);   // YouTube's timing
});

test("tlangKey / packCues: YouTube's translation kept per track and target", () => {
  const { tlangKey, packCues, unpackCues } = require("../dual-lines.js");
  const cues = [cue(0, 2000, "Xin chào."), cue(2000, 1500, "Bạn khỏe không?")];
  const a = tlangKey({ track: track("vi"), target: "en", cues });
  assert.match(a, /^ytdsTl:[0-9a-f]{16}$/);
  assert.equal(tlangKey({ track: track("vi"), target: "en", cues }), a);
  assert.notEqual(tlangKey({ track: track("vi"), target: "ja", cues }), a);
  assert.notEqual(tlangKey({ track: track("vi"), target: "en", cues: cues.slice(1) }), a);
  const t = [cue(0, 2000, "Hello."), cue(2000, 1500, "How are you?")];
  assert.deepEqual(unpackCues(packCues(t)).map((c) => [c.start, c.dur, c.text]),
    [[0, 2000, "Hello."], [2000, 1500, "How are you?"]]);
  assert.equal(unpackCues(null), null);
  assert.equal(unpackCues({ n: 2, c: [[0, 1, "a"]] }), null);
  assert.equal(unpackCues({ n: 0, c: [] }), null);
});

test("withEnds: a cue without duration lasts until the next one", () => {
  const l = withEnds([cue(0, 0, "a"), cue(1500, 0, "b")]);
  assert.deepEqual(l.map((c) => c.end), [1500, 2500]);
});

test("activeIndex: finds the cue at a time, -1 in gaps", () => {
  const l = withEnds([cue(0, 1000, "a"), cue(2000, 1000, "b")]);
  assert.equal(activeIndex(l, 500), 0);
  assert.equal(activeIndex(l, 1500), -1);
  assert.equal(activeIndex(l, 2999), 1);
  assert.equal(activeIndex(l, 3000), -1);
  assert.equal(activeIndex([], 0), -1);
});

test("activeIndex: an earlier, longer cue still shows over a short one", () => {
  const l = withEnds([cue(0, 5000, "long"), cue(1000, 500, "short")]);
  assert.equal(activeIndex(l, 3000), 0);
});

test("activeIndex: two lines with different timings are looked up apart", () => {
  const en = withEnds([cue(0, 1000, "one"), cue(1000, 1000, "two")]);
  const vi = withEnds([cue(0, 1800, "một hai")]);
  assert.deepEqual([en[activeIndex(en, 1200)].text, vi[activeIndex(vi, 1200)].text], ["two", "một hai"]);
});

test("gtxSourceCode: YouTube codes to Google's", () => {
  assert.equal(gtxSourceCode("en-US"), "en");
  assert.equal(gtxSourceCode("ja"), "ja");
  assert.equal(gtxSourceCode("zh-Hans"), "zh-CN");
  assert.equal(gtxSourceCode("zh-Hant"), "zh-TW");
  assert.equal(gtxSourceCode("zh"), "");
  assert.equal(gtxSourceCode(""), "");
});

test("pendingText: the next sentence keeps the line for 400 ms, then nothing (no ellipsis)", () => {
  assert.equal(pendingText(1000, 1000, true), null);
  assert.equal(pendingText(1000, 1399, true), null);
  assert.equal(pendingText(1000, 1400, true), "");
  assert.equal(pendingText(1000, 1400, true, "retrying in 5 s"), "retrying in 5 s");
  assert.equal(pendingText(1000, 1200, true, "retrying in 5 s"), null);
});

test("pendingText: after a jump the line is empty for 400 ms, then an ellipsis", () => {
  assert.equal(pendingText(1000, 1200, false), "");
  assert.equal(pendingText(1000, 1400, false), "");
});

test("lookaheadGroups: 28 s of video ahead at normal speed", () => {
  const groups = [0, 7000, 14000, 21000, 28000, 35000, 42000].map((start) => ({ start }));
  assert.deepEqual(lookaheadGroups(groups, 0, 1000, 1), [1, 2, 3, 4]);
});

test("lookaheadGroups: the window grows with playback speed, capped at 4x", () => {
  const groups = Array.from({ length: 30 }, (_, i) => ({ start: i * 7000 }));
  assert.equal(lookaheadGroups(groups, 0, 0, 2).length, 8);     // 56 s
  assert.equal(lookaheadGroups(groups, 0, 0, 0.5).length, 4);   // never below 1x
  assert.equal(lookaheadGroups(groups, 0, 0, 10).length, 16);   // 4x cap: 112 s
});

test("lookaheadGroups: short sentences stop at 4 groups times the speed", () => {
  const groups = Array.from({ length: 60 }, (_, i) => ({ start: i * 2000 }));
  assert.equal(lookaheadGroups(groups, 0, 0, 1).length, 4);
  assert.equal(lookaheadGroups(groups, 0, 0, 2).length, 8);
});

test("lookaheadGroups: long sentences stop at 28 s times the speed", () => {
  const groups = Array.from({ length: 20 }, (_, i) => ({ start: i * 15000 }));
  assert.deepEqual(lookaheadGroups(groups, 0, 0, 1), [1]);      // 15 s; 30 s is past 28 s
  assert.deepEqual(lookaheadGroups(groups, 0, 0, 2), [1, 2, 3]);
});

test("lookaheadGroups: always the next group, nothing past the end", () => {
  const groups = [{ start: 0 }, { start: 90000 }, { start: 200000 }];
  assert.deepEqual(lookaheadGroups(groups, 0, 0, 1), [1]);
  assert.deepEqual(lookaheadGroups(groups, 2, 200000, 1), []);
});

test("retryReady: a failed sentence waits 10 s", () => {
  assert.equal(retryReady(undefined, 0), true);
  assert.equal(retryReady(5000, 14999), false);
  assert.equal(retryReady(5000, 15000), true);
});

// ---- SRT export ----

const e = (start, end, text) => ({ start, end, text });

test("lineEntries: as-is cues, and one entry per Google-translated sentence", () => {
  assert.deepEqual(lineEntries({ mode: "as-is", cues: [{ start: 0, end: 900, text: " Hi " }] }),
    [e(0, 900, "Hi")]);
  const gtx = { mode: "gtx", groups: [{ start: 0, end: 2000, text: "a b" }, { start: 2000, end: 3000, text: "c" }],
    trans: new Map([[0, "Xin chào"]]) };
  assert.deepEqual(lineEntries(gtx), [e(0, 2000, "Xin chào"), e(2000, 3000, "")]);
  assert.deepEqual(lineEntries(null), []);
});

test("exportBatches: at most 50 sentences and 5000 characters per request", () => {
  const packs = exportBatches(Array.from({ length: 110 }, (_, i) => "s" + i));
  assert.deepEqual(packs.map((p) => p.length), [50, 50, 10]);
  assert.deepEqual(packs[2], [100, 101, 102, 103, 104, 105, 106, 107, 108, 109]);
  const long = exportBatches(["x".repeat(4000), "y".repeat(1500), "z"]);
  assert.deepEqual(long, [[0], [1, 2]]);
  assert.deepEqual(exportBatches([]), []);
});

test("oneLine / splitBatch: one line per sentence, or null to ask one by one", () => {
  assert.equal(oneLine(" a\n b "), "a b");
  assert.deepEqual(splitBatch("Một\nHai", 2), ["Một", "Hai"]);
  assert.equal(splitBatch("Một Hai", 2), null);
  assert.equal(splitBatch("Một\n\nHai", 2), null);
  assert.equal(splitBatch(null, 1), null);
});

test("nextPack: untranslated sentences from where it plays, then from the start", () => {
  const groups = Array.from({ length: 8 }, (_, i) => ({ text: "s" + i }));
  groups[3].text = "";
  const trans = new Map([[5, "x"]]);
  assert.deepEqual(nextPack(groups, trans, new Set([6]), 4), [4, 7, 0, 1, 2]);
  assert.deepEqual(nextPack(groups, new Map(), new Set(), 99), [0, 1, 2, 4, 5, 6, 7]);
  const many = Array.from({ length: 120 }, (_, i) => ({ text: "s" + i }));
  assert.equal(nextPack(many, new Map(), new Set(), 0).length, 50);
  const long = [{ text: "x".repeat(4000) }, { text: "y".repeat(1500) }];
  assert.deepEqual(nextPack(long, new Map(), new Set(), 0), [0]);
  assert.deepEqual(nextPack([], new Map(), new Set(), 0), []);
});

test("storeKey: same languages and sentences give the same key, no video id", () => {
  const g = [{ text: "Hello\nworld" }, { text: "Bye" }];
  const k = storeKey("en", "vi", g);
  assert.match(k, /^ytdsTr:[0-9a-f]{16}$/);
  assert.equal(k, storeKey("en", "vi", [{ text: "Hello world" }, { text: "Bye" }]));
  assert.notEqual(k, storeKey("en", "ja", g));
  assert.notEqual(k, storeKey("", "vi", g));
  assert.notEqual(k, storeKey("en", "vi", [{ text: "Hello world" }]));
});

test("storeOverflow: drops the oldest beyond the cap", () => {
  assert.deepEqual(storeOverflow({ a: 3, b: 1, c: 2 }, 2), ["b"]);
  assert.deepEqual(storeOverflow({ a: 1 }, 2), []);
  assert.deepEqual(storeOverflow(null, 2), []);
});

test("nextPack per service: Microsoft takes far bigger packs", () => {
  const many = Array.from({ length: 1200 }, (_, i) => ({ text: "s" + i }));
  assert.equal(nextPack(many, new Map(), new Set(), 0, "ms").length, 1000);
  const long = Array.from({ length: 40 }, () => ({ text: "x".repeat(999) }));
  assert.equal(nextPack(long, new Map(), new Set(), 0, "ms").length, 25);
  assert.equal(nextPack(long, new Map(), new Set(), 0, "gtx").length, 5);
});

test("paceMs / untranslated", () => {
  assert.equal(paceMs(2300, "gtx"), 23000);
  assert.equal(paceMs(5500, "ms"), 10000);
  assert.equal(paceMs(-5, "ms"), 0);
  const g = [{ text: "a" }, { text: "" }, { text: "b" }, { text: "c" }];
  assert.equal(untranslated(g, new Map([[0, "x"]])), 2);
});

test("breakAfter: comma, semicolon or a sound tag ends the group", () => {
  assert.equal(breakAfter({ text: "From the mega city of Tokyo," }), true);
  assert.equal(breakAfter({ text: "first; then" }), false);
  assert.equal(breakAfter({ text: "we went there;" }), true);
  assert.equal(breakAfter({ text: "东京，" }), true);
  assert.equal(breakAfter({ text: "[Music]" }), true);
  assert.equal(breakAfter({ text: "we arrived late" }), false);
});

test("breakBefore: speaker, tag, or a link word once two cues are in", () => {
  assert.equal(breakBefore({ text: "hello", newSpeaker: true }, 1), true);
  assert.equal(breakBefore({ text: "♪ la la" }, 1), true);
  assert.equal(breakBefore({ text: "and headed to the hotel" }, 1), false);
  assert.equal(breakBefore({ text: "and headed to the hotel" }, 2), true);
  assert.equal(breakBefore({ text: "So, we left" }, 3), true);
  assert.equal(breakBefore({ text: "android phones" }, 3), false);
  assert.equal(breakBefore({ text: "anything", newSpeaker: true }, 0), false);
});

test("prepareLines: one line on Google puts the other translated line on Google", () => {
  const { prepareLines } = require("../dual-lines.js");
  const cues = [{ start: 0, dur: 1000, text: "こんにちは" }];
  const tcues = [{ start: 0, dur: 1000, text: "Hello" }];
  const line = (target, t) => ({ target, translate: true, via: "best-source", track: track("ja"), cues, tcues: t });
  // EN from YouTube, VI refused by YouTube → both on Google.
  let p = prepareLines({ primary: line("en", tcues), secondary: line("vi", null) });
  assert.equal(p.primary.mode, "gtx");
  assert.equal(p.secondary.mode, "gtx");
  assert.equal(p.primary.cues[0].text, "こんにちは");
  // Both from YouTube: unchanged.
  p = prepareLines({ primary: line("en", tcues), secondary: line("vi", tcues) });
  assert.equal(p.primary.mode, "tlang");
  assert.equal(p.secondary.mode, "tlang");
  // A line shown as is stays as is.
  const asIs = { target: "en", translate: false, via: "native", track: track("en"), cues };
  p = prepareLines({ primary: asIs, secondary: line("vi", null) });
  assert.equal(p.primary.mode, "as-is");
  assert.equal(p.secondary.mode, "gtx");
  assert.deepEqual(prepareLines({}), { primary: null, secondary: null });
});

test("nextPack: the first pack is small, so the sentences on screen come quickly", () => {
  const many = Array.from({ length: 1200 }, (_, i) => ({ text: "câu " + i }));
  assert.deepEqual(nextPack(many, new Map(), new Set(), 7, "ms", true),
    Array.from({ length: 20 }, (_, k) => 7 + k));                  // from where it plays
  assert.equal(nextPack(many, new Map(), new Set(), 0, "gtx", true).length, 20);
  const long = Array.from({ length: 40 }, () => ({ text: "x".repeat(400) }));
  assert.equal(nextPack(long, new Map(), new Set(), 0, "ms", true).length, 3);   // 1,500 characters
  assert.equal(nextPack(many, new Map(), new Set(), 0, "ms", false).length, 1000);
});

test("a track in another script than its label is translated by every line, source detected", () => {
  // Seen on Short -k2pmVZUHrc: "a.en" holding Chinese lyrics.
  const track = { languageCode: "en", kind: "asr", vssId: "a.en" };
  const cues = [
    { start: 640, dur: 6520, text: "說 要 珍惜 [music] 你是" },
    { start: 8840, dur: 3160, text: "唯一 愛" },
    { start: 12000, dur: 2950, text: "永遠 的 生活" }
  ];
  assert.equal(DL.mislabeledScript("en", cues), true);
  const d = {
    primary: { target: "en", translate: false, via: "native", track, cues },
    secondary: { target: "vi", translate: true, via: "native", track, cues, tcues: [{ start: 640, dur: 100, text: "要" }] }
  };
  const out = DL.prepareLines(d);
  for (const w of ["primary", "secondary"]) {
    assert.equal(out[w].mode, "gtx");
    assert.equal(out[w].sourceLang, "");
    assert.equal(out[w].mislabeled, true);
  }
  assert.equal(out.primary.target, "en");
});

test("mislabeledScript leaves real tracks alone", () => {
  const en = [{ text: "Okay, thank you very much." }, { text: "[music] Let's go" }];
  const zh = [{ text: "說要珍惜你是唯一愛" }];
  const ja = [{ text: "ありがとうございます、また明日" }];
  const ru = [{ text: "Спасибо большое, до завтра" }];
  assert.equal(DL.mislabeledScript("en", en), false);
  assert.equal(DL.mislabeledScript("zh-Hans", zh), false);
  assert.equal(DL.mislabeledScript("ja", ja), false);
  assert.equal(DL.mislabeledScript("ru", ru), false);
  assert.equal(DL.mislabeledScript("en", [{ text: "♪ 愛 ♪" }]), false);       // too few letters
  assert.equal(DL.mislabeledScript("en", [{ text: "Sushi 寿司 means vinegared rice, iPhone 手机" }]), false);
  assert.equal(DL.mislabeledScript("ja", [{ text: "This is clearly English text here" }]), true);
  assert.equal(DL.mislabeledScript("xx", zh), false);                           // unknown language: not judged
});

test("nextPack: a first pack with sentence times covers until the next pack can answer, and 3 more", () => {
  const { firstPackSpan } = require("../dual-lines.js");
  // one 40-character sentence every 3 s
  const g = Array.from({ length: 100 }, (_, i) => ({ text: "x".repeat(40), start: (10 + i * 3) * 1000 }));
  // Microsoft: 1 s of answers + 41 chars / 550 per second ≈ 1.07 s: sentence 0 covers it
  // (the next one starts 3 s later, past the span), then 3 extra
  assert.ok(Math.abs(firstPackSpan(41, "ms", 1) - 1.075) < 0.01);
  assert.deepEqual(nextPack(g, new Map(), new Set(), 0, "ms", true, 1), [0, 1, 2, 3]);
  // Google is slower to answer and paces by 100 chars/s: a longer span, more sentences
  const gtx = nextPack(g, new Map(), new Set(), 0, "gtx", true, 1);
  assert.ok(gtx.length > 4, gtx.join());
  // a faster rate covers more video: at 4x, 4.3 s reaches the second sentence
  assert.ok(nextPack(g, new Map(), new Set(), 0, "ms", true, 4).length > 4);
  // from where it plays, never wrapping to the start
  assert.deepEqual(nextPack(g, new Map(), new Set(), 98, "ms", true, 1), [98, 99]);
  // later packs keep the full caps
  assert.equal(nextPack(g, new Map(), new Set(), 0, "ms", false, 1).length, 100);
});

test("nextPack while watching: a later pack covers 60 s of video (× rate); a download takes full packs", () => {
  const { PACK_SPAN_SEC } = require("../dual-lines.js");
  assert.equal(PACK_SPAN_SEC, 60);
  const g = Array.from({ length: 3000 }, (_, i) => ({ text: "x".repeat(20), start: (i * 2) * 1000 }));   // 2 s apart
  const none = new Map(), busy = new Set();
  assert.equal(nextPack(g, none, busy, 0, "ms", false, 1, true).length, 31);    // 0..60 s
  assert.equal(nextPack(g, none, busy, 0, "ms", false, 2, true).length, 61);    // 2x: 120 s
  const short = Array.from({ length: 3000 }, (_, i) => ({ text: "x", start: (i * 0.5) * 1000 }));
  assert.equal(nextPack(short, none, busy, 0, "gtx", false, 1, true).length, 50);   // Google's cap first
  assert.equal(nextPack(g, none, busy, 0, "ms", false, 1).length, 1000);           // download
});

test("nextPack while watching: nothing past the horizon, no wrap; a download has none", () => {
  const { AHEAD_SEC } = require("../dual-lines.js");
  assert.equal(AHEAD_SEC, 300);
  const g = Array.from({ length: 1000 }, (_, i) => ({ text: "x".repeat(20), start: (i * 2) * 1000 }));   // 2 s apart
  const none = new Map(), busy = new Set();
  // at 100 s (sentence 50), horizon 400 s: sentences 50..200
  const p = nextPack(g, none, busy, 50, "ms", false, 1, false, 100 + AHEAD_SEC);
  assert.equal(p[0], 50);
  assert.equal(p[p.length - 1], 200);
  // near the end it does not wrap to the start
  assert.deepEqual(nextPack(g, none, busy, 998, "ms", false, 1, true, 1996 + AHEAD_SEC), [998, 999]);
  // a download: the whole track
  assert.equal(nextPack(g, none, busy, 50, "ms", false, 1).length, 1000);
});

test("nextPack while watching: refills only when under 4 minutes are left ahead", () => {
  const { AHEAD_SEC } = require("../dual-lines.js");
  const g = Array.from({ length: 1000 }, (_, i) => ({ text: "x".repeat(20), start: (i * 2) * 1000 }));
  // translated up to 300 s (sentences 0..150); playing at 10 s: 290 s ahead → wait
  const done = new Map(Array.from({ length: 151 }, (_, i) => [i, "t"]));
  assert.deepEqual(nextPack(g, done, new Set(), 5, "ms", false, 1, true, 10 + AHEAD_SEC), []);
  // at 61 s the next untranslated sentence (302 s) is 241 s ahead: still waits
  assert.deepEqual(nextPack(g, done, new Set(), 30, "ms", false, 1, true, 61 + AHEAD_SEC), []);
  // at 63 s it is 239 s ahead (< 240): one 60 s pack, 302..362 s
  const p = nextPack(g, done, new Set(), 31, "ms", false, 1, true, 63 + AHEAD_SEC);
  assert.equal(p[0], 151);
  assert.equal(g[p[p.length - 1]].start, 362000);
});

test("failedAtFor: a failed sentence is asked again when a service opens, within 1-10 s", () => {
  const { failedAtFor } = require("../dual-lines.js");
  const at = 50000;
  assert.equal(retryReady(failedAtFor(at), at + 9999), false);
  assert.equal(retryReady(failedAtFor(at), at + 10000), true);
  assert.equal(retryReady(failedAtFor(at, 3000), at + 2999), false);
  assert.equal(retryReady(failedAtFor(at, 3000), at + 3000), true);
  assert.equal(retryReady(failedAtFor(at, 200), at + 1000), true);
  assert.equal(retryReady(failedAtFor(at, 60000), at + 10000), true);
});

test("waitSummary: ready, waited (median, 90%, max) and missed", () => {
  const { waitSummary } = require("../dual-lines.js");
  const w = waitSummary({ ready: 5, waited: [300, 100, 2000, 500], missed: [4000, 7000] });
  assert.deepEqual(w, { shown: 11, ready: 5, waited: 4, p50: 500, p90: 2000, max: 2000, missed: 2, missedMax: 7000 });
  assert.equal(waitSummary(null).shown, 0);
});

test("keepRequestOnNav: the URL poll then yt-navigate-finish for one video keeps the running request", () => {
  const { keepRequestOnNav } = require("../dual-lines.js");
  const sent = { vid: "BDmDnxz-y44", at: 61400 };
  assert.equal(keepRequestOnNav("BDmDnxz-y44", "BDmDnxz-y44", sent, 61600, "event"), true);
  assert.equal(keepRequestOnNav("BDmDnxz-y44", "BDmDnxz-y44", sent, 61600, "bfcache"), false);   // starts over
  assert.equal(keepRequestOnNav("other", "BDmDnxz-y44", sent, 61600, "event"), false);           // a new video
  assert.equal(keepRequestOnNav("BDmDnxz-y44", "BDmDnxz-y44", { vid: "G0TE_a69VaQ", at: 58400 }, 61600, "event"), false);
  assert.equal(keepRequestOnNav("BDmDnxz-y44", "BDmDnxz-y44", sent, 61400 + 5000, "event"), false);   // too late
  assert.equal(keepRequestOnNav("", "", null, 0, "poll"), false);
});

test("oldAnswerUsable: an older answer is drawn only for this video (player's data) and the same languages", () => {
  const { oldAnswerUsable } = require("../dual-lines.js");
  const sent = { vid: "v1", key: "en|vi|auto" };
  assert.equal(oldAnswerUsable({ videoId: "v1", playerVid: "v1" }, sent, "en|vi|auto", "v1"), true);
  assert.equal(oldAnswerUsable({ videoId: "v1", playerVid: "v0" }, sent, "en|vi|auto", "v1"), false);   // player still the last video
  assert.equal(oldAnswerUsable({ videoId: "v1", playerVid: "" }, sent, "en|vi|auto", "v1"), false);     // player not ready
  assert.equal(oldAnswerUsable({ videoId: "v1" }, sent, "en|vi|auto", "v1"), false);                    // no player id (old inject)
  assert.equal(oldAnswerUsable({ videoId: "v1", playerVid: "v1" }, sent, "en|ja|auto", "v1"), false);   // languages changed
  assert.equal(oldAnswerUsable({ videoId: "v1", playerVid: "v1" }, { vid: "v0", key: "en|vi|auto" }, "en|vi|auto", "v1"), false);
  assert.equal(oldAnswerUsable({ videoId: "v1", playerVid: "v1" }, undefined, "en|vi|auto", "v1"), false);
});

test("playerNotReady: no line because the player's data was not this video's", () => {
  const { playerNotReady } = require("../dual-lines.js");
  assert.equal(playerNotReady({ primary: null, secondary: null, playerVid: "" }), true);
  assert.equal(playerNotReady({ primary: null, secondary: null, playerVid: "v1" }), false);   // really no captions
  assert.equal(playerNotReady({ primary: null, secondary: null }), false);                    // older inject
  assert.equal(playerNotReady({ primary: { cues: [] }, secondary: null, playerVid: "" }), false);
});

test("nextPack with real times (ms) while watching: packs hold many sentences", () => {
  // the shape of a real line: tStartMs, a sentence every 2.2 s, video at 0 s
  const g = Array.from({ length: 600 }, (_, i) => ({ text: "x".repeat(45), start: 160 + i * 2200 }));
  const first = nextPack(g, new Map(), new Set(), 0, "ms", true, 1, true, 0 + 300);
  assert.ok(first.length >= 4, "first pack: " + first.length);     // was 1 (ms compared with seconds)
  const busy = new Set(first);
  const gtx = nextPack(g, new Map(), busy, 0, "gtx", true, 1, true, 300);
  assert.ok(gtx.length >= 4, "Google first pack: " + gtx.length);  // was 0
  const later = nextPack(g, new Map(), new Set([...first, ...gtx]), 0, "ms", false, 1, true, 300);
  assert.ok(later.length >= 25, "60 s pack: " + later.length);     // 60 s / 2.2 s ≈ 27
});
