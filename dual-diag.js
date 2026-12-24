// dual-diag.js — the "dual:" part of "Copy diagnostic info": the two lines'
// state, a verdict on why nothing shows, the worker's queues and a timeline.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md.
//
// Pure functions (no DOM, chrome.* or network). Used by diag.js
// (globalThis.YTDS_dualDiag) and by the Node tests (module.exports).
// The snapshot comes from content.js dualStatus(); the queues from
// background.js "queueStatus". Flow: docs/diagrams/diagnostic-dual.puml.

(function (root) {
  "use strict";

  const q = (t) => (t == null ? "-" : "\"" + t + "\"");
  const secs = (ms) => (Math.round(ms / 100) / 10).toFixed(1);

  /**
   * The first thing that keeps the lines off the screen, in the order the
   * page goes through: on, data for this video, the loop, the overlay, ads,
   * then each line. "" when nothing is wrong.
   * @param {object} st content.js dualStatus()
   */
  function dualVerdict(st) {
    if (!st) return "no answer from the page";
    if (st.err && st.err.ago < 600) return "an error in " + st.err.where + " " + st.err.ago + "s ago (see last-error)";
    if (!st.on) return "subtitles are turned off";
    if (!st.got) return "no subtitle data arrived for this video (see the timeline: plan, nocues, ignored)";
    if (st.dualVid && st.vid && st.dualVid !== st.vid) return "the lines belong to " + st.dualVid + ", the page shows " + st.vid;
    if (!st.dualVid) return "the lines were cleared after they arrived (see teardown in the timeline)";
    if (!st.loop) return "the drawing loop is stopped";
    if (st.overlay !== "visible") return "the subtitle box is " + st.overlay;
    if (st.ad) return "an ad is playing (lines hidden on purpose)";
    const problems = [];
    for (const [n, w] of [[1, "primary"], [2, "secondary"]]) {
      const L = st.lines && st.lines[w];
      if (!L || L.mode === "none") { problems.push("line " + n + " has no source"); continue; }
      if (L.cueNow && L.cueNow !== "none" && !L.shown) {
        problems.push("line " + n + " has a sentence now but shows nothing" +
          (L.loading ? " (reading stored translations)" : L.mode.indexOf("gtx") === 0 ? " (waiting for its translation)" : ""));
      }
    }
    return problems.join("; ");
  }

  function lineText(n, L) {
    if (!L || L.mode === "none") return "dual-line" + n + ": none";
    let s = "dual-line" + n + ": " + L.mode + " " + (L.target || "?") + ", " + L.cues + " cues";
    if (L.groups != null) {
      s += ", " + L.groups + " sentences: " + L.translated + " translated" +
        (L.stored ? " (" + L.stored + " from storage)" : "") +
        ", " + L.inflight + " asking, " + L.failed + " failed" + (L.loading ? ", reading storage" : "");
    }
    return s + ", now " + q(L.cueNow) + ", showing " + q(L.shown);
  }

  function queueText(qs) {
    if (!qs || !qs.ok) return "queue: unavailable";
    const one = (name, l) => name + " " + l.urgent + " urgent + " + l.normal + " ahead" +
      (l.download ? " (" + l.download + " for a download)" : "") +
      (l.gateLeftMs ? ", gate " + Math.ceil(l.gateLeftMs / 1000) + "s left" : "");
    return "queue: " + one("google", qs.gtx) + " · " + one("microsoft", qs.ms);
  }

  /**
   * The lines of the dual part for one page.
   * @param {object} st content.js dualStatus()
   * @param {string} n "" or " #2" for several YouTube tabs
   * @returns {string[]}
   */
  function dualDiagLines(st, n) {
    n = n || "";
    if (!st) return ["dual" + n + ": no answer (page from before the extension was updated: refresh it)"];
    const L = [];
    const verdict = dualVerdict(st);
    L.push("dual" + n + ": " + (verdict ? "PROBLEM: " + verdict : "ok"));
    L.push("dual-state" + n + ": " + (st.on ? "on" : "off") + ", video " + (st.vid || "?") +
      ", " + st.got + " dualcues, loop " + (st.loop ? "running" : "stopped") +
      ", box " + st.overlay + (st.ad ? ", ad playing" : "") +
      (st.t != null ? ", at " + st.t + "s" : ""));
    const s = st.source;
    L.push("dual-source" + n + ": " + (s ? s.vss + " (" + s.kind + ", " + s.lang + ", " + s.cues + " cues)" : "none") +
      (st.playing ? ", audio " + st.playing : ""));
    L.push(lineText(1, st.lines && st.lines.primary).replace("dual-line1", "dual-line1" + n));
    L.push(lineText(2, st.lines && st.lines.secondary).replace("dual-line2", "dual-line2" + n));
    const d = st.download;
    L.push("download" + n + ": " + (!d ? "none this visit" : d.running ? "running " + d.done + "/" + d.total
      : (d.ok ? "done" : "failed (" + d.reason + ")") + (d.untranslated ? ", " + d.untranslated + " untranslated" : "")));
    L.push("last-error" + n + ": " + (st.err ? st.err.where + ": " + st.err.msg + " (" + st.err.ago + "s ago)" : "none"));
    const tr = st.trace || [];
    L.push("timeline" + n + " (seconds since the page loaded, now " + secs(st.now || 0) + "):");
    for (const [at, text] of tr) L.push("  " + secs(at) + " " + text);
    if (!tr.length) L.push("  (empty)");
    return L;
  }

  const api = { dualVerdict, dualDiagLines, queueText };
  root.YTDS_dualDiag = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
