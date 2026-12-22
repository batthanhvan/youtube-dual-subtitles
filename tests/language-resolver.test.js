"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveDualTracks,
  normalizeTrack,
  sameLanguage,
  spokenLanguageOf,
  playingLanguageOf
} = require("../language-resolver.js");
const { track, asr } = require("./fixtures/caption-tracks.js");

const OPTS = { primary: "en", secondary: "vi" };

// Line source as text: "en", "en asr", or "ja -> vi" when translated.
function describe(line) {
  const src = line.track.languageCode + (line.track.kind === "asr" ? " asr" : "");
  return line.translate ? src + " -> " + line.target : src;
}

// Acceptance table (CLAUDE.md 1.4).
const CASES = [
  { id: "T01", tracks: [track("en"), track("vi")], en: "en", vi: "en -> vi", translations: 1 },
  { id: "T02", tracks: [track("en")], en: "en", vi: "en -> vi", translations: 1 },
  { id: "T03", tracks: [track("vi")], en: "vi -> en", vi: "vi", translations: 1 },
  { id: "T04", tracks: [track("ja")], en: "ja -> en", vi: "ja -> vi", translations: 2 },
  { id: "T05", tracks: [track("zh-Hans")], en: "zh-Hans -> en", vi: "zh-Hans -> vi", translations: 2 },
  { id: "T06", tracks: [track("ja"), track("en")], en: "en", vi: "en -> vi", translations: 1 },
  { id: "T07", tracks: [track("ja"), track("vi")], en: "vi -> en", vi: "vi", translations: 1 },
  { id: "T08", tracks: [track("ja"), track("en"), track("vi")], en: "en", vi: "en -> vi", translations: 1 },
  { id: "T09", tracks: [asr("en")], en: "en asr", vi: "en asr -> vi", translations: 1 },
  { id: "T10", tracks: [asr("en"), track("en")], en: "en", vi: "en -> vi", translations: 1 },
  { id: "T11", tracks: [track("en-US"), track("vi-VN")], en: "en-US", vi: "en-US -> vi", translations: 1 },
  { id: "T13", tracks: [track("fr"), track("en")], en: "en", vi: "en -> vi", translations: 1 },
  { id: "T14", tracks: [track("vi"), asr("en")], en: "en asr", vi: "en asr -> vi", translations: 1 },
  { id: "T15", tracks: [asr("ja"), track("es")], en: "es -> en", vi: "es -> vi", translations: 2 },
  { id: "T16", tracks: [asr("ja"), track("ja")], en: "ja -> en", vi: "ja -> vi", translations: 2 },
  // Dubbed videos: only the ASR of the audio being played counts.
  { id: "T17", tracks: [asr("en"), asr("vi")], playing: "vi", en: "vi asr -> en", vi: "vi asr", translations: 1 },
  { id: "T18", tracks: [asr("en"), asr("th")], playing: "th", en: "th asr -> en", vi: "th asr -> vi", translations: 2 },
  { id: "T19", tracks: [track("en"), asr("en"), asr("ja")], playing: "ja", en: "en", vi: "en -> vi", translations: 1 }
];

for (const c of CASES) {
  test(`${c.id}: ${c.tracks.map((t) => t.vssId).join(", ")}`, () => {
    const plan = resolveDualTracks(c.tracks, Object.assign({ playingLang: c.playing }, OPTS));
    assert.ok(plan, "expected a plan");
    assert.equal(describe(plan.primary), c.en, "EN line");
    assert.equal(describe(plan.secondary), c.vi, "VI line");
    assert.equal(plan.primary.target, "en");
    assert.equal(plan.secondary.target, "vi");
    const translations = [plan.primary, plan.secondary].filter((l) => l.translate).length;
    assert.equal(translations, c.translations, "number of translated lines");
    assert.equal(plan.primary.track, plan.secondary.track, "both lines from one track");
  });
}

test("dubbed video: with no track left after the filter, all tracks count again", () => {
  const plan = resolveDualTracks([asr("en"), asr("es")], Object.assign({ playingLang: "fr" }, OPTS));
  assert.equal(describe(plan.primary), "en asr");
});

test("dubbed video: the audio being played is the spoken language", () => {
  const plan = resolveDualTracks([track("es"), track("ja"), asr("es"), asr("ja")],
    Object.assign({ playingLang: "ja" }, OPTS));
  assert.equal(describe(plan.primary), "ja -> en");
});

test("playingLanguageOf reads the lang of player.getAudioTrack().id", () => {
  // ids seen on real videos (2026-12-22)
  assert.equal(playingLanguageOf("251;ChEKBWFjb250EghvcmlnaW5hbAoNCgRsYW5nEgVlbi1VUwoHCgJ2YhIBMQ"), "en-US");
  assert.equal(playingLanguageOf("251;ChEKBWFjb250EghvcmlnaW5hbAoICgNkcmMSATEKCgoEbGFuZxICdmk"), "vi");
  assert.equal(playingLanguageOf("251"), "");
  assert.equal(playingLanguageOf("251;!!!"), "");
  assert.equal(playingLanguageOf(undefined), "");
});

test("T12: no caption tracks -> null (nothing is shown)", () => {
  assert.equal(resolveDualTracks([], OPTS), null);
  assert.equal(resolveDualTracks(undefined, OPTS), null);
  assert.equal(resolveDualTracks(null, OPTS), null);
});

test("T16 picks the manual JA track, not the ASR one", () => {
  const plan = resolveDualTracks([asr("ja"), track("ja")], OPTS);
  assert.equal(plan.primary.track.vssId, ".ja");
  assert.equal(plan.secondary.track.vssId, ".ja");
});

test("no relay translation: JA-only video translates JA directly to both targets", () => {
  const plan = resolveDualTracks([track("ja")], OPTS);
  assert.equal(plan.primary.track.languageCode, "ja");
  assert.equal(plan.secondary.track.languageCode, "ja");
});

test("via says why each line uses its source", () => {
  assert.deepEqual(
    (({ primary, secondary }) => [primary.via, secondary.via])(
      resolveDualTracks([track("en")], OPTS)),
    ["native", "other-target"]);
  assert.deepEqual(
    (({ primary, secondary }) => [primary.via, secondary.via])(
      resolveDualTracks([track("ja")], OPTS)),
    ["best-source", "best-source"]);
});

test("several tracks of a target language: exact code first, then YouTube order", () => {
  const plan = resolveDualTracks([track("en-GB"), track("en"), track("en-US")], OPTS);
  assert.equal(plan.primary.track.languageCode, "en");
  const plan2 = resolveDualTracks([track("en-GB"), track("en-US")], OPTS);
  assert.equal(plan2.primary.track.languageCode, "en-GB");
});

test("manual beats ASR of the same language even when ASR is listed first", () => {
  const plan = resolveDualTracks([asr("en"), track("en-US"), track("vi")], OPTS);
  assert.equal(plan.primary.track.vssId, ".en-US");
});

test("one source track: a secondary-language track is unused when the primary exists", () => {
  const plan = resolveDualTracks([track("vi"), track("en")], OPTS);
  assert.equal(plan.secondary.track.vssId, ".en");
  assert.deepEqual([plan.primary.via, plan.secondary.via], ["native", "other-target"]);
});

test("preferManualCaptions: false keeps YouTube order within a language", () => {
  const plan = resolveDualTracks([asr("en"), track("en")],
    Object.assign({}, OPTS, { preferManualCaptions: false }));
  assert.equal(plan.primary.track.kind, "asr");
});

test("other target used as source prefers its manual track", () => {
  const plan = resolveDualTracks([asr("vi"), track("vi"), track("ja")], OPTS);
  assert.equal(describe(plan.primary), "vi -> en");
  assert.equal(plan.primary.track.vssId, ".vi");
});

test("best source: manual in the spoken language beats other manual tracks", () => {
  const plan = resolveDualTracks([track("es"), asr("ja"), track("ja")], OPTS);
  assert.equal(plan.primary.track.vssId, ".ja");
});

test("best source: spokenLang option overrides the ASR-derived language", () => {
  const plan = resolveDualTracks([track("es"), track("fr")],
    Object.assign({}, OPTS, { spokenLang: "fr-FR" }));
  assert.equal(plan.primary.track.languageCode, "fr");
});

test("best source: falls back to ASR when there is no manual track", () => {
  const plan = resolveDualTracks([asr("ko")], OPTS);
  assert.equal(describe(plan.primary), "ko asr -> en");
  assert.equal(describe(plan.secondary), "ko asr -> vi");
});

test("targets are configurable (en + ja)", () => {
  const plan = resolveDualTracks([track("ja"), track("vi")], { primary: "en", secondary: "ja" });
  assert.equal(describe(plan.primary), "ja -> en");
  assert.equal(describe(plan.secondary), "ja");
});

// Both languages come from languages.js. The popup only prevents picking the
// same code twice, so no two different codes there may be one language.
test("every pair of languages offered in the picker is accepted", () => {
  const { YTDS_LANGS } = require("../languages.js");
  const codes = YTDS_LANGS.all().map((l) => l.code);
  assert.ok(codes.includes("en") && codes.includes("vi"), "the defaults are offered");
  for (const a of codes) {
    for (const b of codes) {
      if (a === b) continue;
      assert.doesNotThrow(() => resolveDualTracks([track("ja")], { primary: a, secondary: b }),
        `${a} + ${b}`);
    }
  }
});

test("Chinese targets as the picker stores them (zh-CN, zh-TW)", () => {
  const opts = { primary: "zh-CN", secondary: "zh-TW" };
  const plan = resolveDualTracks([track("zh-Hans")], opts);
  assert.equal(describe(plan.primary), "zh-Hans");
  assert.equal(describe(plan.secondary), "zh-Hans -> zh-TW");
  // A bare "zh" track has no script: both lines translate it.
  const bare = resolveDualTracks([track("zh")], opts);
  assert.deepEqual([bare.primary.via, bare.secondary.via], ["best-source", "best-source"]);
});

test("Hebrew: the picker's legacy code iw matches a he track", () => {
  const plan = resolveDualTracks([track("he")], { primary: "iw", secondary: "en" });
  assert.equal(describe(plan.primary), "he");
  assert.equal(describe(plan.secondary), "he -> en");
});

test("primary and secondary must be different languages", () => {
  assert.throws(() => resolveDualTracks([track("en")], { primary: "en", secondary: "en-US" }),
    /different/);
  assert.throws(() => resolveDualTracks([track("en")], { primary: "en" }), /secondary/);
});

test("tracks without a languageCode are ignored", () => {
  const broken = { baseUrl: "https://www.youtube.com/api/timedtext?v=x", vssId: "" };
  assert.equal(resolveDualTracks([broken], OPTS), null);
  const plan = resolveDualTracks([broken, track("en")], OPTS);
  assert.equal(describe(plan.primary), "en");
});

test("input is not mutated", () => {
  const input = [asr("ja"), track("en")];
  const copy = JSON.parse(JSON.stringify(input));
  resolveDualTracks(input, OPTS);
  assert.deepEqual(input, copy);
});

test("normalizeTrack reads YouTube's raw fields", () => {
  assert.deepEqual(normalizeTrack(asr("en")), {
    languageCode: "en",
    kind: "asr",
    isTranslatable: true,
    vssId: "a.en",
    name: "English (auto-generated)",
    baseUrl: asr("en").baseUrl
  });
  const runs = Object.assign(track("vi"), { name: { runs: [{ text: "Tiếng " }, { text: "Việt" }] } });
  assert.equal(normalizeTrack(runs).name, "Tiếng Việt");
  assert.equal(normalizeTrack(track("fr", { translatable: false })).isTranslatable, false);
  assert.equal(normalizeTrack(track("en")).kind, "manual");
  assert.equal(normalizeTrack({}), null);
  assert.equal(normalizeTrack(null), null);
});

test("sameLanguage compares base languages", () => {
  assert.equal(sameLanguage("en-US", "en"), true);
  assert.equal(sameLanguage("EN", "en"), true);
  assert.equal(sameLanguage("vi-VN", "vi"), true);
  assert.equal(sameLanguage("en", "vi"), false);
  assert.equal(sameLanguage("iw", "he"), true);
  assert.equal(sameLanguage("in", "id"), true);
  assert.equal(sameLanguage("", "en"), false);
});

test("sameLanguage keeps Chinese scripts apart", () => {
  assert.equal(sameLanguage("zh-CN", "zh-Hans"), true);
  assert.equal(sameLanguage("zh-TW", "zh-Hant"), true);
  assert.equal(sameLanguage("zh-Hans", "zh-Hant"), false);
  assert.equal(sameLanguage("zh", "zh-Hans"), false);
});

test("spokenLanguageOf: ASR track, then default audio track, then empty", () => {
  assert.equal(spokenLanguageOf([track("es"), asr("ja")]), "ja");
  assert.equal(spokenLanguageOf([track("es")], {
    audioTracks: [{ audioTrackId: "de.3" }, { audioTrackId: "en-US.4" }],
    defaultAudioTrackIndex: 1
  }), "en-US");
  assert.equal(spokenLanguageOf([track("es")]), "");
});
