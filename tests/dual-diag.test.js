"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { dualVerdict, dualDiagLines, queueText } = require("../dual-diag.js");

const line = (o) => Object.assign({ mode: "as-is", target: "en", cues: 412, cueNow: "After AI arrived…", shown: "After AI arrived…" }, o);
const healthy = () => ({
  on: true, vid: "BDmDnxz-y44", dualVid: "BDmDnxz-y44", got: 2, loop: true, t: 29.4, ad: false,
  overlay: "visible", playing: "vi",
  source: { vss: ".en", lang: "en", kind: "manual", cues: 910 },
  lines: {
    primary: line(),
    secondary: line({ mode: "gtx", target: "vi", groups: 412, translated: 380, stored: 380, inflight: 1, failed: 0,
      loading: false, cueNow: "After AI arrived…", shown: "Sau khi có AI…" })
  },
  download: null, err: null, now: 31250,
  trace: [[1200, "navigation: BDmDnxz-y44"], [3400, "dualcues #1 1: .en as-is cues=910"]]
});

test("dualVerdict: nothing wrong on a healthy page", () => {
  assert.equal(dualVerdict(healthy()), "");
  // the home page or a search: no video, nothing to show, no problem
  assert.equal(dualVerdict(Object.assign(healthy(), { vid: "", got: 0, dualVid: "" })), "");
});

test("dualVerdict names the first thing that keeps the lines off the screen", () => {
  const cases = [
    [(s) => { s.on = false; }, /turned off/],
    [(s) => { s.got = 0; }, /no subtitle data arrived/],
    [(s) => { s.dualVid = "other"; }, /belong to other/],
    [(s) => { s.dualVid = ""; }, /cleared after they arrived/],
    [(s) => { s.loop = false; }, /loop is stopped/],
    [(s) => { s.overlay = "detached"; }, /box is detached/],
    [(s) => { s.ad = true; }, /ad is playing/],
    [(s) => { s.lines.primary.shown = ""; }, /line 1 has a sentence now but shows nothing/],
    [(s) => { s.lines.secondary.shown = null; s.lines.secondary.loading = true; }, /line 2 .*reading stored/],
    [(s) => { s.err = { where: "dualcues", msg: "x", ago: 3 }; }, /error in dualcues 3s ago/]
  ];
  for (const [change, re] of cases) {
    const s = healthy();
    change(s);
    assert.match(dualVerdict(s), re);
  }
  // A sentence gap (no cue now) is not a problem.
  const gap = healthy();
  gap.lines.primary.cueNow = "none";
  gap.lines.primary.shown = "";
  assert.equal(dualVerdict(gap), "");
});

test("dualDiagLines: verdict first, then state, source, lines, download, error, timeline", () => {
  const out = dualDiagLines(healthy(), "");
  assert.equal(out[0], "dual: ok");
  assert.match(out[1], /^dual-state: on, video BDmDnxz-y44, 2 dualcues, loop running, box visible, at 29.4s$/);
  assert.equal(out[2], "dual-source: .en (manual, en, 910 cues), audio vi");
  assert.match(out[3], /^dual-line1: as-is en, 412 cues, now "After AI arrived…", showing "After AI arrived…"$/);
  assert.match(out[4], /^dual-line2: gtx vi, 412 cues, 412 sentences: 380 translated \(380 from storage\), 1 asking, 0 failed/);
  assert.equal(out[5], "download: none this visit");
  assert.equal(out[6], "last-error: none");
  assert.equal(out[7], "timeline (seconds since the page loaded, now 31.3):");
  assert.equal(out[8], "  1.2 navigation: BDmDnxz-y44");
  const two = dualDiagLines(Object.assign(healthy(), { got: 0 }), " #2");
  assert.match(two[0], /^dual #2: PROBLEM: no subtitle data arrived/);
  assert.match(dualDiagLines(null, "")[0], /no answer/);
});

test("queueText: per service, with what belongs to a download and the gate", () => {
  const qs = { ok: true, gtx: { urgent: 1, normal: 240, download: 238, backoffMs: 60000, gateLeftMs: 24100 },
    ms: { urgent: 0, normal: 0, download: 0, backoffMs: 0, gateLeftMs: 0 } };
  assert.equal(queueText(qs), "queue: google 1 urgent + 240 ahead (238 for a download), gate 25s left · microsoft 0 urgent + 0 ahead");
  assert.equal(queueText(null), "queue: unavailable");
});

test("buildPrint: same files, same print; any change, another", () => {
  const { buildPrint } = require("../dual-diag.js");
  const a = buildPrint(["one", "two"]);
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(buildPrint(["one", "two"]), a);
  assert.notEqual(buildPrint(["one", "tw0"]), a);
  assert.notEqual(buildPrint(["onet", "wo"]), a);   // file borders count
});

test("videoLink: id and second only", () => {
  const { videoLink } = require("../dual-diag.js");
  assert.equal(videoLink("watch BDmDnxz-y44", 10.7), "https://www.youtube.com/watch?v=BDmDnxz-y44&t=10s");
  assert.equal(videoLink("watch BDmDnxz-y44", 0), "https://www.youtube.com/watch?v=BDmDnxz-y44");
  assert.equal(videoLink("shorts -k2pmVZUHrc", 5), "https://www.youtube.com/shorts/-k2pmVZUHrc");
  assert.equal(videoLink("youtube /feed/subscriptions", 3), "");
});

test("errLogLines: none, or one line per kept error", () => {
  const { errLogLines } = require("../dual-diag.js");
  assert.deepEqual(errLogLines([]), ["extension-errors: none"]);
  const out = errLogLines([{ at: "2026-12-24T07:00:00.000Z", page: "options.html", kind: "error",
    text: "TypeError: x is null\n    at a (options.js:1:2)\n    at b\n    at c", where: "options.js:1200:5" }]);
  assert.equal(out[0], "extension-errors: 1 (popup, Settings, worker; newest last)");
  assert.equal(out[1], "  2026-12-24T07:00:00.000Z options.html error: TypeError: x is null |     at a (options.js:1:2) |     at b @ options.js:1200:5");
});

test("BUILD_FILES all exist", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  for (const f of require("../dual-diag.js").BUILD_FILES) assert.ok(fs.existsSync(path.join(__dirname, "..", f)), f);
});

test("workerLines: clock time per event, or why it is empty", () => {
  const { workerLines } = require("../dual-diag.js");
  assert.deepEqual(workerLines([]), ["worker timeline (clock time, UTC):", "  (empty: the worker restarted or sent nothing yet)"]);
  const at = Date.UTC(2026, 11, 24, 6, 30, 5, 400);
  assert.deepEqual(workerLines([[at, "gtx failed 410ms: 429 (limited)"]]),
    ["worker timeline (clock time, UTC):", "  06:30:05.4 gtx failed 410ms: 429 (limited)"]);
});

test("dualDiagLines: the timeline says when the page loaded", () => {
  const { dualDiagLines } = require("../dual-diag.js");
  const wall = Date.UTC(2026, 11, 24, 6, 30, 45, 800);
  const out = dualDiagLines({ on: true, vid: "x", got: 1, loop: true, overlay: "visible", now: 26900, wall, trace: [], lines: {} }, "");
  assert.ok(out.some((l) => l === "timeline (seconds since the page loaded at 06:30:18.9 UTC, now 26.9):"), out.join("\n"));
});

test("blockLines: each refusal episode, still open or answered again; microsoft off", () => {
  const { blockLines } = require("../dual-diag.js");
  const at = Date.UTC(2026, 11, 24, 6, 57, 40, 800);
  const L = blockLines({ ok: true, msOn: false, blocks: [
    { id: "gtx", from: at, ms: 16400, refusals: 2 },
    { id: "ms", from: at, ms: 42000, refusals: 5, open: true }] });
  assert.equal(L[0], "blocked (since the worker started; microsoft off):");
  assert.equal(L[1], "  06:57:40.8 google refused 2x, answered again after 16 s");
  assert.equal(L[2], "  06:57:40.8 microsoft refused 5x, still refusing after 42 s");
  assert.deepEqual(blockLines({ ok: true, blocks: [] }), ["blocked (since the worker started): none"]);
});

test("dual lines print how long the sentences on screen waited", () => {
  const { dualDiagLines } = require("../dual-diag.js");
  const st = { on: true, vid: "x", dualVid: "x", got: 1, lines: {
    primary: { mode: "as-is", target: "en", cues: 3 },
    secondary: { mode: "gtx", target: "vi", cues: 3, groups: 3, translated: 2, inflight: 0, failed: 0,
      waits: { shown: 10, ready: 7, waited: 2, p50: 400, p90: 3100, max: 3100, missed: 1, missedMax: 5000 } } } };
  const text = dualDiagLines(st).join("\n");
  assert.match(text, /waits2: 10 on screen, 7 ready at once, 2 waited \(median 0\.4s, 90% 3\.1s, max 3\.1s\), 1 never translated while shown \(longest 5\.0s\)/);
});

test("requestLines: requests sent by service, result, kind, minute, and before a block", () => {
  const { requestLines } = require("../dual-diag.js");
  const at = Date.UTC(2026, 11, 24, 6, 57, 40, 0);
  const reqs = [
    [at - 120000, "gtx", "pack", 50, 2000, "ok", 900, ""],
    [at - 30000, "gtx", "screen", 1, 40, "ok", 300, ""],
    [at - 20000, "gtx", "ahead", 1, 35, "ok", 300, ""],
    [at, "gtx", "screen", 1, 40, "refused", 400, "429"],
    [at + 1000, "ms", "screen", 1, 40, "ok", 200, ""]
  ];
  const L = requestLines({ ok: true, reqs, hits: 1234, now: at + 2000, blocks: [{ id: "gtx", from: at }] });
  assert.equal(L[0], "requests sent (since the browser started, last 5 kept; no text):");
  assert.equal(L[1], "  google: 4 (ok 3, refused 1), 53 sentences, 2,115 chars; ahead 1, pack 1, screen 2");
  assert.equal(L[2], "    busiest minute: 3 requests at 06:57");
  assert.equal(L[3], "  microsoft: 1 (ok 1), 1 sentences, 40 chars; screen 1");
  assert.match(L.join("\n"), /answered from the cache \(no request\): 1,234/);
  assert.match(L.join("\n"), /06:57 3\/1$/m);
  assert.match(L.join("\n"), /before the 06:57:40\.0 google block: 10 min 3 requests, 2,075 chars; 1 min 2 requests, 75 chars/);
  assert.deepEqual(requestLines({ ok: false }), []);
  assert.doesNotMatch(L.join("\n"), /connection resets/);
  const R = requestLines({ ok: true, reqs, hits: 0, now: at + 2000, msResets: 3 });
  assert.match(R.join("\n"), /microsoft connection resets asked again at once: 3/);
});

test("earlierLines: the last videos in full, without the pages printed above", () => {
  const { earlierLines } = require("../dual-diag.js");
  const at = Date.UTC(2026, 11, 24, 8, 20, 50, 0);
  const st = (vid, line) => ({ on: true, vid, got: 1, loop: true, overlay: "visible", lines: {}, source: null,
    now: 30000, wall: at - 40000, trace: [[3100, line]] });
  const snaps = [
    { key: "ULbBsjtjKTs@1", at: at - 40000, st: st("ULbBsjtjKTs", "dualcues #1 1: .en as-is cues=null fetch=empty") },
    { key: "ua3-3vIgI_4@2", at: at - 1000, st: st("ua3-3vIgI_4", "config #1 sent") }
  ];
  const L = earlierLines(snaps, ["ua3-3vIgI_4@2"], at).join("\n");
  assert.match(L, /^earlier videos \(last 5 of every tab, kept until Chrome closes\): 1$/m);
  assert.match(L, /^earlier #1: video ULbBsjtjKTs, saved 40 s ago$/m);
  assert.match(L, /^timeline \(earlier #1\) \(seconds since the page loaded at 08:19:40\.0 UTC, now 30\.0\):$/m);
  assert.match(L, /^ {2}3\.1 dualcues #1 1: \.en as-is cues=null fetch=empty$/m);
  assert.doesNotMatch(L, /ua3-3vIgI_4/);
  assert.deepEqual(earlierLines(null, [], at), ["earlier videos (last 5 of every tab, kept until Chrome closes): none"]);
});
