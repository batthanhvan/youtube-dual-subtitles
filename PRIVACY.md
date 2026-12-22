# Privacy Policy — Dual Subtitles for YouTube - Auto Translate

**Effective date:** 22 December 2026
**Extension:** Dual Subtitles for YouTube - Auto Translate (Chrome extension)
**Developer:** batthanhvan (contact: see `README.md`)

The extension has **no account, no analytics, no tracking, no ads and no server of its own.** It runs in your browser. The developer receives no data from it.

---

## What is sent, and to whom

| What | Sent to | When |
|---|---|---|
| Requests for the captions of the video you are watching, and for YouTube's translation of them | **YouTube** (`www.youtube.com/api/timedtext`), the same service the YouTube player already talks to | While a video with captions plays and the extension is on |
| Sentences of those captions, with their language and the language to translate into | **Google Translate** (`translate.googleapis.com`) | Only when YouTube cannot translate a line itself (for example it answers "too many requests"). Then, if you press **Download SRT**, all sentences of that line not yet translated are sent, about 20 per request |

Nothing else leaves your browser. The caption text is used only to show the two subtitle lines, and is not stored or sent anywhere else. Google handles these requests under its own policy: https://policies.google.com/privacy

The extension uses **no AI service** and **no API key**.

---

## What is stored in your browser

- **Downloaded SRT files** are made in the page and saved by Chrome to your downloads folder; nothing is uploaded.
- **Your settings** (the two languages, on/off, position, fonts, colours, sizes) in `chrome.storage.sync`. Chrome may sync them between your own devices through your Chrome account; they never go to the developer.
- **Small local notes** in `chrome.storage.local`, on this computer only: how many times a first-use hint was shown, your list of chosen fonts, which fonts can draw which language, and the caption languages of the last few videos (so the font settings can start on them).
- **A font file you import** (settings page) is copied into the extension's own storage (IndexedDB) on this computer, used only to draw subtitles, and deleted when you remove it there.
- **Translations** are kept in memory to avoid asking twice, and are gone when Chrome stops the extension. A rate-limit timer is kept in `chrome.storage.session` and is gone when Chrome closes.

None of this contains personal information.

---

## Permissions and why

- **`storage`**: to save the settings and notes above.
- **`fontSettings`**: to read the names of the fonts installed on your computer, so the font picker lists only fonts you have. The list stays on your computer. This permission could also change the browser's default fonts; the extension never does.
- **Content scripts on `www.youtube.com`**: to read the caption tracks of the video you are watching and draw the two lines over the player.
- **Host access to `translate.googleapis.com`**: for the Google Translate requests described above.

The extension does not ask for your tabs, your browsing history or any other website.

---

## Diagnostic info

The **"Copy diagnostic info"** button copies a short technical report (settings, extension version, browser version, the video id of open YouTube tabs) to your **clipboard**. Nothing is sent; you decide whether to paste it anywhere.

---

## Limited Use

Use of information received through this extension follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements. Caption text is used only to show subtitles of the video you are watching, and is never sold, transferred to the developer or used for anything else.

## Children

The extension collects no personal data from anyone, including children.

## Changes

A changed policy is published in this file with a new effective date.

---

*Not affiliated with, endorsed by or sponsored by YouTube or Google LLC. "YouTube" is a trademark of Google LLC.*
