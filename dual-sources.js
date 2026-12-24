// dual-sources.js — builds the /api/timedtext URLs to fetch for each subtitle
// line, from the plan of language-resolver.js.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md. tlangCode() follows mapTlang() in
// Gythiro/yt-dual-subs @5657c8a inject.js (MIT); see THIRD_PARTY_NOTICES.md.
//
// Pure functions (no DOM, chrome.* or network). Used by inject.js in the MAIN
// world (globalThis.YTDS_dualSources) and by the Node tests (module.exports).
//
// Track URL = the track's baseUrl + every parameter of the player's own
// request that baseUrl lacks (pot, potc, c, cver, xorb, ...). Seen on a real
// video (2026-12-22): baseUrl + pot/potc alone returns an empty body.
(function (root) {
  "use strict";

  // Never copied from the player's request: they pick the track and format
  // (copying kind=asr onto a manual track would fetch its ASR instead).
  // variant=timing-optimized comes with an ASR request; on a manual track it
  // makes YouTube answer 200 with an empty body (BDmDnxz-y44, 2026-12-24).
  const TRACK_PARAMS = new Set(["lang", "kind", "name", "tlang", "fmt", "variant"]);

  /** Picker code -> tlang code (YouTube wants scripts for Chinese). */
  function tlangCode(code) {
    if (code === "zh-CN") return "zh-Hans";
    if (code === "zh-TW") return "zh-Hant";
    return code;
  }

  /**
   * json3 URL of one track, fetchable with the player's parameters (pot
   * included) from a request it made for the same video.
   * @param {string} baseUrl  the track's baseUrl from captionTracks
   * @param {string} capturedUrl  a timedtext URL the player itself requested
   * @param {string} [tlang]  ask YouTube to translate into this language
   * @returns {string} "" when baseUrl is missing or unparsable
   */
  function trackUrl(baseUrl, capturedUrl, tlang) {
    if (!baseUrl) return "";
    let u;
    try { u = new URL(baseUrl, "https://www.youtube.com"); } catch (_e) { return ""; }
    try {
      const cap = new URL(capturedUrl, "https://www.youtube.com");
      for (const [k, v] of cap.searchParams) {
        if (!TRACK_PARAMS.has(k) && !u.searchParams.has(k)) u.searchParams.set(k, v);
      }
    } catch (_e) { /* no captured request: the URL will just come back empty */ }
    u.searchParams.delete("tlang");
    u.searchParams.set("fmt", "json3");
    if (tlang) u.searchParams.set("tlang", tlangCode(tlang));
    return u.toString();
  }

  /**
   * The player's own request with only the track swapped: every parameter of
   * capturedUrl, except lang/kind/name/variant, which come from the track's
   * baseUrl (a key the track lacks is removed). The second try when trackUrl()
   * comes back empty: the captured request itself answered (2026-12-24,
   * ULbBsjtjKTs on a signed-in profile: source .vi gave 511 cues, the .en
   * URL built from baseUrl came back empty).
   * @returns {string} "" when either URL is unparsable
   */
  function swapTrack(capturedUrl, baseUrl) {
    let u, b;
    try {
      u = new URL(capturedUrl, "https://www.youtube.com");
      b = new URL(baseUrl, "https://www.youtube.com");
    } catch (_e) {
      return "";
    }
    for (const k of ["lang", "kind", "name", "variant"]) {
      const v = b.searchParams.get(k);
      if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
    }
    u.searchParams.delete("tlang");
    u.searchParams.set("fmt", "json3");
    return u.toString();
  }

  /**
   * URLs to fetch for each line of a resolveDualTracks() plan.
   * `tlang` is "" when the line needs no translation, the mode is "gtx", or
   * YouTube cannot translate the track; such a line is translated from
   * `orig` by Google instead (content.js, roadmap step 3).
   * @param {{ primary: object, secondary: object }} plan
   * @param {string} capturedUrl
   * @param {{ mode?: "auto"|"tlang"|"gtx" }} [opts]
   * @returns {{ primary: { orig: string, tlang: string }, secondary: { orig: string, tlang: string } }}
   */
  function fetchJobs(plan, capturedUrl, opts) {
    const mode = (opts && opts.mode) || "auto";
    const job = (line) => {
      const t = line.track;
      const wantTlang = line.translate && t.isTranslatable && mode !== "gtx";
      return {
        orig: trackUrl(t.baseUrl, capturedUrl, ""),
        tlang: wantTlang ? trackUrl(t.baseUrl, capturedUrl, line.target) : ""
      };
    };
    return { primary: job(plan.primary), secondary: job(plan.secondary) };
  }

  /**
   * True when two timedtext URLs ask for the same track of the same video
   * (v, lang, kind, name); pot, client parameters and fmt do not matter.
   * A translation (tlang) never counts as the track itself.
   */
  function sameTrack(a, b) {
    try {
      const x = new URL(a, "https://www.youtube.com").searchParams;
      const y = new URL(b, "https://www.youtube.com").searchParams;
      if (x.get("tlang") || y.get("tlang")) return false;
      return ["v", "lang", "kind", "name"].every((k) => (x.get(k) || "") === (y.get(k) || ""));
    } catch (_e) {
      return false;
    }
  }

  const api = { trackUrl, swapTrack, fetchJobs, tlangCode, sameTrack, TRACK_PARAMS };
  root.YTDS_dualSources = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
