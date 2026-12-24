"use strict";
// The worker (background.js) in a vm with a stub chrome and fetch: Google and
// Microsoft refuse at first, then answer. Checks that only the sentence on
// screen of each line waits in the queue (supersedeSlot).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const ev = () => ({ addListener() {}, removeListener() {}, hasListener() { return false; } });
function area() {
  const d = {};
  return {
    get(k, cb) {
      const o = {};
      if (k && typeof k === "object" && !Array.isArray(k)) for (const x in k) o[x] = x in d ? d[x] : k[x];
      if (cb) cb(o);
      return Promise.resolve(o);
    },
    set(o, cb) { Object.assign(d, o); if (cb) cb(); return Promise.resolve(); },
    remove(_k, cb) { if (cb) cb(); return Promise.resolve(); },
    onChanged: ev()
  };
}

function loadWorker(openAfterMs) {
  let handler = null;
  const t0 = Date.now();
  const sent = [];
  const refuse = { ok: false, status: 429, type: "basic", headers: { get: () => null }, text: async () => "", json: async () => ({}) };
  const fetch = async (url, opt) => {
    const u = String(url);
    const open = Date.now() - t0 >= openAfterMs;
    if (u.includes("translate.googleapis")) {
      const q = decodeURIComponent((u.split("&q=")[1] || "").replace(/\+/g, " "));
      sent.push({ at: Date.now() - t0, svc: "gtx", q, open });
      if (!open) return refuse;
      return { ok: true, status: 200, type: "basic", headers: { get: () => null }, json: async () => [[["T:" + q, q]]], text: async () => "" };
    }
    if (u.includes("edge.microsoft.com")) {
      const arr = JSON.parse(opt.body);
      sent.push({ at: Date.now() - t0, svc: "ms", q: arr.join("|"), open });
      if (!open) return refuse;
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => arr.map((x) => ({ translations: [{ text: "T:" + x }] })), text: async () => "" };
    }
    throw new Error("no network in the test: " + u);
  };
  const chrome = {
    runtime: { onMessage: { addListener(f) { handler = f; } }, onInstalled: ev(), onStartup: ev(), getURL: (p) => p,
      getManifest: () => ({ version: "1" }), lastError: null, id: "test" },
    storage: { sync: area(), local: area(), session: area(), onChanged: ev() },
    tabs: { onRemoved: ev(), onUpdated: ev(), query: async () => [], sendMessage() {}, create() {} },
    commands: { onCommand: ev() }, action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
    permissions: { contains: async () => true, onAdded: ev(), onRemoved: ev() },
    alarms: { create() {}, onAlarm: ev(), clear() {} },
    contextMenus: { create() {}, onClicked: ev(), removeAll(cb) { if (cb) cb(); } },
    i18n: { getMessage: () => "", getUILanguage: () => "en" }, offscreen: {}, tts: {}
  };
  const ctx = { chrome, fetch, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams,
    AbortSignal, AbortController, TextEncoder, TextDecoder, Promise, performance, crypto: globalThis.crypto,
    navigator: { userAgent: "node" }, Response, Headers, Blob, addEventListener() {} };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.importScripts = (...files) => {
    for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "background.js"), "utf8"), ctx, { filename: "background.js" });
  const ask = (m) => new Promise((res) => handler(m, { tab: { id: 7 } }, res));
  return { ask, sent, t0 };
}

test("worker: while both services refuse, each line keeps one sentence on screen queued", { timeout: 20000 }, async () => {
  const w = loadWorker(2500);
  await new Promise((r) => setTimeout(r, 200));
  const replies = {};
  const jobs = [];
  for (let k = 0; k < 8; k++) {
    for (const tl of ["en", "ja"]) {
      jobs.push(new Promise((res) => setTimeout(() => {
        w.ask({ type: "translate", text: tl + " s" + k, targetLang: tl, sourceLang: "vi", urgent: true, slot: "dual:" + tl })
          .then((r) => { replies[tl + k] = r; res(); });
      }, k * 500)));
    }
  }
  await Promise.all(jobs);
  // the last sentence of each line is translated
  assert.equal(replies.en7.ok, true);
  assert.equal(replies.ja7.ok, true);
  // passed sentences left the queue (stale) instead of being sent once it opened
  const stale = Object.values(replies).filter((r) => r && r.stale).length;
  assert.ok(stale >= 4, "stale replies: " + stale);
  // once open, only sentences on screen then or later are sent (s4 was on
  // screen at 2.5 s); the old queue sent every sentence that had passed
  const afterOpen = w.sent.filter((x) => x.open);
  const passed = afterOpen.filter((x) => /\bs[0-3]\b/.test(x.q));
  assert.deepEqual(passed.map((x) => x.svc + " " + x.q), []);
  // every request sent is counted, with its kind and result (reqLog)
  const qs = await w.ask({ type: "queueStatus" });
  assert.equal(qs.reqs.length, w.sent.length);
  assert.ok(qs.reqs.every((e) => e[2] === "screen"));
  assert.equal(qs.reqs.filter((e) => e[5] === "refused").length, w.sent.filter((x) => !x.open).length);
});
