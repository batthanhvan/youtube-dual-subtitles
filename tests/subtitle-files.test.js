"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { txtText, pairLines, bilingualHtml, clock, crc32, zipStore } = require("../subtitle-files.js");

const e = (start, end, text) => ({ start, end, text });

test("txtText: one entry per line, cue line breaks joined, empty skipped", () => {
  assert.equal(txtText([e(0, 1, "Hello\nworld"), e(1, 2, ""), e(2, 3, "Bye")]), "Hello world\nBye\n");
});

test("clock: m:ss under an hour, h:mm:ss over", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(75000), "1:15");
  assert.equal(clock(3723000), "1:02:03");
});

test("pairLines: same cutting pairs one to one; YouTube's own cues join by overlap", () => {
  assert.deepEqual(pairLines([e(0, 2000, "Hello."), e(2000, 4000, "Bye.")], [e(0, 2000, "Chào."), e(2000, 4000, "Tạm biệt.")]),
    [{ start: 0, end: 2000, one: "Hello.", two: "Chào." }, { start: 2000, end: 4000, one: "Bye.", two: "Tạm biệt." }]);
  const r = pairLines([e(0, 4000, "One two three four.")], [e(0, 1500, "Một hai"), e(1500, 4500, "ba bốn.")]);
  assert.deepEqual(r.map((x) => x.two), ["Một hai ba bốn."]);
  // line 2 with nothing on line 1 near it: a row of its own
  const lone = pairLines([e(0, 1000, "A.")], [e(10000, 11000, "B.")]);
  assert.deepEqual(lone.map((x) => [x.one, x.two]), [["A.", ""], ["", "B."]]);
});

test("bilingualHtml: time links to that second, both lines with their lang, escaped", () => {
  const html = bilingualHtml([e(75400, 77000, "a < b"), e(80000, 81000, "")], [e(75400, 77000, "a & \"c\"")],
    { title: "T <1>", langs: ["en", "vi"], videoId: "abc_123" });
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>T &lt;1&gt;<\/title>/);
  assert.match(html, /href="https:\/\/www\.youtube\.com\/watch\?v=abc_123&amp;t=75s" title="1:15 → 1:17">1:15<\/a>/);
  assert.match(html, /<p class="l1" lang="en">a &lt; b<\/p><p class="l2" lang="vi" tabindex="0">a &amp; &quot;c&quot;<\/p>/);
  assert.match(html, /id="v1" checked>EN \/ VI<\/label>/);     // views named by the two languages
  assert.equal((html.match(/class="c"/g) || []).length, 1);   // the empty line-1 entry has no row
});

test("crc32: the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xCBF43926);
});

test("zipStore: headers, UTF-8 names and stored data read back", () => {
  const files = [{ name: "a.en.srt", text: "1\nHi\n" }, { name: "Tên.vi.txt", text: "Chào\n" }];
  const z = zipStore(files, new Date(2026, 11, 23, 10, 30, 0));
  const v = new DataView(z.buffer);
  const end = z.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  assert.equal(v.getUint16(end + 10, true), 2);
  let at = v.getUint32(end + 16, true);         // central directory
  const dec = new TextDecoder();
  for (const f of files) {
    assert.equal(v.getUint32(at, true), 0x02014b50);
    assert.equal(v.getUint16(at + 8, true), 0x0800);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    assert.equal(dec.decode(z.subarray(at + 46, at + 46 + nameLen)), f.name);
    assert.equal(v.getUint32(local, true), 0x04034b50);
    const size = v.getUint32(local + 18, true);
    const start = local + 30 + v.getUint16(local + 26, true);
    const data = z.subarray(start, start + size);
    assert.equal(dec.decode(data), f.text);
    assert.equal(v.getUint32(local + 14, true), crc32(data));
    at += 46 + nameLen;
  }
});
