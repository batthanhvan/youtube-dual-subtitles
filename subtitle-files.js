// subtitle-files.js — the TXT file of one subtitle line, the HTML page with
// both lines, and the .zip that holds all files of a download.
//
// Copyright (C) 2026 batthanhvan. Dual-licensed under GPLv3 or a commercial
// license; see README.md.
//
// Pure functions (no DOM, chrome.* or network). Used by content.js
// (globalThis.YTDS_subtitleFiles) and by the Node tests (module.exports).
// Flow: docs/diagrams/export-srt.puml.

(function (root) {
  "use strict";

  /** @typedef {{ start: number, end: number, text: string }} Entry  times in ms */

  // A cue's own line breaks are layout, not meaning: one sentence, one line.
  const flat = (s) => String(s || "").replace(/\s*\n\s*/g, " ").trim();

  /** Plain text, one entry per line, no timing. Empty entries are skipped. */
  function txtText(entries) {
    return entries.map((e) => flat(e.text)).filter(Boolean).join("\n") + "\n";
  }

  /** 75000 → "1:15", 3723000 → "1:02:03". */
  function clock(ms) {
    const t = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(t % 60).padStart(2, "0");
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);

  /**
   * Pairs the two lines by time: each line-2 entry goes with the line-1 entry
   * it overlaps most (else the nearest start). Line 2 entries with no line 1
   * to join make rows of their own. Rows come out in time order.
   * @param {Entry[]} one line 1
   * @param {Entry[]} two line 2
   * @returns {{ start: number, end: number, one: string, two: string }[]}
   */
  function pairLines(one, two) {
    const rows = one.filter((e) => flat(e.text))
      .map((e) => ({ start: e.start, end: e.end, one: flat(e.text), two: [] }));
    const loose = [];
    for (const e of two) {
      const t = flat(e.text);
      if (!t) continue;
      let best = null, bestOv = 0, bestGap = Infinity;
      for (const r of rows) {
        const ov = Math.min(r.end, e.end) - Math.max(r.start, e.start);
        const gap = Math.abs(r.start - e.start);
        if (ov > bestOv || (bestOv <= 0 && ov <= 0 && gap < bestGap)) { best = r; bestOv = ov; bestGap = gap; }
      }
      if (best && (bestOv > 0 || bestGap < 2000)) best.two.push(t);
      else loose.push({ start: e.start, end: e.end, one: "", two: [t] });
    }
    return rows.concat(loose).sort((a, b) => a.start - b.start)
      .map((r) => ({ start: r.start, end: r.end, one: r.one, two: r.two.join(" ") }));
  }

  // Page look: a time chip, line 1, line 2 muted under a side bar. The views
  // are radio buttons read by CSS :has(), so the page needs no script; a
  // browser without :has() shows the default view.
  const PAGE_CSS = [
    ":root{--bg:#fff;--fg:#0f0f0f;--mut:#58616b;--line:#e3e3e3;--chip:#f0f0f0;--hover:#f6f7f8;--bar:#cfd6de}",
    "@media (prefers-color-scheme:dark){:root{--bg:#0f0f0f;--fg:#f1f1f1;--mut:#a7afb8;--line:#333;--chip:#272727;--hover:#1b1b1b;--bar:#424a53;color-scheme:dark}}",
    "html{scrollbar-gutter:stable}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.55 system-ui,-apple-system,\"Segoe UI\",Roboto,\"Noto Sans\",sans-serif}",
    "main{max-width:58em;margin:0 auto;padding:0 1.25em 4em}",
    "h1{font-size:1.45em;line-height:1.3;margin:1.4em 0 .25em}",
    ".meta{color:var(--mut);font-size:.9em;margin:0}.meta a{color:inherit}",
    "nav{position:sticky;top:0;z-index:1;background:var(--bg);padding:.8em 0;margin-bottom:.4em;border-bottom:1px solid var(--line)}",
    ".seg{display:inline-flex;flex-wrap:wrap;gap:2px;padding:3px;border:1px solid var(--line);border-radius:999px}",
    ".seg label{position:relative;padding:.2em .85em;border-radius:999px;cursor:pointer;font-size:.85em;color:var(--mut);white-space:nowrap}",
    ".seg input{position:absolute;opacity:0;pointer-events:none}",
    ".seg label:has(input:checked){background:var(--fg);color:var(--bg)}",
    ".seg label:has(input:focus-visible){outline:2px solid #3ea6ff}",
    ".c{display:grid;grid-template-columns:4.4em 1fr;column-gap:1em;padding:.65em .6em;border-radius:10px}",
    ".c:hover{background:var(--hover)}.c p{margin:0}",
    ".t{grid-row:span 2;align-self:start;margin-top:.2em;padding:.3em 0;border-radius:6px;background:var(--chip);color:var(--fg);" +
      "text-align:center;text-decoration:none;font:500 .78em/1.2 ui-monospace,Consolas,monospace}",
    ".t:hover{background:#f00;color:#fff}",
    ".l1,.l2{grid-column:2}",
    ".l2{margin-top:.2em!important;padding-left:.7em;border-left:3px solid var(--bar);color:var(--mut)}",
    "@media (min-width:44em){" +
      "body:has(#v2:checked) .c{grid-template-columns:4.4em 1fr 1fr}" +
      "body:has(#v2:checked) .t{grid-row:auto}" +
      "body:has(#v2:checked) .l2{grid-column:3;margin-top:0!important;padding-left:1em;border-left:1px solid var(--line)}}",
    "body:has(#v3:checked) .l2{filter:blur(.35em);transition:filter .15s}",
    "body:has(#v3:checked) .c:hover .l2,body:has(#v3:checked) .c:focus-within .l2{filter:none}",
    "body:has(#v4:checked) .l2{display:none}",
    // Narrow screens: the time goes above the text, and side by side is not offered.
    "@media (max-width:43.99em){.seg label:has(#v2){display:none}}",
    "@media (max-width:34em){body{font-size:16px}main{padding:0 .9em 3em}" +
      ".c{grid-template-columns:1fr;padding:.6em .4em}.t{grid-row:auto;justify-self:start;padding:.25em .6em;margin:0 0 .3em}" +
      ".l1,.l2{grid-column:1}}",
    "@media print{nav{display:none}.l2{filter:none!important;display:block!important}.c{break-inside:avoid}}"
  ].join("\n");

  /**
   * One page with both lines: each row is its time, linked to that second of
   * the video, then line 1, then line 2. Views: stacked, side by side, line 2
   * blurred until pointed at, line 1 only.
   * @param {Entry[]} one line 1
   * @param {Entry[]} two line 2
   * @param {{ title: string, langs: [string, string], videoId: string }} meta
   */
  function bilingualHtml(one, two, meta) {
    const vid = encodeURIComponent(meta.videoId || "");
    const watch = "https://www.youtube.com/watch?v=" + vid;
    const [l1, l2] = (meta.langs || ["", ""]).map((l) => esc(l || ""));
    const [n1, n2] = (meta.langs || ["", ""]).map((l, i) => esc((l || String(i + 1)).toUpperCase()));
    const rows = pairLines(one, two).map((r) =>
      "<div class=\"c\"><a class=\"t\" href=\"" + watch + "&amp;t=" + Math.floor(r.start / 1000) + "s\" title=\"" +
      clock(r.start) + " → " + clock(r.end) + "\">" + clock(r.start) + "</a>" +
      (r.one ? "<p class=\"l1\" lang=\"" + l1 + "\">" + esc(r.one) + "</p>" : "") +
      (r.two ? "<p class=\"l2\" lang=\"" + l2 + "\" tabindex=\"0\">" + esc(r.two) + "</p>" : "") + "</div>");
    const view = (id, label, hint, on) => "<label title=\"" + hint + "\"><input type=\"radio\" name=\"v\" id=\"" + id + "\"" +
      (on ? " checked" : "") + ">" + label + "</label>";
    return [
      "<!DOCTYPE html>",
      "<html lang=\"" + l1 + "\">",
      "<head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
      "<title>" + esc(meta.title) + "</title>",
      "<style>\n" + PAGE_CSS + "\n</style>",
      "</head><body><main>",
      "<h1>" + esc(meta.title) + "</h1>",
      "<p class=\"meta\">" + n1 + " · " + n2 + (vid ? " · <a href=\"" + watch + "\">youtube.com/watch?v=" + vid + "</a>" : "") + "</p>",
      "<nav><span class=\"seg\">" +
        view("v1", n1 + " / " + n2, "Stacked", true) +
        view("v2", n1 + " | " + n2, "Side by side", false) +
        view("v3", n1 + " / ···", "Line 2 hidden until pointed at", false) +
        view("v4", n1, "Line 1 only", false) + "</span></nav>",
      ...rows,
      "</main></body></html>",
      ""
    ].join("\n");
  }

  // ---- .zip (stored, no compression) ---------------------------------------
  // Subtitle files are small; storing keeps this short and needs no library.
  // Layout per the ZIP spec (PKWARE APPNOTE): local headers + data, then the
  // central directory, then the end record. Flag bit 11 = names in UTF-8.

  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /**
   * @param {{ name: string, text: string }[]} files
   * @param {Date} [when] modification time written for every file
   * @returns {Uint8Array}
   */
  function zipStore(files, when) {
    const d = when || new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = enc.encode(f.text);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);              // version needed
      local.setUint16(6, 0x0800, true);          // UTF-8 names
      local.setUint16(8, 0, true);               // stored
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);

      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);                 // version made by
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true);
      cd.setUint16(12, time, true);
      cd.setUint16(14, date, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, data.length, true);
      cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);            // other fields stay 0
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) { out.set(p, at); at += p.length; }
    return out;
  }

  const api = { txtText, pairLines, bilingualHtml, clock, crc32, zipStore };
  root.YTDS_subtitleFiles = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
