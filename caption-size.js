// caption-size.js — subtitle size as YouTube sizes its own captions.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md.
//
// Pure functions (no DOM, chrome.* or network). Used by content.js and
// popup.js (globalThis.YTDS_captionSize) and by the Node tests (module.exports).
// Flow: docs/diagrams/caption-size.puml.

(function (root) {
  "use strict";

  // YouTube's captions at 100%: 16 px for a 640×360 player, scaled by the
  // smaller of width/640 and height/360. Measured on real YouTube
  // (2026-12-22): 640×360 → 16, 854×480 → 21.33, 1920×1080 → 48,
  // 500×500 → 12.5, 405×720 → 10.125.
  const BASE_PX = 16;
  const BASE_W = 640;
  const BASE_H = 360;
  // Shorts: YouTube scales by the width only, 16 px per 480 px (= width/30).
  // Measured on real Shorts (2026-12-24): 653×1161 → 21.77, 340×604 → 11.33.
  const SHORTS_BASE_W = 480;
  const MIN_PCT = 50;
  const MAX_PCT = 300;
  // Two lines stand where YouTube shows one, so each is smaller than YouTube's
  // 100%; other bilingual extensions use about 68–85%.
  const DEFAULT_PCT = 80;
  // Before this file the two sizes were fixed px (12–48) with these defaults.
  const OLD_DEFAULT_PX = { origSize: 22, transSize: 24 };

  /**
   * Font size in px for a player, like YouTube's own captions.
   * @param {number} width player width in px
   * @param {number} height player height in px
   * @param {number} pct 100 = YouTube's 100%
   * @param {boolean} [shorts] a Shorts player
   */
  function captionPx(width, height, pct, shorts) {
    let scale = 1;
    if (width > 0 && height > 0) scale = shorts ? width / SHORTS_BASE_W : Math.min(width / BASE_W, height / BASE_H);
    return Math.round(BASE_PX * scale * sizePct(pct) / 100 * 100) / 100;
  }

  /**
   * A stored size as a percentage. A value under 50 is an old px value: its
   * old default becomes the default, another value the nearest 5% of 16 px.
   * @param {*} stored
   * @param {"origSize"|"transSize"} [key]
   */
  function sizePct(stored, key) {
    const n = Number(stored);
    if (!isFinite(n) || n <= 0) return DEFAULT_PCT;
    if (n < MIN_PCT) {
      if (key && n === OLD_DEFAULT_PX[key]) return DEFAULT_PCT;
      return clampPct(Math.round(n / BASE_PX * 100 / 5) * 5);
    }
    return clampPct(n);
  }

  // Row width (Netflix: 42 characters a line, 16 for Chinese, 2 lines).
  // Em per character measured in YouTube's caption font (Roboto, 2026-12-24):
  // Latin and Vietnamese 0.43–0.48, CJK 1.
  const ROW = { latin: { chars: 42, em: 0.47 }, wide: { chars: 16, em: 1 } };
  const WIDE_RE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/g;
  // Room for word wrapping, so half the text fits one row.
  const WRAP_SLACK = 6;

  /**
   * Max width of a subtitle line in em: one row holds 42 Latin (16 CJK)
   * characters; a longer text (often a translation) widens the row so it
   * stays on two. The player's width still caps it (content.css).
   * @param {string} text
   */
  function rowWidthEm(text) {
    const s = String(text || "");
    const wide = (s.match(WIDE_RE) || []).length;
    const r = wide * 2 > s.length ? ROW.wide : ROW.latin;
    const chars = Math.max(r.chars, Math.ceil(s.length / 2) + WRAP_SLACK);
    return Math.round(chars * r.em * 100) / 100;
  }

  function clampPct(n) { return Math.min(MAX_PCT, Math.max(MIN_PCT, Math.round(n))); }

  const api = { captionPx, sizePct, rowWidthEm, MIN_PCT, MAX_PCT, DEFAULT_PCT };
  root.YTDS_captionSize = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
