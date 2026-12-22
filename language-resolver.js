// language-resolver.js — picks the caption track of each subtitle line and
// says whether it must be translated.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md. sameLanguage() follows isSameLang() in
// Gythiro/yt-dual-subs @5657c8a inject.js (MIT); see THIRD_PARTY_NOTICES.md.
//
// Pure functions (no DOM, chrome.* or network). Used by inject.js in the MAIN
// world (globalThis.YTDS_resolver) and by the Node tests (module.exports).
//
// One source track for both lines, so their timings match
// (CLAUDE.md 1.1-1.3, docs/diagrams/resolver-rules.puml):
//   1. a track in the primary language   -> line 1 as is, line 2 translated
//   2. else one in the secondary language -> line 2 as is, line 1 translated
//   3. else the best source track         -> both translated directly
//      (never JA -> EN -> VI)
//   No track at all -> null (nothing shown).
// Within a language, manual captions beat ASR. On a dubbed video only the
// ASR of the audio being played counts: each dub has its own ASR track.
(function (root) {
  "use strict";

  /**
   * @typedef {Object} Track
   * @property {string} languageCode  e.g. "en", "en-US", "vi"
   * @property {"manual"|"asr"} kind  "asr" = YouTube's auto-generated captions
   * @property {boolean} isTranslatable  whether YouTube offers tlang for it
   * @property {string} vssId  ".en" (manual) / "a.en" (ASR)
   * @property {string} name  display name, e.g. "English (auto-generated)"
   * @property {string} baseUrl  /api/timedtext URL (without pot)
   */

  /**
   * @typedef {Object} LineSource
   * @property {Track} track  the caption track the line is built from
   * @property {string} target  the language the line is shown in
   * @property {boolean} translate  false = show the track as is
   * @property {"native"|"other-target"|"best-source"} via  why this track
   */

  // Retired codes YouTube still uses on some tracks.
  const LEGACY_CODES = { iw: "he", in: "id", ji: "yi" };

  function canonical(code) {
    let c = String(code || "").trim().replace(/_/g, "-").toLowerCase();
    if (!c) return "";
    const parts = c.split("-");
    if (LEGACY_CODES[parts[0]]) parts[0] = LEGACY_CODES[parts[0]];
    c = parts.join("-");
    // Chinese: compare scripts; a region implies its script.
    if (c === "zh-cn" || c === "zh-sg" || c === "zh-my" || c === "zh-hans") return "zh-hans";
    if (c === "zh-tw" || c === "zh-hk" || c === "zh-mo" || c === "zh-hant") return "zh-hant";
    return c;
  }

  /**
   * True when a track in `a` needs no translation to be shown as `b`.
   * Regions are ignored (en-US = en); Chinese scripts are not
   * (zh-Hans ≠ zh-Hant, and a bare "zh" matches neither).
   */
  function sameLanguage(a, b) {
    const ca = canonical(a), cb = canonical(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    const ba = ca.split("-")[0], bb = cb.split("-")[0];
    if (ba !== bb) return false;
    if (ba === "zh") return false;
    return true;
  }

  function trackName(name) {
    if (!name) return "";
    if (typeof name === "string") return name;
    if (typeof name.simpleText === "string") return name.simpleText;
    if (Array.isArray(name.runs)) return name.runs.map((r) => (r && r.text) || "").join("");
    return "";
  }

  /**
   * One captionTracks entry -> Track; null when it has no languageCode.
   * @returns {Track|null}
   */
  function normalizeTrack(raw) {
    if (!raw || typeof raw !== "object") return null;
    const languageCode = typeof raw.languageCode === "string" ? raw.languageCode.trim() : "";
    if (!languageCode) return null;
    const kind = raw.kind === "asr" || raw.kind === "manual"
      ? raw.kind
      : (typeof raw.vssId === "string" && raw.vssId.indexOf("a.") === 0 ? "asr" : "manual");
    return {
      languageCode,
      kind,
      isTranslatable: raw.isTranslatable !== false,
      vssId: typeof raw.vssId === "string" ? raw.vssId : "",
      name: trackName(raw.name),
      baseUrl: typeof raw.baseUrl === "string" ? raw.baseUrl : ""
    };
  }

  /**
   * Spoken language of the video: the ASR track's language (YouTube makes ASR
   * only in the audio's language), else the default audio track's id
   * ("en-US.4" -> "en-US"), else "".
   * @param {Array} tracks  raw or normalized caption tracks
   * @param {{ audioTracks?: Array, defaultAudioTrackIndex?: number }} [renderer]
   *        playerCaptionsTracklistRenderer, when available
   */
  function spokenLanguageOf(tracks, renderer) {
    const list = (Array.isArray(tracks) ? tracks : []).map(normalizeTrack).filter(Boolean);
    const asrTrack = list.find((t) => t.kind === "asr");
    if (asrTrack) return asrTrack.languageCode;
    if (renderer && Array.isArray(renderer.audioTracks)) {
      const a = renderer.audioTracks[renderer.defaultAudioTrackIndex];
      if (a && typeof a.audioTrackId === "string") return a.audioTrackId.split(".")[0];
    }
    return "";
  }

  /**
   * Language of the audio the player is playing, from player.getAudioTrack().id:
   * "<itag>;<base64 protobuf>" holding pairs like lang = "en-US" (seen on real
   * videos, CLAUDE.md section 3). "" when it cannot be read.
   */
  function playingLanguageOf(id) {
    try {
      const b64 = String(id || "").split(";")[1];
      if (!b64) return "";
      const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/")
        .padEnd(Math.ceil(b64.length / 4) * 4, "="));
      // key "lang" (field 1, length 4), then its value (field 2, length n)
      const m = /\n\x04lang\x12([\s\S])/.exec(bin);
      return m ? bin.substr(m.index + m[0].length, m[1].charCodeAt(0)) : "";
    } catch (_e) {
      return "";
    }
  }

  // Tracks of one language, best first; ties keep YouTube's order (stable sort).
  function rankWithinLanguage(list, lang, preferManual) {
    const want = canonical(lang);
    return list
      .filter((t) => sameLanguage(t.languageCode, lang))
      .map((t, i) => ({ t, i }))
      .sort((x, y) => {
        if (preferManual && x.t.kind !== y.t.kind) return x.t.kind === "manual" ? -1 : 1;
        const xe = canonical(x.t.languageCode) === want ? 0 : 1;
        const ye = canonical(y.t.languageCode) === want ? 0 : 1;
        if (xe !== ye) return xe - ye;
        return x.i - y.i;
      })
      .map((e) => e.t);
  }

  function bestTrackIn(list, lang, preferManual) {
    return rankWithinLanguage(list, lang, preferManual)[0] || null;
  }

  // Source when the video has neither line's language (CLAUDE.md 1.3).
  function bestSourceTrack(list, spokenLang) {
    const manual = list.filter((t) => t.kind === "manual");
    if (spokenLang) {
      const own = manual.find((t) => sameLanguage(t.languageCode, spokenLang));
      if (own) return own;
    }
    return manual[0] || list.find((t) => t.kind === "asr") || list[0] || null;
  }

  /**
   * @param {Array} tracks  captionTracks as YouTube returns them (or Tracks)
   * @param {{ primary: string, secondary: string, spokenLang?: string,
   *           playingLang?: string, preferManualCaptions?: boolean }} opts
   *   playingLang: the audio being played; pass it only for a video with
   *   several audio tracks.
   * @returns {{ primary: LineSource, secondary: LineSource } | null}
   */
  function resolveDualTracks(tracks, opts) {
    const o = opts || {};
    if (!o.primary || !o.secondary) throw new Error("resolveDualTracks: primary and secondary are required");
    if (sameLanguage(o.primary, o.secondary)) {
      throw new Error("resolveDualTracks: primary and secondary must be different languages");
    }
    let list = (Array.isArray(tracks) ? tracks : []).map(normalizeTrack).filter(Boolean);
    if (!list.length) return null;
    // A dub's ASR is timed to that dub, not to the audio being played.
    if (o.playingLang) {
      const heard = list.filter((t) => t.kind === "manual" || sameLanguage(t.languageCode, o.playingLang));
      if (heard.length) list = heard;
    }

    const preferManual = o.preferManualCaptions !== false;
    const spokenLang = o.playingLang || o.spokenLang || spokenLanguageOf(list);
    const own = bestTrackIn(list, o.primary, preferManual);
    const other = own ? null : bestTrackIn(list, o.secondary, preferManual);
    const track = own || other || bestSourceTrack(list, spokenLang);
    const via = own ? ["native", "other-target"] :
      other ? ["other-target", "native"] : ["best-source", "best-source"];
    const line = (target, v) => ({ track, target, translate: v !== "native", via: v });
    return { primary: line(o.primary, via[0]), secondary: line(o.secondary, via[1]) };
  }

  const api = { resolveDualTracks, normalizeTrack, sameLanguage, spokenLanguageOf, playingLanguageOf };
  root.YTDS_resolver = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
