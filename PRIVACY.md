# Privacy Policy — Dual Subtitles for YouTube - Auto Translate

**Effective date:** 23 December 2026

The extension has no server of its own. The developer receives no data from it.

## Data sent, and to whom

| What | Sent to | When |
|---|---|---|
| Requests for the captions of the video you are watching, and for YouTube's translation of them | **YouTube** (`www.youtube.com/api/timedtext`). The requests are made from the YouTube page, like the player's own | While a video with captions plays and the extension is on, and once more for a line when you press **Download subtitles** |
| Sentences of those captions, with the language to translate into and, when known, the captions' language | **Google Translate** (`translate.googleapis.com`), under Google's policy: https://policies.google.com/privacy | Only when YouTube cannot translate a line itself (for example it answers "too many requests"). Then, if you press **Download subtitles**, all sentences of that line not yet translated are sent, about 20 per request |

Nothing else leaves your browser.

## How the data is used

Caption text is used only to show the two subtitle lines and to make the subtitle files when you press **Download subtitles**. It is not saved, except in the files you download and in the kept translations below.

## Data stored in your browser

- **Settings** (for example the two languages, on/off, position, fonts, colours, sizes) in `chrome.storage.sync`. Chrome may sync them between your own devices through your Chrome account.
- **Local notes** in `chrome.storage.local`, on this computer only: how many more times each first-use hint will show, which popup sections you left open, the last extension version you were told about, your list of chosen fonts, which fonts can draw which language, and the language codes of the captions of the last five videos (no video ids).
- **A font file you import** is kept in the extension's IndexedDB on this computer and deleted when you remove it in the settings page.
- **Translations made by Google Translate** for a subtitle line are kept in `chrome.storage.local` on this computer, for the last 30 videos, so a video opened again or downloaded is not translated again. They are filed under a code made from the subtitles' text and languages, with no video id. Other translations are kept only in memory (in the extension's background and in the YouTube tab), and are gone when Chrome stops the extension's background or the tab is closed. A rate-limit timer is kept in `chrome.storage.session` and is gone when Chrome closes.
- **"Copy diagnostic info"** copies a report to your clipboard only: extension version, your browser's user-agent string (browser and operating system with their versions), interface language, settings, keyboard shortcuts, translation status, the number of speech voices installed, the time, and for each open YouTube tab only the video id (or the page path) and the caption track in use.

## Limited Use

Use of information received through this extension follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements. Caption text is used only for the purposes above, and is never sold, transferred to the developer or used for anything else.
