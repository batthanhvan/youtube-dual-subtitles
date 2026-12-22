"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readPair, pickLanguage, swapPair } = require("../line-languages.js");

test("readPair: EN on line 1 and VI on line 2 by default", () => {
  assert.deepEqual(readPair(undefined), { primaryLanguage: "en", secondaryLanguage: "vi" });
  assert.deepEqual(readPair({ primaryLanguage: "", secondaryLanguage: null }),
    { primaryLanguage: "en", secondaryLanguage: "vi" });
});

test("readPair: keeps a stored pair", () => {
  assert.deepEqual(readPair({ primaryLanguage: "ja", secondaryLanguage: "fr" }),
    { primaryLanguage: "ja", secondaryLanguage: "fr" });
  assert.deepEqual(readPair({ primaryLanguage: "ja" }),
    { primaryLanguage: "ja", secondaryLanguage: "vi" });
});

test("readPair: two equal languages never reach the resolver", () => {
  assert.deepEqual(readPair({ primaryLanguage: "ja", secondaryLanguage: "ja" }),
    { primaryLanguage: "ja", secondaryLanguage: "vi" });
  assert.deepEqual(readPair({ primaryLanguage: "vi", secondaryLanguage: "vi" }),
    { primaryLanguage: "vi", secondaryLanguage: "en" });
  assert.deepEqual(readPair({ secondaryLanguage: "en" }),
    { primaryLanguage: "en", secondaryLanguage: "vi" });
});

test("pickLanguage: sets one line", () => {
  const pair = { primaryLanguage: "en", secondaryLanguage: "vi" };
  assert.deepEqual(pickLanguage(pair, "secondary", "ja"), { primaryLanguage: "en", secondaryLanguage: "ja" });
  assert.deepEqual(pickLanguage(pair, "primary", "fr"), { primaryLanguage: "fr", secondaryLanguage: "vi" });
  assert.deepEqual(pair, { primaryLanguage: "en", secondaryLanguage: "vi" });   // not changed in place
});

test("pickLanguage: the other line's language swaps the lines", () => {
  const pair = { primaryLanguage: "en", secondaryLanguage: "vi" };
  assert.deepEqual(pickLanguage(pair, "primary", "vi"), { primaryLanguage: "vi", secondaryLanguage: "en" });
  assert.deepEqual(pickLanguage(pair, "secondary", "en"), { primaryLanguage: "vi", secondaryLanguage: "en" });
});

test("pickLanguage: the same language again or an empty code changes nothing", () => {
  const pair = { primaryLanguage: "en", secondaryLanguage: "vi" };
  assert.deepEqual(pickLanguage(pair, "primary", "en"), pair);
  assert.deepEqual(pickLanguage(pair, "secondary", ""), pair);
});

test("swapPair: exchanges the two lines", () => {
  assert.deepEqual(swapPair({ primaryLanguage: "en", secondaryLanguage: "ja" }), { primaryLanguage: "ja", secondaryLanguage: "en" });
});

test("swapPair: an unusable stored pair is fixed first", () => {
  assert.deepEqual(swapPair({}), { primaryLanguage: "vi", secondaryLanguage: "en" });
  assert.deepEqual(swapPair({ primaryLanguage: "ja", secondaryLanguage: "ja" }), { primaryLanguage: "vi", secondaryLanguage: "ja" });
});
