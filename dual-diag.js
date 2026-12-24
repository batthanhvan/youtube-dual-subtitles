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
    // YTDS-DUAL: the home page, search, a channel: nothing to show is right.
    if (!st.vid) return "";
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
    s += ", now " + q(L.cueNow) + ", showing " + q(L.shown);
    const w = L.waits;   // YTDS-DUAL: how long the sentences on screen waited
    if (w && w.shown) {
      const sec = (ms) => (ms / 1000).toFixed(1) + "s";
      s += "\n  waits" + n + ": " + w.shown + " on screen, " + w.ready + " ready at once" +
        (w.waited ? ", " + w.waited + " waited (median " + sec(w.p50) + ", 90% " + sec(w.p90) + ", max " + sec(w.max) + ")" : "") +
        (w.missed ? ", " + w.missed + " never translated while shown (longest " + sec(w.missedMax) + ")" : "");
    }
    return s;
  }

  function queueText(qs) {
    if (!qs || !qs.ok) return "queue: unavailable";
    const one = (name, l) => name + " " + l.urgent + " urgent + " + l.normal + " ahead" +
      (l.download ? " (" + l.download + " for a download)" : "") +
      (l.gateLeftMs ? ", gate " + Math.ceil(l.gateLeftMs / 1000) + "s left" : "");
    return "queue: " + one("google", qs.gtx) + " · " + one("microsoft", qs.ms);
  }

  /**
   * YTDS-DUAL: each time Google or Microsoft refused: when, for how long, how
   * many refusals; "still" when it has not answered again yet.
   * @param {{ blocks?: { id: string, from: number, ms: number, refusals: number, open?: boolean }[], msOn?: boolean }} qs
   * @returns {string[]}
   */
  function blockLines(qs) {
    if (!qs || !qs.ok) return [];
    const name = (id) => id === "gtx" ? "google" : id === "ms" ? "microsoft" : id;
    const out = (qs.blocks || []).map((b) => "  " + clock(b.from) + " " + name(b.id) + " refused " + b.refusals + "x, " +
      (b.open ? "still refusing after " : "answered again after ") + Math.round(b.ms / 1000) + " s");
    const head = "blocked (since the worker started" + (qs.msOn === false ? "; microsoft off" : "") + "):";
    return out.length ? [head].concat(out) : [head + " none"];
  }

  /**
   * YTDS-DUAL: the Google / Microsoft requests actually sent (background.js
   * reqLog): totals by result and kind, cache answers, the busiest minute,
   * the last 10 minutes, and what was sent before each block.
   * @param {{ ok?: boolean, reqs?: any[][], hits?: number, now?: number, blocks?: { id: string, from: number }[] }} qs
   * @returns {string[]}
   */
  function requestLines(qs) {
    if (!qs || !qs.ok || !Array.isArray(qs.reqs)) return [];
    const reqs = qs.reqs;
    const now = qs.now || Date.now();
    const name = (id) => id === "gtx" ? "google" : id === "ms" ? "microsoft" : id;
    const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const out = ["requests sent (since the browser started, last " + reqs.length + " kept; no text):"];
    for (const id of ["gtx", "ms"]) {
      const r = reqs.filter((e) => e[1] === id);
      if (!r.length) { out.push("  " + name(id) + ": none"); continue; }
      const by = (i) => { const m = {}; r.forEach((e) => { m[e[i]] = (m[e[i]] || 0) + 1; }); return m; };
      const res = by(5);
      const kinds = by(2);
      const chars = r.reduce((n, e) => n + (e[4] || 0), 0);
      const texts = r.reduce((n, e) => n + (e[3] || 0), 0);
      out.push("  " + name(id) + ": " + r.length + " (" + ["ok", "refused", "failed"].filter((k) => res[k]).map((k) => k + " " + res[k]).join(", ") +
        "), " + num(texts) + " sentences, " + num(chars) + " chars; " +
        Object.keys(kinds).sort().map((k) => k + " " + kinds[k]).join(", "));
      const perMin = {};
      r.forEach((e) => { const m = Math.floor(e[0] / 60000); perMin[m] = (perMin[m] || 0) + 1; });
      const top = Object.keys(perMin).sort((a, b) => perMin[b] - perMin[a] || a - b)[0];
      if (top) out.push("    busiest minute: " + perMin[top] + " requests at " + clock(top * 60000).slice(0, 5));
    }
    out.push("  answered from the cache (no request): " + num(qs.hits || 0));
    // YTDS-DUAL: Microsoft connections reset and asked again at once.
    if (qs.msResets) out.push("  microsoft connection resets asked again at once: " + num(qs.msResets));
    const m0 = Math.floor(now / 60000);
    const cells = [];
    for (let m = m0 - 9; m <= m0; m++) {
      const c = (id) => reqs.filter((e) => e[1] === id && Math.floor(e[0] / 60000) === m).length;
      cells.push(clock(m * 60000).slice(0, 5) + " " + c("gtx") + "/" + c("ms"));
    }
    out.push("  last 10 min, per minute (google/microsoft): " + cells.join(" · "));
    for (const b of qs.blocks || []) {
      const sum = (ms) => {
        const r = reqs.filter((e) => e[1] === b.id && e[0] < b.from && e[0] >= b.from - ms);
        return r.length + " requests, " + num(r.reduce((n, e) => n + (e[4] || 0), 0)) + " chars";
      };
      out.push("  before the " + clock(b.from) + " " + name(b.id) + " block: 10 min " + sum(600000) + "; 1 min " + sum(60000));
    }
    return out;
  }

  // Clock time hh:mm:ss.s (UTC, like the report's "time:").
  const clock = (ms) => new Date(ms).toISOString().slice(11, 21);

  /**
   * The worker's translation events (background.js laneTrace), clock time:
   * what was sent to which service, how long it took, refusals, moves.
   * @param {[number, string][]} trace
   */
  function workerLines(trace) {
    const tr = Array.isArray(trace) ? trace : [];
    const out = ["worker timeline (clock time, UTC):"];
    for (const [at, text] of tr) out.push("  " + clock(at) + " " + text);
    if (!tr.length) out.push("  (empty: the worker restarted or sent nothing yet)");
    return out;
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
    L.push("timeline" + n + " (seconds since the page loaded" +
      (st.wall ? " at " + clock(st.wall - (st.now || 0)) + " UTC" : "") + ", now " + secs(st.now || 0) + "):");
    for (const [at, text] of tr) L.push("  " + secs(at) + " " + text);
    if (!tr.length) L.push("  (empty)");
    return L;
  }

  /**
   * The last videos' snapshots (background.js saveDiagSnap), oldest first,
   * each in full; those of a page printed above are left out.
   * @param {{key:string, at:number, st:object}[]} snaps
   * @param {string[]} liveKeys keys of the pages printed above
   * @param {number} now ms
   */
  function earlierLines(snaps, liveKeys, now) {
    const live = new Set(liveKeys || []);
    const list = (Array.isArray(snaps) ? snaps : []).filter((s) => s && s.st && !live.has(s.key));
    const out = ["earlier videos (last 5 of every tab, kept until Chrome closes): " + (list.length ? list.length : "none")];
    list.forEach((s, i) => {
      const n = " (earlier #" + (i + 1) + ")";
      const vid = String(s.key).split("@")[0];
      const ago = now && s.at ? Math.max(0, Math.round((now - s.at) / 1000)) : null;
      out.push("earlier #" + (i + 1) + ": video " + vid + (ago != null ? ", saved " + ago + " s ago" : ""));
      out.push(...dualDiagLines(s.st, n));
    });
    return out;
  }

  /**
   * A short fingerprint of the running code: the same files give the same
   * value, so a report says which build Chrome actually runs (a folder left
   * unreloaded, an old unzipped copy). FNV-1a over the texts, 8 hex digits.
   * @param {string[]} texts
   */
  function buildPrint(texts) {
    let h = 0x811c9dc5;
    for (const t of texts) {
      const s = String(t || "");
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
      h ^= 0x2c; h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  /**
   * A clean link to the video at the second being watched, from the page
   * line ("watch <id>" / "shorts <id>"): nothing else of the address.
   * "" when the page is not a video.
   */
  function videoLink(pageRef, t) {
    const m = /^(watch|shorts) ([A-Za-z0-9_-]{6,})$/.exec(String(pageRef || ""));
    if (!m) return "";
    if (m[1] === "shorts") return "https://www.youtube.com/shorts/" + m[2];
    const s = Math.max(0, Math.floor(Number(t) || 0));
    return "https://www.youtube.com/watch?v=" + m[2] + (s ? "&t=" + s + "s" : "");
  }

  // The files whose text makes the "build:" print (diag.js, scripts/build-print.js).
  const BUILD_FILES = ["inject.js", "content.js", "dual-sources.js", "dual-lines.js", "background.js",
    "popup.js", "options.js", "diag.js", "dual-diag.js", "err-log.js"];

  /**
   * The errors err-log.js kept, newest last: a header that says how many, and
   * one line each ("<time> <page> <kind>: <text> @ <file:line>").
   * @param {{at:string,page:string,kind:string,text:string,where:string}[]} list
   */
  function errLogLines(list) {
    const l = Array.isArray(list) ? list : [];
    if (!l.length) return ["extension-errors: none"];
    const out = ["extension-errors: " + l.length + " (popup, Settings, worker; newest last)"];
    for (const e of l) {
      const text = String((e && e.text) || "").split("\n").slice(0, 3).join(" | ");
      out.push("  " + (e && e.at || "?") + " " + (e && e.page || "?") + " " + (e && e.kind || "?") + ": " +
        text + (e && e.where ? " @ " + e.where : ""));
    }
    return out;
  }

  const api = { dualVerdict, dualDiagLines, queueText, buildPrint, videoLink, BUILD_FILES, errLogLines, workerLines, blockLines, requestLines, earlierLines };
  root.YTDS_dualDiag = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
