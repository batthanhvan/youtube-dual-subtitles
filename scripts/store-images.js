"use strict";
// Pictures for the Chrome Web Store and GitHub, drawn from docs/images/*.svg:
// `node scripts/store-images.js` writes them to store/ (not committed).
// Needs Chrome; set CHROME to its path when it is not found.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "store");
const IMAGES = pathToFileURL(path.join(ROOT, "docs", "images")).href + "/";

const SHOTS = [
  ["overlay.svg",
    "Two subtitle lines, two languages you choose",
    "English + Vietnamese by default · any pair · swap with ⇄",
    "Hai dòng phụ đề, hai ngôn ngữ bạn tự chọn",
    "Mặc định Anh + Việt · chọn cặp bất kỳ · đổi chỗ bằng ⇄"],
  ["how-it-works.svg",
    "YouTube's own captions, translated only when needed",
    "YouTube's translation first, then Google or Microsoft · no AI, no account",
    "Phụ đề của chính YouTube, chỉ dịch khi cần",
    "Ưu tiên bản dịch của YouTube, sau đó Google hoặc Microsoft · không AI, không tài khoản"],
  ["sentences.svg",
    "Short whole sentences, not rolling words",
    "Automatic captions cut into sentences that are easy to read and translate",
    "Câu ngắn trọn vẹn, không chạy từng chữ",
    "Phụ đề tự động được cắt thành câu dễ đọc, dễ dịch"],
  ["menu-where.svg",
    "Everything on the player",
    "Languages, size, bold, drag to move, download, reset · videos and Shorts",
    "Mọi thứ ngay trên trình phát",
    "Ngôn ngữ, cỡ chữ, in đậm, kéo để di chuyển, tải về, đặt lại · video và Shorts"],
  ["download.svg",
    "Download the subtitles you see",
    ".srt and .txt for each line, plus one two-language .html page",
    "Tải về đúng phụ đề bạn đang xem",
    ".srt và .txt cho từng dòng, kèm một trang .html song ngữ"],
];

const BG = "background:radial-gradient(1200px 700px at 20% 0%,#3b1d7a 0%,#1e1b4b 55%,#0f0d2a 100%);";

function page(w, h, css, body, transparent) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><base href="${IMAGES}"><style>
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden}
body{${transparent ? "background:transparent;" : BG}font-family:'Segoe UI',Arial,sans-serif;color:#fff}
${css}</style></head><body>${body}</body></html>`;
}

const SHOT_CSS = `.wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center}
h1{margin:44px 60px 8px;font-size:46px;font-weight:700;text-align:center;letter-spacing:-.5px}
p{margin:0 60px 26px;font-size:22px;color:#cfc8ff;text-align:center}
.card{flex:1;display:flex;align-items:center;justify-content:center;margin:0 70px 46px;width:1140px;background:#f7f7fb;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.45);overflow:hidden}
.card img{max-width:1080px;max-height:540px;width:100%;height:100%;object-fit:contain}
.brand{position:absolute;left:28px;bottom:14px;display:flex;align-items:center;gap:8px;font-size:15px;color:#bdb6ee}
.brand img{width:22px;height:22px}`;

const SIDE_CSS = (w, h, boxW, boxH, logo, title, text) => `.l{position:absolute;left:76px;top:0;bottom:0;width:${w}px;display:flex;flex-direction:column;justify-content:center;gap:18px}
.l img{width:${logo}px;height:${logo}px;filter:drop-shadow(0 10px 24px rgba(0,0,0,.5))}
.l h1{margin:0;font-size:${title}px;line-height:1.08;letter-spacing:-.5px}
.l p{margin:0;font-size:${text}px;color:#cfc8ff;line-height:1.35}
.l .g{font-size:18px;color:#9d95d8}
.r{position:absolute;right:68px;top:calc(50% - ${boxH / 2}px);width:${boxW}px;height:${boxH}px;background:#f7f7fb;border-radius:18px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
.r img{width:100%;height:100%;object-fit:contain}`;

/** name -> [width, height, html, keeps transparency] */
function pages() {
  const out = {};
  SHOTS.forEach(([svg, en, enSub, vi, viSub], i) => {
    for (const [lang, title, sub] of [["en", en, enSub], ["vi", vi, viSub]]) {
      out[`screenshot-${lang}-${i + 1}.png`] = [1280, 800, page(1280, 800, SHOT_CSS,
        `<div class="wrap"><h1>${title}</h1><p>${sub}</p><div class="card"><img src="${svg}"></div></div>` +
        `<div class="brand"><img src="logo.svg">Dual Subtitles for YouTube - Auto Translate</div>`)];
    }
  });
  out["icon-128.png"] = [128, 128, page(128, 128,
    ".i{position:absolute;left:16px;top:16px;width:96px;height:96px}",
    `<img class="i" src="logo.svg">`, true), true];
  out["promo-small-440x280.png"] = [440, 280, page(440, 280,
    `.t{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center}
.t img{width:92px;height:92px;filter:drop-shadow(0 8px 20px rgba(0,0,0,.5))}
.t b{font-size:25px;line-height:1.15}.t span{font-size:15px;color:#cfc8ff}`,
    `<div class="t"><img src="logo.svg"><b>Dual Subtitles<br>for YouTube</b><span>Two languages · free · no AI</span></div>`)];
  out["promo-marquee-1400x560.png"] = [1400, 560, page(1400, 560,
    SIDE_CSS(560, 560, 680, 420, 120, 50, 24),
    `<div class="l"><img src="logo.svg"><h1>Dual Subtitles for YouTube</h1>` +
    `<p>Two subtitle lines in any two languages.<br>Free, no account, no AI.</p></div>` +
    `<div class="r"><img src="overlay.svg"></div>`)];
  out["social-preview-1280x640.png"] = [1280, 640, page(1280, 640,
    SIDE_CSS(520, 640, 620, 404, 120, 52, 25),
    `<div class="l"><img src="logo.svg"><h1>Dual Subtitles for YouTube</h1>` +
    `<p>Two subtitle lines in any two languages.<br>Videos and Shorts. Free, no AI.</p>` +
    `<div class="g">github.com/batthanhvan/youtube-dual-subtitles</div></div>` +
    `<div class="r"><img src="overlay.svg"></div>`)];
  return out;
}

function findChrome() {
  const list = [process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium"];
  const hit = list.find((p) => p && fs.existsSync(p));
  if (!hit) throw new Error("Chrome not found: set CHROME to its path");
  return hit;
}

// The store wants 24-bit PNG without alpha for screenshots and tiles:
// byte 25 of a PNG is its colour type (2 = RGB, 6 = RGBA).
function colourType(file) { return fs.readFileSync(file)[25]; }

function main() {
  const chrome = findChrome();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ytds-store-"));
  fs.mkdirSync(OUT, { recursive: true });
  try {
    for (const [name, [w, h, html, alpha]] of Object.entries(pages())) {
      const src = path.join(tmp, name + ".html");
      const dst = path.join(OUT, name);
      fs.writeFileSync(src, html);
      execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars",
        ...(alpha ? ["--default-background-color=00000000"] : []),
        `--window-size=${w},${h}`, `--screenshot=${dst}`, pathToFileURL(src).href],
      { stdio: "ignore" });
      const type = colourType(dst);
      if (!alpha && type !== 2) throw new Error(name + ": not 24-bit RGB (colour type " + type + ")");
      console.log(name, `${w}x${h}`, type === 6 ? "RGBA" : "RGB");
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main();
