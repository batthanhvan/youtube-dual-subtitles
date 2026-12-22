// Hand-written caption tracks shaped like YouTube's captionTracks entries
// (baseUrl, name.simpleText, vssId ".xx" / "a.xx", kind "asr", isTranslatable).
"use strict";

const LANGUAGE_NAMES = {
  en: "English",
  "en-US": "English (United States)",
  "en-GB": "English (United Kingdom)",
  vi: "Vietnamese",
  "vi-VN": "Vietnamese (Vietnam)",
  ja: "Japanese",
  zh: "Chinese",
  "zh-Hans": "Chinese (Simplified)",
  "zh-Hant": "Chinese (Traditional)",
  fr: "French",
  es: "Spanish",
  iw: "Hebrew",
  he: "Hebrew"
};

const VIDEO_ID = "dQw4w9WgXcQ";

/**
 * One caption track as YouTube returns it.
 * @param {string} languageCode
 * @param {{ asr?: boolean, translatable?: boolean, name?: string }} [opts]
 */
function track(languageCode, opts = {}) {
  const asr = !!opts.asr;
  const label = opts.name || LANGUAGE_NAMES[languageCode] || languageCode;
  const params = new URLSearchParams({
    v: VIDEO_ID,
    ei: "fixtureEi",
    caps: "asr",
    opi: "112496729",
    xoaf: "5",
    hl: "en",
    ip: "0.0.0.0",
    ipbits: "0",
    expire: "1798000000",
    sparams: "ip,ipbits,expire,v,ei,caps,opi,xoaf",
    signature: "FIXTURE.SIGNATURE",
    key: "yt8",
    lang: languageCode
  });
  if (asr) params.set("kind", "asr");
  const raw = {
    baseUrl: "https://www.youtube.com/api/timedtext?" + params.toString(),
    name: { simpleText: asr ? label + " (auto-generated)" : label },
    vssId: (asr ? "a." : ".") + languageCode,
    languageCode,
    isTranslatable: opts.translatable !== false,
    trackName: ""
  };
  if (asr) raw.kind = "asr";
  return raw;
}

const asr = (code, opts = {}) => track(code, Object.assign({}, opts, { asr: true }));

module.exports = { track, asr, VIDEO_ID };
