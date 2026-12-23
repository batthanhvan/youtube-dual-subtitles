// subtitle-files.js — the TXT and HTML files of one subtitle line, and the
// .zip that holds all files of a download.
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
   * A transcript page: each entry's time links to that moment of the video.
   * @param {Entry[]} entries
   * @param {{ title: string, lang: string, videoId: string }} meta
   */
  function htmlText(entries, meta) {
    const vid = encodeURIComponent(meta.videoId || "");
    const watch = "https://www.youtube.com/watch?v=" + vid;
    const rows = entries.filter((e) => flat(e.text)).map((e) =>
      "<p><a href=\"" + watch + "&amp;t=" + Math.floor(e.start / 1000) + "s\">" +
      clock(e.start) + "</a> " + esc(flat(e.text)) + "</p>");
    return [
      "<!DOCTYPE html>",
      "<html lang=\"" + esc(meta.lang || "") + "\">",
      "<head><meta charset=\"utf-8\"><title>" + esc(meta.title) + "</title>",
      "<style>body{font:16px/1.6 sans-serif;max-width:46em;margin:2em auto;padding:0 1em}" +
        "a{color:#065fd4;text-decoration:none;margin-right:.6em;font-variant-numeric:tabular-nums}</style>",
      "</head><body>",
      "<h1>" + esc(meta.title) + "</h1>",
      vid ? "<p><a href=\"" + watch + "\">" + watch + "</a></p>" : "",
      ...rows,
      "</body></html>",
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

  const api = { txtText, htmlText, clock, crc32, zipStore };
  root.YTDS_subtitleFiles = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
