"use strict";

// What the packaged extension may ask for and ship (CLAUDE.md 1.8, 5, step 6).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { shippedFiles, zip, crc32 } = require("../scripts/pack.js");

const ROOT = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const files = shippedFiles();

test("manifest asks only for the permissions of CLAUDE.md section 5", () => {
  assert.deepEqual(manifest.permissions, ["storage", "fontSettings"]);
  assert.deepEqual(manifest.host_permissions,
    ["https://translate.googleapis.com/*", "https://edge.microsoft.com/translate/*"]);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.deepEqual(Object.keys(manifest.commands).sort(), ["toggle-subtitles", "toggle-translation-line"]);
});

test("every file the manifest names is shipped", () => {
  const named = [
    manifest.background.service_worker,
    manifest.options_ui.page,
    manifest.action.default_popup,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])])
  ];
  for (const f of named) assert.ok(files.includes(f), f);
});

test("the zip ships the license files and leaves out tests, docs and notes", () => {
  for (const f of ["LICENSE", "LICENSE-COMMERCIAL.md", "THIRD_PARTY_NOTICES.md", "PRIVACY.md", "manifest.json"]) {
    assert.ok(files.includes(f), f);
  }
  for (const f of files) {
    assert.ok(!/^(tests|docs|scripts)\/|^CLAUDE\.md$|\.local\.md$|^package\.json$|^\.(editorconfig|git)/.test(f), f);
  }
});

test("no shipped script changes the browser's fonts (fontSettings is read-only use)", () => {
  for (const f of files.filter((n) => n.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/fontSettings\s*\.\s*(set|clear)\w*/.test(src), f);
  }
});

test("store name and description fit Chrome's limits (75 / 132)", () => {
  for (const loc of ["en", "vi"]) {
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, "_locales", loc, "messages.json"), "utf8"));
    assert.ok(m.extName.message.length <= 75, loc + " extName");
    assert.ok(m.extDesc.message.length <= 132, loc + " extDesc");
  }
});

test("zip: entries read back with their names and bytes", () => {
  const data = Buffer.from("hello dual subtitles");
  const buf = zip([{ name: "a/b.txt", data }]);
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal(buf.readUInt32LE(14), crc32(data));
  const nameLen = buf.readUInt16LE(26);
  assert.equal(buf.slice(30, 30 + nameLen).toString(), "a/b.txt");
  const packedLen = buf.readUInt32LE(18);
  const packed = buf.slice(30 + nameLen, 30 + nameLen + packedLen);
  assert.deepEqual(zlib.inflateRawSync(packed), data);
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
});
