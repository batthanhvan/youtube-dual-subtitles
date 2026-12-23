"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { captionPx, sizePct, rowWidthEm } = require("../caption-size.js");

test("captionPx: 100% matches YouTube's captions (measured)", () => {
  assert.equal(captionPx(640, 360, 100), 16);
  assert.equal(captionPx(854, 480, 100), 21.33);
  assert.equal(captionPx(1009, 576, 100), 25.23);   // theater mode
  assert.equal(captionPx(1920, 1080, 100), 48);    // fullscreen 1080p
  assert.equal(captionPx(500, 500, 100), 12.5);
  assert.equal(captionPx(405, 720, 100), 10.13);
});

test("captionPx: the percentage scales it; no player size → 640×360", () => {
  assert.equal(captionPx(640, 360, 150), 24);
  assert.equal(captionPx(1920, 1080, 50), 24);
  assert.equal(captionPx(0, 0, 100), 16);
});

test("sizePct: old px values move to the nearest 5%", () => {
  assert.equal(sizePct(22, "origSize"), 80);       // old default of line 1 → the default
  assert.equal(sizePct(24, "transSize"), 80);      // old default of line 2 → the default
  assert.equal(sizePct(24, "origSize"), 150);      // chosen 24 px = 16 px × 150%
  assert.equal(sizePct(12), 75);
  assert.equal(sizePct(48), 300);
});

test("sizePct: percentages are kept within 50–300", () => {
  assert.equal(sizePct(100), 100);
  assert.equal(sizePct(135), 135);
  assert.equal(sizePct(400), 300);
  assert.equal(sizePct(undefined), 80);
  assert.equal(sizePct("x"), 80);
});

test("captionPx: Shorts scale by width only, like YouTube (measured)", () => {
  assert.equal(captionPx(653, 1161, 100, true), 21.77);
  assert.equal(captionPx(340, 604, 100, true), 11.33);
  assert.equal(captionPx(340, 604, 80, true), 9.07);
  assert.equal(captionPx(340, 604, 100), 8.5);      // a normal video keeps its rule
});

test("rowWidthEm: 42 Latin / 16 CJK characters a row; longer text stays on two rows", () => {
  assert.equal(rowWidthEm("Short line."), 19.74);                 // 42 × 0.47
  assert.equal(rowWidthEm("a".repeat(84)), 22.56);               // (42 + 6) × 0.47
  assert.equal(rowWidthEm("a".repeat(120)), 31.02);              // (60 + 6) × 0.47
  assert.equal(rowWidthEm("這是一個測試句子"), 16);
  assert.equal(rowWidthEm("這".repeat(40)), 26);
  assert.equal(rowWidthEm(""), 19.74);
});
