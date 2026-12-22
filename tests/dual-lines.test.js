"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { prepareLine, activeIndex, withEnds, gtxSourceCode } = require("../dual-lines.js");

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
