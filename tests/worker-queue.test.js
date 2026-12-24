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
      else for (const x of (typeof k === "string" ? [k] : Array.isArray(k) ? k : [])) if (x in d) o[x] = d[x];
      if (cb) cb(o);
      return Promise.resolve(o);
    },
    set(o, cb) { Object.assign(d, o); if (cb) cb(); return Promise.resolve(); },
    remove(_k, cb) { if (cb) cb(); return Promise.resolve(); },
    onChanged: ev()
  };
}

// reply(svc, n, url): a response for the n-th request to that service, or null
// for the default (refuse before openAfterMs, then answer).
function loadWorker(openAfterMs, reply) {
  let handler = null;
  const t0 = Date.now();
  const sent = [];
  const refuse = { ok: false, status: 429, type: "basic", headers: { get: () => null }, text: async () => "", json: async () => ({}) };
  const count = { gtx: 0, ms: 0 };
  const fetch = async (url, opt) => {
    const u = String(url);
    const open = Date.now() - t0 >= openAfterMs;
    const svc = u.includes("translate.googleapis") ? "gtx" : u.includes("edge.microsoft.com") ? "ms" : "";
    const custom = reply && svc ? reply(svc, count[svc]++, u) : null;
    if (custom === "netfail") throw new TypeError("Failed to fetch");
    if (custom) return custom;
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
  const run = (code) => vm.runInContext(code, ctx);
  return { ask, sent, t0, run };
}

test("worker: while both services refuse, each line keeps one sentence on screen queued", { timeout: 20000 }, async () => {
  const w = loadWorker(2500);
  // a refusal waits 60 s in the extension; 1 s here, so the test ends
  w.run("gtxLane.limitWaitMs = 1000; msLane.limitWaitMs = 1000;");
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

test("worker: a refusal waits Retry-After or 60 s; a server error 5 s, doubling", { timeout: 20000 }, async () => {
  const status = (code, retryAfter) => ({ ok: false, status: code, type: "basic",
    headers: { get: (h) => (h.toLowerCase() === "retry-after" ? retryAfter || null : null) },
    text: async () => "", json: async () => ({}) });
  const plan = { gtx: [status(429)], ms: [status(429, "7")] };
  const w = loadWorker(1e9, (svc, n) => (plan[svc] && plan[svc][n]) || status(500));
  await new Promise((r) => setTimeout(r, 200));
  const lanes = () => w.ask({ type: "queueStatus" });
  // Microsoft off for the Google case: settings come from storage.sync
  w.run("cfg.msTranslate = false;");
  await w.ask({ type: "translate", text: "a", targetLang: "en", sourceLang: "vi", urgent: true });
  let q = await lanes();
  assert.equal(q.gtx.backoffMs, 60000);                     // no Retry-After: a fixed 60 s
  assert.ok(q.gtx.gateLeftMs > 55000 && q.gtx.gateLeftMs <= 75000, String(q.gtx.gateLeftMs));
  // Microsoft refuses with Retry-After: 7
  w.run("cfg.msTranslate = true; gtxLane.backoffMs = 0; gtxLane.gateUntil = 0;");
  await w.ask({ type: "translatePack", texts: ["b"], targetLang: "en", sourceLang: "vi" });
  q = await lanes();
  assert.equal(q.ms.backoffMs, 7000);
  // a server error: 5 s, then 10 s (the gate is cleared between the two tries)
  w.run("msLane.backoffMs = 0; msLane.gateUntil = 0; msLane.era++;");
  await w.ask({ type: "translatePack", texts: ["c"], targetLang: "en", sourceLang: "vi" });
  q = await lanes();
  assert.equal(q.ms.backoffMs, 5000);
  w.run("msLane.gateUntil = 0;");
  await w.ask({ type: "translatePack", texts: ["d"], targetLang: "en", sourceLang: "vi" });
  q = await lanes();
  assert.equal(q.ms.backoffMs, 10000);
  // an error is not a refusal: no block is counted
  assert.ok(!(q.blocks || []).some((b) => b.id === "ms" && !b.open && b.refusals === 0));
});

test("worker: a Microsoft connection reset is asked again at once, once", { timeout: 20000 }, async () => {
  // n = 0 and n = 2 reset; the rest answer (the default after openAfterMs 0)
  const w = loadWorker(0, (svc, n) => (svc === "ms" && (n === 0 || n === 2 || n === 3) ? "netfail" : null));
  await new Promise((r) => setTimeout(r, 200));
  const t = Date.now();
  const r = await w.ask({ type: "translatePack", texts: ["a", "b"], targetLang: "en", sourceLang: "vi" });
  assert.equal(r.ok, true);
  assert.deepEqual(Array.from(r.values), ["T:a", "T:b"]);
  assert.ok(Date.now() - t < 1500, "no backoff: " + (Date.now() - t) + " ms");
  let q = await w.ask({ type: "queueStatus" });
  assert.equal(q.ms.backoffMs, 0);
  assert.equal(q.msResets, 1);
  // two resets in a row: one retry only, then the usual 5 s error wait
  await w.ask({ type: "translatePack", texts: ["c"], targetLang: "en", sourceLang: "vi" });
  q = await w.ask({ type: "queueStatus" });
  assert.equal(q.msResets, 2);
  assert.equal(q.ms.backoffMs, 5000);
});

test("worker: keeps the snapshots of the last 5 videos, one per video and page", { timeout: 10000 }, async () => {
  const w = loadWorker(0);
  await new Promise((r) => setTimeout(r, 100));
  for (let k = 0; k < 7; k++) await w.ask({ type: "diagSnap", key: "v" + k + "@1", st: { vid: "v" + k } });
  await w.ask({ type: "diagSnap", key: "v3@1", st: { vid: "v3", again: true } });
  await w.run("diagSnapChain");
  const got = await w.run("chrome.storage.session.get('ytdsDiagSnaps')");
  const list = got.ytdsDiagSnaps;
  assert.equal(JSON.stringify(list.map((s) => s.key)), JSON.stringify(["v2@1", "v4@1", "v5@1", "v6@1", "v3@1"]));
  assert.equal(list[4].st.again, true);
  await w.ask({ type: "diagSnap", key: "", st: {} });   // ignored
  await w.run("diagSnapChain");
  assert.equal((await w.run("chrome.storage.session.get('ytdsDiagSnaps')")).ytdsDiagSnaps.length, 5);
});
