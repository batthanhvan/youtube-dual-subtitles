"use strict";
// YTDS-DUAL: keeps the last errors of the extension's own pages (popup,
// Settings) and of the worker in storage.local, so "Copy diagnostic info"
// can show them even when the page that failed is not the one copying.
// Loaded first: a page whose later scripts fail still records why
// (seen 2026-12-24: Settings stuck on upstream's key form, nothing to read).
(() => {
  const KEY = "ytdsErrLog";
  const MAX = 12;
  let page = "worker";
  try { page = String(self.location.pathname).split("/").pop() || page; } catch (_e) { /* ignore */ }
  const own = (src) => String(src || "").replace(/^chrome-extension:\/\/[^/]+\//, "");

  function note(kind, text, where) {
    try {
      const entry = { at: new Date().toISOString(), page, kind, text: String(text || "").slice(0, 300), where: own(where) };
      chrome.storage.local.get({ [KEY]: [] }, (got) => {
        const list = Array.isArray(got && got[KEY]) ? got[KEY] : [];
        list.push(entry);
        chrome.storage.local.set({ [KEY]: list.slice(-MAX) });
      });
    } catch (_e) { /* storage itself unavailable: nothing to keep */ }
  }

  // Capture phase: a <script> that fails to load fires "error" on the element only.
  self.addEventListener("error", (e) => {
    const t = e && e.target;
    if (t && t !== self && t.src) { note("load", "failed to load", t.src); return; }
    note("error", e && e.message, e && e.filename ? e.filename + ":" + e.lineno + ":" + e.colno : "");
  }, true);
  self.addEventListener("unhandledrejection", (e) => {
    const r = e && e.reason;
    note("rejection", r && (r.stack || r.message) || r, "");
  });

  self.YTDS_errLog = { KEY, note };
})();
