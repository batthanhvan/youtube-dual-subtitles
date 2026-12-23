"use strict";

// ASR tracks cut into short sentences word by word (asr-sentences.js).

const test = require("node:test");
const assert = require("node:assert/strict");
const { segmentWords, oneGroupPerCue, scriptOf } = require("../asr-sentences.js");

// One ASR event: words spoken every `step` ms from `start`.
function ev(start, text, step = 300, dur) {
  const ws = text.split(" ");
  return { start, dur: dur || ws.length * step + 500, text,
    words: ws.map((w, i) => [start + i * step, (i ? " " : "") + w]) };
}

test("a sentence end or a pause ends a sentence", () => {
  const out = segmentWords([ev(0, "we arrived late. and then"), ev(5000, "we went home")]);
  assert.deepEqual(out.map((s) => s.text), ["we arrived late.", "and then", "we went home"]);
  assert.equal(out[0].start, 0);
  assert.equal(out[1].start, 900);
  assert.equal(out[2].start, 5000);
});

test("a sentence stays up to the next one, and at least 5/6 s", () => {
  const out = segmentWords([ev(0, "hi."), ev(400, "there we go")]);
  assert.equal(out[0].dur, 400);                // the next one starts first
  const solo = segmentWords([ev(0, "hi.")]);
  assert.ok(solo[0].dur >= 833);
});

test("a long run is cut at a comma, never past two lines (84 chars)", () => {
  const long = "so if you look down there at that little bar, you can see we are getting " +
    "closer and closer to hatching the egg and then when you finally crack it";
  const out = segmentWords([ev(0, long, 250, 30000)]);
  for (const s of out) assert.ok(s.text.length <= 84, s.text);
  assert.ok(out[0].text.endsWith("bar,"), out[0].text);
  assert.ok(out.some((s) => s.text.startsWith("and then")), out.map((s) => s.text).join(" | "));
});

test("no sentence lasts more than 7 s", () => {
  const out = segmentWords([ev(0, "one two three four five six seven eight nine ten eleven twelve", 900, 12000)]);
  for (const s of out) {
    assert.ok(s.text.split(" ").length < 12);
  }
  assert.ok(out.length >= 2);
});

test("a new speaker (>>) and a sound tag start a sentence", () => {
  const out = segmentWords([
    { start: 0, dur: 2000, text: "hello there", words: [[0, "hello"], [300, " there"]] },
    { start: 700, dur: 2000, text: "hi", newSpeaker: true, words: [[700, ">> hi"]] },
    { start: 1000, dur: 2000, text: "[Music]" },
    { start: 1300, dur: 2000, text: "okay", words: [[1300, "okay"]] }
  ]);
  assert.deepEqual(out.map((s) => s.text), ["hello there", "hi", "[Music]", "okay"]);
});

test("Japanese: no spaces, two lines of 13", () => {
  assert.equal(scriptOf("今日はいい天気ですね"), "ja");
  assert.equal(scriptOf("今天天气很好"), "cjk");
  assert.equal(scriptOf("hello world"), "latin");
  const out = segmentWords([{ start: 0, dur: 20000, text: "x",
    words: Array.from("今日はとてもいい天気なので公園まで散歩に行って友達と一緒にお弁当を食べました").map((ch, i) => [i * 200, ch]) }]);
  for (const s of out) assert.ok(s.text.length <= 26, s.text);
  assert.ok(!out[0].text.includes(" "));
});

test("oneGroupPerCue", () => {
  const g = oneGroupPerCue([{ start: 0, end: 1, text: "a" }, { start: 1, end: 2, text: "b" }]);
  assert.deepEqual(g.cueToGroup, [0, 1]);
  assert.equal(g.groups[1].text, "b");
});

test("manual: short cues stay, a long one is split at sentence ends, time by characters", () => {
  const { splitLongCues } = require("../asr-sentences.js");
  const short = { start: 0, dur: 2000, text: "Hello there." };
  assert.deepEqual(splitLongCues([short]), [short]);
  const a = "We arrive in Osaka, the kitchen of Japan, a city famous for food.";
  const b = "Then we head to the secluded temple town of Koyasan for the night.";
  const out = splitLongCues([{ start: 10000, dur: 8000, text: a + " " + b }]);
  assert.deepEqual(out.map((c) => c.text), [a, b]);
  assert.equal(out[0].start, 10000);
  assert.equal(out[1].start, out[0].start + out[0].dur);
  assert.equal(out[1].start + out[1].dur, 18000);
  assert.ok(Math.abs(out[0].dur - 4000) < 300);
});

test("manual: no punctuation, split at the middle space, each part ≤ 84", () => {
  const { splitLongCues } = require("../asr-sentences.js");
  const t = Array.from({ length: 30 }, (_, i) => "word" + i).join(" ");
  const out = splitLongCues([{ start: 0, dur: 6000, text: t }]);
  assert.ok(out.length >= 2);
  for (const c of out) assert.ok(c.text.length <= 84, c.text);
  assert.equal(out.map((c) => c.text).join(" "), t);
});

test("manual: Korean keeps its spaces and never leaves a closing bracket alone", () => {
  const { splitLongCues } = require("../asr-sentences.js");
  // Real Korean cues (iG9CE55wbtY), longer than the 32-character limit.
  const out = splitLongCues([
    { start: 84000, dur: 7000, text: "아니죠, 사실 교육자라면, 음,  저녁 모임 같은데는 거의 안 가게 되겠죠?" },
    { start: 561000, dur: 3000, text: "다 몸을 가지고 있지 않습니까? 그렇지 않아요?  아니면 제가 뭔가를 잘못 배운 것일 수도 있고..." },
    { start: 322000, dur: 14000, text: "셋째 아이는 \"프랭크가 보냈어요\" 라고 했어요. (웃음) [역주: \"유향\"의 발음과 문장의 발음이 유사함.]" }
  ]);
  const texts = out.map((c) => c.text);
  assert.ok(texts.includes("아니죠, 사실 교육자라면, 음,"), texts.join(" | "));
  for (const t of texts) {
    assert.ok(t.length > 2, t);
    assert.ok(!/ {2}|[,.?][^\s"'\]).]|\. \./.test(t), t);
  }
});

test("manual: numbers, abbreviations and addresses are not cut or spaced", () => {
  const { splitLongCues } = require("../asr-sentences.js");
  const t = "The company earned 3.5 million dollars last year and expects 1,000 new customers in the U.S. market, see youtube.com today.";
  const out = splitLongCues([{ start: 0, dur: 6000, text: t }]);
  assert.equal(out.map((c) => c.text).join(" "), t);
  for (const c of out) assert.ok(c.text.length <= 84, c.text);
  assert.ok(!out.some((c) => /^(5 million|000|S\.|com)/.test(c.text)), out.map((c) => c.text).join(" | "));
});
