"use strict";
// The "build:" value of "Copy diagnostic info" for the files in this folder,
// to compare with a report: `node scripts/build-print.js`.
const fs = require("node:fs");
const path = require("node:path");
const { buildPrint } = require("../dual-diag.js");
const ROOT = path.join(__dirname, "..");
const files = ["inject.js", "content.js", "dual-sources.js", "dual-lines.js", "background.js"];
console.log(buildPrint(files.map((f) => fs.readFileSync(path.join(ROOT, f), "utf8"))));
