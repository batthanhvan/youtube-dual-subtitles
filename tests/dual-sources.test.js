"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { trackUrl, swapTrack, fetchJobs, tlangCode, sameTrack } = require("../dual-sources.js");
const { resolveDualTracks } = require("../language-resolver.js");
const { track, asr, VIDEO_ID } = require("./fixtures/caption-tracks.js");

// A player request: the track's parameters plus the client's (names as seen
// on youtube.com, 2026-12-22; values made up).
function playerRequest(baseUrl) {
  const u = new URL(baseUrl);
  const extra = {
    potc: "1",
    pot: "FIXTUREPOTTOKEN",
    fmt: "json3",
    xorb: "2",
    xobt: "3",
    xovt: "3",
    cbr: "Chrome",
    cbrver: "156.0.0.0",
    c: "WEB",
    cver: "2.20261220.00.00",
    cplayer: "UNIPLAYER",
    cos: "Windows",
    cosver: "10.0",
    cplatform: "DESKTOP"
  };
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  return u.toString();
}

const params = (url) => Object.fromEntries(new URL(url).searchParams);

test("trackUrl keeps the track's own signed parameters", () => {
  const ja = track("ja");
  const captured = playerRequest(asr("en").baseUrl);
  const p = params(trackUrl(ja.baseUrl, captured));
  const own = params(ja.baseUrl);
  for (const k of Object.keys(own)) assert.equal(p[k], own[k], k);
  assert.equal(p.v, VIDEO_ID);
});

test("trackUrl copies the player's client parameters, pot included", () => {
  const captured = playerRequest(track("en").baseUrl);
  const p = params(trackUrl(track("vi").baseUrl, captured));
  for (const k of ["pot", "potc", "c", "cver", "cplayer", "xorb", "xobt", "xovt", "cbr", "cbrver", "cos", "cosver", "cplatform"]) {
    assert.equal(p[k], params(captured)[k], k);
  }
  assert.equal(p.fmt, "json3");
});

test("trackUrl leaves out an ASR request's variant (a manual track comes back empty with it)", () => {
  // Seen on BDmDnxz-y44: the player's a.en request carried variant=timing-optimized;
  // .en with it answered 200 and nothing, without it 910 cues.
  const captured = playerRequest(asr("en").baseUrl) + "&variant=timing-optimized";
  const p = params(trackUrl(track("en").baseUrl, captured));
  assert.equal("variant" in p, false);
  assert.equal(p.pot, "FIXTUREPOTTOKEN");
});

test("trackUrl never borrows the captured track's identity", () => {
  // Player loaded an ASR track; we want a manual one (no kind param).
  const captured = playerRequest(asr("en").baseUrl) + "&name=Foo&tlang=fr";
  const p = params(trackUrl(track("vi").baseUrl, captured));
  assert.equal(p.lang, "vi");
  assert.equal("kind" in p, false, "a manual track must not become ASR");
  assert.equal("name" in p, false);
  assert.equal("tlang" in p, false);
  // Reverse case: an ASR track keeps kind=asr.
  const q = params(trackUrl(asr("ja").baseUrl, playerRequest(track("en").baseUrl)));
  assert.equal(q.kind, "asr");
  assert.equal(q.lang, "ja");
});

test("trackUrl adds tlang, with YouTube's codes for Chinese", () => {
  const captured = playerRequest(track("en").baseUrl);
  assert.equal(params(trackUrl(track("ja").baseUrl, captured, "vi")).tlang, "vi");
  assert.equal(params(trackUrl(track("en").baseUrl, captured, "zh-CN")).tlang, "zh-Hans");
  assert.equal(params(trackUrl(track("en").baseUrl, captured, "zh-TW")).tlang, "zh-Hant");
  assert.equal(tlangCode("en"), "en");
});

test("trackUrl without a baseUrl gives an empty string", () => {
  assert.equal(trackUrl("", playerRequest(track("en").baseUrl)), "");
});

test("fetchJobs: EN-only video (T02) fetches EN once, asks tlang only for VI", () => {
  const captured = playerRequest(track("en").baseUrl);
  const plan = resolveDualTracks([track("en")], { primary: "en", secondary: "vi" });
  const jobs = fetchJobs(plan, captured, { mode: "auto" });
  assert.equal(jobs.primary.orig, jobs.secondary.orig, "same source URL, fetched once");
  assert.equal(jobs.primary.tlang, "");
  assert.equal(params(jobs.secondary.tlang).tlang, "vi");
  assert.equal(params(jobs.secondary.tlang).lang, "en");
});

test("fetchJobs: EN + VI video (T01) fetches the EN track once; line 2 is its tlang", () => {
  const captured = playerRequest(track("vi").baseUrl);
  const plan = resolveDualTracks([track("en"), track("vi")], { primary: "en", secondary: "vi" });
  const jobs = fetchJobs(plan, captured);
  assert.equal(params(jobs.primary.orig).lang, "en");
  assert.equal(jobs.secondary.orig, jobs.primary.orig);
  assert.equal(jobs.primary.tlang, "");
  assert.equal(params(jobs.secondary.tlang).tlang, "vi");
});

test("fetchJobs: JA-only video (T04) translates JA directly into both languages", () => {
  const captured = playerRequest(track("ja").baseUrl);
  const plan = resolveDualTracks([track("ja")], { primary: "en", secondary: "vi" });
  const jobs = fetchJobs(plan, captured);
  assert.equal(params(jobs.primary.tlang).lang, "ja");
  assert.equal(params(jobs.primary.tlang).tlang, "en");
  assert.equal(params(jobs.secondary.tlang).lang, "ja");
  assert.equal(params(jobs.secondary.tlang).tlang, "vi");
});

test("fetchJobs: no tlang in gtx mode or for an untranslatable track", () => {
  const captured = playerRequest(track("ja").baseUrl);
  const plan = resolveDualTracks([track("ja")], { primary: "en", secondary: "vi" });
  const gtx = fetchJobs(plan, captured, { mode: "gtx" });
  assert.equal(gtx.primary.tlang + gtx.secondary.tlang, "");
  assert.notEqual(gtx.primary.orig, "");

  const locked = resolveDualTracks([track("ja", { translatable: false })], { primary: "en", secondary: "vi" });
  const jobs = fetchJobs(locked, captured);
  assert.equal(jobs.primary.tlang + jobs.secondary.tlang, "");
});

test("sameTrack: the player's request and our URL for the same track match", () => {
  const en = track("en");
  const captured = playerRequest(en.baseUrl);
  assert.equal(sameTrack(trackUrl(en.baseUrl, captured, ""), captured), true);
});

test("sameTrack: another language, the ASR twin or a translation do not match", () => {
  const captured = playerRequest(track("en").baseUrl);
  assert.equal(sameTrack(trackUrl(track("vi").baseUrl, captured, ""), captured), false);
  assert.equal(sameTrack(trackUrl(asr("en").baseUrl, captured, ""), captured), false);
  assert.equal(sameTrack(trackUrl(track("en").baseUrl, captured, "vi"), captured), false);
  assert.equal(sameTrack("not a url ::", captured), false);
});

test("swapTrack keeps the player's request and swaps only the track", () => {
  const captured = playerRequest(track("vi").baseUrl);
  const p = params(swapTrack(captured, track("en").baseUrl));
  assert.equal(p.lang, "en");
  assert.equal(p.pot, "FIXTUREPOTTOKEN");
  assert.equal(p.xorb, "2");
  assert.equal(p.fmt, "json3");
  assert.equal(p.kind, undefined);
  // An ASR track brings its kind; a manual one drops the captured kind/variant.
  const fromAsr = new URL(playerRequest(asr("en").baseUrl));
  fromAsr.searchParams.set("variant", "timing-optimized");
  const q = params(swapTrack(fromAsr.toString(), track("vi").baseUrl));
  assert.equal(q.lang, "vi");
  assert.equal(q.kind, undefined);
  assert.equal(q.variant, undefined);
  assert.equal(params(swapTrack(captured, asr("en").baseUrl)).kind, "asr");
});
