// ms-translate.js — Microsoft's free translation (the one Edge uses): its
// language codes, the request address and the answer. background.js sends
// the request. Flow: docs/diagrams/ms-translate.puml.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md.
//
// Pure functions (no DOM, chrome.* or network). Used by background.js
// (importScripts, globalThis.YTDS_ms) and by the Node tests (module.exports).

(function (root) {
  "use strict";

  // No key needed; a JSON array of texts in, one translation each out
  // (checked 2026-12-23, CLAUDE.md section 3).
  const URL_BASE = "https://edge.microsoft.com/translate/translatetext";

  // Codes Microsoft spells differently from Google; the rest pass as they are.
  const CODES = {
    "zh": "zh-Hans", "zh-CN": "zh-Hans", "zh-SG": "zh-Hans",
    "zh-TW": "zh-Hant", "zh-HK": "zh-Hant",
    "iw": "he", "in": "id", "no": "nb", "tl": "fil", "jw": "jv",
    "sr": "sr-Cyrl", "mn": "mn-Cyrl", "hmn": "mww",
    "ku": "kmr",      // Google's ku is Northern Kurdish
    "ckb": "ku"       // Microsoft's ku is Central Kurdish
  };
  // Region or script variants Microsoft has; any other "xx-YY" becomes "xx".
  const KEEP = new Set(["zh-Hans", "zh-Hant", "pt-PT", "fr-CA", "sr-Cyrl", "sr-Latn",
    "mn-Cyrl", "mn-Mong", "iu-Latn"]);

  /**
   * Microsoft's code for a Google-style code; "" for none or "auto".
   * @param {string} code
   */
  function msCode(code) {
    const c = String(code || "").trim();
    if (!c || c === "auto") return "";
    if (CODES[c]) return CODES[c];
    if (KEEP.has(c)) return c;
    const base = c.split(/[-_]/)[0].toLowerCase();
    return CODES[base] || base;
  }

  /**
   * The request address; without a source language Microsoft detects it.
   * @param {string} sl source (Google-style, "" = detect)
   * @param {string} tl target (Google-style)
   */
  function requestUrl(sl, tl) {
    const from = msCode(sl);
    return URL_BASE + "?" + (from ? "from=" + encodeURIComponent(from) + "&" : "") +
      "to=" + encodeURIComponent(msCode(tl));
  }

  /**
   * The translations from Microsoft's answer, one per text sent; null when
   * the answer does not have that shape.
   * @param {unknown} data parsed JSON
   * @param {number} n texts sent
   * @returns {string[]|null}
   */
  function parseAnswer(data, n) {
    if (!Array.isArray(data) || data.length !== n) return null;
    const out = [];
    for (const item of data) {
      const t = item && Array.isArray(item.translations) && item.translations[0];
      if (!t || typeof t.text !== "string") return null;
      out.push(t.text.trim());
    }
    return out;
  }

  const api = { msCode, requestUrl, parseAnswer, URL_BASE };
  root.YTDS_ms = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
