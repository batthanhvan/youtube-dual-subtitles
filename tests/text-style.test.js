"use strict";

// Every committed text file keeps the repository's style (.editorconfig):
// LF, no trailing spaces, no tab indent, a final newline.

const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BINARY = /\.(png|ttf|zip)$/i;

function trackedTextFiles() {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" });
  return out.split("\0").filter((f) => f && !BINARY.test(f) && fs.existsSync(path.join(ROOT, f)));
}

test("committed text files: LF, no trailing spaces, no tab indent, final newline", () => {
  const bad = [];
  for (const f of trackedTextFiles()) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    if (!text) continue;
    if (text.includes("\r")) bad.push(f + ": CR");
    if (!text.endsWith("\n")) bad.push(f + ": no final newline");
    text.split("\n").forEach((line, i) => {
      if (/[ \t]$/.test(line)) bad.push(f + ":" + (i + 1) + ": trailing space");
      if (/^\t/.test(line)) bad.push(f + ":" + (i + 1) + ": tab indent");
    });
  }
  assert.deepEqual(bad.slice(0, 20), []);
});
