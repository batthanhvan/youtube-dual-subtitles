"use strict";

// Microsoft's free translation: codes, address, answer (ms-translate.js).

const test = require("node:test");
const assert = require("node:assert/strict");
const { msCode, requestUrl, parseAnswer } = require("../ms-translate.js");

test("msCode: Google-style codes become Microsoft's", () => {
  assert.equal(msCode("zh-CN"), "zh-Hans");
  assert.equal(msCode("zh-TW"), "zh-Hant");
  assert.equal(msCode("iw"), "he");
  assert.equal(msCode("no"), "nb");
  assert.equal(msCode("sr"), "sr-Cyrl");
  assert.equal(msCode("tl"), "fil");
  assert.equal(msCode("vi"), "vi");
  assert.equal(msCode("en-US"), "en");
  assert.equal(msCode("pt-PT"), "pt-PT");
  assert.equal(msCode("zh-Hant"), "zh-Hant");
  assert.equal(msCode(""), "");
  assert.equal(msCode("auto"), "");
});

test("requestUrl: from only when the source is known", () => {
  assert.equal(requestUrl("en", "vi"),
    "https://edge.microsoft.com/translate/translatetext?from=en&to=vi");
  assert.equal(requestUrl("", "zh-CN"),
    "https://edge.microsoft.com/translate/translatetext?to=zh-Hans");
});

test("parseAnswer: one translation per text, or null", () => {
  const data = [{ translations: [{ text: " Xin chào ", to: "vi" }] },
    { translations: [{ text: "Tạm biệt", to: "vi" }] }];
  assert.deepEqual(parseAnswer(data, 2), ["Xin chào", "Tạm biệt"]);
  assert.equal(parseAnswer(data, 3), null);
  assert.equal(parseAnswer({ error: { code: 400 } }, 1), null);
  assert.equal(parseAnswer([{ translations: [] }], 1), null);
});
