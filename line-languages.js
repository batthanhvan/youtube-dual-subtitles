// line-languages.js — the two line languages (primaryLanguage,
// secondaryLanguage): reading them from storage, changing one, swapping them.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md.
//
// Pure functions (no DOM, chrome.* or network). Used by content.js and
// popup.js (globalThis.YTDS_lineLangs) and by the Node tests (module.exports).
// Rules: CLAUDE.md 1.6, docs/diagrams/line-languages.puml.

(function (root) {
  "use strict";

  const DEFAULT_PAIR = Object.freeze({ primaryLanguage: "en", secondaryLanguage: "vi" });

  const valid = (code) => typeof code === "string" && code.trim() !== "";

  /**
   * The pair to use from stored settings. A missing value takes its default;
   * two equal values (the resolver refuses them) keep line 1 and move line 2
   * to the default that differs from it.
   * @param {{ primaryLanguage?: string, secondaryLanguage?: string }} [stored]
   */
  function readPair(stored) {
    const s = stored || {};
    let primary = valid(s.primaryLanguage) ? s.primaryLanguage : DEFAULT_PAIR.primaryLanguage;
    let secondary = valid(s.secondaryLanguage) ? s.secondaryLanguage : DEFAULT_PAIR.secondaryLanguage;
    if (primary === secondary) {
      secondary = primary === DEFAULT_PAIR.secondaryLanguage
        ? DEFAULT_PAIR.primaryLanguage
        : DEFAULT_PAIR.secondaryLanguage;
    }
    return { primaryLanguage: primary, secondaryLanguage: secondary };
  }

  /**
   * The pair after the user picks `code` for one line. Picking the language
   * the other line already has swaps the two lines.
   * @param {{ primaryLanguage: string, secondaryLanguage: string }} pair
   * @param {"primary"|"secondary"} which
   * @param {string} code
   */
  function pickLanguage(pair, which, code) {
    const cur = readPair(pair);
    if (!valid(code)) return cur;
    const mine = which === "primary" ? "primaryLanguage" : "secondaryLanguage";
    const other = which === "primary" ? "secondaryLanguage" : "primaryLanguage";
    if (code === cur[other]) return { [mine]: code, [other]: cur[mine] };
    return Object.assign(cur, { [mine]: code });
  }

  /**
   * The pair with the two lines' languages exchanged (the popup's swap button).
   * @param {{ primaryLanguage: string, secondaryLanguage: string }} pair
   */
  function swapPair(pair) {
    const cur = readPair(pair);
    return { primaryLanguage: cur.secondaryLanguage, secondaryLanguage: cur.primaryLanguage };
  }

  const api = { DEFAULT_PAIR, readPair, pickLanguage, swapPair };
  root.YTDS_lineLangs = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
